// src/suunto/oauth.js
//
// Flux OAuth 2 « authorization code » de l'API officielle Suunto :
//   1. on redirige l'utilisateur vers /oauth/authorize (page Suunto) ;
//   2. Suunto le renvoie sur notre redirect URI avec ?code=… ;
//   3. on échange ce code contre un access token JWT (24 h) + un refresh token.
// L'endpoint /oauth/token est protégé par Basic auth client_id:client_secret.
const { SUUNTO } = require("../config");

function authorizeUrl(state) {
  const url = new URL("/oauth/authorize", SUUNTO.oauthBase);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", SUUNTO.clientId);
  url.searchParams.set("redirect_uri", SUUNTO.redirectUri);
  url.searchParams.set("state", state);
  return url.toString();
}

// Le claim `user` du JWT contient le nom d'utilisateur Suunto. On lit le
// payload sans vérifier la signature : le jeton vient directement de Suunto
// via HTTPS et ne sert ici qu'à afficher / indexer, pas à autoriser.
function decodeJwt(token) {
  try {
    const payload = token.split(".")[1];
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return {};
  }
}

function toTokens(body) {
  if (!body || !body.access_token) {
    const err = new Error("Réponse OAuth Suunto sans access_token");
    err.status = 502;
    throw err;
  }
  const claims = decodeJwt(body.access_token);
  const expiresAt = body.expires_in
    ? Date.now() + Number(body.expires_in) * 1000
    : claims.exp
      ? claims.exp * 1000
      : Date.now() + 3600 * 1000;
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token || null,
    expiresAt,
    user: claims.user || null,
  };
}

async function tokenRequest(params) {
  const basic = Buffer.from(`${SUUNTO.clientId}:${SUUNTO.clientSecret}`).toString("base64");
  const res = await fetch(new URL("/oauth/token", SUUNTO.oauthBase), {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams(params).toString(),
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    /* corps non JSON : géré ci-dessous */
  }
  if (!res.ok) {
    const err = new Error(`OAuth Suunto ${res.status}: ${(body && (body.error_description || body.error)) || text.slice(0, 200)}`);
    err.status = res.status;
    err.oauthError = body && body.error;
    throw err;
  }
  return toTokens(body);
}

function exchangeCode(code) {
  return tokenRequest({ grant_type: "authorization_code", code, redirect_uri: SUUNTO.redirectUri });
}

async function refresh(refreshToken) {
  const tokens = await tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });
  // Certains serveurs ne renvoient pas de nouveau refresh token : on garde l'ancien.
  if (!tokens.refreshToken) tokens.refreshToken = refreshToken;
  return tokens;
}

module.exports = { authorizeUrl, exchangeCode, refresh, decodeJwt };
