// src/config.js
//
// Centralise la lecture et la validation des variables d'environnement.
// En production, on préfère planter au démarrage plutôt que de tourner
// avec un secret de session par défaut connu de tout le monde.

const DEFAULT_SESSION_SECRET = "change-moi-en-prod";

const NODE_ENV = process.env.NODE_ENV || "development";
const isProduction = NODE_ENV === "production";

const SESSION_SECRET = process.env.SESSION_SECRET || DEFAULT_SESSION_SECRET;

if (isProduction && SESSION_SECRET === DEFAULT_SESSION_SECRET) {
  throw new Error(
    "SESSION_SECRET manquant ou laissé à sa valeur par défaut alors que NODE_ENV=production. " +
      "Définis une vraie valeur secrète (voir .env.example) avant de démarrer le serveur."
  );
}

const PORT = Number(process.env.PORT) || 3000;

// URL publique du serveur quand il est hébergé (Render la fournit d'office
// dans RENDER_EXTERNAL_URL). Sert de défaut à l'URI de retour OAuth et à
// l'origine autorisée du frontend.
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/+$/, "");

// Le serveur sert lui-même le frontend (déploiement web d'un seul tenant,
// ex. Render). Le desktop le fait déjà via electron/server.js.
const SERVE_FRONTEND = ["1", "true"].includes(String(process.env.SERVE_FRONTEND || "").toLowerCase());

// Derrière un reverse proxy HTTPS (Render, etc.) : nécessaire pour que
// req.protocol vaille "https" et que le cookie de session `secure` soit posé.
const TRUST_PROXY = Boolean(PUBLIC_URL) || ["1", "true"].includes(String(process.env.TRUST_PROXY || "").toLowerCase());

const DEFAULT_FRONTEND_ORIGINS = PUBLIC_URL ? [PUBLIC_URL] : ["http://localhost:5500", "http://localhost:8080"];
const FRONTEND_ORIGINS = process.env.FRONTEND_ORIGIN
  ? process.env.FRONTEND_ORIGIN.split(",").map((o) => o.trim())
  : DEFAULT_FRONTEND_ORIGINS;

const DEMO = ["1", "true"].includes(String(process.env.SUUNTO_DEMO || "").toLowerCase());

// API officielle Suunto (apizone.suunto.com > Profile). L'URI de retour doit
// correspondre EXACTEMENT à celle déclarée dans les réglages OAuth du portail.
const SUUNTO = {
  clientId: process.env.SUUNTO_CLIENT_ID || "",
  clientSecret: process.env.SUUNTO_CLIENT_SECRET || "",
  subscriptionKey: process.env.SUUNTO_SUBSCRIPTION_KEY || "",
  redirectUri:
    process.env.SUUNTO_REDIRECT_URI || `${PUBLIC_URL || `http://localhost:${PORT}`}/api/oauth/callback`,
  oauthBase: process.env.SUUNTO_OAUTH_BASE || "https://cloudapi-oauth.suunto.com",
  apiBase: process.env.SUUNTO_API_BASE || "https://cloudapi.suunto.com",
};
SUUNTO.configured = Boolean(SUUNTO.clientId && SUUNTO.clientSecret && SUUNTO.subscriptionKey);

if (!DEMO && !SUUNTO.configured) {
  console.warn(
    "[suunto] SUUNTO_CLIENT_ID / SUUNTO_CLIENT_SECRET / SUUNTO_SUBSCRIPTION_KEY manquants : " +
      "la connexion Suunto échouera (voir .env.example)."
  );
}

module.exports = {
  DEMO,
  SUUNTO,
  NODE_ENV,
  isProduction,
  PORT,
  PUBLIC_URL,
  SERVE_FRONTEND,
  TRUST_PROXY,
  FRONTEND_ORIGIN: FRONTEND_ORIGINS,
  SESSION_SECRET,
};
