// src/routes/workouts.js
//
// Séances via l'API officielle Suunto (/v3/workouts). Le chemin garde
// /:username/:key pour ne pas changer le frontend, mais seule la clé compte.
const express = require("express");
const { requireSuuntoClient } = require("../middleware/auth");
const { unwrap } = require("../utils/unwrap");
const { normalizeWorkout, fetchWithStreams, polylineFromLocations, streamOf, attachPolylines, workoutSeries } = require("../suunto/workouts");

const router = express.Router();

const status = (err) => (err.status === 401 ? 401 : err.status === 404 ? 404 : 502);

router.get("/", requireSuuntoClient, async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 20, 100);
    const offset = Number(req.query.offset) || 0;
    // Tri par date de début (et non de modification, le défaut de l'API).
    const body = await req.suunto.get("/v3/workouts", {
      query: { limit, offset, "filter-by-modification-time": false },
    });
    const workouts = (unwrap(body) || []).map((w) => normalizeWorkout(w, req.suunto.user));
    workouts.sort((a, b) => b.startTime - a.startTime);
    // ?routes=1 : ajoute le tracé encodé (carte de synthèse). Coûte une requête
    // par séance GPS la première fois, d'où l'option.
    if (req.query.routes === "1") await attachPolylines(req.suunto, workouts);
    res.json(workouts);
  } catch (err) {
    console.error(err);
    res.status(status(err)).json({ error: "Erreur lors de la récupération des séances" });
  }
});

router.get("/:username/:key", requireSuuntoClient, async (req, res) => {
  try {
    const full = await fetchWithStreams(req.suunto, req.params.key);
    const { extensions = [], ...rest } = full;
    // On renvoie le détail sans les flux bruts (volumineux), mais avec le tracé.
    const detail = normalizeWorkout(
      { ...rest, extensions: extensions.filter((e) => !/Stream/.test(e.type)) },
      req.suunto.user
    );
    detail.polyline = polylineFromLocations(streamOf(full, "LocationStreamExtension"));
    res.json(detail);
  } catch (err) {
    console.error(err);
    res.status(status(err)).json({ error: "Erreur lors de la récupération du détail de la séance" });
  }
});

// Séries temporelles fines d'une séance (FC seconde par seconde, tracé GPS).
router.get("/:username/:key/data", requireSuuntoClient, async (req, res) => {
  try {
    const full = await fetchWithStreams(req.suunto, req.params.key);
    res.json(workoutSeries(full));
  } catch (err) {
    console.error(err);
    res.status(status(err)).json({ error: "Erreur lors de la récupération des données de séance" });
  }
});

module.exports = router;
