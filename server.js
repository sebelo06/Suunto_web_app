// server.js
//
// Point d'entrée : charge la config (.env en dev), puis démarre le
// serveur HTTP. Toute la logique applicative vit dans src/.
require("dotenv").config();

const config = require("./src/config");
const app = require("./src/app");

// Dev web uniquement : jetons OAuth gardés dans un fichier local pour survivre
// aux redémarrages de `node --watch` (voir src/stores/devTokenFile.js).
if (process.env.SUUNTO_DEV_TOKEN_FILE && !config.isProduction && !config.DEMO) {
  const { createDevTokenFile } = require("./src/stores/devTokenFile");
  require("./src/stores/sessionPersistence").use(createDevTokenFile(process.env.SUUNTO_DEV_TOKEN_FILE));
  console.log(`[dev] Jetons Suunto persistés dans ${process.env.SUUNTO_DEV_TOKEN_FILE}`);
}

// Déploiement web (Render) : le frontend est servi par ce même process.
if (config.SERVE_FRONTEND) require("./src/frontend").mountFrontend(app);

app.listen(config.PORT, () => console.log(`Serveur démarré sur http://localhost:${config.PORT}`));
