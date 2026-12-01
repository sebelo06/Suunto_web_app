// js/charts.js
//
// Petit graphique en courbe (SVG fait maison, sans librairie) avec
// aire dégradée sous la ligne, partagé par les tendances distance/sommeil
// et l'onglet Évolution.
import { icon } from "./icons.js";
import { t } from "./i18n.js";

// Lisse une série de points [x,y] via une spline Catmull-Rom convertie en
// courbes de Bézier cubiques. Contrairement à l'astuce des points milieux, la
// courbe passe exactement par chaque mesure et suit la pente locale, ce qui
// donne un tracé plus naturel et moins ondulant. `tension` (0 = anguleux,
// 1 = très lisse) est volontairement bas pour rester proche des données.
function buildSmoothPath(points, tension = 0.6) {
  if (points.length < 2) return points.length ? `M ${points[0][0]} ${points[0][1]}` : "";
  const k = tension / 6;
  let d = `M ${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) * k;
    const c1y = p1[1] + (p2[1] - p0[1]) * k;
    const c2x = p2[0] - (p3[0] - p1[0]) * k;
    const c2y = p2[1] - (p3[1] - p1[1]) * k;
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
  }
  return d;
}

// Courbe de fréquence cardiaque au fil d'une séance. Différent de
// renderLineChart : beaucoup d'échantillons (donc pas de point par mesure),
// axe X temporel en mm:ss, et baseline calée sur la FC min plutôt que 0.
// `samples` = [{ t: secondes écoulées, hr: bpm }]. Retourne false si rien à tracer.
export function renderHrChart(container, samples, { color }) {
  if (!container) return false;
  const pts = (samples || []).filter((s) => Number.isFinite(s.hr) && s.hr > 0 && Number.isFinite(s.t));
  if (pts.length < 2) { container.innerHTML = ""; return false; }

  const width = Math.max(container.clientWidth || 320, 200);
  const height = 150;
  const padTop = 16, padBottom = 22, padRight = 10;

  const hrs = pts.map((p) => p.hr);
  const hrMax = Math.max(...hrs), hrMin = Math.min(...hrs);
  const yMax = hrMax + 4, yMin = Math.max(0, hrMin - 4);
  const range = Math.max(yMax - yMin, 1);
  const mid = Math.round((yMax + yMin) / 2);

  const yLabels = [Math.round(yMax), mid, Math.round(yMin)];
  const padLeft = Math.min(56, Math.max(...yLabels.map((s) => String(s).length)) * 6 + 16);
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const tMin = pts[0].t, tMax = pts[pts.length - 1].t;
  const tRange = Math.max(tMax - tMin, 1);

  const xy = pts.map((p) => [
    padLeft + ((p.t - tMin) / tRange) * plotW,
    padTop + (1 - (p.hr - yMin) / range) * plotH,
  ]);

  const linePath = buildSmoothPath(xy);
  const baseY = padTop + plotH;
  const areaPath = `${linePath} L ${xy[xy.length - 1][0].toFixed(1)} ${baseY} L ${xy[0][0].toFixed(1)} ${baseY} Z`;
  const gid = `hr-${Math.random().toString(36).slice(2, 9)}`;

  const gridYs = [yMax, (yMax + yMin) / 2, yMin].map((v) => padTop + (1 - (v - yMin) / range) * plotH);
  const grid = gridYs
    .map(
      (y, i) => `
      <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}" stroke="var(--panel-line)" stroke-width="1" stroke-dasharray="3,3" />
      <text x="${(padLeft - 8).toFixed(1)}" y="${y.toFixed(1)}" text-anchor="end" dominant-baseline="middle" class="chart-tick">${yLabels[i]}</text>`
    )
    .join("");

  const fmtT = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  const nTicks = 4;
  const xticks = Array.from({ length: nTicks + 1 }, (_, i) => {
    const x = padLeft + (plotW * i) / nTicks;
    return `<text x="${x.toFixed(1)}" y="${height - 6}" text-anchor="${i === 0 ? "start" : i === nTicks ? "end" : "middle"}" class="chart-tick">${fmtT((tRange * i) / nTicks)}</text>`;
  }).join("");

  // Marqueur au pic de FC (repère utile sans surcharger la courbe de points).
  const maxIdx = hrs.indexOf(hrMax);
  const [mx, my] = xy[maxIdx];
  const peak = `<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="3.5" fill="${color}" stroke="var(--bg-elevated)" stroke-width="2"><title>${t("Pic {hr} bpm à {time}", { hr: hrMax, time: fmtT(pts[maxIdx].t - tMin) })}</title></circle>`;

  container.innerHTML = `
    <svg class="trend-svg" style="height:${height}px;" viewBox="0 0 ${width} ${height}" role="img" aria-label="${t("Fréquence cardiaque : minimum {min} bpm, maximum {max} bpm, pic à {time}", { min: Math.round(hrMin), max: hrMax, time: fmtT(pts[maxIdx].t - tMin) })}">
      <defs>
        <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.32" />
          <stop offset="100%" stop-color="${color}" stop-opacity="0" />
        </linearGradient>
      </defs>
      ${grid}
      <path d="${areaPath}" fill="url(#${gid})" stroke="none" />
      <path d="${linePath}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
      ${peak}
      ${xticks}
    </svg>
  `;
  return true;
}

export function renderLineChart(container, items, { color, formatValue }) {
  if (!container) return;
  if (!items.length) {
    container.innerHTML = `<div class="empty"><span class="empty-icon">${icon("trendingUp", 28)}</span>${t("Pas encore assez de données pour une tendance.")}</div>`;
    return;
  }

  // Onglet masqué : largeur nulle. On dessine avec une largeur par défaut, puis
  // on redessine dès que le conteneur devient visible (sinon le SVG, mis à
  // l'échelle, aurait des étiquettes démesurées).
  container._chartObserver?.disconnect();
  if (!container.clientWidth && typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => {
      if (!container.clientWidth) return;
      ro.disconnect();
      renderLineChart(container, items, { color, formatValue });
    });
    ro.observe(container);
    container._chartObserver = ro;
  }

  const width = Math.max(container.clientWidth || 320, 200);
  const height = 130;
  const padTop = 16, padBottom = 16, padRight = 10;
  const values = items.map((it) => it.value);
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = Math.max(max - min, 1);
  const mid = (max + min) / 2;

  // Échelle de valeurs sur la gauche (min / milieu / max), pour donner un
  // ordre de grandeur au tracé plutôt qu'une courbe sans repère.
  const yLabels = [max, mid, min].map((v) => formatValue(v));
  const padLeft = Math.min(64, Math.max(...yLabels.map((s) => s.length)) * 6 + 14);

  const stepX = items.length > 1 ? (width - padLeft - padRight) / (items.length - 1) : 0;

  const points = items.map((it, i) => {
    const x = padLeft + stepX * i;
    const y = padTop + (1 - (it.value - min) / range) * (height - padTop - padBottom);
    return [x, y];
  });

  const linePath = buildSmoothPath(points);
  const baseY = height - 6;
  const areaPath = `${linePath} L ${points[points.length - 1][0]} ${baseY} L ${points[0][0]} ${baseY} Z`;
  const gradientId = `grad-${Math.random().toString(36).slice(2, 9)}`;

  const gridYs = [max, mid, min].map((v) => padTop + (1 - (v - min) / range) * (height - padTop - padBottom));
  const grid = gridYs
    .map(
      (y, i) => `
      <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}" stroke="var(--panel-line)" stroke-width="1" stroke-dasharray="3,3" />
      <text x="${(padLeft - 8).toFixed(1)}" y="${y.toFixed(1)}" text-anchor="end" dominant-baseline="middle" class="chart-tick">${yLabels[i]}</text>`
    )
    .join("");

  const dots = points
    .map(([x, y], i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="${color}" stroke="var(--bg-elevated)" stroke-width="2"><title>${items[i].label} · ${formatValue(items[i].value)}</title></circle>`)
    .join("");

  // Au-delà d'une poignée de points, afficher toutes les étiquettes d'axe X les
  // rend illisibles : on n'en garde qu'une poignée régulièrement espacée (la
  // date exacte de chaque point reste lisible via l'infobulle du point).
  // Le nombre d'étiquettes suit la largeur du tracé (~1 tous les 56 px) : sur
  // une carte étroite, 8 dates côte à côte se chevauchent.
  const maxXLabels = Math.max(2, Math.min(8, Math.floor((width - padLeft - padRight) / 56)));
  const labelEvery = Math.max(1, Math.ceil(items.length / maxXLabels));
  const last = items.length - 1;
  const shownX = new Set();
  for (let i = 0; i <= last; i += labelEvery) shownX.add(i);
  // La dernière date est toujours affichée ; si elle tombe trop près de la
  // précédente, c'est la précédente qui cède sa place.
  const prevShown = last - (last % labelEvery);
  if (prevShown !== last && last - prevShown < labelEvery * 0.6) shownX.delete(prevShown);
  shownX.add(last);

  container.innerHTML = `
    <svg class="trend-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${t("Tendance sur {n} points : de {from} ({fromLabel}) à {to} ({toLabel}), minimum {min}, maximum {max}", { n: items.length, from: formatValue(items[0].value), fromLabel: items[0].label, to: formatValue(items[items.length - 1].value), toLabel: items[items.length - 1].label, min: formatValue(min), max: formatValue(max) })}">
      <defs>
        <linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.32" />
          <stop offset="100%" stop-color="${color}" stop-opacity="0" />
        </linearGradient>
      </defs>
      ${grid}
      <path d="${areaPath}" fill="url(#${gradientId})" stroke="none" />
      <path d="${linePath}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
      ${dots}
    </svg>
    <div class="trend-x-labels" style="padding-left:${padLeft}px; padding-right:${padRight}px;">${items.map((it, i) => `<span>${shownX.has(i) ? it.label : ""}</span>`).join("")}</div>
  `;
}

// Graphique de la maquette Progression : une métrique en barres (échelle
// depuis 0) et, en option, une seconde en courbe (échelle propre, min → max).
// `bars` / `line` : { label, color, format, values[] } — valeurs null = trou.
// Dessin en coordonnées fixes (viewBox étiré) : les étiquettes restent en HTML
// pour garder une taille de texte lisible quelle que soit la largeur.
export function renderComboChart(container, { labels, bars, line = null }) {
  if (!container) return;
  const n = labels.length;
  if (!n || bars.values.every((v) => v == null || v === 0)) {
    container.innerHTML = `<div class="empty"><span class="empty-icon">${icon("trendingUp", 28)}</span>${t("Pas encore assez de données pour une tendance.")}</div>`;
    return;
  }
  const W = 1000, H = 200, TOP = 12;
  const slot = W / n;
  const barW = Math.min(56, slot * 0.58);
  const maxBar = Math.max(...bars.values.map((v) => v ?? 0), 1e-9);
  const barY = (v) => H - (v / maxBar) * (H - TOP);
  const last = n - 1;

  const rects = bars.values.map((v, i) => {
    if (!v) return "";
    const x = i * slot + (slot - barW) / 2;
    const y = barY(v);
    const fill = i === last ? bars.color : "var(--chart-bar)";
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${(H - y).toFixed(1)}" rx="6" fill="${fill}"><title>${labels[i]} · ${bars.format(v)}</title></rect>`;
  }).join("");

  let linePath = "";
  if (line) {
    const vals = line.values.filter((v) => v != null);
    if (vals.length >= 2) {
      const lo = Math.min(...vals), hi = Math.max(...vals);
      const pad = (hi - lo) * 0.15 || Math.abs(hi) * 0.05 || 1;
      const ly = (v) => TOP + (1 - (v - (lo - pad)) / (hi - lo + 2 * pad)) * (H - TOP - 20);
      const pts = line.values
        .map((v, i) => (v == null ? null : `${(i * slot + slot / 2).toFixed(1)},${ly(v).toFixed(1)}`))
        .filter(Boolean);
      linePath = `<polyline points="${pts.join(" ")}" fill="none" stroke="${line.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
    }
  }

  const describe = (s) => s.values.map((v, i) => `${labels[i]} ${v == null ? "—" : s.format(v)}`).join(", ");
  container.innerHTML = `
    <div class="combo-chart">
      <div class="combo-scale"><span>${bars.format(maxBar)}</span>${line ? `<span style="color:${line.color}">${line.label}</span>` : ""}</div>
      <svg class="combo-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img"
        aria-label="${bars.label} : ${describe(bars)}${line ? `. ${line.label} : ${describe(line)}` : ""}">
        <line x1="0" y1="${H - 0.5}" x2="${W}" y2="${H - 0.5}" stroke="var(--panel-line-strong)" vector-effect="non-scaling-stroke"/>
        <line x1="0" y1="${(H + TOP) / 2}" x2="${W}" y2="${(H + TOP) / 2}" stroke="var(--panel-line)" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>
        ${rects}
        ${linePath}
      </svg>
      <div class="combo-labels" style="grid-template-columns: repeat(${n}, minmax(0, 1fr));">${labels.map((l) => `<span>${l}</span>`).join("")}</div>
    </div>`;
}
