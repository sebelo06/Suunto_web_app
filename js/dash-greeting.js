// js/dash-greeting.js
//
// En-tête de page (surtitre + titre + sous-titre), propre à chaque espace :
//   - Aujourd'hui : date du jour + recommandation (fournie par readiness.js) ;
//   - Journal, Progression, Itinéraires, Planifier : nom de l'espace + une
//     ligne d'explication, comme sur la maquette ;
//   - séance ouverte : nom et date de la séance (workout-detail.js).
// Module sans dépendance (hors i18n) pour éviter un cycle d'imports.
import { t, getLocale } from "./i18n.js";

const dashGreetingTitle = document.getElementById("dash-greeting-title");
const dashDate = document.getElementById("dash-date");
const dashSubtitle = document.getElementById("dash-subtitle");

const SECTIONS = {
  sessions: { title: () => t("Journal"), subtitle: () => t("Toutes tes séances, de la plus récente à la plus ancienne.") },
  evolution: { title: () => t("Progression"), subtitle: () => t("12 dernières périodes, comparées aux précédentes.") },
  itinerary: { title: () => t("Itinéraires"), subtitle: () => t("Clique sur la carte pour poser des points. Le tracé suit les chemins.") },
  planner: { title: () => t("Planifier une séance"), subtitle: () => t("Construis ta séance, vois son effet sur ta charge, puis exporte-la.") },
};

// Titre d'accueil calculé à partir de la forme du jour ; null tant qu'il
// n'est pas connu (on affiche alors « Bon retour »).
let homeHeadline = null;
let section = "tracking";
// Vrai quand une séance ouverte occupe l'en-tête : la forme du jour ne doit
// pas écraser son titre si elle se recalcule entre-temps.
let overridden = false;

function paint(eyebrow, title, subtitle) {
  dashDate.textContent = eyebrow;
  dashDate.hidden = !eyebrow;
  dashGreetingTitle.textContent = title;
  if (dashSubtitle) {
    dashSubtitle.textContent = subtitle;
    dashSubtitle.hidden = !subtitle;
  }
}

// En-tête de l'espace courant (après un changement d'espace ou la fermeture
// d'une séance).
export function resetDashGreeting() {
  overridden = false;
  const s = SECTIONS[section];
  if (s) {
    paint("", s.title(), s.subtitle());
  } else {
    paint(new Date().toLocaleDateString(getLocale(), { weekday: "long", day: "numeric", month: "long" }), homeHeadline || t("Bon retour"), "");
  }
}

export function setDashSection(tab) {
  section = tab;
  resetDashGreeting();
}

export function setDashGreeting(title, dateText) {
  overridden = true;
  paint(dateText, title, "");
}

export function setHomeHeadline(text) {
  homeHeadline = text || null;
  if (!overridden && !SECTIONS[section]) dashGreetingTitle.textContent = homeHeadline || t("Bon retour");
}
