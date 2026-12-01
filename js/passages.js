// js/passages.js
//
// Calque « Mes passages » de l'espace Itinéraires : superpose les tracés des
// dernières séances, en transparence, sous l'éditeur de parcours. Là où les
// lignes se chevauchent, la trace devient plus lumineuse, à la manière d'une
// carte de chaleur — on dessine un nouveau parcours en voyant où l'on court
// d'habitude. Remplace l'ancien onglet « Carte globale ».
import { state } from "./state.js";
import { api } from "./api.js";
import { decodePolyline } from "./map.js";
import { t } from "./i18n.js";

const toggle = document.getElementById("passages-toggle");
const label = document.getElementById("passages-label");
const status = document.getElementById("passages-status");
const legend = document.querySelector(".it-legend-passages");

const LIMIT = 50;
const COLOR = "#5AA9FF";

let layer = null; // L.LayerGroup une fois chargé
let loading = false;

async function show() {
  if (!state.editorMap) return;
  if (layer) {
    layer.addTo(state.editorMap);
    if (legend) legend.hidden = false;
    return;
  }
  loading = true;
  toggle.disabled = true;
  status.textContent = t("Chargement des séances…");
  try {
    const workouts = await api(`/api/workouts?limit=${LIMIT}&routes=1`);
    const withRoute = (workouts || []).filter((w) => w.polyline);
    layer = L.layerGroup();
    const bounds = [];
    withRoute.forEach((w) => {
      const points = decodePolyline(w.polyline);
      if (points.length < 2) return;
      // Deux traits superposés : un halo large très transparent + un trait fin.
      L.polyline(points, { color: COLOR, weight: 7, opacity: 0.12, lineCap: "round", interactive: false }).addTo(layer);
      L.polyline(points, { color: COLOR, weight: 2, opacity: 0.35, lineCap: "round", interactive: false }).addTo(layer);
      bounds.push(...points);
    });
    layer.addTo(state.editorMap);
    // Le calque passe sous le parcours en cours d'édition.
    layer.eachLayer((l) => l.bringToBack());
    if (legend) legend.hidden = false;
    label.textContent = t("Afficher mes passages ({n} sorties)", { n: withRoute.length });
    status.textContent = withRoute.length ? "" : t("Aucune séance avec tracé GPS parmi les {n} dernières.", { n: LIMIT });
    // On recadre seulement si l'usager n'a pas encore commencé de parcours.
    const routeStarted = !document.getElementById("editor-download").disabled;
    if (bounds.length && !routeStarted) {
      state.editorMap.fitBounds(L.latLngBounds(bounds), { padding: [24, 24] });
    }
  } catch (err) {
    status.textContent = err.message;
    toggle.checked = false;
  } finally {
    loading = false;
    toggle.disabled = false;
  }
}

function hide() {
  if (layer && state.editorMap) state.editorMap.removeLayer(layer);
  if (legend) legend.hidden = true;
}

if (toggle) {
  toggle.addEventListener("change", () => {
    if (loading) return;
    if (toggle.checked) show();
    else hide();
  });
}
