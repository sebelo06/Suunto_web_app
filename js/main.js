// js/main.js
import { state } from "./state.js";
import { initI18n, t } from "./i18n.js";
import { initTheme } from "./theme.js";
import { initAuth, showLogin, showDashboard } from "./auth.js";
import { api } from "./api.js";
import { initEvolutionTab, renderEvolution } from "./evolution.js";
import { initRouteEditor } from "./route-editor.js";
import { initOverviewMap } from "./overview-map.js";
import { initPlanner } from "./planner.js";
import { initCollapsibles } from "./collapse.js";
import { closeWorkoutDetail } from "./workout-detail.js"; // câble aussi le tiroir de détail (Échap)
import "./workouts.js"; // câble le bouton "charger plus de séances"

initI18n(); // avant les autres modules : traduit le HTML statique qu'ils vont lire
initTheme();
initAuth();
initEvolutionTab();
initCollapsibles();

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

// --- Onglets -----------------------------------------------------------

const tabButtons = document.querySelectorAll(".tab-btn");
const tabPanels = {
  evolution: document.getElementById("tab-evolution"),
  tracking: document.getElementById("tab-tracking"),
  sessions: document.getElementById("tab-sessions"),
  itinerary: document.getElementById("tab-itinerary"),
  planner: document.getElementById("tab-planner"),
  overview: document.getElementById("tab-overview"),
};

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const tab = btn.dataset.tab;
    if (btn.classList.contains("active")) return;
    // Quitter « Dernières séances » avec une séance ouverte : on la referme, sinon
    // l'en-tête garderait le titre/la date de cette séance sur les autres onglets.
    if (tabPanels.sessions.style.display !== "none") closeWorkoutDetail();
    tabButtons.forEach((b) => {
      const on = b === btn;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });
    Object.entries(tabPanels).forEach(([name, panel]) => {
      panel.style.display = name === tab ? "block" : "none";
      panel.classList.remove("enter");
    });
    window.scrollTo({ top: 0, behavior: "instant" }); // sinon on garde le défilement de l'onglet précédent
    const activePanel = tabPanels[tab];
    void activePanel.offsetWidth; // force le reflow pour rejouer l'animation
    activePanel.classList.add("enter");
    if (tab === "itinerary") {
      // La carte Leaflet doit être initialisée (et redimensionnée)
      // seulement une fois son conteneur visible, sinon elle se
      // rend avec une taille nulle.
      initRouteEditor();
      requestAnimationFrame(() => state.editorMap && state.editorMap.invalidateSize());
    }
    if (tab === "planner") initPlanner();
    if (tab === "overview") {
      initOverviewMap();
      requestAnimationFrame(() => state.overviewMap && state.overviewMap.invalidateSize());
    }
    if (tab === "evolution") {
      // Le conteneur du graphique a une largeur nulle tant que l'onglet
      // est caché ; on redessine une fois qu'il devient visible.
      requestAnimationFrame(() => renderEvolution());
    }
  });
});

// Au chargement : on interroge le backend pour savoir si une session est
// déjà active. Le web bénéficie du fait qu'un refresh ne déconnecte plus ;
// le desktop, du fait que le credential persisté rouvre l'app connectée.
// En cas d'erreur (backend injoignable), on retombe sur l'écran de connexion.
api("/api/session")
  .then((s) => (s && s.authenticated ? showDashboard() : showLogin()))
  .catch(() => showLogin());
