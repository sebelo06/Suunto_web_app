// js/progression.js
//
// Cartes propres à l'espace Progression (maquette) :
//   - « Combien je m'entraîne ? » : 4 tuiles sur 28 jours glissants, chacune
//     comparée aux 28 jours précédents ;
//   - « Est-ce que je progresse ? » : efficience aérobie et VO2max effectif,
//     valeur actuelle + évolution sur 10 semaines + verdict.
// Le graphique, le tableau par période, la régularité, les zones FC, la charge
// et la prédiction de course restent rendus par leurs modules d'origine.
import { rollingVolume } from "./week-summary.js";
import { weeklySeries } from "./evolution.js";
import { formatDuration } from "./format.js";
import { t, fmt } from "./i18n.js";

const TREND_WEEKS = 10;

// --- Combien je m'entraîne ? ----------------------------------------------

function deltaHtml(cur, prev) {
  if (prev == null) return `<span class="td-note">${t("Pas assez d'historique pour comparer")}</span>`;
  if (!prev) return cur ? `<span class="td-delta up">${t("nouveau")}</span>` : `<span class="td-note">=</span>`;
  const pct = Math.round(((cur - prev) / prev) * 100);
  const cls = pct > 0 ? "up" : pct < 0 ? "down" : "";
  const txt = pct === 0 ? t("= stable") : `${pct > 0 ? "+" : "−"}${Math.abs(pct)} %`;
  return `<span class="td-delta ${cls}">${txt}</span> <span class="td-note">${t("vs 28 j précédents")}</span>`;
}

export function renderVolumeTiles(workouts, { historyComplete = false } = {}) {
  const el = document.getElementById("pg-volume");
  if (!el) return;
  const { current: c, previous: p } = rollingVolume(workouts, { days: 28, historyComplete });
  const tiles = [
    { label: t("Durée"), value: formatDuration(c.time), unit: "", cur: c.time, prev: p?.time },
    { label: t("Distance"), value: fmt(c.distance / 1000, c.distance >= 100000 ? 0 : 1), unit: "km", cur: c.distance, prev: p?.distance },
    { label: t("Dénivelé"), value: fmt(Math.round(c.ascent)), unit: "m D+", cur: c.ascent, prev: p?.ascent },
    { label: t("Séances"), value: String(c.count), unit: "", cur: c.count, prev: p?.count },
  ];
  el.innerHTML = tiles
    .map((tile) => `
      <div class="pg-tile">
        <span class="pg-tile-label">${tile.label} · ${t("28 jours")}</span>
        <span class="pg-tile-value">${tile.value}${tile.unit ? ` <span class="unit">${tile.unit}</span>` : ""}</span>
        <span class="pg-tile-delta">${deltaHtml(tile.cur, p ? tile.prev : null)}</span>
      </div>`)
    .join("");
}

// --- Est-ce que je progresse ? ----------------------------------------------

function sparkline(values, color) {
  const pts = values.map((v, i) => (v == null ? null : [i, v])).filter(Boolean);
  if (pts.length < 2) return "";
  const vs = pts.map((p) => p[1]);
  const lo = Math.min(...vs), hi = Math.max(...vs);
  const span = hi - lo || 1;
  const W = 300, H = 70, PAD = 6;
  const x = (i) => PAD + (i / (values.length - 1)) * (W - 2 * PAD);
  const y = (v) => H - PAD - ((v - lo) / span) * (H - 2 * PAD);
  const d = pts.map(([i, v]) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return `<svg class="pg-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
}

// Verdict : moyenne des 3 dernières semaines renseignées vs des 3 premières.
function verdict(values, higherIsBetter = true) {
  const known = values.filter((v) => v != null);
  if (known.length < 4) return null;
  const k = Math.min(3, Math.floor(known.length / 2));
  const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const first = avg(known.slice(0, k));
  const last = avg(known.slice(-k));
  if (!first) return null;
  const pct = ((last - first) / first) * 100;
  if (Math.abs(pct) < 2) return { text: t("stable"), cls: "" };
  const better = higherIsBetter ? pct > 0 : pct < 0;
  return { text: `${pct > 0 ? "+" : "−"}${Math.abs(Math.round(pct))} %`, cls: better ? "up" : "down" };
}

function renderTrendCard(id, { label, key, unit, digits, color, good, bad, empty }) {
  const card = document.getElementById(id);
  if (!card) return;
  const series = weeklySeries(key, TREND_WEEKS);
  if (!series) return; // historique pas encore chargé : on garde le squelette
  const values = series.map((p) => p.value);
  const lastKnown = [...values].reverse().find((v) => v != null);
  const v = verdict(values);
  if (lastKnown == null) {
    card.innerHTML = `<div class="td-head"><h3 class="td-label">${label}</h3></div><p class="td-note">${empty}</p>`;
    return;
  }
  const note = v == null ? t("Pas encore assez de semaines pour dégager une tendance.") : v.cls === "up" ? good : v.cls === "down" ? bad : t("Pas de changement net sur {n} semaines.", { n: TREND_WEEKS });
  card.innerHTML = `
    <div class="td-head">
      <h3 class="td-label">${label}</h3>
      ${v ? `<span class="pg-verdict ${v.cls}">${v.text}</span>` : ""}
    </div>
    <span class="pg-trend-value">${fmt(lastKnown, digits)} <span class="unit">${unit}</span></span>
    ${sparkline(values, color)}
    <p class="td-note">${note}</p>`;
}

function renderTrends() {
  renderTrendCard("pg-trend-ef", {
    label: t("Efficience aérobie"),
    key: "aerobicEff",
    unit: "m/min/bpm",
    digits: 2,
    color: "var(--accent-sky)",
    good: t("Tu cours plus vite à fréquence cardiaque égale."),
    bad: t("À fréquence cardiaque égale, ton allure baisse un peu."),
    empty: t("Il faut des sorties en endurance (zone 2) avec FC pour la calculer."),
  });
  renderTrendCard("pg-trend-vo2", {
    label: t("VO2max effectif"),
    key: "vo2max",
    unit: "ml/kg/min",
    digits: 1,
    color: "var(--signal)",
    good: t("Estimé à partir de tes séances de course : en hausse."),
    bad: t("Estimé à partir de tes séances de course : en légère baisse."),
    empty: t("Il faut des courses à pied avec FC pour l'estimer."),
  });
}

document.addEventListener("evolution:rendered", renderTrends);
