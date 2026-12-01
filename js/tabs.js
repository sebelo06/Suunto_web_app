// js/tabs.js
//
// Navigation entre les espaces du tableau de bord. Sorti de main.js pour que
// des cartes (ex. « Journal récent » sur Aujourd'hui) puissent ouvrir un autre
// espace sans importer main.js — ce qui créerait un cycle d'imports.
//
// Le menu ne montre que 4 espaces (Aujourd'hui, Journal, Progression,
// Itinéraires). « Planifier » n'a pas d'entrée : il s'ouvre depuis le bouton
// « + Planifier une séance », et le menu garde alors Aujourd'hui en surbrillance.
import { state } from "./state.js";
import { renderEvolution } from "./evolution.js";
import { initRouteEditor } from "./route-editor.js";
import { initPlanner } from "./planner.js";
import { closeWorkoutDetail } from "./workout-detail.js";
import { setDashSection } from "./dash-greeting.js";

const tabButtons = document.querySelectorAll(".tab-btn");
const tabPanels = {
  evolution: document.getElementById("tab-evolution"),
  tracking: document.getElementById("tab-tracking"),
  sessions: document.getElementById("tab-sessions"),
  itinerary: document.getElementById("tab-itinerary"),
  planner: document.getElementById("tab-planner"),
};
// Espace dont l'entrée du menu reste allumée quand on est sur un écran sans entrée.
const NAV_PARENT = { planner: "tracking" };

let current = "tracking";

export function currentTab() {
  return current;
}

// Affiche l'espace `tab`.
export function showTab(tab) {
  const panel = tabPanels[tab];
  if (!panel || tab === current) return;
  // Quitter le Journal avec une séance ouverte : on la referme, sinon l'en-tête
  // garderait le titre/la date de cette séance sur les autres espaces.
  if (current === "sessions") closeWorkoutDetail();
  current = tab;
  setDashSection(tab);

  const navTab = NAV_PARENT[tab] || tab;
  tabButtons.forEach((b) => {
    const on = b.dataset.tab === navTab;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", String(on));
  });
  document.body.dataset.tab = tab; // ex. bouton « Planifier » visible sur Aujourd'hui seulement
  Object.entries(tabPanels).forEach(([name, p]) => {
    p.style.display = name === tab ? "block" : "none";
    p.classList.remove("enter");
  });
  window.scrollTo({ top: 0, behavior: "instant" }); // sinon on garde le défilement de l'espace précédent
  void panel.offsetWidth; // force le reflow pour rejouer l'animation
  panel.classList.add("enter");

  if (tab === "itinerary") {
    // La carte Leaflet doit être initialisée (et redimensionnée) seulement une
    // fois son conteneur visible, sinon elle se rend avec une taille nulle.
    initRouteEditor();
    requestAnimationFrame(() => state.editorMap && state.editorMap.invalidateSize());
  }
  if (tab === "planner") initPlanner();
  if (tab === "evolution") {
    // Le conteneur du graphique a une largeur nulle tant que l'espace est
    // caché ; on redessine une fois qu'il devient visible.
    requestAnimationFrame(() => renderEvolution());
  }
}

export function initTabs() {
  document.body.dataset.tab = current;
  tabButtons.forEach((btn) => btn.addEventListener("click", () => showTab(btn.dataset.tab)));
  document.getElementById("plan-cta")?.addEventListener("click", () => showTab("planner"));
}
