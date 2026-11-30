// src/suunto/client.js
//
// Client HTTP minimal pour l'API officielle Suunto (cloudapi.suunto.com).
// Chaque requête porte deux en-têtes : le JWT de l'utilisateur
// (Authorization) et la clé d'abonnement de l'app (Ocp-Apim-Subscription-Key).
//
// Le client renouvelle seul l'access token (valable 24 h) avec le refresh
// token : un peu avant l'expiration, ou après un 401. `onTokens` est appelé
// à chaque renouvellement pour que l'appelant persiste les nouveaux jetons.
const { SUUNTO } = require("../config");
const oauth = require("./oauth");

const REFRESH_MARGIN_MS = 5 * 60 * 1000;

class SuuntoApiClient {
  constructor(tokens, { onTokens } = {}) {
    this.tokens = { ...tokens };
    this.onTokens = onTokens || (() => {});
    this.refreshing = null;
  }

  get user() {
    return this.tokens.user;
  }

  async refreshTokens() {
    if (!this.tokens.refreshToken) {
      const err = new Error("Session Suunto expirée");
      err.status = 401;
      throw err;
    }
    // Mutualise le renouvellement si plusieurs requêtes partent en même temps.
    if (!this.refreshing) {
      this.refreshing = oauth
        .refresh(this.tokens.refreshToken)
        .then((tokens) => {
          this.tokens = { ...tokens, user: tokens.user || this.tokens.user };
          this.onTokens(this.tokens);
        })
        .finally(() => {
          this.refreshing = null;
        });
    }
    return this.refreshing;
  }

  // options : { method, query, body, headers, as: "json" | "buffer", timeoutMs }
  async request(path, options = {}) {
    if (this.tokens.expiresAt && this.tokens.expiresAt - Date.now() < REFRESH_MARGIN_MS) {
      await this.refreshTokens();
    }
    let res = await this.send(path, options);
    if (res.status === 401 && this.tokens.refreshToken) {
      await this.refreshTokens();
      res = await this.send(path, options);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const err = new Error(`Suunto API ${options.method || "GET"} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
      err.status = res.status;
      throw err;
    }
    if (options.as === "buffer") return Buffer.from(await res.arrayBuffer());
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  send(path, { method = "GET", query, body, headers = {}, timeoutMs = 20000 } = {}) {
    const url = new URL(path, SUUNTO.apiBase);
    for (const [k, v] of Object.entries(query || {})) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
    return fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${this.tokens.accessToken}`,
        "Ocp-Apim-Subscription-Key": SUUNTO.subscriptionKey,
        Accept: "application/json",
        ...headers,
      },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  get(path, options) {
    return this.request(path, { ...options, method: "GET" });
  }
}

module.exports = { SuuntoApiClient };
