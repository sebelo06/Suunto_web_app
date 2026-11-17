// src/stores/sessionPersistence.js
//
// Seam de persistance des jetons OAuth Suunto (access + refresh token), pour
// survivre à un redémarrage du process. Ces jetons sont révocables par
// l'utilisateur côté Suunto ; aucun mot de passe n'est jamais manipulé.
//
// Par défaut AUCUN adaptateur n'est branché : c'est un no-op total, donc le
// déploiement web se comporte exactement comme avant (session en mémoire,
// perdue au redémarrage). Le mode desktop (Electron) injecte un adaptateur
// chiffré via `use()` au démarrage.
//
// Interface d'un adaptateur :
//   save({ accessToken, refreshToken, expiresAt, user }) -> void
//   load()  -> { accessToken, refreshToken, expiresAt, user } | null
//   clear()                      -> void   (efface le credential)

let adapter = null;

module.exports = {
  use(impl) {
    adapter = impl;
  },
  save(credential) {
    if (adapter && credential && credential.accessToken) adapter.save(credential);
  },
  load() {
    return adapter ? adapter.load() : null;
  },
  clear() {
    if (adapter) adapter.clear();
  },
};
