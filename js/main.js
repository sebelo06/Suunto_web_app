// js/main.js
import { initI18n, t } from "./i18n.js";
import { initTheme } from "./theme.js";
import { initAuth, showLogin, showDashboard } from "./auth.js";
import { api } from "./api.js";
import { initEvolutionTab } from "./evolution.js";
import { initCollapsibles } from "./collapse.js";
import { initTabs } from "./tabs.js";
import "./workout-detail.js"; // câble aussi le tiroir de détail (Échap)
import "./workouts.js"; // câble le bouton "charger plus de séances"
import "./passages.js"; // câble le calque « Mes passages » d'Itinéraires

initI18n(); // avant les autres modules : traduit le HTML statique qu'ils vont lire
initTheme();
initAuth();
initEvolutionTab();
initCollapsibles();
initTabs();

// --- Sidebar réductible --------------------------------------------------

const sidebar = document.getElementById("sidebar");
const sidebarToggle = document.getElementById("sidebar-toggle");

function readSidebarCollapsed() {
  try { return localStorage.getItem("suunto-sidebar-collapsed") === "1"; } catch { return false; }
}
function writeSidebarCollapsed(collapsed) {
  try { localStorage.setItem("suunto-sidebar-collapsed", collapsed ? "1" : "0"); } catch { /* ignore */ }
}

if (readSidebarCollapsed()) {
  sidebar.classList.add("collapsed");
  sidebarToggle.setAttribute("aria-pressed", "true");
}

sidebarToggle.addEventListener("click", () => {
  const collapsed = sidebar.classList.toggle("collapsed");
  sidebarToggle.setAttribute("aria-pressed", String(collapsed));
  sidebarToggle.setAttribute("aria-label", t(collapsed ? "Développer le menu" : "Réduire le menu"));
  writeSidebarCollapsed(collapsed);
});

// Au chargement : on interroge le backend pour savoir si une session est
// déjà active. Le web bénéficie du fait qu'un refresh ne déconnecte plus ;
// le desktop, du fait que le credential persisté rouvre l'app connectée.
// En cas d'erreur (backend injoignable), on retombe sur l'écran de connexion.
api("/api/session")
  .then((s) => (s && s.authenticated ? showDashboard() : showLogin()))
  .catch(() => showLogin());
