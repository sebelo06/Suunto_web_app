// src/routes/wellness.js
//
// Sommeil, récupération et activité 24/7 via l'API officielle Suunto.
// (Les phases de sommeil n'existent pas dans l'API officielle.)
const express = require("express");
const { requireSuuntoClient } = require("../middleware/auth");
const wellness = require("../suunto/wellness");

const router = express.Router();

const status = (err) => (err.status === 401 ? 401 : 502);

router.get("/sleep", requireSuuntoClient, async (req, res) => {
  try {
    res.json(await wellness.sleep(req.suunto));
  } catch (err) {
    console.error(err);
    res.status(status(err)).json({ error: "Erreur lors de la récupération du sommeil" });
  }
});

router.get("/recovery", requireSuuntoClient, async (req, res) => {
  try {
    res.json(await wellness.recovery(req.suunto));
  } catch (err) {
    console.error(err);
    res.status(status(err)).json({ error: "Erreur lors de la récupération de la récupération" });
  }
});

// Flux 24/7 volumineux (un échantillon toutes les 10 min) : on borne la
// fenêtre, 7 jours par défaut, ou `?since=<ms epoch>` pour la fixer (90 j max).
const DEFAULT_WINDOW_MS = 7 * 86400000;
const MAX_WINDOW_MS = 90 * 86400000;
function sinceParam(req) {
  const since = Number(req.query.since);
  const value = Number.isFinite(since) && since >= 0 ? since : Date.now() - DEFAULT_WINDOW_MS;
  return Math.max(value, Date.now() - MAX_WINDOW_MS);
}

router.get("/activity", requireSuuntoClient, async (req, res) => {
  try {
    res.json(await wellness.activity(req.suunto, { since: sinceParam(req) }));
  } catch (err) {
    console.error(err);
    res.status(status(err)).json({ error: "Erreur lors de la récupération de l'activité quotidienne" });
  }
});

module.exports = router;
