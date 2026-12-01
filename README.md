# Suivi Suunto — application desktop

**Français** · [English](README.en.md)

Application de bureau (Electron) pour suivre ses données Suunto : séances,
sommeil, récupération, évolution des métriques, et éditeur d'itinéraire avec
snap-to-road et export GPX.

Tout tourne **en local sur ta machine** : la fenêtre Electron embarque un
backend Express qui interroge l'**API officielle Suunto** (OAuth 2) et sert le
frontend (HTML/CSS/JS, modules ES natifs, sans build step). Le backend et le
frontend partagent la **même origine** (`http://localhost:3000`) — il n'y a
donc ni CORS, ni configuration réseau, ni serveur distant à gérer. Ton mot de
passe Suunto n'est saisi que sur le site de Suunto.

## Installation (utilisateurs)

Télécharge l'installeur de ton système depuis la page
[**Releases**](https://github.com/sebelo06/Suunto_web_app/releases/latest) :

| Système | Fichier | Installation |
| --- | --- | --- |
| Windows | `Suivi-Suunto-Setup-x.y.z.exe` | Double-clic, puis suis l'assistant. |
| macOS (Apple Silicon) | `Suivi-Suunto-x.y.z-arm64.dmg` | Ouvre le `.dmg`, glisse l'app dans *Applications*. |
| Linux | `Suivi-Suunto-x.y.z.AppImage` | `chmod +x` le fichier, puis double-clic ou `./Suivi-Suunto-x.y.z.AppImage`. |

L'app n'est pas signée, donc le système affiche un avertissement au premier
lancement :

- **Windows** : « Windows a protégé votre ordinateur » → *Informations
  complémentaires* → *Exécuter quand même*.
- **macOS** : clic droit sur l'app → *Ouvrir* → *Ouvrir*. Si macOS dit que
  l'app est « endommagée », lance dans le Terminal :
  `xattr -cr "/Applications/Suivi Suunto.app"`.

Au premier lancement, connecte-toi avec ton compte Suunto (ou essaie le
[mode démo](#mode-démo-sans-compte-suunto) depuis les sources).

## Installation (développeurs)

Prérequis : [Node.js](https://nodejs.org/) ≥ 18.

```bash
npm install
```

## Lancement depuis les sources

```bash
npm run desktop
```

Une fenêtre native s'ouvre. Au premier lancement, clique sur **« Se connecter
avec Suunto »** : la page Suunto s'ouvre, tu t'y connectes et autorises l'app.
La connexion est ensuite **mémorisée de façon chiffrée** (voir ci-dessous) :
les fois suivantes, l'app rouvre déjà connectée.

### Identifiants de l'API Suunto

Le backend a besoin des identifiants de l'app déclarée sur
[apizone.suunto.com](https://apizone.suunto.com) (*Profile*), dans `.env`
(voir `.env.example`) :

```
SUUNTO_CLIENT_ID=…          # OAuth application settings > Client ID
SUUNTO_CLIENT_SECRET=…      # le secret défini dans ces mêmes réglages
SUUNTO_SUBSCRIPTION_KEY=…   # Subscriptions > Primary key
```

L'URI de retour déclarée sur le portail doit être exactement
`http://localhost:3000/api/oauth/callback` (le backend web comme l'app desktop
écoutent sur le port 3000). En dev web, `SUUNTO_DEV_TOKEN_FILE` garde la
connexion entre deux redémarrages de `npm run dev`.

## Mode démo (sans compte Suunto)

Pour explorer l'app avec des **données fictives** (≈ 8 mois de séances, sommeil,
récupération, tracés GPS, courbes FC), sans connexion :

```bash
npm run desktop:demo   # fenêtre Electron
npm run start:demo     # backend seul (avec dev.sh front pour le front)
```

Le backend remplace alors l'API Suunto par `src/demo/` (données générées de façon
déterministe, relatives à la date du jour) et saute l'écran de connexion. Rien
n'est écrit dans le Keychain. Le mode normal est inchangé.

## Créer un installeur

Le packaging est géré par [electron-builder](https://www.electron.build/). Les
artefacts sont générés dans `dist/`.

```bash
npm run dist          # installeur pour la plateforme courante
# ou par cible :
npm run dist:mac      # .dmg (macOS)
npm run dist:win      # installeur NSIS (Windows)
npm run dist:linux    # AppImage (Linux)
npm run pack          # build "unpacked" (dossier .app, sans installeur — pour tester)
```

- **macOS** : produit un `.dmg`. Le build n'est **pas signé ni notarisé** (pas
  de certificat Apple configuré) ; au premier lancement, ouvre l'app via
  clic droit → « Ouvrir » pour passer Gatekeeper. Pour distribuer largement,
  ajoute un « Developer ID » et la notarisation (voir la doc electron-builder).
- **Icône** : par défaut l'icône Electron est utilisée. Pour personnaliser,
  dépose une image ≥ 512×512 dans `build/icon.png` (macOS/Linux) et/ou
  `build/icon.ico` (Windows) — electron-builder la reprend automatiquement.
- On package uniquement le nécessaire (`electron/`, `src/`, `js/`, `css/`,
  `images/`, `index.html`, `server.js`) plus les dépendances de production ;
  voir le champ `build.files` de `package.json`.

### Publier une version (GitHub Releases)

Le workflow `.github/workflows/release.yml` construit l'installeur Windows
(`.exe`), macOS (`.dmg`) et Linux (`.AppImage`) sur GitHub Actions et les
attache à une Release dès qu'un tag `v*` est poussé :

```bash
npm version patch        # 1.0.0 → 1.0.1 : commit + tag
git push --follow-tags
```

Les installeurs apparaissent dans l'onglet *Releases* du dépôt. Les builds ne
sont pas signés : Windows affiche SmartScreen (« Informations complémentaires →
Exécuter quand même »), et macOS demande clic droit → « Ouvrir » (ou
`xattr -cr "/Applications/Suivi Suunto.app"` si l'app est dite « endommagée »).

## Déployer sur Render (version web)

Le fichier [`render.yaml`](render.yaml) est un Blueprint Render : un seul
service web Node qui sert l'API et le frontend sur la même origine HTTPS.

1. Sur Render : **New → Blueprint**, choisir ce dépôt et la branche.
2. Renseigner `SUUNTO_CLIENT_ID`, `SUUNTO_CLIENT_SECRET` et
   `SUUNTO_SUBSCRIPTION_KEY` quand Render les demande. `SESSION_SECRET` est
   généré automatiquement.
3. Sur apizone.suunto.com (OAuth application settings), déclarer l'URI de retour
   `https://<nom-du-service>.onrender.com/api/oauth/callback`. Le serveur la
   déduit de `RENDER_EXTERNAL_URL` ; `SUUNTO_REDIRECT_URI` la remplace (domaine
   personnalisé, par ex.).

Limites de la version web :
- Les sessions sont **en mémoire** : un redéploiement, ou la mise en veille du
  plan gratuit après 15 min sans visite, déconnecte (il suffit de se reconnecter).
- **Toute personne qui a l'URL** peut se connecter avec son propre compte Suunto,
  via vos identifiants d'API. Chaque session ne voit que les données de son compte.

Pour tester ce mode en local : `SUUNTO_DEMO=1 SERVE_FRONTEND=1 npm start`.

## Connexion et confidentialité

- Connexion par **OAuth 2** : le mot de passe n'est saisi que sur la page de
  Suunto ; l'app ne le voit jamais. Elle reçoit un access token (24 h) et un
  refresh token, révocables côté Suunto.
- En desktop, ces jetons sont persistés dans le dossier `userData` de l'app,
  **chiffrés au repos** via `safeStorage` d'Electron (adossé au Keychain macOS /
  DPAPI Windows / libsecret Linux) — voir `electron/persistence.js`.
- L'access token est renouvelé automatiquement avec le refresh token
  (`src/suunto/client.js`) : l'app rouvre déjà connectée.
- « Se déconnecter » efface les jetons persistés.

## Architecture

Le mode desktop **réutilise le backend Express tel quel** et se contente de
l'empaqueter dans une fenêtre Electron.

```
electron/
  main.js              Process principal : démarre le serveur puis ouvre la fenêtre
  server.js            Démarre src/app.js + sert le frontend statique (same-origin)
  persistence.js       Persistance chiffrée du credential (safeStorage)

server.js              Point d'entrée standalone du backend (hors Electron)
src/
  config.js            Lecture/validation des variables d'environnement
  app.js               Assemblage Express (sécurité, session, routes)
  stores/
    clientStore.js         Store mémoire des sessions Suunto (get/set/delete)
    sessionPersistence.js  Seam de persistance (no-op par défaut, branché en desktop)
  middleware/auth.js   Garde-fous requireSuuntoClient / requireSession
  routes/              Un fichier par groupe d'endpoints (auth, workouts, wellness, guides, route)
  suunto/              API officielle : OAuth, client HTTP, adaptation séances / 24/7
  utils/               unwrap (réponses Suunto), polyline (tracés), zip (paquets de guides)
  demo/                Données fictives du mode démo (SUUNTO_DEMO=1)

index.html             Squelette de la page (charge css/styles.css et js/main.js)
css/styles.css         Tous les styles
js/                    Un module par responsabilité (api, auth, tabs, today,
                       week-summary, progression, workouts, wellness,
                       evolution, route-editor, passages, map, theme, charts,
                       icons, format, config, state, dom)
```

En desktop, `electron/server.js` écoute sur le port 3000 (imposé par l'URI de
retour OAuth), injecte à la volée l'origine réelle dans le `<meta name="api-base">` de `index.html`, et
sert `js/`, `css/`, `images/` en statique. Le frontend appelle donc l'API en
same-origin, sans configuration.

## Endpoints internes

Le backend expose ces routes, consommées par le frontend (le cookie de session
est géré automatiquement en same-origin) :

| Méthode | Route                    | Description                                 |
| ------- | ------------------------ | ------------------------------------------- |
| GET     | `/api/oauth/start`       | Redirige vers la page d'autorisation Suunto |
| GET     | `/api/oauth/callback`    | Retour de Suunto : ouvre la session         |
| POST    | `/api/logout`            | Détruit la session et le credential persisté |
| GET     | `/api/session`           | Indique si l'app est déjà authentifiée      |
| GET     | `/api/workouts?limit=20` | Dernières séances ; `&routes=1` ajoute les tracés |
| GET     | `/api/workouts/:user/:key` | Détail d'une séance (avec tracé)          |
| GET     | `/api/workouts/:user/:key/data` | FC seconde/seconde et points GPS     |
| GET     | `/api/wellness/sleep`    | Nuits des 90 derniers jours                 |
| GET     | `/api/wellness/recovery` | Récupération / stress                       |
| GET     | `/api/wellness/activity` | Activité 24/7 (pas, énergie) ; `?since=<ms>`, 7 jours par défaut |
| POST    | `/api/guides`            | `{ guide, icon, guideId? }` → crée ou remplace un Guide SuuntoPlus sur le compte |
| POST    | `/api/route/snap`        | `{ points: [{lat,lng}], activityType }` → aligne l'itinéraire sur les chemins (BRouter) |

### Snap-to-road

`/api/route/snap` s'appuie sur [BRouter](https://brouter.de/) (routeur OSM
public, gratuit et **sans clé**) : aucune configuration n'est nécessaire. Le
profil de routage est choisi selon `activityType` (randonnée, marche, trail,
vélo route, VTT), et l'altitude et le dénivelé (D+) sont renvoyés dans la même
réponse — l'export GPX n'a donc pas besoin d'un service d'altitude séparé.

### Planifier une séance

L'onglet **Planifier** permet de construire une séance (échauffement,
répétitions, cibles de FC par zone), de voir son effet estimé sur la charge
(ACWR) et de l'envoyer sur la montre sous forme de **Guide SuuntoPlus**
(`POST /api/guides`, synchronisé via l'app mobile). Il propose aussi un modèle
adapté à ta forme du jour, et exporte le guide en `.zip` ou en texte.
La logique pure (modèles, validation, génération du guide, ZIP) est dans
`js/workout-plan.js` et `js/guide-export.js`, testée sans navigateur.

## Fond de carte

Les cartes utilisent les tuiles OpenStreetMap (sans clé). Le mode sombre est
obtenu par un filtre CSS appliqué aux tuiles.

## Développement

- `npm run dev` — lance le backend seul en watch (`node --watch server.js`) sur
  `http://localhost:3000`, utile pour itérer sur l'API sans relancer Electron.
- `npm test` — lance les tests unitaires (`test/`, `node --test`), dont la couverture de la traduction.
- Le frontend n'a pas d'étape de build : édite `js/`, `css/`, `index.html` et
  recharge la fenêtre (`Cmd/Ctrl+R`).
- Posture de sécurité de la fenêtre : `nodeIntegration: false` et
  `contextIsolation: true` — le renderer n'a aucun accès Node. Les liens
  externes s'ouvrent dans le navigateur système.

### Traduire l'interface

L'app est disponible en **français et en anglais** (sélecteur FR / EN en haut de
page ; par défaut, la langue du navigateur). Le français est la langue source :
la clé de traduction **est** le texte français.

- Code JS : `t("Texte français")`, avec paramètres `t("{n} séances", { n })`
  (`js/i18n.js`). Nombres et dates : `fmt()` / `getLocale()`.
- HTML statique (`index.html`) : traduit automatiquement au chargement.
- Les textes anglais sont dans `js/locales/en.js`. Une clé absente retombe sur le
  français, et `npm test` échoue si un `t()`, un texte HTML ou un message d'erreur
  du backend n'a pas d'entrée anglaise.
