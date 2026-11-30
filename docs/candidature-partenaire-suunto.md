# Brouillon de candidature — Suunto Partner Program / Cloud API

> **Mise à jour (novembre 2026) : dépassé.** L'accès à l'API officielle est obtenu et la migration
> est faite (commit f346a69 : OAuth 2, `/v3/workouts`, `/247samples`, `/v2/guides/files`). La section 6
> (librairie non officielle) n'est plus vraie. Gardé seulement pour les questions de la section 7,
> dont certaines restent ouvertes (cycle de vie des Guides, fin de répétition, identifiants `activities`).
>
> **Statut d'origine : brouillon, rien n'a été envoyé.** Le formulaire exact n'est pas public : les sections
> ci-dessous couvrent ce qu'une candidature d'API demande en général (description, cas d'usage,
> données, sécurité). À adapter aux vrais champs quand tu ouvriras le formulaire.

## 1. À décider / vérifier AVANT d'envoyer (français)

1. **Le point bloquant :** la FAQ de l'API Zone dit fournir l'accès « aux organisations qui construisent
   des outils pour un usage commercial ou non commercial », mais **pas pour un usage personnel** (les projets
   de loisir ne sont pas éligibles). Ton app est aujourd'hui un projet personnel, utilisé par toi seul.
   Une candidature a une chance d'aboutir seulement si le projet est **réellement** un outil destiné à d'autres
   athlètes Suunto (même gratuit et non commercial). **Ne le décris pas ainsi si ce n'est pas l'intention** :
   une fausse présentation risquerait de faire fermer l'accès. Décision à prendre : veux-tu distribuer l'app
   (gratuite, open source ?) — si non, garde les voies « éditeur » ou « récapitulatif ».
2. **Transparence sur l'état actuel :** l'app passe aujourd'hui par la librairie non officielle
   `suunto-api-wrapper` (connexion par email et mot de passe). Le brouillon ci-dessous le dit tel quel et
   annonce la migration vers l'API officielle. Tu peux choisir de le retirer, mais je te conseille de le garder :
   c'est vrai, et cela montre que l'accès officiel remplacera un contournement.
3. **Structure juridique :** la FAQ parle de « companies/organizations ». À un particulier, Suunto peut demander
   une entité ou refuser. Regarde ce que le formulaire exige (nom, site web, politique de confidentialité).
4. **Secret OAuth :** une app de bureau ne peut pas garder un secret client confidentiel. Question posée à Suunto
   en section 7.
5. **Politique de confidentialité :** prévoir une page publique (même courte) si le formulaire en demande une.
6. **Une seule app par compte** d'après la FAQ : utilise l'adresse email que tu veux associer à ce projet.

---

## 2. Application summary (English)

**Name:** Suivi Suunto *(working title — replace)*

**One-line description:** A free, local-first desktop app that lets Suunto athletes review their training
(load, recovery, sleep, per-kilometre splits) and plan structured workouts that are sent to their watch as
SuuntoPlus Guides.

**Type:** Desktop application (Electron) for macOS/Windows/Linux. No cloud service: the UI and a small HTTP
backend run together on the user's own machine, on `localhost`.

**Commercial model:** Non-commercial *(confirm)*. No advertising, no resale of data.

**Target users:** Suunto watch owners who train for running, trail and hiking and want deeper analysis than the
official app gives, and structured workouts tuned to their own recovery and training load.

## 3. Use case

1. **Training analysis** — the user connects their Suunto account; the app reads their workouts (summary, heart
   rate and GPS time series) and computes acute:chronic workload, heart-rate zone distribution, aerobic
   decoupling, efficiency trends and per-kilometre splits. All computation is local.
2. **Recovery & readiness** — sleep and recovery data feed a daily readiness indicator combined with training load.
3. **Workout planning** — the user builds a structured workout (warm-up, repeats, heart-rate targets). The app
   estimates its training load and its effect on the acute:chronic ratio, then delivers it to the watch as a
   **SuuntoPlus Guide** through the Guides endpoints, so it appears under *My SuuntoPlus Guides* on the watch.
4. **Routes** *(optional)* — routes drawn in the app exported as GPX to the user's Suunto account.

## 4. Data and scopes requested (minimum necessary)

| Purpose | Access | Notes |
|---|---|---|
| Training analysis | **Read** workouts: list, detail, heart-rate / location time series | Needed for load, zones, decoupling, splits |
| Readiness | **Read** sleep and recovery | Only nightly duration, quality, resting HR, HRV, recovery balance |
| Planning | **Write** SuuntoPlus Guides: create, update, list, delete | Only guides created by the app itself |
| Routes *(optional)* | **Write** routes (GPX) | Only if this feature ships |

No request for contacts, social data, or other users' data. Nothing is requested "just in case".

## 5. Data handling and security

- **Local-first:** workout and wellness data are fetched to the user's machine and processed there. The app has
  **no server of its own and stores no data in any cloud**.
- **Credentials:** tokens are stored only on the user's device, encrypted at rest with the operating system's secure
  store (macOS Keychain / Windows DPAPI / libsecret) through Electron `safeStorage`. Passwords are never stored.
  "Sign out" deletes the stored credential.
- **Network:** the local backend listens on `127.0.0.1` only. Apart from the Suunto API, the app calls third-party
  services **only for map features**, and only with coordinates of routes the user draws: OpenStreetMap tiles,
  BRouter (snap-to-road) and an elevation service. No workout data is sent to them.
- **Retention and deletion:** nothing is retained by the project. The user can revoke access at any time from
  their Suunto account; signing out removes the local credential.
- **Transparency:** source code available *(confirm: open source? link)*.

## 6. Current state — to be stated honestly

During development the app reads Suunto data through an **unofficial third-party library** (email and password
login). The goal of this application is to **replace that entirely with the official Cloud API (OAuth)** and to
remove the unofficial access before any distribution. The user interface and the computation layer are already
built and tested; the data-access layer is the part that would change.

## 7. Questions for Suunto

1. Is an individual developer with a **non-commercial, free, open-source desktop tool** eligible, or is a
   legal entity required? Is there a path for a project used by a small number of athletes?
2. **OAuth for a desktop app:** the app cannot keep a client secret confidential. Is a PKCE / public-client flow
   supported, or what do you recommend for installed applications?
3. **Guide package format:** the Guide documentation describes the archive as `guide.json` + `icon.png`; some
   community tooling describes `manifest.json` + `guide.json` + `icon.png`. Which is correct for the cloud API?
4. **Guide lifetime and limits** on the watch (number of guides, automatic deletion of the oldest) and the
   recommended sync window (for example the next 7 days).
5. **Activity identifiers** accepted in `guide.json` → `activities` (we omit the field today).
6. **Behaviour at the end of a repeat step** (loop and exit) when the last inner step has a transition without
   `stepId` — the documentation does not specify it.
7. **Rate limits and test access** for the developer subscription, and whether production access requires a review
   of the app.
8. Branding and attribution requirements for the app name and UI.

## 8. Checklist avant envoi

- [ ] Décision assumée sur la distribution (l'app est-elle vraiment destinée à d'autres ?)
- [ ] Nom définitif de l'app, adresse email dédiée, page de confidentialité si demandée
- [ ] Lien vers le code ou des captures d'écran (le mode démo en produit sans données personnelles : `npm run desktop:demo`)
- [ ] Relire les sections 5 et 6 : tout doit rester vrai le jour de l'envoi
- [ ] Ne pas envoyer de captures contenant de vraies données de santé
