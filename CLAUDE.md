# Ma Bibliothèque — catalogue de livres par scan

Application web installable sur téléphone (PWA) pour cataloguer une bibliothèque personnelle en scannant les codes-barres des livres **en rafale**, sans jamais interrompre le scan. Elle est née des défauts de Libib : recherche lente après chaque scan, clic obligatoire entre deux livres, saisie manuelle qui coupe la série, photo de couverture défaillante.

- **Application en ligne** : https://nicha4343.github.io/bibliotheque/ (dépôt public https://github.com/nicha4343/bibliotheque).
- **Maquette interactive validée** (11 écrans) : https://claude.ai/artifact/DK1VELndFEaoxytF6rRr2b
- **Spécification détaillée** : [docs/SPEC.md](docs/SPEC.md) — à relire avant de toucher à un écran.
- **Feuille de route et avancement** : [docs/ROADMAP.md](docs/ROADMAP.md) — indique le lot en cours.

## Règles impératives

### Textes de l'interface
- **Vouvoiement** partout ; jamais de tutoiement. Les intitulés à la première personne (« Ma bibliothèque », « Mes souhaits », « Mon avis ») sont admis.
- **Français soutenu** partout : pas d'abréviations familières, pas de « on », pas de points d'exclamation, mois écrits en entier (« 1er octobre », jamais « 1 oct. »), typographie française (espace insécable avant « : ; ? », guillemets « », apostrophe ’).
- **Ni féminisation des noms ni écriture inclusive** (demande de l'utilisateur du 3 novembre 2026) : le masculin a valeur générique ; « auteur » se dit d'une femme comme d'un homme. Jamais « autrice », « auteure », « écrivaine », ni doublets (« auteur ou autrice »), point médian (« lecteur·rice ») ou « iel ».
- Vocabulaire retenu :

| Employer | Ne pas employer |
|---|---|
| ouvrage (dans les phrases), livre (libellés courts) | bouquin |
| application | appli |
| démonstration | démo |
| photographie (« Photographier » pour le verbe) | photo |
| bandes dessinées | BD |
| Paramètres | Réglages |
| Souhaits, liste de souhaits | Envies |
| Restitué | Rendu |
| Reporter | Passer, Plus tard |
| exemplaire(s) | ex. |
| auteur, écrivain (pour une femme aussi) | autrice, auteure, écrivaine |
| scanner, scanné (admis) | — |

- Tous les textes de l'interface sont regroupés dans un seul fichier (`src/textes/fr.ts`), jamais écrits en dur dans les composants, pour pouvoir les relire d'un bloc.

### Décisions de l'utilisateur à ne pas remettre en cause
- Ouvrage déjà présent : une fenêtre demande s'il faut ajouter un exemplaire. Elle **attend une réponse explicite** : pas de fermeture automatique, pas d'ajout par nouveau scan.
- La photographie de l'utilisateur est **toujours prioritaire** sur la couverture automatique.
- L'ordre des livres sur l'étagère est une **option**, désactivée par défaut.
- Refusés : statistiques de lecture, « Que lire ensuite ? », et toute liste d'ouvrages d'un éditeur intégrée à l'application pour pallier les sources (« répare l'appli plutôt que faire des patchs », 9 novembre 2026).

## Choix techniques

- **PWA statique**, sans serveur de données pour la version 1 (seul le petit relais de connexion à Google du lot 18, qui ne stocke rien). Hébergement gratuit en HTTPS (GitHub Pages, Netlify ou Cloudflare Pages) : la caméra exige HTTPS.
- **Vite + TypeScript (strict) + Preact.**
- **Données locales** dans IndexedDB via Dexie ; photographies stockées en Blob JPEG compressé. Sauvegarde : export/import CSV ; Google Drive (lot 2), dans le dossier caché réservé à l'application, par le client OAuth de l'application, dont seul le relais du lot 18 connaît le code secret (un client personnel, identifiant et code secret saisis dans l'application, demeure possible).
- **Lecture des codes** : API native `BarcodeDetector` quand elle existe, sinon la bibliothèque `barcode-detector` (fondée sur zxing-wasm). Formats : EAN-13 (ISBN 978/979) et QR (étagères).
- **Métadonnées**, interrogées **en parallèle** (la première réponse complète l'emporte, les autres complètent les champs vides) : Google Books, Open Library, BnF (SRU). Mise en cache locale. La BnF accepte l'appel direct depuis le navigateur (CORS vérifié au lot 1) : aucun relais nécessaire. Une source qui refuse un instant (429, erreur du serveur, réseau) est redemandée après 1,5 s puis 3,5 s ; la BnF refuse elle aussi les rafales. Google Books sans clé n'accorde plus aucune requête (quota nul, constaté le 9 novembre 2026) ; il est pourtant souvent seul à connaître les parutions récentes des petits éditeurs : une clé est indispensable : celle de l'application (lot 18), ou celle de l'utilisateur, qui l'emporte.
- **Couvertures** : Open Library Covers, Google Books ; en dernier recours, les libraires Amazon (par ISBN-10, image enregistrée) puis Decitre (par EAN, affichée par lien, en ligne seulement) — adresses non officielles, choisies par l'utilisateur le 1er novembre 2026 parce qu'elles seules ont les couvertures des ouvrages récents des petits éditeurs ; photographie prise sur le flux vidéo du scan lui-même (pas de sélecteur de fichier pour la prise de vue).
- **Caméra** (`src/scan/camera.ts`) : jamais la seule contrainte `facingMode` ; après une première ouverture, la liste des caméras (`enumerateDevices`) donne la caméra arrière principale (Android : « camera2 0, facing back »), mémorisée dans `localStorage` (identifiants propres à l'appareil, donc hors des paramètres sauvegardés) ; une image restée grise fait passer à la suivante (`pictureColour`) ; bouton « Changer de caméra ».
- Signal sonore via Web Audio ; vibration via `navigator.vibrate` (absente sur iPhone : ne pas en dépendre).
- **Lot 6** : couvertures photographiées lues par un modèle gratuit d'**OpenRouter** (`src/metadata/openRouter.ts`, modèles choisis dans la liste d'OpenRouter, file d'attente `src/pending/coverReading.ts`, jamais pendant un scan), avec la clé du compte de l'utilisateur, obtenue par « Connecter OpenRouter » (lot 18) ou collée dans les Paramètres (jamais dans le dépôt) ; titre et auteur aussi dictés (reconnaissance vocale du navigateur, qui ne démarre pas sur le téléphone de l'utilisateur) ou saisis, puis cherchés dans Google Books, la BnF et Open Library (`titleSearch.ts`). Tesseract.js, abandonné pour les couvertures (rien de lu sur les photographies du téléphone), demeure pour le texte des citations photographiées et, au lot 9, pour l'ISBN imprimé des livres anciens sans code-barres (`src/ocr/printedIsbn.ts`, lu pendant le scan : la clé de contrôle écarte les erreurs de lecture), dans un Web Worker ; ses trois fichiers (worker, moteur WebAssembly SIMD, modèle `fra` « best_int ») sont copiés de `node_modules` vers `ocr/` par le greffon `ocrFiles` de `vite.config.ts` et mis en cache par le service worker, jamais chargés d'un CDN.
- **Lot 10** : lieux au-dessus des pièces (« Maison », « Maison de campagne »), appelés `Site` dans le code (table `sites`, `Room.siteId`, schéma version 6) car `Place` désigne déjà un emplacement (pièce et étagère) dans `src/places/places.ts` ; il existe toujours au moins un lieu ; les pastilles des lieux n'apparaissent qu'à partir de deux.
- **Lot 12** : « Lu », note et avis hors de la notice, dans la table `readings` (`Reading`, clé `bookId`, schéma version 7 ; aucun enregistrement : « À lire », non noté), propres à la personne qui utilise l'appareil : un lieu partagé en famille ne les contiendra jamais. Ne jamais les remettre dans `Book`.
- **Lot 13** : un lieu se partage en consultation par un fichier du Google Drive du propriétaire (`src/sharing/`), créé avec l'autorisation `drive.file` et partagé en lecture avec chaque proche ; l'invité l'ouvre une fois par le sélecteur de Google en redirection (`trigger_onepick`, sans script Google ni clé d'API), avec le client Google du propriétaire contenu dans le lien d'invitation ; sa copie (`sharedPlaces`, `sharedPhotos`, schéma version 8) est à part de sa bibliothèque et de sa sauvegarde, jamais dans `books` ni `copies`. Le retour de la page de Google est lu avant le premier affichage (`takeGoogleReturn`) : l'écran de retour est noté dans `localStorage` au départ (`goToGoogle`).
- **Lot 5** : autres ouvrages d'un auteur par la recherche d'Open Library (éditions françaises, en ligne) ; liste de souhaits partagée sans serveur, compressée dans le lien après le « # » ; inventaire PDF fabriqué sur le téléphone par pdf-lib (chargé à la demande ; polices standard du PDF, d'où `toWinAnsi` pour les caractères qu'elles ignorent).
- **Lot 18** : personne d'autre que le propriétaire de l'application ne crée de clé (« bien trop complexe pour des gens hors IT », 12 décembre 2026). Identifiant du client Google, adresse du relais et clé Google Books de l'application sont donnés à la construction (variables du dépôt GitHub, `.env.local` ; `src/config.ts`), jamais écrits dans le dépôt. Le code secret du client n'est que dans le relais (`relay/worker.ts`, Cloudflare Workers, `wrangler secret` ; `docs/RELAIS.md`) : un client au code secret vide passe par lui. OpenRouter : « Connecter OpenRouter » (OAuth avec PKCE, `src/metadata/openRouterConnect.ts`) ; son retour (`?code=` sans `state`) se distingue de celui de Google.
- **Lot 6, reprise du 21 décembre 2026** : une clé Gemini **personnelle** (Google AI Studio, offre gratuite), facultative, réservée aux personnes majeures (conditions de Google, rappelées sous le champ), sous le champ d'OpenRouter comme solution de secours ; saisie, elle l'emporte sur OpenRouter pour lire les couvertures (`src/metadata/gemini.ts`, `coverReadingKey`). Jamais de clé Gemini de l'application : les conditions de l'API Gemini n'admettent que les services payants pour une application proposée à des utilisateurs européens.
- **Lot 19** : genres. La liste est dans `src/genres/genres.ts` (identifiants enregistrés, à ne jamais modifier), les intitulés dans `fr.ts`, la traduction des sources dans `src/genres/translate.ts` ; un genre choisi par l'utilisateur (`Book.genreChosen`) n'est jamais remplacé. Dans le doute, aucun genre plutôt qu'un genre faux. Titres et auteurs ne sont envoyés à Gemini que si l'utilisateur l'active (`geminiGenres`, désactivé par défaut).

## Conventions de code

- Code, noms de variables et commentaires techniques en anglais ; textes visibles en français (voir ci-dessus).
- Design repris de la maquette : couleurs `#0F766E` (accent), `#B45309` (à compléter), `#15171C` (texte), `#F4F5F7` (fond) ; polices DM Sans et JetBrains Mono (ISBN) ; zones tactiles d'au moins 44 px ; contraste AA.
- Accessibilité : vrais `<button>`, `<a>`, `<label>` ; `aria-label` sur les boutons à icône seule.
- Tests unitaires (Vitest) pour la logique pure : normalisation et validation des ISBN, fusion des métadonnées, import CSV.

## Commandes

Node 24. Installer les dépendances une fois : `npm install`.

| Commande | Rôle |
|---|---|
| `npm run dev` | Développement local sur http://localhost:5173 (sans service worker) |
| `npm run build` | Vérification des types puis construction dans `dist/` |
| `npm run preview` | Aperçu de la construction sur http://localhost:4173, service worker actif (hors connexion, mises à jour) |
| `npm test` | Tests unitaires (Vitest) |
| `npm run lint` | ESLint ; refuse tout texte visible écrit en dur dans un composant |
| `npm run check` | Lint, tests et construction : à lancer avant chaque commit |
| `npm run texts:fix` | Pose espaces insécables, apostrophes ’ et points de suspension dans `src/textes/fr.ts` |
| `npx wrangler deploy` (dans `relay/`) | Met en ligne le relais de connexion à Google (voir `docs/RELAIS.md`) |
| `npm run icons` | Régénère les icônes PNG de `public/` à partir de `public/icon.svg` |

**Déploiement** : automatique à chaque push sur `main` (GitHub Actions, `.github/workflows/deploy.yml`) vers GitHub Pages, https://nicha4343.github.io/bibliotheque/ ; l'application est publiée si le lint, les tests et la construction réussissent (deux minutes environ). Suivi : `gh run list`. Les commits portent l'adresse anonyme GitHub de l'utilisateur (dépôt public) : ne pas la remplacer.

### Points d'attention
- **Espaces insécables** : les outils d'édition ne savent pas toujours les saisir. Écrire les textes de `fr.ts` avec des espaces ordinaires, puis lancer `npm run texts:fix` ; le test `fr.test.ts` signale toute faute restante (typographie, tutoiement, vocabulaire proscrit).
- **Base IndexedDB** (`src/db/db.ts`) : ne jamais modifier une version publiée du schéma ; ajouter `this.version(N + 1)` avec les changements, sans quoi les données des téléphones seraient perdues ou illisibles.
- **Navigation** par ancre (`#/bibliotheque`, `#/scanner`, `#/a-completer`, `#/parametres`) : fonctionne sur tout hébergement statique et hors connexion. Base Vite relative (`./`). « Retour » (`BackLink`) revient à l'écran précédent de l'application grâce à la profondeur notée dans l'historique (`startHistoryTracking`).
- **Fins de ligne** : le dépôt est en LF, la copie de travail Windows en CRLF (`core.autocrlf`) ; un script de remplacement doit en tenir compte.
- **Service worker** : le nôtre, `src/sw/sw.ts` (Workbox, mode `injectManifest`, vérifié par `tsconfig.sw.json`) : cache hors connexion et rappels des prêts. Il lit la base sans Dexie (`src/sw/reminders.ts`) et ne doit jamais la créer ni la mettre à niveau. Absent en développement (`npm run dev`) : essayer avec `npm run preview`.
- **Mises à jour** : jamais de rechargement automatique (il interromprait un scan) ; un bandeau propose « Mettre à jour » ou « Reporter ».
- **Hauteur de l'application** : `100svh`, jamais `100dvh` ni `100vh` seul (`.app`, `src/styles/app.css`). Après une actualisation, Chrome sur Android donnait à l'application installée un `100dvh` plus haut que sa fenêtre, de la hauteur des boutons du téléphone, et le menu passait dessous ; `100svh` et `innerHeight` restaient justes.
- **Rien ne dépasse de l'application** (`.app`, `overflow: clip`) et toute zone qui défile est `position: relative` : un élément en position absolue (libellé `.visually-hidden`) placé par rapport à la page allongeait celle-ci, qui glissait alors tout entière sous le doigt, menu compris (9 novembre 2026).
- **Polices** embarquées (Fontsource), pas de Google Fonts : rendu identique hors connexion.
- TypeScript reste en 6.x et ESLint en 9.x tant que typescript-eslint et eslint-plugin-jsx-a11y ne prennent pas en charge TypeScript 7 et ESLint 10.

## Méthode de travail

1. Lire [docs/ROADMAP.md](docs/ROADMAP.md) et ne traiter qu'**un lot à la fois**.
2. Respecter [docs/SPEC.md](docs/SPEC.md) ; si une décision change, mettre la spécification à jour dans le même commit.
3. Cocher l'avancement dans la feuille de route à la fin de chaque étape.
4. Faire tester chaque lot sur un vrai téléphone avant de passer au suivant.
5. Échanges avec l'utilisateur : en français, ton direct, tutoiement réciproque. L'utilisateur n'est pas développeur : expliquer simplement.
