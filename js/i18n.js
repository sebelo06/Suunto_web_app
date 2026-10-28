// js/i18n.js
//
// Internationalisation FR/EN. Le français est la langue source : la clé de
// traduction EST le texte français, et js/locales/en.js associe chaque clé à
// sa version anglaise. Une clé absente du dictionnaire s'affiche telle quelle
// (en français), ce qui ne casse jamais l'interface.
//
//   t("Dernières séances")                  → "Latest workouts" (en)
//   t("{n} séances", { n: 3 })              → "3 workouts" (en)
//
// Le HTML statique est traduit au chargement par applyStaticTranslations()
// (texte + title / aria-label / placeholder / content). Le changement de
// langue recharge la page : plus simple et plus sûr que de re-rendre chaque
// widget (graphiques, cartes Leaflet) à chaud.
import { en } from "./locales/en.js";

const STORAGE_KEY = "suunto-lang";
const LOCALES = { fr: "fr-FR", en: "en-GB" };
const DICTIONARIES = { en };

function detectLang() {
  // Hors navigateur (tests sous Node) : langue source, pour des résultats déterministes.
  if (typeof document === "undefined") return "fr";
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "fr" || saved === "en") return saved;
  } catch { /* stockage indisponible : on retombe sur la langue du navigateur */ }
  const nav = (navigator.languages && navigator.languages[0]) || navigator.language || "fr";
  return nav.toLowerCase().startsWith("fr") ? "fr" : "en";
}

const lang = detectLang();

export function getLang() {
  return lang;
}

// Locale BCP 47 pour toLocaleDateString / toLocaleString.
export function getLocale() {
  return LOCALES[lang];
}

// Nombre formaté selon la langue (virgule décimale en français, point en anglais).
export function fmt(value, digits = 0) {
  return Number(value).toLocaleString(LOCALES[lang], { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function t(key, params) {
  const dict = DICTIONARIES[lang];
  let text = (dict && dict[key]) || key;
  if (params && typeof params === "object") {
    text = text.replace(/\{(\w+)\}/g, (m, name) => (name in params ? params[name] : m));
  }
  return text;
}

// Sépare "  texte  " en [espaces avant, texte, espaces après] pour ne
// remplacer que le texte et conserver l'indentation du HTML.
function translateText(raw) {
  const match = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
  const core = match[2];
  if (!core) return raw;
  const translated = t(core);
  return translated === core ? raw : match[1] + translated + match[3];
}

const TRANSLATED_ATTRIBUTES = ["title", "aria-label", "placeholder", "alt"];

// Traduit un sous-arbre DOM déjà présent dans le HTML. N'agit qu'en anglais :
// le HTML source est en français.
export function applyStaticTranslations(root = document) {
  if (lang === "fr") return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const tag = node.parentElement && node.parentElement.tagName;
      return tag === "SCRIPT" || tag === "STYLE" ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach((node) => {
    node.nodeValue = translateText(node.nodeValue);
  });

  const scope = root.querySelectorAll ? root : document;
  // Valeur par défaut des champs texte (ex. nom d'itinéraire pré-rempli).
  scope.querySelectorAll('input[type="text"][value]').forEach((input) => {
    const translated = translateText(input.getAttribute("value"));
    input.setAttribute("value", translated);
    input.value = translated;
  });
  TRANSLATED_ATTRIBUTES.forEach((attr) => {
    scope.querySelectorAll(`[${attr}]`).forEach((el) => {
      el.setAttribute(attr, translateText(el.getAttribute(attr)));
    });
  });
}

function syncLangSwitch() {
  document.querySelectorAll("[data-lang-choice]").forEach((btn) => {
    const on = btn.dataset.langChoice === lang;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-pressed", String(on));
  });
}

export function initI18n() {
  document.documentElement.setAttribute("lang", lang);
  if (lang === "en") {
    document.title = t(document.title);
    document.querySelectorAll('meta[name="description"], meta[property="og:title"], meta[property="og:description"]').forEach((meta) => {
      meta.setAttribute("content", t(meta.getAttribute("content")));
    });
  }
  applyStaticTranslations();
  syncLangSwitch();

  // Plusieurs sélecteurs coexistent (connexion + bandeau du tableau de bord).
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-lang-choice]");
    if (!btn || btn.dataset.langChoice === lang) return;
    try { localStorage.setItem(STORAGE_KEY, btn.dataset.langChoice); } catch { /* ignore */ }
    location.reload();
  });
}
