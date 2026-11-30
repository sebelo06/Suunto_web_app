// src/routes/guides.js
//
// Envoi d'un Guide SuuntoPlus vers le compte Suunto (il arrive ensuite sur la
// montre à la prochaine synchro de l'app mobile). API officielle :
// POST /v2/guides/files (création) et PUT /v2/guides/files/{id} (remplacement),
// avec un zip contenant guide.json et l'icône PNG 300×300 (icon.png).
const express = require("express");
const { requireSuuntoClient } = require("../middleware/auth");
const { unwrap } = require("../utils/unwrap");
const { buildZip } = require("../utils/zip");

const router = express.Router();

const MAX_ICON_BYTES = 200 * 1024;

function parseBody(body) {
  const { guide, icon, guideId } = body || {};
  if (!guide || typeof guide !== "object" || guide.type !== "sequence" || !Array.isArray(guide.steps)) {
    return { error: "Guide invalide." };
  }
  if (typeof icon !== "string" || !icon) return { error: "Icône manquante." };
  const iconBytes = Buffer.from(icon, "base64");
  if (!iconBytes.length || iconBytes.length > MAX_ICON_BYTES) return { error: "Icône invalide." };
  if (guideId !== undefined && typeof guideId !== "string") return { error: "Identifiant de guide invalide." };
  return { guide, iconBytes, guideId };
}

function guideZip(guide, iconBytes) {
  return buildZip([
    { name: "guide.json", data: Buffer.from(JSON.stringify(guide), "utf8") },
    { name: "icon.png", data: iconBytes },
  ]);
}

function upload(client, method, path, zip) {
  return client.request(path, {
    method,
    body: zip,
    headers: { "Content-Type": "application/zip" },
    timeoutMs: 30000,
  });
}

// Crée le guide, ou le remplace si `guideId` (renvoyé par un envoi précédent)
// est fourni et existe encore ; s'il a été supprimé côté Suunto (404), on le
// recrée.
router.post("/", requireSuuntoClient, async (req, res) => {
  const parsed = parseBody(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const { guide, iconBytes, guideId } = parsed;
  const zip = guideZip(guide, iconBytes);

  try {
    let result;
    let updated = false;
    if (guideId) {
      try {
        result = await upload(req.suunto, "PUT", `/v2/guides/files/${encodeURIComponent(guideId)}`, zip);
        updated = true;
      } catch (err) {
        if (err.status !== 404) throw err;
      }
    }
    if (!result) result = await upload(req.suunto, "POST", "/v2/guides/files", zip);
    const saved = unwrap(result);
    res.json({ id: saved.id, name: saved.name, updated });
  } catch (err) {
    console.error(err);
    if (err.status === 409) {
      return res.status(409).json({ error: "Ce guide existe déjà sur le compte Suunto (même identifiant externe)." });
    }
    res.status(502).json({ error: "Erreur lors de l'envoi du guide vers Suunto" });
  }
});

module.exports = router;
