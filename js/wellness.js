// js/wellness.js
import { api } from "./api.js";
import { renderLineChart } from "./charts.js";
import { updateReadinessWellness } from "./readiness.js";
import { updateKpiData } from "./kpi.js";
import { t, getLocale } from "./i18n.js";

// Même principe que renderTrendChart, pour la durée de sommeil des
// dernières nuits (triées du plus ancien au plus récent).
function renderSleepTrend(nights) {
  const trendCard = document.getElementById("trend-sleep-card");
  const trendHint = document.getElementById("trend-sleep-hint");
  const recent = nights.slice(0, 8).reverse();
  const items = recent.map((n) => ({
    value: (n.entryData?.duration || 0) / 3600,
    label: new Date(n.entryData?.bedtimeStart || n.timestamp).toLocaleDateString(getLocale(), { day: "2-digit", month: "2-digit" }),
  }));
  const sleepColor = getComputedStyle(document.documentElement).getPropertyValue("--route").trim() || "#4fd1c0";
  renderLineChart(trendCard, items, { color: sleepColor, formatValue: (v) => `${v.toFixed(1)} h` });
  if (trendHint) trendHint.textContent = items.length ? t("Heures dormies des 8 dernières nuits") : "";
}

export async function loadWellness() {
  try {
    // Fenêtre de 2 jours : suffit pour le cumul « aujourd'hui », même autour de minuit.
    const activitySince = Date.now() - 2 * 86400000;
    const [sleep, recovery, activity] = await Promise.all([
      api("/api/wellness/sleep").catch(() => []),
      api("/api/wellness/recovery").catch(() => []),
      api(`/api/wellness/activity?since=${activitySince}`).catch(() => null),
    ]);

    // Les entrées de sommeil "réelles" (pas les siestes) triées par
    // heure de coucher, on prend la plus récente.
    const nights = (sleep || [])
      .filter((entry) => !entry.entryData?.isNap)
      .sort((a, b) => new Date(b.entryData?.bedtimeStart || b.timestamp) - new Date(a.entryData?.bedtimeStart || a.timestamp));
    const lastNight = nights[0]?.entryData;
    renderSleepTrend(nights);

    // La récupération est envoyée par intervalles de 30 min : on
    // prend la mesure la plus récente.
    const recoveryEntries = [...(recovery || [])].sort(
      (a, b) => new Date(b.timestamp) - new Date(a.timestamp)
    );
    const lastRecovery = recoveryEntries[0]?.entryData;

    updateReadinessWellness({
      recovery: lastRecovery?.balance ?? null,
      sleepDuration: lastNight?.duration ?? null,
      sleepQuality: lastNight?.quality ?? null,
    });

    updateKpiData({ recovery: lastRecovery ?? null, sleepNight: lastNight ?? null, activity: Array.isArray(activity) ? activity : null });
  } catch (err) {
    updateKpiData({ error: err.message });
  }
}
