// src/suunto/workouts.js
//
// Adaptation des séances de l'API officielle (/v3/workouts) au format que
// consomme le frontend (hérité de l'ancien wrapper) :
//   - `username` ajouté (pris dans le JWT) : le frontend construit ses URLs avec ;
//   - `polyline` (tracé encodé) reconstruit depuis LocationStreamExtension,
//     que l'API officielle ne fournit pas directement ;
//   - séries /data : { heartrates: [{ t, hr }], locations: [{ t, la, ln, s, h, a }] }
//     avec t en secondes écoulées depuis le début de la séance.
const { encodePolyline } = require("../utils/polyline");

// Dès qu'on passe `extensions`, l'API ne renvoie QUE celles-ci : on redemande
// donc aussi les extensions de résumé (zones FC, FCmax…) livrées par défaut.
const STREAMS = [
  "HeartrateStreamExtension",
  "LocationStreamExtension",
  "SpeedStreamExtension",
  "SummaryExtension",
  "IntensityExtension",
  "FitnessExtension",
  "HeartRateExtension",
  "WeatherExtension",
].join(",");
const MAX_POLYLINE_POINTS = 600;

// Petits caches mémoire, partagés entre sessions (les données d'une séance ne
// dépendent que de sa clé et de sa date de modification).
const streamCache = new Map(); // key -> { at, promise }
const STREAM_TTL_MS = 5 * 60 * 1000;
const polylineCache = new Map(); // key -> { modified, polyline }
const MAX_CACHE = 300;

function remember(map, key, value) {
  if (map.size >= MAX_CACHE) map.delete(map.keys().next().value);
  map.set(key, value);
}

function hasGps(w) {
  const p = w && w.startPosition;
  return Boolean(p && (p.x || p.y) && w.totalDistance > 0);
}

function normalizeWorkout(w, username) {
  if (!w || typeof w !== "object") return w;
  return { ...w, username: w.username || username || "me", key: w.key || w.workoutKey };
}

function streamOf(workout, type) {
  const ext = (workout.extensions || []).find((e) => e && e.type === type);
  return ext ? ext.points || ext.locationPoints || [] : [];
}

// Détail de séance avec les flux FC / GPS / vitesse (mis en cache 5 min pour
// que /:key et /:key/data, appelés ensemble, ne fassent qu'une requête).
function fetchWithStreams(client, key) {
  const hit = streamCache.get(key);
  if (hit && Date.now() - hit.at < STREAM_TTL_MS) return hit.promise;
  const promise = client
    .get(`/v3/workouts/${encodeURIComponent(key)}`, { query: { extensions: STREAMS }, timeoutMs: 30000 })
    .then((body) => body?.payload ?? body);
  promise.catch(() => streamCache.delete(key));
  remember(streamCache, key, { at: Date.now(), promise });
  return promise;
}

function downsample(points, max) {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]);
}

function polylineFromLocations(locationPoints) {
  const pts = locationPoints
    .filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && (p.latitude || p.longitude))
    .map((p) => ({ lat: p.latitude, lng: p.longitude }));
  return pts.length >= 2 ? encodePolyline(downsample(pts, MAX_POLYLINE_POINTS)) : null;
}

async function polylineFor(client, w) {
  const key = w.workoutKey || w.key;
  if (!key || !hasGps(w)) return null;
  const modified = w.lastModified || w.startTime;
  const cached = polylineCache.get(key);
  if (cached && cached.modified === modified) return cached.polyline;
  const full = await fetchWithStreams(client, key);
  const polyline = polylineFromLocations(streamOf(full, "LocationStreamExtension"));
  remember(polylineCache, key, { modified, polyline });
  return polyline;
}

// Ajoute `polyline` aux séances GPS d'une liste, quelques requêtes à la fois.
async function attachPolylines(client, workouts, concurrency = 4) {
  const queue = workouts.filter(hasGps);
  async function worker() {
    while (queue.length) {
      const w = queue.shift();
      try {
        w.polyline = await polylineFor(client, w);
      } catch (err) {
        console.error(`Tracé de la séance ${w.workoutKey} indisponible:`, err.message);
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return workouts;
}

// Valeur du flux `points` la plus proche dans le temps (curseur qui avance :
// les deux séries sont triées par timestamp).
function nearestValue(points) {
  let i = 0;
  return (ts) => {
    if (!points.length) return null;
    while (i < points.length - 1 && Math.abs(points[i + 1].timestamp - ts) <= Math.abs(points[i].timestamp - ts)) i++;
    return Math.abs(points[i].timestamp - ts) <= 5000 ? points[i].value : null;
  };
}

function workoutSeries(full) {
  const start = full.startTime;
  const hr = streamOf(full, "HeartrateStreamExtension").filter((p) => Number.isFinite(p.value) && Number.isFinite(p.timestamp));
  const speed = streamOf(full, "SpeedStreamExtension").filter((p) => Number.isFinite(p.value) && Number.isFinite(p.timestamp));
  const locs = streamOf(full, "LocationStreamExtension").filter(
    (p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && Number.isFinite(p.timestamp)
  );
  const origin = Number.isFinite(start) ? start : Math.min(hr[0]?.timestamp ?? Infinity, locs[0]?.timestamp ?? Infinity);
  const sec = (ts) => Math.max(0, (ts - origin) / 1000);

  const speedAt = nearestValue(speed);
  const hrAt = nearestValue(hr);
  return {
    heartrates: hr.map((p) => ({ t: sec(p.timestamp), hr: p.value })),
    locations: locs.map((p) => ({
      t: sec(p.timestamp),
      la: p.latitude,
      ln: p.longitude,
      s: Number.isFinite(p.speed) ? p.speed : speedAt(p.timestamp),
      h: hrAt(p.timestamp),
      a: Number.isFinite(p.altitude) ? p.altitude : null,
    })),
  };
}

module.exports = { normalizeWorkout, fetchWithStreams, polylineFromLocations, streamOf, attachPolylines, workoutSeries, STREAMS };
