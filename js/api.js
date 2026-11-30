// js/api.js
import { API_BASE } from "./config.js";
import { t } from "./i18n.js";

export async function api(path, options = {}) {
  const res = await fetch(API_BASE + path, {
    credentials: "include", // indispensable : envoie le cookie de session
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    // Le backend renvoie ses erreurs en français : on les passe par le dictionnaire.
    throw new Error(body.error ? t(body.error) : t("Erreur {status}", { status: res.status }));
  }
  return res.json();
}
