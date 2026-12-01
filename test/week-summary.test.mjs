// Carte « Cette semaine » : découpage lundi → dimanche en heure locale et
// comparaison à la moyenne des semaines précédentes.
import test from "node:test";
import assert from "node:assert/strict";
import { summarizeWeek, startOfWeek, dayKey } from "../js/week-summary.js";

// Mercredi 2 décembre 2026, 18:00 (heure locale).
const NOW = new Date(2026, 11, 2, 18, 0);
const at = (y, m, d, h = 8) => new Date(y, m, d, h, 0).toISOString();
const w = (startTime, minutes, km = 0, activityId = 1) => ({ startTime, totalTime: minutes * 60, totalDistance: km * 1000, activityId });

test("la semaine commence le lundi, en heure locale", () => {
  assert.equal(dayKey(startOfWeek(NOW)), "2026-11-30");
  assert.equal(dayKey(startOfWeek(new Date(2026, 11, 6, 23, 30))), "2026-11-30"); // dimanche soir
  assert.equal(dayKey(startOfWeek(new Date(2026, 11, 7, 0, 30))), "2026-12-07"); // lundi suivant
});

test("cumule les séances de la semaine jour par jour", () => {
  const s = summarizeWeek(
    [w(at(2026, 11, 2, 7), 40, 8), w(at(2026, 10, 30, 6), 30, 6), w(at(2026, 10, 30, 19), 60, 25, 2), w(at(2026, 10, 29), 90, 18)],
    { now: NOW }
  );
  assert.deepEqual(s.days.map((d) => d.count), [2, 0, 1, 0, 0, 0, 0]);
  assert.equal(s.total.count, 3);
  assert.equal(s.total.time, 130 * 60);
  assert.equal(s.total.distance, 39000);
  // Sport principal du lundi = la plus longue séance (vélo, 60 min).
  assert.equal(s.days[0].mainActivityId, 2);
  assert.equal(s.days[2].isToday, true);
  assert.equal(s.days[3].isFuture, true);
  assert.equal(s.days[1].isFuture, false);
});

test("sans historique complet, pas de comparaison", () => {
  const s = summarizeWeek([w(at(2026, 11, 1), 60), w(at(2026, 10, 20), 60)], { now: NOW });
  assert.equal(s.average, null);
  assert.equal(s.ratio, null);
});

test("moyenne des 4 semaines précédentes", () => {
  const list = [
    w(at(2026, 11, 1), 120),  // cette semaine : 2 h
    w(at(2026, 10, 25), 180), // S-1
    w(at(2026, 10, 18), 120), // S-2
    w(at(2026, 10, 11), 60),  // S-3
    w(at(2026, 10, 4), 120),  // S-4
    w(at(2026, 9, 20), 600),  // hors fenêtre : ignorée
  ];
  const s = summarizeWeek(list, { now: NOW, historyComplete: true });
  assert.equal(s.average.weeks, 4);
  assert.equal(s.average.time, (480 * 60) / 4); // 2 h par semaine
  assert.equal(s.ratio, 1);
});

test("historique court : la moyenne porte sur les semaines réellement couvertes", () => {
  const s = summarizeWeek([w(at(2026, 11, 1), 60), w(at(2026, 10, 25), 120)], { now: NOW, historyComplete: true });
  assert.equal(s.average.weeks, 1);
  assert.equal(s.average.time, 120 * 60);
  assert.equal(s.ratio, 0.5);
});

test("nouvel usager : première séance cette semaine, pas de moyenne", () => {
  const s = summarizeWeek([w(at(2026, 11, 1), 60)], { now: NOW, historyComplete: true });
  assert.equal(s.average, null);
});

test("volume glissant 28 j comparé aux 28 j précédents", async () => {
  const { rollingVolume } = await import("../js/week-summary.js");
  const list = [
    { ...w(at(2026, 11, 1), 60, 10), totalAscent: 100 },  // période courante
    { ...w(at(2026, 10, 20), 30, 5), totalAscent: 50 },   // période courante
    { ...w(at(2026, 10, 1), 45, 8), totalAscent: 0 },     // période précédente
    w(at(2026, 9, 1), 600, 100),                          // trop ancienne : ignorée
  ];
  const r = rollingVolume(list, { now: NOW, historyComplete: true });
  assert.equal(r.current.count, 2);
  assert.equal(r.current.time, 90 * 60);
  assert.equal(r.current.distance, 15000);
  assert.equal(r.current.ascent, 150);
  assert.equal(r.previous.count, 1);
  // Historique trop court pour couvrir la période précédente : pas de comparaison.
  assert.equal(rollingVolume(list.slice(0, 2), { now: NOW, historyComplete: true }).previous, null);
  assert.equal(rollingVolume(list, { now: NOW }).previous, null);
});
