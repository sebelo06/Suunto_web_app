// electron/server.js
//
// Démarre le backend Express EXISTANT (src/app.js) et lui ajoute, pour le
// mode desktop uniquement, le service des fichiers statiques du frontend.
// Tout est ainsi servi depuis une seule et même origine (http://localhost:<port>),
// ce qui élimine complètement le CORS : le web reste inchangé, on ne fait
// qu'empaqueter.
//
// Le port est FIXE (3000 par défaut, ou PORT) : la connexion OAuth Suunto
// renvoie sur http://localhost:<port>/api/oauth/callback, qui doit être
// exactement l'URI déclarée sur le portail Suunto. On patche à la volée le
// <meta name="api-base"> de index.html pour qu'il pointe sur ce port, sans
// toucher au fichier sur disque (voir src/frontend.js, partagé avec le web).

const { mountFrontend } = require("../src/frontend");

function startServer() {
  // Active la persistance de session chiffrée (mode desktop uniquement).
  // Le web ne branche jamais d'adaptateur -> comportement inchangé.
  // Désactivée en mode démo : rien de fictif ne doit être écrit dans le Keychain.
  if (!require("../src/config").DEMO) {
    require("../src/stores/sessionPersistence").use(require("./persistence"));
  }

  // On réutilise l'app Express telle quelle : middlewares, session, routes /api.
  const app = require("../src/app");

  // Frontend servi par le même process, origine http://localhost:<port>
  // (celle que charge la fenêtre Electron et que vise l'URI de retour OAuth).
  mountFrontend(app, { originFor: (req) => `http://localhost:${req.socket.localPort}` });

  return new Promise((resolve, reject) => {
    const { PORT } = require("../src/config");
    const server = app.listen(PORT, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, port });
    });
    server.on("error", (err) => {
      if (err.code === "EADDRINUSE") {
        err.message = `Le port ${PORT} est déjà utilisé (serveur de dev lancé ?). Ferme-le puis relance l'app.`;
      }
      reject(err);
    });
  });
}

module.exports = { startServer };
