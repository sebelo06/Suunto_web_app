// Vérifie guide.json contre les contraintes de la doc SuuntoPlus Guide
// (apizone.suunto.com/suuntoplus-guide-description). Ce n'est PAS le validateur
// officiel : il ne couvre que les règles documentées (tailles, types, imbrication).
const fs = require("fs");
const guide = JSON.parse(fs.readFileSync(__dirname + "/guide.json", "utf8"));
const errors = [];
const len = (v, lo, hi, label) => {
  if (typeof v !== "string" || v.length < lo || v.length > hi) errors.push(`${label}: chaîne de ${lo} à ${hi} caractères requise (reçu ${v == null ? "rien" : v.length})`);
};

if (guide.type !== "sequence") errors.push('type doit valoir "sequence"');
if (guide.usage !== "workout") errors.push('usage doit valoir "workout"');
len(guide.name, 1, 60, "name");
len(guide.description, 1, 256, "description");
len(guide.shortDescription, 1, 23, "shortDescription");
len(guide.owner, 1, 64, "owner");
len(guide.url, 1, 256, "url");
if (guide.externalId != null) len(guide.externalId, 1, 64, "externalId");
if (guide.localDate != null && !/^\d{4}-\d{2}-\d{2}$/.test(guide.localDate)) errors.push("localDate: format yyyy-MM-dd");
if (!Array.isArray(guide.steps) || guide.steps.length < 1 || guide.steps.length > 1000) errors.push("steps: 1 à 1000 étapes");

const ids = new Set();
const collect = (steps) => steps.forEach((s) => { if (s.id) ids.add(s.id); if (s.type === "repeat") collect(s.steps || []); });
collect(guide.steps || []);

function checkFields(step, path) {
  if (step.title != null && step.title.length > 13) errors.push(`${path}.title: 13 caractères max (${step.title.length})`);
  if (step.id != null) len(step.id, 1, 64, `${path}.id`);
  if (!Array.isArray(step.fields) || !step.fields.length) errors.push(`${path}.fields: au moins un champ`);
  (step.fields || []).forEach((f, i) => {
    if (f.title != null && f.title.length > 12) errors.push(`${path}.fields[${i}].title: 12 caractères max`);
    if (f.type === "text" && f.value.length > 54) errors.push(`${path}.fields[${i}]: texte > 54 caractères`);
    if (f.type?.startsWith("target") && !(f.min <= f.value && f.value <= f.max)) errors.push(`${path}.fields[${i}]: min <= value <= max attendu`);
  });
  (step.transitions || []).forEach((t, i) => {
    if (!t.condition?.type) errors.push(`${path}.transitions[${i}]: condition.type manquant`);
    if (t.stepId && !ids.has(t.stepId)) errors.push(`${path}.transitions[${i}]: stepId "${t.stepId}" inconnu`);
  });
  const n = step.notification;
  if (n && (n.title.length > 13 || n.text.length > 54)) errors.push(`${path}.notification: titre 13 / texte 54 caractères max`);
  // Jeu de caractères de la montre limité : on signale les accents par prudence.
  if (/[^\x20-\x7E]/.test(JSON.stringify([step.title, step.notification, step.fields.map((f) => f.title)]))) errors.push(`${path}: caractères non ASCII dans ce qui s'affiche sur la montre (risque d'affichage)`);
}

(guide.steps || []).forEach((s, i) => {
  const path = `steps[${i}]`;
  if (s.type === "fields") checkFields(s, path);
  else if (s.type === "repeat") {
    if (!Number.isInteger(s.times) || s.times < 1 || s.times > 100) errors.push(`${path}.times: 1 à 100`);
    (s.steps || []).forEach((c, j) => (c.type === "fields" ? checkFields(c, `${path}.steps[${j}]`) : errors.push(`${path}.steps[${j}]: seuls les steps "fields" sont permis dans un repeat (pas d'imbrication)`)));
  } else errors.push(`${path}: type inconnu "${s.type}"`);
});

console.log(errors.length ? "✗ " + errors.length + " problème(s) :\n - " + errors.join("\n - ") : "✓ guide.json conforme aux règles documentées");
process.exit(errors.length ? 1 : 0);
