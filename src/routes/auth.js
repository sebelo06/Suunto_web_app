// src/routes/auth.js
//
// Connexion via l'OAuth officiel Suunto :
//   GET  /api/oauth/start     -> redirige vers la page d'autorisation Suunto
//   GET  /api/oauth/callback  -> échange le code, ouvre la session, revient au frontend
//   GET  /api/session         -> le frontend demande s'il est connecté
//   POST /api/logout          -> ferme la session locale
const crypto = require("crypto");
const express = require("express");
const rateLimit = require("express-rate-limit");
const config = require("../config");
const oauth = require("../suunto/oauth");
const { SuuntoApiClient } = require("../suunto/client");
const clientStore = require("../stores/clientStore");
const sessionPersistence = require("../stores/sessionPersistence");
const { restoreClient } = require("../middleware/auth");

const router = express.Router();

const oauthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Trop de tentatives de connexion. Réessaie plus tard." },
});

// Crée le client API et persiste chaque nouveau jeu de jetons (no-op sur le
// web ; chiffré via Keychain en mode desktop).
function createClient(tokens) {
  sessionPersistence.save(tokens);
  return new SuuntoApiClient(tokens, { onTokens: (t) => sessionPersistence.save(t) });
}

// N'accepte comme destination de retour que le frontend autorisé (CORS) ou
// ce serveur lui-même (mode desktop, même origine) : pas d'open redirect.
function safeReturnTo(req, candidate) {
  const self = `${req.protocol}://${req.get("host")}`;
  const allowed = new Set([...config.FRONTEND_ORIGIN, self]);
  try {
    const url = new URL(candidate);
    if (allowed.has(url.origin)) return url.origin + url.pathname;
  } catch {
    /* valeur absente ou invalide */
  }
  return config.FRONTEND_ORIGIN[0] || `${self}/`;
}

function backTo(returnTo, error) {
  const url = new URL(returnTo);
  if (error) url.searchParams.set("login_error", error);
  return url.toString();
}

router.get("/oauth/start", oauthLimiter, (req, res) => {
  const returnTo = safeReturnTo(req, req.query.return);
  if (!config.SUUNTO.configured) {
    return res.redirect(backTo(returnTo, "config"));
  }
  const state = crypto.randomBytes(16).toString("hex");
  req.session.oauthState = state;
  req.session.returnTo = returnTo;
  req.session.save(() => res.redirect(oauth.authorizeUrl(state)));
});

router.get("/oauth/callback", oauthLimiter, async (req, res) => {
  const { code, state, error } = req.query;
  const expected = req.session.oauthState;
  const returnTo = req.session.returnTo || safeReturnTo(req);
  delete req.session.oauthState;

  if (error) {
    // Ex. l'utilisateur a refusé l'accès sur la page Suunto.
    return res.redirect(backTo(returnTo, error === "access_denied" ? "denied" : "oauth"));
  }
  if (!code || !state || !expected || state !== expected) {
    console.error("OAuth Suunto : state absent ou invalide");
    return res.redirect(backTo(returnTo, "state"));
  }

  try {
    const tokens = await oauth.exchangeCode(String(code));
    // Nouvel identifiant de session après connexion (anti fixation de session).
    req.session.regenerate((err) => {
      if (err) {
        console.error(err);
        return res.redirect(backTo(returnTo, "oauth"));
      }
      clientStore.set(req.session.id, createClient(tokens));
      req.session.authenticated = true;
      req.session.save(() => res.redirect(backTo(returnTo)));
    });
  } catch (err) {
    console.error("Échange du code OAuth Suunto échoué:", err.message);
    res.redirect(backTo(returnTo, "oauth"));
  }
});

router.post("/logout", (req, res) => {
  clientStore.delete(req.session.id);
  sessionPersistence.clear();
  req.session.destroy(() => res.json({ ok: true }));
});

// Indique au frontend, au chargement, s'il est déjà authentifié (le client
// est au besoin recréé depuis les jetons persistés, voir middleware/auth).
router.get("/session", (req, res) => {
  const client = restoreClient(req);
  res.json({ authenticated: Boolean(client), user: client ? client.user : null });
});

module.exports = router;
