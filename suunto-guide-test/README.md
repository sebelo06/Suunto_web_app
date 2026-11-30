# Guide SuuntoPlus de test (jalon J0)

But : savoir si un **Guide de séance** se charge sur la Suunto Race S **sans compte partenaire**,
via SuuntoPlus Editor. Ce n'est pas du code de l'app : un simple jeu d'essai.

Contenu : `guide.json` (10 min d'échauffement, 3 × [3 min effort + 2 min récup], 5 min retour au calme,
cibles en FC) + `icon.png` (300×300) → `guide.zip`.

```bash
node validate.js        # contrôle les règles documentées (tailles, types, imbrication)
```

Le validateur n'est pas le validateur officiel : il ne couvre que ce que la doc écrit.

## À essayer (dans l'ordre)
1. Brancher la montre en **USB** (le Bluetooth oblige à la désappairer de l'app mobile).
2. Dans VS Code avec SuuntoPlus Editor : regarder si l'éditeur propose de créer / ouvrir autre chose
   qu'une « app » (un exemple de Guide, un type « Guide » dans la commande de création).
3. Sinon, tenter de déployer ce dossier ; noter le message exact.
4. Si ça charge : lancer un entraînement sur la montre et vérifier que le Guide apparaît dans le menu
   du sport, que les étapes s'enchaînent à la durée (transition `stepDuration`) et que les cibles de FC s'affichent.

## Ce qui reste incertain (écrit dans la doc, non testé)
- `activities` est volontairement omis (champ optionnel) : les identifiants de sport ne sont pas dans la page lue.
- Le Guide est pensé pour la voie « API cloud » (ZIP `guide.json` + `icon.png`) ; l'éditeur peut attendre un
  autre format de dossier pour un déploiement direct.
- Champs `heartRate` avec `window: "workout"` / `"manualLap"` : on ne sait pas s'il existe une FC instantanée.
- Texte sans accents dans ce qui s'affiche : le jeu de caractères de la montre est limité.

## Résultat à reporter
| Question | Résultat |
|---|---|
| L'éditeur accepte un Guide en déploiement direct ? | Non constaté : la commande de création de SuuntoPlus Editor n'a produit qu'une **app sportive** (`Test guide/`, manifeste `"type": "feature"` avec `main.js` + `t.html`), pas un Guide. |
| Message d'erreur exact, le cas échéant | Non noté. |
| Les étapes / cibles s'affichent correctement ? | **À tester sur la montre** (voir ci-dessous). |

## Mise à jour (novembre 2026) : la voie API remplace l'éditeur
L'accès à l'API officielle est obtenu et l'app envoie déjà les Guides via `POST/PUT /v2/guides/files`
(`src/routes/guides.js`, ZIP `guide.json` + `icon.png`, même format que `guide.zip` ici). La question
« sans compte partenaire » ne se pose donc plus ; le dossier `Test guide/` n'est qu'un modèle généré
par l'éditeur et peut être supprimé.

Reste à vérifier, montre en main :
1. Dans l'app, planificateur → envoyer une séance (ou ce `guide.json`) vers Suunto ; synchroniser l'app mobile.
2. Sur la Race S : le Guide apparaît-il sous *Mes Guides SuuntoPlus* / dans le menu du sport ?
3. Pendant la séance : enchaînement des étapes à la durée, sortie de la répétition après 3 tours,
   affichage des cibles et de la FC moyenne (`window: "workout"` / `"manualLap"`).
