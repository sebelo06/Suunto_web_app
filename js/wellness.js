// js/wellness.js
//
// Données 24/7 (sommeil, récupération) : alimentent la forme du jour
// (readiness.js) et la carte « Sommeil · 7 nuits » d'Aujourd'hui (today.js).
import { api } from "./api.js";
import { updateReadinessWellness } from "./readiness.js";
import { renderSleepCard } from "./today.js";

export async function loadWellness() {
  try {
    const [sleep, recovery] = await Promise.all([
      api("/api/wellness/sleep").catch(() => []),
      api("/api/wellness/recovery").catch(() => []),
    ]);

    // Les entrées de sommeil "réelles" (pas les siestes) triées par
    // heure de coucher, de la plus récente à la plus ancienne.
    const nights = (sleep || [])
      .filter((entry) => !entry.entryData?.isNap)
      .sort((a, b) => new Date(b.entryData?.bedtimeStart || b.timestamp) - new Date(a.entryData?.bedtimeStart || a.timestamp));
    const lastNight = nights[0]?.entryData;
    renderSleepCard(nights.map((n) => n.entryData));

    // La récupération est envoyée par intervalles de 30 min : on
    // prend la mesure la plus récente.
    const recoveryEntries = [...(recovery || [])].sort(
      (a, b) => new Date(b.timestamp) - new Date(a.timestamp)
    );
    const lastRecovery = recoveryEntries[0]?.entryData;

    // VFC de référence : moyenne des 7 nuits précédant la dernière, pour
    // afficher l'écart du jour (+4, −6…) plutôt qu'un chiffre isolé.
    const prevHrv = nights.slice(1, 8).map((n) => n.entryData?.avgHrv).filter((v) => Number.isFinite(v) && v > 0);
    const hrvBase = prevHrv.length >= 3 ? prevHrv.reduce((a, b) => a + b, 0) / prevHrv.length : null;

    updateReadinessWellness({
      recovery: lastRecovery?.balance ?? null,
      sleepDuration: lastNight?.duration ?? null,
      sleepQuality: lastNight?.quality ?? null,
      hrv: Number.isFinite(lastNight?.avgHrv) && lastNight.avgHrv > 0 ? lastNight.avgHrv : null,
      hrvBase,
      restHr: Number.isFinite(lastNight?.hrMin) && lastNight.hrMin > 0 ? lastNight.hrMin : null,
    });
  } catch (err) {
    // La forme du jour se calcule alors sur la seule charge d'entraînement.
    renderSleepCard(null, err.message);
    updateReadinessWellness();
  }
}
