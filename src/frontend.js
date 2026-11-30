// src/frontend.js
//
// Sert le frontend (index.html + js/, css/, images/) depuis le même process
// que l'API : tout est sur une seule origine, donc ni CORS ni cookie tiers.
// Utilisé par le mode desktop (electron/server.js) et par le déploiement web
// (Render, SERVE_FRONTEND=1).
//
// index.html est patché à la volée : son <meta name="api-base"> reçoit
// l'origine réelle du serveur, sans toucher au fichier sur disque.
// Seuls les dossiers du frontend sont exposés (pas src/, docs/, package.json…).
const fs = require("fs");
const path = require("path");
const express = require("express");

const ROOT = path.join(__dirname, "..");
const STATIC_DIRS = ["js", "css", "images"];

const defaultOrigin = (req) => `${req.protocol}://${req.get("host")}`;

function mountFrontend(app, { originFor = defaultOrigin } = {}) {
  const sendIndex = (req, res, next) => {
    fs.readFile(path.join(ROOT, "index.html"), "utf8", (err, html) => {
      if (err) return next(err);
      const patched = html.replace(
        /<meta name="api-base" content="[^"]*"\s*\/?>/,
        `<meta name="api-base" content="${originFor(req)}" />`
      );
      res.type("html").send(patched);
    });
  };
  app.get(["/", "/index.html"], sendIndex);
  for (const dir of STATIC_DIRS) {
    app.use(`/${dir}`, express.static(path.join(ROOT, dir)));
  }
}

module.exports = { mountFrontend };
