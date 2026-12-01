// js/week-summary.js
//
// Résumé de la semaine en cours pour la carte « Cette semaine » de l'écran
// Aujourd'hui. Module PUR (ni DOM ni réseau) : testé sous Node.
//
// La semaine commence le lundi, en heure locale. Faute d'objectif hebdo saisi
// par l'usager, on compare à la moyenne des 4 semaines complètes précédentes —
// la référence « habituelle » la plus honnête dont on dispose. La durée sert de
// mesure principale : contrairement à la distance, elle a un sens pour tous les
// sports (vélo, course, ski…) et se cumule sans les mélanger.

export const COMPARE_WEEKS = 4;
const DAY_MS = 86400000;

// Clé de jour en date LOCALE (toISOString passerait en UTC et décalerait d'un
// jour les séances matinales en UTC+1/+2).
export function dayKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Lundi 00:00 (heure locale) de la semaine contenant `date`.
export function startOfWeek(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n); // setDate gère les changements d'heure, contrairement à +n*DAY_MS
  return d;
}

// workouts : séances { startTime, totalTime (s), totalDistance (m), activityId }.
// historyComplete : vrai si `workouts` couvre bien les COMPARE_WEEKS semaines
// précédentes (ou tout l'historique) ; sinon la comparaison serait faussée par
// une liste tronquée et on la renvoie à null.
export function summarizeWeek(workouts, { now = new Date(), historyComplete = false } = {}) {
  const weekStart = startOfWeek(now);
  const todayKey = dayKey(now);

  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    const key = dayKey(date);
    return {
      date,
      key,
      isToday: key === todayKey,
      isFuture: date > now && key !== todayKey,
      count: 0,
      time: 0,
      distance: 0,
      mainActivityId: null, // sport de la plus longue séance du jour
    };
  });
  const byKey = new Map(days.map((d) => [d.key, d]));
  const longestOfDay = new Map();

  const compareStart = addDays(weekStart, -7 * COMPARE_WEEKS);
  let previousTime = 0;
  let previousDistance = 0;
  let previousCount = 0;
  let oldestMs = Infinity;

  for (const w of workouts || []) {
    const start = new Date(w.startTime);
    const ms = start.getTime();
    if (Number.isNaN(ms)) continue;
    oldestMs = Math.min(oldestMs, ms);
    const time = w.totalTime || 0;
    const distance = w.totalDistance || 0;

    const day = byKey.get(dayKey(start));
    if (day) {
      day.count += 1;
      day.time += time;
      day.distance += distance;
      if (time >= (longestOfDay.get(day.key) ?? -1)) {
        longestOfDay.set(day.key, time);
        day.mainActivityId = w.activityId ?? null;
      }
    } else if (start >= compareStart && start < weekStart) {
      previousTime += time;
      previousDistance += distance;
      previousCount += 1;
    }
  }

  const total = days.reduce(
    (acc, d) => ({ count: acc.count + d.count, time: acc.time + d.time, distance: acc.distance + d.distance }),
    { count: 0, time: 0, distance: 0 }
  );

  // Pas de moyenne sans historique fiable, ni pour un nouvel usager dont la
  // toute première séance date de cette semaine (moyenne nulle → % absurde).
  let average = null;
  if (historyComplete && oldestMs < weekStart.getTime()) {
    // Semaines réellement couvertes : un historique de 2 semaines ne doit pas
    // être divisé par 4.
    const coveredWeeks = Math.min(COMPARE_WEEKS, Math.max(1, Math.ceil((weekStart.getTime() - oldestMs) / (7 * DAY_MS))));
    average = {
      weeks: coveredWeeks,
      time: previousTime / coveredWeeks,
      distance: previousDistance / coveredWeeks,
      count: previousCount / coveredWeeks,
    };
  }

  // Avancement par rapport à la moyenne (1 = semaine moyenne atteinte).
  const ratio = average && average.time > 0 ? total.time / average.time : null;

  return { weekStart, days, total, average, ratio };
}

// Volume glissant des `days` derniers jours (jusqu'à `now` inclus) comparé aux
// `days` jours précédents — tuiles « Combien je m'entraîne ? » de Progression.
// `previous` vaut null quand l'historique ne couvre pas la période précédente
// en entier (le delta serait faussement positif).
export function rollingVolume(workouts, { days = 28, now = new Date(), historyComplete = false } = {}) {
  const end = now.getTime();
  const start = end - days * DAY_MS;
  const prevStart = start - days * DAY_MS;
  const empty = () => ({ time: 0, distance: 0, ascent: 0, count: 0 });
  const current = empty();
  const previous = empty();
  let oldest = Infinity;
  for (const w of workouts || []) {
    const ms = new Date(w.startTime).getTime();
    if (Number.isNaN(ms) || ms > end) continue;
    oldest = Math.min(oldest, ms);
    const bucket = ms >= start ? current : ms >= prevStart ? previous : null;
    if (!bucket) continue;
    bucket.time += w.totalTime || 0;
    bucket.distance += w.totalDistance || 0;
    bucket.ascent += w.totalAscent || 0;
    bucket.count += 1;
  }
  const covered = historyComplete && oldest <= prevStart + DAY_MS;
  return { days, current, previous: covered ? previous : null };
}
