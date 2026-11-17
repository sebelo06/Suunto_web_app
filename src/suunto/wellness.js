// src/suunto/wellness.js
//
// Données 24/7 de l'API officielle (/247samples/{sleep,recovery,activity}).
// L'API limite chaque requête à 28 jours et nomme ses champs en PascalCase ;
// on découpe les fenêtres longues et on convertit vers le format camelCase
// déjà consommé par le frontend (et produit par le mode démo).
const MAX_WINDOW_MS = 28 * 86400000;

async function fetchWindowed(client, kind, from, to = Date.now()) {
  const out = [];
  for (let end = to; end > from; end -= MAX_WINDOW_MS) {
    const start = Math.max(from, end - MAX_WINDOW_MS);
    const body = await client.get(`/247samples/${kind}`, { query: { from: start, to: end }, timeoutMs: 30000 });
    if (Array.isArray(body)) out.push(...body);
  }
  return out;
}

const num = (v) => (Number.isFinite(v) ? v : null);

function toSleepEntry({ timestamp, entryData: d = {} }) {
  return {
    timestamp,
    entryData: {
      sleepId: d.SleepId ?? null,
      isNap: Boolean(d.IsNap),
      duration: num(d.Duration),
      bedtimeStart: d.BedtimeStart || timestamp,
      bedtimeEnd: d.BedtimeEnd || null,
      // SleepQualityScore est sur 100 ; le frontend attend 0..1.
      quality: Number.isFinite(d.SleepQualityScore) ? d.SleepQualityScore / 100 : null,
      deepSleepDuration: num(d.DeepSleepDuration),
      remSleepDuration: num(d.REMSleepDuration),
      lightSleepDuration: num(d.LightSleepDuration),
      hrMin: num(d.HRMin),
      hrAvg: num(d.HRAvg),
      avgHrv: num(d.AvgHRV),
      maxSpo2: num(d.MaxSpo2),
      feeling: num(d.Feeling),
    },
  };
}

// L'API renvoie parfois plusieurs fois la même nuit (même SleepId) : on n'en
// garde qu'une.
function dedupeSleep(entries) {
  const seen = new Map();
  for (const e of entries) {
    const d = e.entryData;
    const id = d.sleepId ?? `${d.bedtimeStart}|${d.duration}`;
    seen.set(id, e);
  }
  return [...seen.values()].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
}

async function sleep(client, { days = 90 } = {}) {
  const raw = await fetchWindowed(client, "sleep", Date.now() - days * 86400000);
  return dedupeSleep(raw.map(toSleepEntry));
}

async function recovery(client, { days = 2 } = {}) {
  const raw = await fetchWindowed(client, "recovery", Date.now() - days * 86400000);
  return raw.map(({ timestamp, entryData: d = {} }) => ({
    timestamp,
    entryData: { balance: num(d.Balance), stressState: num(d.StressState) },
  }));
}

async function activity(client, { since }) {
  const raw = await fetchWindowed(client, "activity", since);
  return raw.map(({ timestamp, entryData: d = {} }) => ({
    timestamp,
    entryData: {
      // L'API officielle donne la FC en bpm ; l'ancien format (et le mode
      // démo) l'exprime en Hz : on garde ce dernier pour le frontend.
      hr: Number.isFinite(d.HR) ? d.HR / 60 : null,
      stepCount: num(d.StepCount),
      energyConsumption: num(d.EnergyConsumption), // joules
      spo2: num(d.SpO2),
      hrv: num(d.HRV),
    },
  }));
}

module.exports = { sleep, recovery, activity, fetchWindowed };
