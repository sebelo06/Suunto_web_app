// js/planner.js
//
// Onglet « Planifier » : construire une séance structurée (étapes, répétitions,
// cibles de FC), voir sa charge prévisionnelle et son effet sur l'ACWR, puis
// l'exporter en Guide SuuntoPlus. Toute la logique vit dans workout-plan.js et
// guide-export.js ; ce fichier ne fait que l'interface.
import { loadHistory } from "./history.js";
import { escapeHtml } from "./dom.js";
import { icon } from "./icons.js";
import { formatDuration, formatPaceValue } from "./format.js";
import { buildDailyLoad, computeAcwr, computeTrimp, acwrStatus, resolveMaxHr, readHrZoneThresholds } from "./training-load.js";
import { getReadinessSnapshot } from "./readiness.js";
import {
  STEP_KINDS, TEMPLATES, DEFAULT_PACE_SEC_PER_KM, newPlanFrom, step, repeat, minutes, zone, flattenPlan,
  stepSeconds, stepZone, describeDuration, planSeconds, planMeters, estimateTrimp, timeByZone, projectAcwr, resolveHrRange, validatePlan, planToText, suggestSession,
} from "./workout-plan.js";
import { planToGuide, validateGuide, buildGuideZip, makeIconBase64 } from "./guide-export.js";
import { buildIcs, googleCalendarUrl, isValidSlot } from "./calendar-export.js";
import { api } from "./api.js";
import { t, fmt as num, getLocale } from "./i18n.js";

const STORAGE_KEY = "suunto-planner-plan";
const ZONE_COLORS = ["#4fa3c9", "#49c6b5", "#e8c547", "#ff9c4a", "#e5484d"];
const SLOT_KEY = "suunto-planner-slot";
const MAX_AHEAD_DAYS = 120;
const DEFAULT_TIME = "07:00";
const WEEKDAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"].map((d) => t(d));

let root = null;
let plan = null;
let plannedDate = isoDate(1); // "AAAA-MM-JJ", jour de la séance
let plannedTime = DEFAULT_TIME;
let openPath = null; // étape dépliée dans l'éditeur (une seule à la fois)
let dragPath = null; // élément en cours de glisser-déposer
let exportBusy = false;
let sendStatus = null; // { ok, text } du dernier envoi vers la montre
let ctx = { maxHr: null, maxHrSource: "none", thresholds: readHrZoneThresholds(), series: [], paceSecPerKm: DEFAULT_PACE_SEC_PER_KM, paceFromRuns: false, hard: { count7: 0, hoursSince: null }, loaded: false };

// --- Date de la séance ------------------------------------------------------

function isoDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
// Écart en jours entre aujourd'hui et la date choisie (0 si passée) : sert à la projection d'ACWR.
function dayOffsetOf(date) {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date();
  const diff = Math.round((new Date(y, m - 1, d) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5);
  return Math.max(0, Math.min(MAX_AHEAD_DAYS, diff));
}
function dateLabel(date) {
  const off = dayOffsetOf(date);
  if (date < isoDate(0)) return t("une date passée");
  if (off === 0) return t("aujourd'hui");
  if (off === 1) return t("demain");
  const [y, m, d] = date.split("-").map(Number);
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]} ${d}/${String(m).padStart(2, "0")}`;
}
function readSlot() {
  try {
    const s = JSON.parse(localStorage.getItem(SLOT_KEY) || "null");
    if (s && isValidSlot(s.date, s.time) && s.date >= isoDate(0)) { plannedDate = s.date; plannedTime = s.time; }
  } catch { /* ignore */ }
}
function storeSlot() {
  try { localStorage.setItem(SLOT_KEY, JSON.stringify({ date: plannedDate, time: plannedTime })); } catch { /* ignore */ }
}

// --- Persistance locale -----------------------------------------------------

function readStoredPlan() {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    return p && Array.isArray(p.steps) ? p : null;
  } catch { return null; }
}
function storePlan() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(plan)); } catch { /* ignore */ }
}

// --- Contexte issu de l'historique -----------------------------------------

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
}

// Séances « intenses » = au moins 30 % de leur TRIMP en zones 4-5. Renvoie le
// nombre sur les 7 derniers jours et les heures écoulées depuis la dernière.
function recentHardSessions(history, maxHr) {
  const now = Date.now();
  let count7 = 0;
  let last = null;
  for (const w of history) {
    const start = new Date(w.startTime).getTime();
    if (!Number.isFinite(start) || now - start > 7 * 86400000) continue;
    const t = computeTrimp(w, { maxHr });
    if (!(t.value > 0) || (t.perZone[3] + t.perZone[4]) / t.value < 0.3) continue;
    count7 += 1;
    const end = start + (w.totalTime || 0) * 1000;
    if (last == null || end > last) last = end;
  }
  return { count7, hoursSince: last == null ? null : (now - last) / 3600000 };
}

async function loadContext() {
  try {
    const history = await loadHistory({ minDays: 42 });
    const { maxHr, source } = resolveMaxHr(history);
    const series = buildDailyLoad(history).series;
    // Allure de référence : médiane des courses à pied des 90 derniers jours, pour
    // convertir les étapes en distance en durée.
    const since = Date.now() - 90 * 86400000;
    const paces = history
      .filter((w) => w.activityId === 1 && w.totalDistance > 1000 && w.totalTime > 0 && new Date(w.startTime).getTime() >= since)
      .map((w) => w.totalTime / (w.totalDistance / 1000));
    const pace = median(paces);
    const hard = recentHardSessions(history, maxHr);
    ctx = { ...ctx, maxHr, maxHrSource: source, series, paceSecPerKm: pace || DEFAULT_PACE_SEC_PER_KM, paceFromRuns: Boolean(pace), hard, thresholds: readHrZoneThresholds(), loaded: true };
  } catch {
    ctx = { ...ctx, loaded: true };
  }
  render();
}

// --- Petits utilitaires -----------------------------------------------------

const planOpts = () => ({ maxHr: ctx.maxHr, thresholds: ctx.thresholds, paceSecPerKm: ctx.paceSecPerKm });

function parsePace(text) {
  const m = String(text).trim().match(/^(\d{1,2})[:'](\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
const fmtPaceInput = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

function getContainer(path) {
  const [i, j] = String(path).split(".").map(Number);
  return j == null || Number.isNaN(j) ? { list: plan.steps, index: i } : { list: plan.steps[i].steps, index: j };
}
const getNode = (path) => { const { list, index } = getContainer(path); return list[index]; };

function stepLabel(kind) { return STEP_KINDS[kind]?.label || kind; }

// « 3 » → "" ; « 1.2 » → "1" : l'étape à l'intérieur d'une répétition se repère
// par son parent, les étapes de premier niveau par une chaîne vide.
const parentOf = (path) => (String(path).includes(".") ? String(path).split(".")[0] : "");
const siblingPath = (path, index) => (String(path).includes(".") ? `${parentOf(path)}.${index}` : String(index));

// --- Rendu ------------------------------------------------------------------

// Résumé de la cible en une courte phrase, lisible sans déplier l'étape.
function targetSummary(st) {
  const tg = st.target || { type: "none" };
  const r = resolveHrRange(tg, planOpts());
  if (tg.type === "hrZone") return `Z${tg.zone}${r ? ` · ${r.min}–${r.max} bpm` : ""}`;
  if (tg.type === "hr" && r) return `${r.min}–${r.max} bpm`;
  if (tg.type === "pace") return `${fmtPaceInput(tg.fast)}–${fmtPaceInput(tg.slow)} /km`;
  return t("Sans cible");
}

// Cibles « précises » (FC en bpm, allure), rangées dans un volet replié : la
// plupart des séances se règlent avec les seules pastilles de zone.
function advancedTarget(st, path) {
  const tg = st.target || { type: "none" };
  const type = tg.type;
  const opt = (v, label) => `<option value="${v}"${type === v ? " selected" : ""}>${label}</option>`;
  let extra = "";
  if (type === "hr") {
    extra = `
      <input type="number" data-f="hrMin" data-path="${path}" value="${tg.min}" min="40" max="230" aria-label="${t("FC minimale")}">
      <span class="pl-hint">${t("à")}</span>
      <input type="number" data-f="hrMax" data-path="${path}" value="${tg.max}" min="40" max="230" aria-label="${t("FC maximale")}">
      <span class="pl-hint">bpm</span>`;
  } else if (type === "pace") {
    extra = `
      <input type="text" data-f="paceFast" data-path="${path}" value="${fmtPaceInput(tg.fast)}" size="4" aria-label="${t("Allure la plus rapide (min:s par km)")}">
      <span class="pl-hint">${t("à")}</span>
      <input type="text" data-f="paceSlow" data-path="${path}" value="${fmtPaceInput(tg.slow)}" size="4" aria-label="${t("Allure la plus lente (min:s par km)")}">
      <span class="pl-hint">/km</span>`;
  }
  return `
    <details class="pl-adv"${type === "hr" || type === "pace" ? " open" : ""}>
      <summary>${t("Cible précise (FC, allure)")}</summary>
      <div class="pl-inline">
        <select data-f="target" data-path="${path}" aria-label="${t("Type de cible")}">
          ${opt("hrZone", t("Zone FC"))}${opt("hr", t("FC (bpm)"))}${opt("pace", t("Allure"))}${opt("none", t("Sans cible"))}
        </select>${extra}
      </div>
    </details>`;
}

function stepForm(st, path, { first, last }) {
  const d = st.duration;
  const isTime = d.type === "time";
  const value = isTime ? +(d.seconds / 60).toFixed(2) : d.meters;
  const tg = st.target || { type: "none" };
  const r = tg.type === "hrZone" ? resolveHrRange(tg, planOpts()) : null;
  const seg = (unit, label) => `<button type="button" data-act="unit" data-unit="${unit}" data-path="${path}" aria-pressed="${(unit === "time") === isTime}">${label}</button>`;
  return `
    <div class="pl-step-form">
      <label class="pl-field"><span>${t("Type")}</span>
        <select data-f="kind" data-path="${path}">
          ${Object.entries(STEP_KINDS).map(([k, v]) => `<option value="${k}"${st.kind === k ? " selected" : ""}>${v.label}</option>`).join("")}
        </select>
      </label>
      <div class="pl-field"><span>${t(isTime ? "Durée" : "Distance")}</span>
        <div class="pl-inline">
          <input type="number" data-f="dur" data-path="${path}" value="${value}" min="0" step="${isTime ? 0.5 : 50}" aria-label="${t(isTime ? "Durée en minutes" : "Distance en mètres")}">
          <div class="pl-seg" role="group" aria-label="${t("Unité")}">${seg("time", t("min"))}${seg("distance", "m")}</div>
        </div>
      </div>
      <div class="pl-field pl-field-wide"><span>${t("Intensité")}</span>
        <div class="pl-inline">
          <div class="pl-zones" role="group" aria-label="${t("Zone de FC visée")}">
            ${[1, 2, 3, 4, 5].map((z) => `<button type="button" class="pl-zbtn" data-act="zone" data-z="${z}" data-path="${path}" aria-pressed="${tg.type === "hrZone" && tg.zone === z}" style="--zc:${ZONE_COLORS[z - 1]}">Z${z}</button>`).join("")}
          </div>
          ${tg.type === "hrZone" ? `<span class="pl-hint">${r ? `${r.min}–${r.max} bpm` : t("FC max inconnue")}</span>` : ""}
        </div>
      </div>
      ${advancedTarget(st, path)}
      <div class="pl-form-actions">
        <button type="button" data-act="up" data-path="${path}" aria-label="${t("Monter")}"${first ? " disabled" : ""}>↑ ${t("Monter")}</button>
        <button type="button" data-act="down" data-path="${path}" aria-label="${t("Descendre")}"${last ? " disabled" : ""}>↓ ${t("Descendre")}</button>
      </div>
    </div>`;
}

function rowActions(path) {
  return `
    <span class="pl-actions">
      <button type="button" data-act="dup" data-path="${path}" aria-label="${t("Dupliquer l'étape")}" title="${t("Dupliquer")}">${icon("copy", 14)}</button>
      <button type="button" data-act="del" data-path="${path}" aria-label="${t("Supprimer l'étape")}" title="${t("Supprimer")}">${icon("close", 14)}</button>
    </span>`;
}

const gripHtml = (path) => `<span class="pl-grip" draggable="true" data-drag="${path}" title="${t("Glisser pour réordonner")}" aria-hidden="true">${icon("grip", 14)}</span>`;

function stepRow(st, path, pos) {
  const open = openPath === path;
  const z = stepZone(st, planOpts());
  return `
    <div class="pl-step${open ? " is-open" : ""}" data-path="${path}">
      <div class="pl-step-head">
        ${gripHtml(path)}
        <button type="button" class="pl-step-toggle" data-act="toggle" data-path="${path}" aria-expanded="${open}">
          <span class="pl-zone-dot" style="background:${ZONE_COLORS[z - 1]}"></span>
          <span class="pl-step-kind">${escapeHtml(stepLabel(st.kind))}</span>
          <span class="pl-step-dur">${describeDuration(st.duration)}</span>
          <span class="pl-step-target">${escapeHtml(targetSummary(st))}</span>
        </button>
        ${rowActions(path)}
      </div>
      ${open ? stepForm(st, path, pos) : ""}
    </div>`;
}

function editorHtml() {
  const n = plan.steps.length;
  return plan.steps
    .map((item, i) => {
      const pos = { first: i === 0, last: i === n - 1 };
      if (item.type !== "repeat") return stepRow(item, String(i), pos);
      const m = item.steps.length;
      return `
        <div class="pl-repeat" data-path="${i}">
          <div class="pl-repeat-head">
            ${gripHtml(i)}
            <span class="pl-repeat-label">${t("Répéter")}</span>
            <span class="pl-stepper">
              <button type="button" data-act="rep-dec" data-path="${i}" aria-label="${t("Une répétition de moins")}"${item.times <= 1 ? " disabled" : ""}>−</button>
              <output aria-live="polite">${item.times}</output>
              <button type="button" data-act="rep-inc" data-path="${i}" aria-label="${t("Une répétition de plus")}"${item.times >= 100 ? " disabled" : ""}>+</button>
            </span>
            <span class="pl-hint">${t("fois")}</span>
            <span class="pl-actions">
              <button type="button" data-act="up" data-path="${i}" aria-label="${t("Monter la répétition")}"${pos.first ? " disabled" : ""}>↑</button>
              <button type="button" data-act="down" data-path="${i}" aria-label="${t("Descendre la répétition")}"${pos.last ? " disabled" : ""}>↓</button>
              <button type="button" data-act="dup" data-path="${i}" aria-label="${t("Dupliquer la répétition")}" title="${t("Dupliquer")}">${icon("copy", 14)}</button>
              <button type="button" data-act="del" data-path="${i}" aria-label="${t("Supprimer la répétition")}" title="${t("Supprimer")}">${icon("close", 14)}</button>
            </span>
          </div>
          <div class="pl-repeat-body">
            ${item.steps.map((s, j) => stepRow(s, `${i}.${j}`, { first: j === 0, last: j === m - 1 })).join("")}
            <button type="button" class="pl-add" data-act="add-inner" data-path="${i}">${icon("plus", 13)}${t("Ajouter une étape au bloc")}</button>
          </div>
        </div>`;
    })
    .join("");
}

function previewHtml() {
  const steps = flattenPlan(plan);
  const total = steps.reduce((s, st) => s + stepSeconds(st, ctx.paceSecPerKm), 0) || 1;
  const bars = steps
    .map((st) => {
      const sec = stepSeconds(st, ctx.paceSecPerKm);
      const z = stepZone(st, planOpts());
      const r = resolveHrRange(st.target, planOpts());
      const tip = `${stepLabel(st.kind)} · ${formatDuration(sec)} · ${t("zone")} ${z}${r ? ` (${r.min}–${r.max} bpm)` : ""}`;
      return `<i style="flex:${(sec / total) * 1000};height:${18 + z * 16}%;background:${ZONE_COLORS[z - 1]}" title="${escapeHtml(tip)}"></i>`;
    })
    .join("");
  return `<div class="pl-bars" role="img" aria-label="${t("Profil d'intensité de la séance")}">${bars}</div>`;
}

function projectionHtml(trimp) {
  if (!ctx.series.length) return `<div class="pl-proj-empty">${t("Historique de charge indisponible : pas de projection.")}</div>`;
  const { today, baseline: before, after } = projectAcwr(ctx.series, trimp, dayOffsetOf(plannedDate), computeAcwr);
  if (before == null || after == null) return `<div class="pl-proj-empty">${t("Pas assez d'historique pour projeter l'ACWR.")}</div>`;
  const dayLabel = dateLabel(plannedDate);
  const dayOffset = dayOffsetOf(plannedDate);
  const s0 = acwrStatus(before);
  const s1 = acwrStatus(after);
  const color = { low: "var(--muted)", optimal: "var(--route)", watch: "var(--accent-gold)", high: "var(--signal)", none: "var(--muted)" };
  const fmt = (v) => num(v, 2);
  return `
    <div class="pl-proj">
      <div class="pl-proj-row">
        <span>${t("Sans séance")}</span><b style="color:${color[s0.key]}">${fmt(before)}</b><small>${s0.label}</small>
      </div>
      <div class="pl-proj-arrow">→</div>
      <div class="pl-proj-row">
        <span>${t("Avec cette séance")}</span><b style="color:${color[s1.key]}">${fmt(after)}</b><small>${s1.label}</small>
      </div>
    </div>
    <p class="pl-hint pl-context">${t("ACWR {day}, avec et sans la séance", { day: dayLabel })}${dayOffset > 0 && today != null ? ` · ${t("aujourd'hui")} : ${fmt(today)}` : ""}.</p>
    ${s1.key === "high" ? `<p class="pl-warn">${icon("alertTriangle", 13)} ${t("Cette séance te placerait en zone de risque élevé : envisage de la raccourcir ou de la décaler.")}</p>` : ""}`;
}

function suggestionHtml() {
  const snap = getReadinessSnapshot();
  const acwr = ctx.series.length ? computeAcwr(ctx.series).ratio : null;
  const s = suggestSession({ readiness: snap ? snap.score : null, acwr, hardSessionsLast7: ctx.hard.count7, hoursSinceHard: ctx.hard.hoursSince });
  const tpl = TEMPLATES.find((t) => t.id === s.templateId);
  if (!tpl) return "";
  const alts = s.alternatives
    .map((id) => TEMPLATES.find((t) => t.id === id))
    .filter(Boolean)
    .map((t) => `<button type="button" class="pl-chip" data-act="template" data-id="${t.id}">${escapeHtml(t.label)}</button>`)
    .join("");
  return `
    <div class="pl-suggest">
      <div class="pl-section-label" style="margin:0">${t("Suggestion du jour")}${s.lowConfidence ? ` <span class="pl-hint">${t("(peu de données)")}</span>` : ""}</div>
      <div class="pl-suggest-main"><b>${escapeHtml(tpl.label)}</b><span class="pl-hint">${escapeHtml(tpl.blurb)}</span></div>
      <ul class="pl-reasons">${s.reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join("")}</ul>
      <div class="pl-suggest-actions">
        <button type="button" class="pl-use" data-act="template" data-id="${tpl.id}">${t("Utiliser cette séance")}</button>
        ${alts ? `<span class="pl-hint">${t("ou")}</span>${alts}` : ""}
      </div>
      <p class="pl-hint pl-context">${t("Règles simples (forme du jour, ACWR, séances intenses des 7 derniers jours) : une aide, pas une prescription.")}</p>
    </div>`;
}

function exportHtml(errors, warnings) {
  const hasErrors = errors.length > 0;
  return `
    ${errors.length ? `<ul class="pl-issues pl-issues-error">${errors.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}</ul>` : ""}
    ${warnings.length ? `<ul class="pl-issues">${warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>` : ""}
    <div class="pl-export-btns">
      <button type="button" class="primary-outline" data-act="zip"${hasErrors || exportBusy ? " disabled" : ""}>
        ${icon("check", 14)}${t(exportBusy ? "Préparation…" : "Télécharger le Guide (.zip)")}
      </button>
      <button type="button" data-act="send"${hasErrors || exportBusy ? " disabled" : ""}>
        ${t(exportBusy ? "Envoi…" : plan.guideId ? "Mettre à jour sur la montre" : "Envoyer vers la montre")}
      </button>
      <button type="button" data-act="json"${hasErrors ? " disabled" : ""}>${t("guide.json seul")}</button>
    </div>
    ${sendStatus ? `<p class="pl-hint" role="status" style="color:${sendStatus.ok ? "var(--signal)" : "var(--danger)"}">${escapeHtml(sendStatus.text)}</p>` : ""}
    <div class="pl-section-label">${t("Ajouter à mon agenda")}</div>
    <div class="pl-export-btns">
      <button type="button" data-act="ics"${hasErrors ? " disabled" : ""}>${icon("calendar", 14)}${t("Apple / Outlook (.ics)")}</button>
      <button type="button" data-act="gcal"${hasErrors ? " disabled" : ""}>${icon("calendar", 14)}${t("Google Agenda")}</button>
    </div>
    <p class="pl-hint">${t("{when} à {time}. Le fichier .ics s'ouvre dans Calendrier (Apple) ou s'importe dans Google Agenda ; il crée un événement avec le détail des étapes et un rappel 1 h avant.", { when: escapeHtml(dateLabel(plannedDate)), time: plannedTime })}</p>
    <details class="pl-install">
      <summary>${t("Récapitulatif à recopier dans l'app Suunto")}</summary>
      <p class="pl-hint">${t("Sans câble ni éditeur : dans l'app Suunto, section Watch, le constructeur de séances crée des Guides qui se synchronisent sur la montre. Recopie les étapes ci-dessous.")}</p>
      <pre class="pl-recap" id="pl-recap">${escapeHtml(planToText(plan, planOpts()))}</pre>
      <button type="button" data-act="copy">${t("Copier le récapitulatif")}</button>
    </details>
    <details class="pl-install">
      <summary>${t("Installer le paquet via SuuntoPlus Editor")}</summary>
      <ol>
        <li>${t("Brancher la montre en <b>USB</b> (le Bluetooth oblige à la désappairer de l'app mobile).")}</li>
        <li>${t("Dans VS Code avec SuuntoPlus Editor, ouvrir le dossier du Guide (dézipper le paquet) et lancer « SuuntoPlus: Deploy to Watch ».")}</li>
        <li>${t("Sur la montre : choisir le sport, ouvrir le menu, sélectionner le Guide.")}</li>
      </ol>
      <p class="pl-hint">${t("Chargement testé sur le simulateur ; l'enchaînement en fin de répétition reste à confirmer sur la vraie montre.")}</p>
    </details>`;
}

function render() {
  if (!root || !plan) return;
  const opts = planOpts();
  const planErrors = validatePlan(plan);
  const guide = planErrors.length ? null : planToGuide(plan, opts);
  const check = guide ? validateGuide(guide, plan, opts) : { errors: planErrors, warnings: [] };

  const secs = planSeconds(plan, ctx.paceSecPerKm);
  const trimp = estimateTrimp(plan, opts);
  const zt = timeByZone(plan, opts);
  const hard = zt[3] + zt[4];

  const hrInfo = ctx.maxHr
    ? t("FC max {hr} bpm ({source})", { hr: ctx.maxHr, source: t(ctx.maxHrSource === "user" ? "réglée" : "observée") })
    : t("FC max inconnue : les zones ne sont pas converties en bpm");
  const paceInfo = t(ctx.paceFromRuns ? "{pace} (médiane de tes courses, 90 j)" : "{pace} (valeur par défaut)", { pace: formatPaceValue(ctx.paceSecPerKm) });

  // Mise en page de la maquette : construction de la séance à gauche,
  // aperçu / effet sur la charge / envoi à droite.
  root.innerHTML = `
    <div class="pl-layout">
      <section class="pl-main" aria-label="${t("Étapes de la séance")}">
        <div class="td-card pl-card pl-top">
          ${suggestionHtml()}
          <div class="pl-templates-row">
            <span class="pl-hint">${t("Ou partir d'un modèle")}</span>
            <div class="pl-templates" role="group" aria-label="${t("Modèles de séance")}">
              ${TEMPLATES.map((t) => `<button type="button" class="pl-chip" data-act="template" data-id="${t.id}" title="${escapeHtml(t.blurb)}">${escapeHtml(t.label)}</button>`).join("")}
            </div>
          </div>
          <div class="pl-top-fields">
            <div class="pl-name-row">
              <label for="pl-name">${t("Nom de la séance")}</label>
              <input type="text" id="pl-name" data-f="name" value="${escapeHtml(plan.name)}" maxlength="60">
            </div>
            <div class="pl-when-block">
              <span class="pl-when-label">${t("Date de la séance")}</span>
              <div class="pl-when">
                <span class="pl-quick">
                  <button type="button" data-act="day" data-d="0">${t("Aujourd'hui")}</button>
                  <button type="button" data-act="day" data-d="1">${t("Demain")}</button>
                  <button type="button" data-act="day" data-d="7">${t("Dans 7 j")}</button>
                </span>
                <input type="date" id="pl-date" aria-label="${t("Jour de la séance")}" value="${plannedDate}" min="${isoDate(0)}" max="${isoDate(MAX_AHEAD_DAYS)}">
                <input type="time" id="pl-time" aria-label="${t("Heure de départ")}" value="${plannedTime}">
              </div>
              <span class="pl-hint">${escapeHtml(dateLabel(plannedDate))}</span>
            </div>
          </div>
        </div>

        <div class="td-card pl-card pl-profile">
          <div class="td-head"><h3 class="td-label">${t("Profil d'intensité")}</h3><span class="pl-hint">${formatDuration(secs)}</span></div>
          ${previewHtml()}
          <div class="pl-legend">${ZONE_COLORS.map((c, i) => `<span><i style="background:${c}"></i>Z${i + 1}</span>`).join("")}</div>
        </div>

        <div class="pl-editor">${editorHtml()}</div>
        <div class="pl-add-row">
          <button type="button" class="pl-add" data-act="add-step">${icon("plus", 13)}${t("Ajouter une étape")}</button>
          <button type="button" class="pl-add" data-act="add-repeat">${icon("plus", 13)}${t("Ajouter une répétition")}</button>
        </div>
      </section>

      <aside class="pl-aside" aria-label="${t("Aperçu et export")}">
        <section class="td-card pl-card">
          <h3 class="td-label">${t("Aperçu")}</h3>
          <dl class="pl-facts">
            <div><dt>${t("Durée")}</dt><dd>${formatDuration(secs)}</dd></div>
            <div><dt>${t("Distance estimée")}</dt><dd>${(planMeters(plan, ctx.paceSecPerKm) / 1000).toFixed(1)} km</dd></div>
            <div title="${t("TRIMP d'Edwards prévisionnel : Σ minutes × poids de la zone visée")}"><dt>${t("Charge (TRIMP)")}</dt><dd>${Math.round(trimp)}</dd></div>
            <div><dt>${t("En zones 4-5")}</dt><dd>${formatDuration(hard)}</dd></div>
          </dl>
          <p class="pl-hint pl-context">${escapeHtml(hrInfo)} · ${t("allure de référence")} ${escapeHtml(paceInfo)}</p>
        </section>

        <section class="td-card pl-card">
          <h3 class="td-label">${t("Effet sur la charge")}</h3>
          ${projectionHtml(trimp)}
        </section>

        <section class="td-card pl-card">
          <h3 class="td-label">${t("Envoyer sur la montre")}</h3>
          ${exportHtml(check.errors, check.warnings)}
        </section>
      </aside>
    </div>`;
}

// --- Actions ----------------------------------------------------------------

function defaultStep(kind = "steady") {
  return step(kind, minutes(10), zone(STEP_KINDS[kind].defaultZone));
}

function setTarget(st, type) {
  if (type === "hrZone") st.target = zone(STEP_KINDS[st.kind]?.defaultZone ?? 2);
  else if (type === "hr") {
    const r = resolveHrRange(zone(STEP_KINDS[st.kind]?.defaultZone ?? 2), planOpts());
    st.target = { type: "hr", min: r ? r.min : 140, max: r ? r.max : 150 };
  } else if (type === "pace") st.target = { type: "pace", fast: Math.max(150, ctx.paceSecPerKm - 15), slow: ctx.paceSecPerKm + 15 };
  else st.target = { type: "none" };
}

function changeUnit(st, unit) {
  if (st.duration.type === unit) return;
  if (unit === "distance") st.duration = { type: "distance", meters: Math.max(50, Math.round((st.duration.seconds / ctx.paceSecPerKm) * 1000 / 50) * 50) };
  else st.duration = { type: "time", seconds: Math.max(5, Math.round((st.duration.meters / 1000) * ctx.paceSecPerKm)) };
}

function onChange(e) {
  const el = e.target;
  if (el.id === "pl-date") {
    if (isValidSlot(el.value, plannedTime)) { plannedDate = el.value; storeSlot(); render(); }
    return;
  }
  if (el.id === "pl-time") {
    if (isValidSlot(plannedDate, el.value)) { plannedTime = el.value; storeSlot(); }
    return;
  }
  const f = el.dataset.f;
  if (!f) return;
  if (f === "name") { plan.name = el.value; storePlan(); return; } // pas de rerender : on garde le focus
  const node = el.dataset.path != null ? getNode(el.dataset.path) : null;
  if (!node) return;
  const num = Number(el.value);

  if (f === "kind") node.kind = el.value;
  else if (f === "dur") {
    if (!(num > 0)) return render();
    if (node.duration.type === "time") node.duration.seconds = Math.round(num * 60);
    else node.duration.meters = Math.round(num);
  } else if (f === "target") setTarget(node, el.value);
  else if (f === "hrMin") node.target.min = num;
  else if (f === "hrMax") node.target.max = num;
  else if (f === "paceFast") { const p = parsePace(el.value); if (p) node.target.fast = p; }
  else if (f === "paceSlow") { const p = parsePace(el.value); if (p) node.target.slow = p; }

  storePlan();
  render();
}

// Échange l'élément avec son voisin ; renvoie son nouveau chemin (ou null si
// le déplacement est impossible) pour que l'étape dépliée le suive.
function move(path, delta) {
  const { list, index } = getContainer(path);
  const to = index + delta;
  if (to < 0 || to >= list.length) return null;
  [list[index], list[to]] = [list[to], list[index]];
  return siblingPath(path, to);
}

function duplicate(path) {
  const { list, index } = getContainer(path);
  list.splice(index + 1, 0, structuredClone(list[index]));
  return siblingPath(path, index + 1);
}

// Glisser-déposer : on ne réordonne qu'au sein d'une même liste (premier niveau,
// ou intérieur d'une même répétition), les répétitions ne s'imbriquant pas.
function dropOn(targetPath) {
  if (dragPath == null || targetPath === dragPath || parentOf(targetPath) !== parentOf(dragPath)) return false;
  const from = getContainer(dragPath);
  const to = getContainer(targetPath);
  const [item] = from.list.splice(from.index, 1);
  to.list.splice(to.index, 0, item);
  openPath = null;
  storePlan();
  render();
  return true;
}

async function downloadZip() {
  exportBusy = true;
  render();
  try {
    const guide = planToGuide(plan, planOpts());
    const blob = await buildGuideZip(guide);
    saveBlob(blob, `guide-${slug(plan.name)}.zip`);
  } finally {
    exportBusy = false;
    render();
  }
}

// Envoie le Guide au compte Suunto (créé la 1re fois, mis à jour ensuite) ;
// la montre le reçoit à la prochaine synchro de l'app mobile.
async function sendToWatch() {
  exportBusy = true;
  sendStatus = null;
  render();
  try {
    if (!plan.externalId) plan.externalId = `plan-${Date.now().toString(36)}`;
    const guide = planToGuide(plan, planOpts());
    const icon = await makeIconBase64(guide.name.charAt(0) || "S");
    const res = await api("/api/guides", { method: "POST", body: JSON.stringify({ guide, icon, guideId: plan.guideId }) });
    plan.guideId = res.id;
    storePlan();
    sendStatus = { ok: true, text: t(res.updated ? "Guide mis à jour : « {name} ». Synchronise l'app Suunto pour le récupérer sur la montre." : "Guide envoyé : « {name} ». Synchronise l'app Suunto pour le récupérer sur la montre.", { name: res.name }) };
  } catch (err) {
    sendStatus = { ok: false, text: err.message };
  } finally {
    exportBusy = false;
    render();
  }
}

const slug = (s) => String(s || "seance").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "seance";

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function calendarEvent() {
  return {
    title: `${plan.name || t("Séance")} (Suunto)`,
    description: planToText(plan, planOpts()),
    date: plannedDate,
    time: plannedTime,
    durationSec: planSeconds(plan, ctx.paceSecPerKm),
  };
}
function downloadIcs() {
  saveBlob(new Blob([buildIcs(calendarEvent())], { type: "text/calendar;charset=utf-8" }), `seance-${slug(plan.name)}-${plannedDate}.ics`);
}
function openGoogleCalendar() {
  window.open(googleCalendarUrl(calendarEvent()), "_blank", "noopener");
}

async function copyRecap(btn) {
  const text = planToText(plan, planOpts());
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Repli : sélection du texte affiché, à copier à la main.
    const pre = root.querySelector("#pl-recap");
    const range = document.createRange();
    range.selectNodeContents(pre);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }
  const label = btn.textContent;
  btn.textContent = t("Copié");
  setTimeout(() => { btn.textContent = label; }, 1500);
}

function onClick(e) {
  const btn = e.target.closest("[data-act]");
  if (!btn || btn.disabled) return;
  const act = btn.dataset.act;
  const path = btn.dataset.path;

  if (act === "template") { plan = newPlanFrom(btn.dataset.id); openPath = null; }
  else if (act === "toggle") openPath = openPath === path ? null : path;
  else if (act === "add-step") { plan.steps.push(defaultStep()); openPath = String(plan.steps.length - 1); }
  else if (act === "add-repeat") { plan.steps.push(repeat(3, [step("work", minutes(3), zone(4)), step("recovery", minutes(2), zone(1))])); openPath = null; }
  else if (act === "add-inner") { const inner = plan.steps[Number(path)].steps; inner.push(defaultStep("work")); openPath = `${path}.${inner.length - 1}`; }
  else if (act === "unit") changeUnit(getNode(path), btn.dataset.unit);
  else if (act === "zone") getNode(path).target = zone(Number(btn.dataset.z));
  else if (act === "rep-dec" || act === "rep-inc") {
    const rep = plan.steps[Number(path)];
    rep.times = Math.max(1, Math.min(100, rep.times + (act === "rep-inc" ? 1 : -1)));
  }
  else if (act === "up" || act === "down") {
    const moved = move(path, act === "up" ? -1 : 1);
    openPath = openPath === path ? moved : null;
  }
  else if (act === "dup") {
    const copy = duplicate(path);
    openPath = getNode(copy).type === "step" ? copy : null;
  }
  else if (act === "del") {
    const { list, index } = getContainer(path);
    list.splice(index, 1);
    openPath = null;
    // Une répétition vidée n'a plus de sens : on la retire.
    plan.steps = plan.steps.filter((it) => it.type !== "repeat" || it.steps.length);
  } else if (act === "zip") { downloadZip(); return; }
  else if (act === "send") { sendToWatch(); return; }
  else if (act === "copy") { copyRecap(btn); return; }
  else if (act === "day") { plannedDate = isoDate(Number(btn.dataset.d)); storeSlot(); render(); return; }
  else if (act === "ics") { downloadIcs(); return; }
  else if (act === "gcal") { openGoogleCalendar(); return; }
  else if (act === "json") {
    saveBlob(new Blob([JSON.stringify(planToGuide(plan, planOpts()), null, 2)], { type: "application/json" }), `guide-${slug(plan.name)}.json`);
    return;
  }
  storePlan();
  render();
}

function initDragAndDrop() {
  const rowOf = (el) => el.closest?.(".pl-step, .pl-repeat");
  const clearMarks = () => root.querySelectorAll(".is-drop, .is-dragging").forEach((n) => n.classList.remove("is-drop", "is-dragging"));

  root.addEventListener("dragstart", (e) => {
    const grip = e.target.closest?.("[data-drag]");
    if (!grip) return;
    dragPath = grip.dataset.drag;
    const row = rowOf(grip);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", dragPath);
    if (row) { e.dataTransfer.setDragImage(row, 16, 16); row.classList.add("is-dragging"); }
  });
  root.addEventListener("dragover", (e) => {
    if (dragPath == null) return;
    const row = rowOf(e.target);
    if (!row || row.dataset.path === dragPath || parentOf(row.dataset.path) !== parentOf(dragPath)) return;
    e.preventDefault(); // autorise le dépôt
    root.querySelectorAll(".is-drop").forEach((n) => n.classList.remove("is-drop"));
    row.classList.add("is-drop");
  });
  root.addEventListener("drop", (e) => {
    const row = rowOf(e.target);
    if (row && dropOn(row.dataset.path)) e.preventDefault();
  });
  root.addEventListener("dragend", () => { dragPath = null; clearMarks(); });
}

// --- Entrée -----------------------------------------------------------------

let initialized = false;
export function initPlanner() {
  if (initialized) return;
  initialized = true;
  root = document.getElementById("planner-root");
  if (!root) return;
  plan = readStoredPlan() || newPlanFrom("threshold");
  readSlot();
  root.addEventListener("change", onChange);
  root.addEventListener("click", onClick);
  initDragAndDrop();
  render();
  loadContext();
}
