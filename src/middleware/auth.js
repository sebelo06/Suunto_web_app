// src/middleware/auth.js
const clientStore = require("../stores/clientStore");
const sessionPersistence = require("../stores/sessionPersistence");
const { SuuntoApiClient } = require("../suunto/client");

// Client Suunto de la session, ou recréé depuis les jetons persistés (mode
// desktop, ou dev web avec SUUNTO_DEV_TOKEN_FILE) : après un redémarrage du
// serveur, l'app reste connectée sans repasser par la page Suunto. Sur le web
// en production, aucun adaptateur n'est branché : load() renvoie null.
function restoreClient(req) {
  let client = clientStore.get(req.session.id);
  if (client) return client;
  const tokens = sessionPersistence.load();
  if (!tokens || !tokens.accessToken) return null;
  client = new SuuntoApiClient(tokens, { onTokens: (t) => sessionPersistence.save(t) });
  clientStore.set(req.session.id, client);
  req.session.authenticated = true;
  return client;
}

function requireSuuntoClient(req, res, next) {
  const client = restoreClient(req);
  if (!client) {
    return res.status(401).json({ error: "Non authentifié. Appelle /api/login d'abord." });
  }
  req.suunto = client;
  next();
}

// Pour les routes qui n'ont pas besoin du client Suunto (ex: snap-to-road)
// mais qu'on veut quand même réserver aux utilisateurs connectés, pour ne
// pas laisser n'importe qui consommer le service d'alignement via notre backend.
function requireSession(req, res, next) {
  if (!req.session.authenticated && !restoreClient(req)) {
    return res.status(401).json({ error: "Non authentifié. Appelle /api/login d'abord." });
  }
  next();
}

module.exports = { requireSuuntoClient, requireSession, restoreClient };
