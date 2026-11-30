// src/stores/devTokenFile.js
//
// Adaptateur de persistance réservé au DÉVELOPPEMENT web : garde les jetons
// OAuth dans un fichier local (non chiffré, ignoré par git) pour que
// `node --watch` puisse redémarrer le serveur sans repasser par la page de
// connexion Suunto. Activé seulement si SUUNTO_DEV_TOKEN_FILE est défini et
// que NODE_ENV n'est pas "production". Le mode desktop utilise, lui, le
// Keychain (electron/persistence.js).
const fs = require("fs");
const path = require("path");

function createDevTokenFile(file) {
  const target = path.resolve(file);
  return {
    save(tokens) {
      fs.writeFileSync(target, JSON.stringify(tokens), { mode: 0o600 });
    },
    load() {
      try {
        return JSON.parse(fs.readFileSync(target, "utf8"));
      } catch {
        return null;
      }
    },
    clear() {
      fs.rmSync(target, { force: true });
    },
  };
}

module.exports = { createDevTokenFile };
