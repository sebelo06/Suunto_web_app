// js/today.js
//
// Cartes propres à l'écran Aujourd'hui, calquées sur la maquette : « Cette
// semaine », « Charge aiguë / chronique » (version compacte), « Dernière
// séance » (avec son tracé), « Sommeil · 7 nuits » et « Journal récent ».
// La forme du jour vit dans readiness.js ; le calcul de la semaine dans
// week-summary.js (module pur). Alimenté par workouts.js (séances) et
// wellness.js (nuits).
import { api } from "./api.js";
import { escapeHtml } from "./dom.js";
import { icon, ACTIVITY_ICONS, ACTIVITY_NAMES } from "./icons.js";
import { formatDuration, formatPace } from "./format.js";
import { summarizeWeek } from "./week-summary.js";
import { buildDailyLoad, computeAcwr, acwrTrend, zoneTimesFor, resolveMaxHr } from "./training-load.js";
import { acwrInfo } from "./acwr.js";
import { HR_ZONE_COLORS } from "./hr-distribution.js";
import { decodePolyline } from "./map.js";
import { wireInfoPops } from "./info-pop.js";
import { openWorkoutDetail } from "./workout-detail.js";
import { showTab } from "./tabs.js";
import { t, fmt, getLocale } from "./i18n.js";

const RECENT_COUNT = 5;
const ACWR_WEEKS = 12; // 12 points hebdomadaires, comme sur la maquette
const SLEEP_GOAL_H = 7; // repère usuel adulte ; pas encore réglable par l'usager

const weekCard = document.getElementById("week-card");
const acwrCard = document.getElementById("today-acwr");
const lastCard = document.getElementById("last-workout-card");
const sleepCard = document.getElementById("today-sleep");
const journalList = document.getElementById("recent-journal");
const journalAll = document.getElementById("recent-journal-all");

if (journalAll) journalAll.addEventListener("click", () => showTab("sessions"));

// Ouvre une séance dans l'onglet « Dernières séances » (vue détail).
function openFromToday(w) {
  showTab("sessions");
  openWorkoutDetail(w.username, w.workoutKey || w.key);
}

const km = (meters) => fmt(meters / 1000, meters >= 100000 ? 0 : 1);
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const longDate = (d) => capitalize(new Date(d).toLocaleDateString(getLocale(), { weekday: "long", day: "numeric", month: "long" }));
const shortDate = (d) => capitalize(new Date(d).toLocaleDateString(getLocale(), { weekday: "short", day: "numeric", month: "short" }));
const activityName = (w) => ACTIVITY_NAMES[w.activityId] || t("Séance");

// --- Cette semaine ---------------------------------------------------------

function dayCellHtml(d) {
  const name = d.date.toLocaleDateString(getLocale(), { weekday: "short" }).replace(".", "");
  let value = "—";
  // Aujourd'hui n'est pas fini : pas de « Repos » tant que la journée court.
  let detail = d.isFuture || d.isToday ? "" : t("Repos");
  if (d.count) {
    value = d.distance >= 500 ? km(d.distance) : formatDuration(d.time);
    detail = d.count > 1 ? t("{n} séances", { n: d.count }) : (ACTIVITY_NAMES[d.mainActivityId] || t("Séance"));
  }
  const label = d.count
    ? `${longDate(d.date)} : ${d.distance >= 500 ? `${km(d.distance)} km` : formatDuration(d.time)}, ${detail}`
    : `${longDate(d.date)} : ${d.isFuture ? t("à venir") : t("aucune séance")}`;
  const cls = ["week-day", d.isToday && "is-today", d.count && "is-done", d.isFuture && "is-future"].filter(Boolean).join(" ");
  return `
    <li class="${cls}" aria-label="${label}">
      <span class="week-day-name" aria-hidden="true">${name}</span>
      <span class="week-day-value" aria-hidden="true">${value}</span>
      <span class="week-day-detail" aria-hidden="true">${detail || "&nbsp;"}</span>
    </li>`;
}

function renderWeekCard(workouts, { historyComplete }) {
  if (!weekCard) return;
  const { days, total, average, ratio } = summarizeWeek(workouts, { historyComplete });

  const totals = total.count
    ? `<strong>${formatDuration(total.time)}</strong>${total.distance >= 500 ? ` · ${km(total.distance)} km` : ""} · ${t(total.count > 1 ? "{n} séances" : "{n} séance", { n: total.count })}`
    : t("Pas encore de séance");

  let progress = "";
  let note = "";
  if (average && average.time > 0) {
    const avgTxt = formatDuration(average.time);
    if (total.count) {
      const pct = Math.round((ratio ?? 0) * 100);
      progress = `<div class="week-progress" role="progressbar" aria-label="${t("Volume de la semaine par rapport à ta moyenne")}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, pct)}"><div class="week-progress-fill" style="width:${Math.min(100, pct)}%"></div></div>`;
      note = total.time >= average.time
        ? t("Moyenne habituelle dépassée ({avg} par semaine).", { avg: avgTxt })
        : t("{pct} % de ta semaine habituelle ({avg}).", { pct, avg: avgTxt });
    } else {
      note = t("Ta semaine habituelle : {avg}.", { avg: avgTxt });
    }
  } else if (!historyComplete) {
    note = "";
  } else {
    note = t("La comparaison à ta moyenne apparaîtra avec un peu plus d'historique.");
  }

  weekCard.innerHTML = `
    <div class="td-head">
      <h2 class="td-label">${t("Cette semaine")}</h2>
      <span class="week-total">${totals}</span>
    </div>
    ${progress}
    <ol class="week-strip">${days.map(dayCellHtml).join("")}</ol>
    ${note ? `<p class="td-note">${note}</p>` : ""}
  `;
}

// --- Charge aiguë / chronique ---------------------------------------------

function renderAcwr(workouts) {
  if (!acwrCard) return;
  const { series } = buildDailyLoad(workouts);
  const now = computeAcwr(series);
  // Un point par semaine (en remontant depuis aujourd'hui) : la série
  // quotidienne est trop heurtée pour une lecture d'un coup d'œil.
  const daily = acwrTrend(series);
  const trend = [];
  for (let i = daily.length - 1; i >= 0 && trend.length < ACWR_WEEKS; i -= 7) trend.unshift(daily[i]);

  const head = (value) => `
    <div class="td-head">
      <div class="td-title"><h2 class="td-label">${t("Charge aiguë / chronique")}</h2>${acwrInfo()}</div>
      ${value}
    </div>`;

  if (now.ratio == null || trend.length < 2) {
    acwrCard.innerHTML = `${head("")}<p class="td-note">${t("Pas encore assez d'historique pour évaluer la charge.")}</p>`;
    wireInfoPops(acwrCard);
    return;
  }

  // Échelle verticale : la zone optimale reste toujours visible.
  const W = 400, H = 150, PAD = 6;
  const values = trend.map((p) => p.ratio);
  const lo = Math.min(0.5, ...values) - 0.05;
  const hi = Math.max(1.6, ...values) + 0.05;
  const y = (v) => PAD + (1 - (v - lo) / (hi - lo)) * (H - 2 * PAD);
  const x = (i) => PAD + (i / (trend.length - 1)) * (W - 2 * PAD);
  const pts = trend.map((p, i) => `${x(i).toFixed(1)},${y(p.ratio).toFixed(1)}`).join(" ");

  let peakIdx = 0;
  values.forEach((v, i) => { if (v > values[peakIdx]) peakIdx = i; });
  const peak = values[peakIdx];
  const last = trend.length - 1;

  const statusClass = { optimal: "up", watch: "down", high: "down" }[now.status.key] || "";
  const notes = [t("Zone optimale 0,8 – 1,3.")];
  if (peak > 1.3 && peakIdx !== last) {
    const peakDate = new Date(`${trend[peakIdx].date}T00:00:00`).toLocaleDateString(getLocale(), { day: "numeric", month: "long" });
    notes.push(t("Pic à {v} le {date}.", { v: fmt(peak, 2), date: peakDate }));
  }
  if (!now.reliable) notes.push(t("Indicatif : moins de 28 jours d'historique."));

  acwrCard.innerHTML = `
    ${head(`<span class="td-big">${fmt(now.ratio, 2)}</span>`)}
    <svg class="td-acwr-chart" viewBox="0 0 ${W} ${H}" role="img"
      aria-label="${t("Ratio de charge sur {n} semaines, actuellement {v} ({status})", { n: trend.length, v: fmt(now.ratio, 2), status: now.status.label })}">
      <rect class="td-acwr-band" x="0" y="${y(1.3).toFixed(1)}" width="${W}" height="${(y(0.8) - y(1.3)).toFixed(1)}"></rect>
      <line class="td-acwr-band-edge" x1="0" x2="${W}" y1="${y(1.3).toFixed(1)}" y2="${y(1.3).toFixed(1)}" vector-effect="non-scaling-stroke"></line>
      <line class="td-acwr-band-edge" x1="0" x2="${W}" y1="${y(0.8).toFixed(1)}" y2="${y(0.8).toFixed(1)}" vector-effect="non-scaling-stroke"></line>
      <polyline class="td-acwr-line" points="${pts}"></polyline>
      ${peak > 1.3 && peakIdx !== last ? `<circle class="td-acwr-peak" cx="${x(peakIdx).toFixed(1)}" cy="${y(peak).toFixed(1)}" r="4"></circle>` : ""}
      <circle class="td-acwr-dot" cx="${x(last).toFixed(1)}" cy="${y(values[last]).toFixed(1)}" r="5"></circle>
    </svg>
    <p class="td-note"><span class="td-delta ${statusClass}">${now.status.label}.</span> ${notes.join(" ")}</p>
  `;
  wireInfoPops(acwrCard);
}

// --- Dernière séance -------------------------------------------------------

const routeCache = new Map(); // clé de séance → points [lat, lng] (ou [] sans GPS)

// Tracé stylisé (sans fond de carte) : projection équirectangulaire locale,
// mise à l'échelle dans le cadre en gardant les proportions.
function routeSvg(points) {
  const W = 400, H = 150, PAD = 18;
  const contours = `
    <path class="contour" d="M-10 40 Q80 20 160 50 T420 30"/>
    <path class="contour" d="M-10 80 Q90 60 180 90 T420 70"/>
    <path class="contour" d="M-10 120 Q100 100 190 128 T420 110"/>`;
  if (!points || points.length < 2) {
    return `<svg class="td-route" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${contours}</svg>`;
  }
  const lat0 = points.reduce((s, p) => s + p[0], 0) / points.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xy = points.map(([lat, lng]) => [lng * k, -lat]);
  const xs = xy.map((p) => p[0]);
  const ys = xy.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((W - 2 * PAD) / (maxX - minX || 1e-9), (H - 2 * PAD) / (maxY - minY || 1e-9));
  const offX = (W - (maxX - minX) * scale) / 2;
  const offY = (H - (maxY - minY) * scale) / 2;
  const step = Math.max(1, Math.floor(xy.length / 400)); // allège les longs tracés
  const proj = xy.filter((_, i) => i % step === 0 || i === xy.length - 1)
    .map(([px, py]) => [offX + (px - minX) * scale, offY + (py - minY) * scale]);
  const d = proj.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  return `
    <svg class="td-route" viewBox="0 0 ${W} ${H}" aria-hidden="true">
      ${contours}
      <path class="trace" d="${d}"/>
      <circle class="start" cx="${proj[0][0].toFixed(1)}" cy="${proj[0][1].toFixed(1)}" r="5"/>
    </svg>`;
}

function lastStatsHtml(w) {
  const stats = [];
  if (w.totalDistance) stats.push(`<span><strong>${km(w.totalDistance)}</strong> km</span>`);
  if (w.activityId === 1 && w.totalDistance && w.totalTime) {
    stats.push(`<span><strong>${formatPace(w.totalDistance, w.totalTime).replace(" /km", "")}</strong> /km</span>`);
  } else {
    stats.push(`<span><strong>${formatDuration(w.totalTime || 0)}</strong></span>`);
  }
  if (w.hrdata?.workoutAvgHR) stats.push(`<span><strong>${Math.round(w.hrdata.workoutAvgHR)}</strong> bpm</span>`);
  return stats.join("");
}

function renderLastWorkout(w) {
  if (!lastCard) return;
  if (!w) {
    lastCard.innerHTML = `<div class="td-last-body"><h2 class="td-label">${t("Dernière séance")}</h2><p class="td-note">${t("Aucune séance trouvée.")}</p></div>`;
    return;
  }
  const key = w.workoutKey || w.key;
  const draw = (points) => {
    lastCard.innerHTML = `
      <button type="button" class="td-last-btn" aria-label="${t("Ouvrir la dernière séance : {name}, {date}", { name: activityName(w), date: longDate(w.startTime) })}">
        ${routeSvg(points)}
        <span class="td-last-body">
          <span class="td-last-meta"><span class="td-label">${t("Dernière séance")}</span><span>${shortDate(w.startTime)}</span></span>
          <span class="td-last-title">${activityName(w)}</span>
          <span class="td-last-stats">${lastStatsHtml(w)}</span>
        </span>
      </button>`;
    lastCard.querySelector(".td-last-btn").addEventListener("click", () => openFromToday(w));
  };

  if (routeCache.has(key)) { draw(routeCache.get(key)); return; }
  draw(null);
  // Le tracé n'est pas dans la liste de séances : un appel de détail, une fois.
  api(`/api/workouts/${encodeURIComponent(w.username)}/${encodeURIComponent(key)}`)
    .then((detail) => {
      const points = detail?.polyline ? decodePolyline(detail.polyline) : [];
      routeCache.set(key, points);
      draw(points);
    })
    .catch(() => routeCache.set(key, []));
}

// --- Sommeil · 7 nuits -----------------------------------------------------

// `nights` : entryData des nuits (hors siestes), de la plus récente à la plus ancienne.
export function renderSleepCard(nights, errorMessage = null) {
  if (!sleepCard) return;
  const recent = (nights || []).filter((n) => n?.duration > 0).slice(0, 7).reverse();
  const head = (right) => `<div class="td-head"><h2 class="td-label">${t("Sommeil · 7 nuits")}</h2>${right}</div>`;
  if (!recent.length) {
    sleepCard.innerHTML = `${head("")}<p class="td-note">${errorMessage ? escapeHtml(errorMessage) : t("Aucune nuit enregistrée récemment.")}</p>`;
    return;
  }
  const hours = recent.map((n) => n.duration / 3600);
  const avg = recent.reduce((s, n) => s + n.duration, 0) / recent.length;
  const top = Math.max(9, ...hours);
  const reached = hours.filter((h) => h >= SLEEP_GOAL_H).length;
  const bars = recent.map((n) => {
    const h = n.duration / 3600;
    const wake = new Date(n.bedtimeEnd || n.bedtimeStart);
    const day = wake.toLocaleDateString(getLocale(), { weekday: "narrow" });
    // Échelle à partir de 4 h, pour que les écarts entre nuits se voient.
    const pct = Math.max(4, Math.round(((h - 4) / (top - 4)) * 100));
    const title = `${longDate(wake)} : ${formatDuration(n.duration)}`;
    return `<div class="td-sleep-col" title="${title}"><div class="td-sleep-bar${h >= SLEEP_GOAL_H ? " is-goal" : ""}" style="height:${pct}%"></div><span class="td-sleep-day">${day}</span></div>`;
  }).join("");

  sleepCard.innerHTML = `
    ${head(`<span class="week-total">${t("moy.")} <strong>${formatDuration(avg)}</strong></span>`)}
    <div class="td-sleep-bars" role="img" aria-label="${t("Durée de sommeil des {n} dernières nuits, moyenne {avg}", { n: recent.length, avg: formatDuration(avg) })}">${bars}</div>
    <p class="td-note">${t("{h} h ou plus : {n} nuits sur {total}.", { h: SLEEP_GOAL_H, n: reached, total: recent.length })}</p>
  `;
}

// --- Journal récent --------------------------------------------------------

function speedOrPace(w) {
  if (!w.totalDistance || !w.totalTime) return "—";
  if (w.activityId === 1) return formatPace(w.totalDistance, w.totalTime);
  if (w.activityId === 2 || w.activityId === 10) return `${fmt((w.totalDistance / w.totalTime) * 3.6, 1)} km/h`;
  return w.totalAscent != null ? `+${Math.round(w.totalAscent)} m` : "—";
}

function zonesHtml(w, maxHr) {
  const zt = zoneTimesFor(w, maxHr);
  const total = zt ? zt.times.reduce((a, b) => a + b, 0) : 0;
  if (!total) return `<span class="td-zones" aria-label="${t("Zones FC indisponibles")}"></span>`;
  const pcts = zt.times.map((s) => Math.round((s / total) * 100));
  const label = t("Zones FC : {list}", { list: pcts.map((p, i) => `Z${i + 1} ${p} %`).join(", ") });
  return `<span class="td-zones" role="img" aria-label="${label}">${pcts.map((p, i) => `<span style="width:${p}%;background:${HR_ZONE_COLORS[i]}"></span>`).join("")}</span>`;
}

// Ligne de journal (Aujourd'hui et Journal) : icône, nom + date, distance,
// durée, allure/vitesse, FC moyenne, répartition des zones FC.
export function journalRowHtml(w, i, maxHr) {
  return `
      <li>
        <button type="button" class="td-journal-row" data-index="${i}">
          <span class="td-journal-icon" aria-hidden="true">${icon(ACTIVITY_ICONS[w.activityId] || "activity", 20)}</span>
          <span class="td-journal-main"><span class="td-journal-name">${activityName(w)}</span><span class="td-journal-date">${shortDate(w.startTime)} · ${new Date(w.startTime).toLocaleTimeString(getLocale(), { hour: "2-digit", minute: "2-digit" })}</span></span>
          <span class="td-journal-val">${w.totalDistance ? `${km(w.totalDistance)} km` : "—"}</span>
          <span class="td-journal-val secondary">${formatDuration(w.totalTime || 0)}</span>
          <span class="td-journal-val secondary">${speedOrPace(w)}</span>
          <span class="td-journal-val secondary">${w.hrdata?.workoutAvgHR ? `${Math.round(w.hrdata.workoutAvgHR)} bpm` : "—"}</span>
          ${zonesHtml(w, maxHr)}
        </button>
      </li>`;
}

function renderJournal(list, maxHr) {
  if (!journalList) return;
  if (!list.length) {
    journalList.innerHTML = `<li class="td-note" style="padding:8px 16px;">${t("Aucune séance trouvée.")}</li>`;
    return;
  }
  journalList.innerHTML = list.map((w, i) => journalRowHtml(w, i, maxHr)).join("");
  journalList.querySelectorAll(".td-journal-row").forEach((row) => {
    row.addEventListener("click", () => openFromToday(list[Number(row.dataset.index)]));
  });
}

// Bloc « Synchronisé » de la barre latérale : heure du dernier chargement réussi.
export function markSynced(date = new Date()) {
  const box = document.getElementById("sync-box");
  const time = document.getElementById("sync-time");
  if (!box || !time) return;
  time.textContent = t("à {time}", { time: date.toLocaleTimeString(getLocale(), { hour: "2-digit", minute: "2-digit" }) });
  box.hidden = false;
}

// Point d'entrée appelé par workouts.js. `workouts` est trié du plus récent
// au plus ancien (ordre de l'API). La charge et la comparaison hebdo attendent
// l'historique complet, sinon elles seraient calculées sur une liste tronquée.
export function updateToday(workouts, { historyComplete = false } = {}) {
  const list = Array.isArray(workouts) ? workouts : [];
  renderWeekCard(list, { historyComplete });
  renderLastWorkout(list[0] || null);
  const { maxHr } = resolveMaxHr(list);
  renderJournal(list.slice(0, RECENT_COUNT), maxHr);
  if (historyComplete) renderAcwr(list);
}
