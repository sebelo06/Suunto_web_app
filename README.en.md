# Suunto Tracker — desktop app

[Français](README.md) · **English**

Desktop app (Electron) to follow your Suunto data: workouts, sleep, recovery,
metric trends, and a route editor with snap-to-road and GPX export. The
interface is available in **French and English** (see [Language](#language)).

Everything runs **locally on your machine**: the Electron window embeds an
Express backend that calls the **official Suunto API** (OAuth 2) and serves the
frontend (HTML/CSS/JS, native ES modules, no build step). Backend and frontend
share the **same origin** (`http://localhost:3000`) — so there is no CORS, no
network configuration and no remote server to manage. Your Suunto password is
only ever entered on Suunto's website.

## Installation (users)

Download the installer for your system from the
[**Releases**](https://github.com/sebelo06/Suunto_web_app/releases/latest) page:

| System | File | Installation |
| --- | --- | --- |
| Windows | `Suivi-Suunto-Setup-x.y.z.exe` | Double-click, then follow the wizard. |
| macOS (Apple Silicon) | `Suivi-Suunto-x.y.z-arm64.dmg` | Open the `.dmg`, drag the app into *Applications*. |
| Linux | `Suivi-Suunto-x.y.z.AppImage` | `chmod +x` the file, then double-click it or run `./Suivi-Suunto-x.y.z.AppImage`. |

The app is not code-signed, so your system shows a warning on first launch:

- **Windows**: “Windows protected your PC” → *More info* → *Run anyway*.
- **macOS**: right-click the app → *Open* → *Open*. If macOS says the app is
  “damaged”, run this in Terminal:
  `xattr -cr "/Applications/Suivi Suunto.app"`.

On first launch, sign in with your Suunto account (or try the
[demo mode](#demo-mode-no-suunto-account) from source).

## Language

The UI follows your browser/system language (French if it starts with `fr`,
English otherwise). Use the **FR / EN** switch at the top of the page to change
it; the choice is remembered.

## Installation (developers)

Requirements: [Node.js](https://nodejs.org/) ≥ 18.

```bash
npm install
```

## Run from source

```bash
npm run desktop
```

A native window opens. On first launch, click **“Sign in with Suunto”**: the
Suunto page opens, you sign in there and authorise the app. The login is then
**stored encrypted** (see below): next time, the app reopens already signed in.

### Suunto API credentials

The backend needs the credentials of the app registered on
[apizone.suunto.com](https://apizone.suunto.com) (*Profile*), in `.env` (see
`.env.example`): `SUUNTO_CLIENT_ID`, `SUUNTO_CLIENT_SECRET` and
`SUUNTO_SUBSCRIPTION_KEY`. The redirect URI registered on the portal must be
exactly `http://localhost:3000/api/oauth/callback` (both the web backend and the
desktop app listen on port 3000). In web development, `SUUNTO_DEV_TOKEN_FILE`
keeps you signed in across `npm run dev` restarts.

## Demo mode (no Suunto account)

To explore the app with **fake data** (≈ 8 months of workouts, sleep, recovery,
GPS tracks, HR curves), without signing in:

```bash
npm run desktop:demo   # Electron window
npm run start:demo     # backend only (use dev.sh front for the frontend)
```

The backend then replaces the Suunto API with `src/demo/` (deterministically
generated data, relative to today's date) and skips the login screen. Nothing is
written to the Keychain. Normal mode is unchanged.

## Build an installer

Packaging is handled by [electron-builder](https://www.electron.build/).
Artifacts are generated in `dist/`.

```bash
npm run dist          # installer for the current platform
# or per target:
npm run dist:mac      # .dmg (macOS)
npm run dist:win      # NSIS installer (Windows)
npm run dist:linux    # AppImage (Linux)
npm run pack          # "unpacked" build (.app folder, no installer — for testing)
```

See the [French README](README.md#créer-un-installeur) for details on signing,
icons and the GitHub Releases workflow (`.github/workflows/release.yml`, run by
pushing a `v*` tag).

## Deploy to Render (web version)

[`render.yaml`](render.yaml) is a Render Blueprint: one Node web service serving
both the API and the frontend on the same HTTPS origin. Create it with
**New → Blueprint**, enter the three `SUUNTO_*` values when asked
(`SESSION_SECRET` is generated), and register
`https://<service-name>.onrender.com/api/oauth/callback` as the redirect URI on
apizone.suunto.com. Sessions live in memory (a redeploy or free-plan sleep signs
you out), and anyone with the URL can sign in with their own Suunto account
through your API credentials. Details in the [French README](README.md#déployer-sur-render-version-web).

## Sign-in and privacy

- **OAuth 2** sign-in: the password is only entered on Suunto's page; the app
  never sees it. It receives an access token (24 h) and a refresh token, both
  revocable on Suunto's side.
- On desktop, these tokens are persisted in the app's `userData` folder,
  **encrypted at rest** with Electron's `safeStorage` (backed by macOS Keychain /
  Windows DPAPI / Linux libsecret) — see `electron/persistence.js`.
- The access token is refreshed automatically (`src/suunto/client.js`): the app
  reopens already signed in.
- “Sign out” erases the persisted tokens.

## Architecture

Desktop mode **reuses the Express backend as is** and simply wraps it in an
Electron window. See the [French README](README.md#architecture) for the file
tree; in short: `electron/` (main process, static server, encrypted
persistence), `src/` (Express backend), `js/` (one ES module per
responsibility), `css/styles.css`, `index.html`.

## Internal endpoints

| Method | Route | Description |
| ------- | ------------------------ | ------------------------------------------- |
| GET | `/api/oauth/start` | Redirects to the Suunto authorisation page |
| GET | `/api/oauth/callback` | Return from Suunto: opens the session |
| POST | `/api/logout` | Destroys the session and the persisted credential |
| GET | `/api/session` | Tells whether the app is already authenticated |
| GET | `/api/workouts?limit=20` | Latest workouts |
| GET | `/api/wellness/sleep` | Sleep data |
| GET | `/api/wellness/recovery` | Recovery / stress |
| GET | `/api/wellness/activity` | 24/7 activity (steps, energy); `?since=<ms>`, 7 days by default |
| POST | `/api/guides` | `{ guide, icon, guideId? }` → creates or replaces a SuuntoPlus Guide on the account |
| POST | `/api/route/snap` | `{ points: [{lat,lng}], activityType }` → snaps the route to paths (BRouter) |

### Snap-to-road

`/api/route/snap` relies on [BRouter](https://brouter.de/) (a public, free OSM
router, **no API key**): no configuration needed. The routing profile depends on
`activityType` (hiking, walking, trail, road cycling, mountain biking), and
elevation and ascent are returned in the same response — GPX export needs no
separate elevation service.

### Plan a workout

The **Plan** tab lets you build a workout (warm-up, repetitions, HR-zone
targets), see its estimated effect on your load (ACWR) and send it to your watch
as a **SuuntoPlus Guide** (`POST /api/guides`, synced via the mobile app). It
also suggests a template matching your daily readiness, and exports the guide as
a `.zip` or plain text. The pure logic (templates, validation, guide generation,
ZIP) lives in `js/workout-plan.js` and `js/guide-export.js`, tested without a
browser.

## Map background

Maps use OpenStreetMap tiles (no key). Dark mode is achieved with a CSS filter
applied to the tiles.

## Development

- `npm run dev` — runs the backend alone in watch mode (`node --watch server.js`)
  on `http://localhost:3000`, handy to iterate on the API without relaunching
  Electron.
- `npm test` — runs the unit tests (`test/`, `node --test`), including the
  translation coverage check.
- The frontend has no build step: edit `js/`, `css/`, `index.html` and reload
  the window (`Cmd/Ctrl+R`).
- Window security posture: `nodeIntegration: false` and
  `contextIsolation: true` — the renderer has no Node access. External links
  open in the system browser.

### Translating the UI

French is the source language: the translation key **is** the French text.

- JS code: `t("Texte français")`, with parameters `t("{n} séances", { n })`
  (`js/i18n.js`). Numbers and dates use `fmt()` / `getLocale()`.
- Static HTML (`index.html`) is translated automatically at load time.
- English strings live in `js/locales/en.js`. A missing key falls back to
  French, and `npm test` fails if a `t()` key, an HTML text or a backend error
  message has no English entry.
