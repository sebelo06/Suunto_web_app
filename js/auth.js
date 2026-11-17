// js/auth.js
import { api } from "./api.js";
import { API_BASE } from "./config.js";
import { t } from "./i18n.js";
import { loadWorkouts } from "./workouts.js";
import { loadVolume } from "./volume.js";
import { loadAcwr } from "./acwr.js";
import { loadHrDistribution } from "./hr-distribution.js";
import { loadWellness } from "./wellness.js";
import { loadEvolutionData } from "./evolution.js";
import { resetDashGreeting } from "./dash-greeting.js";
import { resetHistory } from "./history.js";

const loginView = document.getElementById("login-view");
const dashboardView = document.getElementById("dashboard-view");
const loginError = document.getElementById("login-error");
const loginSubmit = document.getElementById("login-submit");
const logoutBtn = document.getElementById("logout-btn");

export function showDashboard() {
  loginView.style.display = "none";
  dashboardView.style.display = "block";
  logoutBtn.style.display = "inline-block";
  resetDashGreeting();
  resetHistory();
  document.getElementById("tab-tracking")?.classList.add("enter");
  loadWorkouts();
  loadVolume();
  loadAcwr();
  loadHrDistribution();
  loadWellness();
  loadEvolutionData();
}

export function showLogin() {
  loginView.style.display = "block";
  dashboardView.style.display = "none";
  logoutBtn.style.display = "none";
}

// Codes renvoyés par /api/oauth/callback dans ?login_error=…
const LOGIN_ERRORS = {
  denied: "Connexion annulée : l'accès n'a pas été autorisé sur Suunto.",
  state: "La connexion Suunto a expiré ou a été interrompue. Réessaie.",
  oauth: "Connexion Suunto impossible pour le moment. Réessaie plus tard.",
  config: "Connexion Suunto non configurée sur le serveur (identifiants d'API manquants).",
};

function showLoginErrorFromUrl() {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("login_error");
  if (!code) return;
  loginError.textContent = t(LOGIN_ERRORS[code] || LOGIN_ERRORS.oauth);
  loginError.style.display = "block";
  // Nettoie l'URL pour qu'un rechargement n'affiche plus l'erreur.
  url.searchParams.delete("login_error");
  window.history.replaceState(null, "", url.pathname + url.search + url.hash);
}

export function initAuth() {
  showLoginErrorFromUrl();

  // Connexion OAuth : la page entière part chez Suunto puis revient ici ;
  // au retour, /api/session indique que la session est ouverte.
  loginSubmit.addEventListener("click", () => {
    loginError.style.display = "none";
    loginSubmit.disabled = true;
    loginSubmit.textContent = t("Connexion…");
    const back = window.location.origin + window.location.pathname;
    window.location.assign(`${API_BASE}/api/oauth/start?return=${encodeURIComponent(back)}`);
  });

  // Retour arrière depuis la page Suunto : le navigateur peut restaurer la
  // page depuis son cache avec le bouton encore désactivé.
  window.addEventListener("pageshow", () => {
    loginSubmit.disabled = false;
    loginSubmit.textContent = t("Se connecter avec Suunto");
  });

  logoutBtn.addEventListener("click", async () => {
    await api("/api/logout", { method: "POST" }).catch(() => {});
    showLogin();
  });
}
