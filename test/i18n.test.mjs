// Couverture de la traduction : chaque texte français affiché doit avoir son
// équivalent anglais, avec les mêmes {paramètres}. Analyse statique du code :
// pas de DOM nécessaire.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { en } from "../js/locales/en.js";
import { t, fmt } from "../js/i18n.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

const STRING = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g;
const unescape = (s) => s.replace(/\\(["'`\\])/g, "$1");

// Contenu (entre parenthèses équilibrées) de chaque appel t(…) du source.
function tCalls(src) {
  const calls = [];
  const re = /(?<![\w.$])t\(/g;
  let m;
  while ((m = re.exec(src))) {
    let depth = 1;
    let i = re.lastIndex;
    let quote = null;
    for (; i < src.length && depth; i++) {
      const c = src[i];
      if (quote) {
        if (c === "\\") i++;
        else if (c === quote) quote = null;
      } else if (c === '"' || c === "'" || c === "`") quote = c;
      else if (c === "(") depth++;
      else if (c === ")") depth--;
    }
    calls.push(src.slice(re.lastIndex, i - 1));
  }
  return calls;
}

// Textes à traduire d'un appel : tous les littéraux avant l'objet de paramètres.
function keysOf(args) {
  const head = args.split(/,\s*\{/)[0];
  const keys = [];
  for (const m of head.matchAll(STRING)) {
    const text = unescape(m[1] ?? m[2] ?? m[3]);
    if (/[A-Za-zÀ-ÿ]/.test(text)) keys.push(text);
  }
  return keys;
}

// Littéraux de code (comparaisons) qui apparaissent dans un t(cond ? … : …) sans être traduits.
const CODE_LITERALS = new Set(["all", "user"]);

const params = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

test("tous les t(\"…\") du code ont une traduction anglaise", () => {
  const missing = [];
  for (const file of readdirSync(join(root, "js")).filter((f) => f.endsWith(".js") && f !== "i18n.js")) {
    for (const args of tCalls(read(join("js", file)))) {
      for (const key of keysOf(args)) if (!(key in en) && !CODE_LITERALS.has(key)) missing.push(`${file}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("le HTML statique est entièrement traduit", () => {
  const html = read("index.html").replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)[\s\S]*?<\/\1>/g, "");
  const texts = new Set();
  for (const m of html.matchAll(/>([^<>]+)</g)) texts.add(m[1].replace(/\s+/g, " ").trim());
  for (const m of html.matchAll(/\s(?:title|aria-label|placeholder|content)="([^"]+)"/g)) texts.add(m[1]);
  for (const m of html.matchAll(/<input[^>]*type="text"[^>]*value="([^"]+)"/g)) texts.add(m[1]);
  const decode = (s) => s.replace(/&amp;/g, "&");
  const missing = [...texts]
    .map(decode)
    .filter((s) => /[A-Za-zÀ-ÿ]{3}/.test(s))
    .filter((s) => !/^(https?:|data:|width=|SUUNTO$|S$|FR$|EN$|Email$|Zone \d$)/.test(s) && !(s in en));
  // Valeurs techniques (méta, URL, identifiants) qui ne s'affichent pas.
  const technical = new Set(["utf-8", "website", "system", "light", "dark", "hiking", "walking", "running", "cycling-road", "cycling-mountain", "http://localhost:3000", "tabpanel", "Français", "English"]);
  assert.deepEqual(missing.filter((s) => !technical.has(s)), []);
});

test("messages d'erreur du backend traduits", () => {
  const missing = [];
  const walk = (dir) =>
    readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(".js") ? [join(dir, e.name)] : []
    );
  for (const file of walk("src").filter((f) => f !== join("src", "config.js"))) { // config.js : erreur de démarrage serveur, jamais affichée dans l'UI
    const src = read(file);
    for (const m of src.matchAll(/(?:error:\s*|new Error\()\s*"((?:[^"\\]|\\.)*)"/g)) {
      if (/[éèêàùçôî']|\s/.test(m[1]) && !(m[1] in en)) missing.push(`${file}: ${m[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("mêmes {paramètres} en français et en anglais", () => {
  const bad = Object.entries(en).filter(([fr, eng]) => params(fr) !== params(eng));
  assert.deepEqual(bad, []);
});

test("t() : interpolation et repli sur le français", () => {
  assert.equal(t("Pas de clé inconnue {n}", { n: 3 }), "Pas de clé inconnue 3");
  assert.equal(t("Distance"), "Distance");
  assert.equal(fmt(1234.5, 1), (1234.5).toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
});
