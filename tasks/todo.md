# Liste des tâches : Carnet de Route

Plan parent : [tasks/plan.md](./plan.md)
Spécification de référence : [docs/architecture/design_draft_carnet_de_route.md](../docs/architecture/design_draft_carnet_de_route.md)

---

## Phase 0 — Jalon 0 : Socle & Contrats partagés

### Tâche 1 : Gouvernance projet et configuration racine du monorepo

**Description :** Initialiser la structure du monorepo npm workspaces, les règles non négociables du projet, le journal des versions et la configuration TypeScript stricte partagée.

**Critères d'acceptation :**
- [x] `CONSTRAINTS.md` formalise tous les invariants (zéro API Google Cloud, liaison locale `127.0.0.1:3000` derrière `tailscale serve`, centimes entiers, heures locales murales, synchro 3 phases, lots ≤ 5 fichiers, incrément de version avant commit).
- [x] `CHANGELOG.md` est initialisé en version `0.1.0`.
- [x] `package.json` déclare les workspaces `shared`, `server`, `web` et les scripts `dev:mock`, `dev`, `build`, `typecheck`, `lint`, `test`, `test:e2e`.
- [x] `tsconfig.base.json` active `strict: true` et `noUncheckedIndexedAccess: true` (cible ES2022), et `.gitignore` exclut `node_modules/`, `dist/`, `data/`, `*.db*` et artefacts Playwright.

**Vérification :**
- [x] `node -e "JSON.parse(require('fs').readFileSync('package.json','utf8'))"` réussit sans erreur.
- [x] `git status` montre uniquement les 5 fichiers attendus.

**Dépendances :** Aucune

**Fichiers touchés :**
- `CONSTRAINTS.md` (Create)
- `CHANGELOG.md` (Create)
- `package.json` (Create)
- `tsconfig.base.json` (Create)
- `.gitignore` (Create)

**Taille estimée :** Medium (5 fichiers)

---

### Tâche 2 : Qualité de code (ESLint/Prettier) et exclusions Docker

**Description :** Mettre en place l'outillage de linting/formatage commun à tout le monorepo et les règles d'exclusion du contexte de build Docker.

**Critères d'acceptation :**
- [x] `eslint.config.mjs` configure ESLint 9 flat config pour TypeScript et React.
- [x] `.prettierrc` définit les règles de formatage uniformes du projet.
- [x] `.dockerignore` exclut `node_modules/`, `dist/`, `data/`, `.git/`, `e2e/` et les fichiers locaux temporaires.

**Vérification :**
- [x] `npm run lint -- --help` ou vérification syntaxique de `eslint.config.mjs` valide.
- [x] Vérification visuelle de `.prettierrc` et `.dockerignore`.

**Dépendances :** Tâche 1

**Fichiers touchés :**
- `eslint.config.mjs` (Create)
- `.prettierrc` (Create)
- `.dockerignore` (Create)

**Taille estimée :** Small (3 fichiers)

---

### Tâche 3 : Modèles Zod et protocole de synchronisation dans `shared/`

**Description :** Créer le package `@carnet-de-route/shared` et définir l'ensemble des contrats de données métier (en heure locale murale et centimes entiers) ainsi que le contrat de synchronisation 3 phases.

**Critères d'acceptation :**
- [x] `shared/src/models.ts` définit les types et schémas Zod pour `SyncMetadata`, `Trip`, `Accommodation`, `AccommodationLeg`, `Booking`, `PlaceActivity`, `BudgetItem`, `Attachment` et toutes les énumérations.
- [x] Les horaires métier utilisent des chaînes naïves locales (`YYYY-MM-DDTHH:mm` / `HH:mm`) et les montants utilisent des entiers `planned_eur_cents` / `actual_eur_cents`.
- [x] `shared/src/sync-protocol.ts` définit `SyncMutation`, `SyncPushRequest`, `SyncPushResponse` (statuts `APPLIED`, `CONFLICT` avec `server_record` complet, et `DEFERRED_PARENT_CONFLICT`), `SyncChangesResponse` et `ENTITY_SYNC_ORDER`.

**Vérification :**
- [x] `npm run typecheck --workspace=shared` passe sans erreur.

**Dépendances :** Tâche 1, Tâche 2

**Fichiers touchés :**
- `shared/package.json` (Create)
- `shared/tsconfig.json` (Create)
- `shared/src/models.ts` (Create)
- `shared/src/sync-protocol.ts` (Create)

**Taille estimée :** Medium (4 fichiers)

---

### Tâche 4 : Logique métier pure (Google Maps + Roadbook) et tests unitaires `shared/`

**Description :** Implémenter les fonctions pures de génération/parsing de liens Google Maps et de calcul du roadbook (paires d'hébergements consécutives, nuitées intermédiaires, totaux km/durée/budget) avec leur suite de tests Vitest.

**Critères d'acceptation :**
- [x] `parseGoogleMapsCoordinates(url)` extrait correctement `lat`/`lng` pour `@lat,lng`, `!3dlat!4dlng`, `?q=lat,lng`, `destination=lat,lng`, `ll=lat,lng`, et retourne `null` proprement sur lien court `maps.app.goo.gl/...`.
- [x] `deriveAccommodationPairs` ordonne les hébergements, fixe `travel_date = check_out_date(N)` par défaut et signale les nuitées intermédiaires lorsque `check_out_date(N) < check_in_date(N+1)`.
- [x] `computeTripTotals` additionne km, durées et centimes prévus/réels/écart sans erreur d'arrondi flottant.
- [x] Les tests Vitest couvrent au moins 85 % des branches de `shared/src/`.

**Vérification :**
- [x] `npm test --workspace=shared -- --coverage` passe avec couverture branches ≥ 85 %.
- [x] `npm run build --workspace=shared` et `npm run lint` passent sans erreur.

**Dépendances :** Tâche 3

**Fichiers touchés :**
- `shared/src/maps-links.ts` (Create)
- `shared/src/roadbook.ts` (Create)
- `shared/src/index.ts` (Create)
- `shared/tests/maps-links.test.ts` (Create)
- `shared/tests/roadbook.test.ts` (Create)

**Taille estimée :** Medium (5 fichiers)

---

## Checkpoint Jalon 0 : Socle & Contrats partagés (après Tâches 1–4)
- [x] `npm install` et `npm run typecheck` passent sans erreur.
- [x] `npm run lint` passe sans erreur.
- [x] `npm test --workspace=shared -- --coverage` passe avec ≥ 85 % de couverture.
- [x] `npm run build --workspace=shared` réussit.

---

## Phase 1 — Jalon 1 : Prototype visuel Mock-First

### Tâche 5 : Configuration Vite + PWA (`vite-plugin-pwa` et précaching `.mjs`)

**Description :** Initialiser le workspace `web/` avec Vite, React 19, TypeScript et `vite-plugin-pwa` configuré pour « Carnet de Route » et le précaching complet du worker PDF.js.

**Critères d'acceptation :**
- [x] `web/vite.config.ts` configure `vite-plugin-pwa` avec le manifeste « Carnet de Route » (`display: standalone`, icônes 192/512/maskable).
- [x] `workbox.globPatterns` inclut explicitement `**/*.{js,mjs,css,html,ico,png,svg}` pour précacher le worker `.mjs` de `pdfjs-dist@^5.2` sans appel CDN.
- [x] `VITE_DATA_MODE` permet de basculer entre `mock` (Jalon 1) et `sync` (Jalon 3), et `web/package.json` inclut `pdfjs-dist@^5.2` et `fake-indexeddb@^6.0` (dev).

**Vérification :**
- [x] `npm run typecheck --workspace=web` passe sans erreur.

**Dépendances :** Tâche 4

**Fichiers touchés :**
- `web/package.json` (Create)
- `web/tsconfig.json` (Create)
- `web/vite.config.ts` (Create)
- `web/index.html` (Create)

**Taille estimée :** Medium (4 fichiers)

---

### Tâche 6 : Icônes PWA Android et design system adaptatif

**Description :** Fournir les icônes PWA dédiées « Carnet de Route » et les feuilles de style responsives adaptées au Pixel 8 (zones tactiles ≥ 44 px, barre d'onglets basse), à la tablette et au PC.

**Critères d'acceptation :**
- [x] Les 3 icônes PNG (`192x192`, `512x512`, `maskable 512x512`) existent dans `web/public/icons/` aux dimensions exactes attendues par le manifeste PWA.
- [x] `tokens.css` et `app.css` assurent lisibilité en extérieur, zones tactiles ≥ 44 px sur mobile et disposition double colonne sur tablette/desktop.

**Vérification :**
- [x] Vérification des dimensions des icônes et validation CSS lors du build Vite.

**Dépendances :** Tâche 5

**Fichiers touchés :**
- `web/public/icons/icon-192.png` (Create)
- `web/public/icons/icon-512.png` (Create)
- `web/public/icons/icon-maskable-512.png` (Create)
- `web/src/styles/tokens.css` (Create)
- `web/src/styles/app.css` (Create)

**Taille estimée :** Medium (5 fichiers)

---

### Tâche 7 : Contrat `DataRepository`, jeu de données fictif et `MockRepository`

**Description :** Définir l'abstraction `DataRepository` utilisée par toute l'interface et implémenter le mode Mock-First avec un voyage complet et un scénario de conflit simulable.

**Critères d'acceptation :**
- [x] `web/src/data/repository.ts` expose toutes les opérations CRUD (voyages, hébergements, trajets, réservations, POI/étapes, budget, pièces jointes, conflits, état hors-ligne et export).
- [x] `web/src/data/mock-seed.ts` contient un voyage réaliste (vols en heures locales, location voiture, 3 hébergements dont 1 nuit intermédiaire, segments km/durée, POI avec et sans coordonnées, budget prévu/réel, PDF exemple embarqué).
- [x] `web/src/data/mock-repository.ts` persiste les modifications en mémoire/localStorage session et permet de déclencher un conflit simulé (modification concurrente + suppression vs modification).

**Vérification :**
- [x] `npm run typecheck --workspace=web` passe sans erreur.

**Dépendances :** Tâche 4, Tâche 5

**Fichiers touchés :**
- `web/src/data/repository.ts` (Create)
- `web/src/data/mock-seed.ts` (Create)
- `web/src/data/mock-repository.ts` (Create)

**Taille estimée :** Medium (3 fichiers)

---

### Tâche 8 : Coquille applicative, barre d'état, liste des voyages et layout 4 onglets

**Description :** Construire l'entrée React, la barre d'état de synchronisation, la page d'accueil des voyages et la navigation par onglets d'un voyage.

**Critères d'acceptation :**
- [x] `StatusBar.tsx` affiche l'état de connexion, le compteur de modifications en attente, le libellé d'appareil éditable (« Pixel 8 », « Tablette », « PC »), `APP_VERSION` et le bouton de synchro manuelle.
- [x] `TripsListPage.tsx` affiche voyages à venir/en cours/archivés, badges « PDF prêts hors-ligne » / « Mise à jour des PDF requise » + poids local, et boutons « Préparer les PDF hors-ligne », « Libérer l'espace des PDF », « Exporter ZIP » et création de voyage.
- [x] `TripLayoutPage.tsx` affiche l'en-tête synthétique (dates, km cumulés entre hébergements, budget consommé) et les 4 onglets principaux.

**Vérification :**
- [x] `npm run typecheck --workspace=web` et `npm run build --workspace=web` passent.

**Dépendances :** Tâche 6, Tâche 7

**Fichiers touchés :**
- `web/src/components/StatusBar.tsx` (Create)
- `web/src/pages/TripsListPage.tsx` (Create)
- `web/src/pages/TripLayoutPage.tsx` (Create)
- `web/src/App.tsx` (Create)
- `web/src/main.tsx` (Create)

**Taille estimée :** Medium (5 fichiers)

---

### Tâche 9 : Onglet 1 Roadbook chronologique et tests UI

**Description :** Implémenter l'onglet Roadbook jour par jour avec affichage des heures locales murales, blocs trajets entre hébergements, alerte de nuitée intermédiaire et formulaire guidé de création/édition, plus les tests UI associés.

**Critères d'acceptation :**
- [x] `RoadbookTab.tsx` regroupe chronologiquement vols/trains (heures locales sans décalage UTC), locations, hébergements, activités et pièces jointes en 1 tap.
- [x] `AccommodationLegCard.tsx` affiche chaque paire consécutive `N → N+1` (distance km, durée, bouton « Ouvrir l'itinéraire dans Google Maps », édition de `travel_date` et indicateur de nuitées intermédiaires).
- [x] `ItemFormDrawer.tsx` permet d'ajouter/modifier toute entité du roadbook avec extraction automatique de coordonnées si une URL Google Maps est collée.
- [x] `web/tests/roadbook-ui.test.tsx` vérifie l'affichage des heures locales sans décalage et le rendu des segments entre hébergements.

**Vérification :**
- [x] `npm test --workspace=web` passe sans erreur.

**Dépendances :** Tâche 8

**Fichiers touchés :**
- `web/src/components/roadbook/RoadbookTab.tsx` (Create)
- `web/src/components/roadbook/AccommodationLegCard.tsx` (Create)
- `web/src/components/roadbook/ItemFormDrawer.tsx` (Create)
- `web/tests/roadbook-ui.test.tsx` (Create)

**Taille estimée :** Medium (4 fichiers)

---

### Tâche 10 : Onglet 2 Réservations & Documents et visionneuse PDF `<canvas>`

**Description :** Implémenter le coffre des réservations et documents avec copie rapide des références et rendu local des PDF sur `<canvas>` via `pdfjs-dist` (compatible Chrome Android hors-ligne).

**Critères d'acceptation :**
- [x] `BookingsDocumentsTab.tsx` filtre hébergements, vols, trains et locations, propose « Copier la référence » en 1 tap et permet l'ajout/suppression de PDF/images (≤ 20 Mo).
- [x] `AttachmentViewerModal.tsx` rend les images et les PDF dans un `<canvas>` via `pdfjs-dist` (aucune `iframe` ni `<object>`), avec navigation multi-pages et bouton « Télécharger / Ouvrir dans une app externe ».

**Vérification :**
- [x] `npm run typecheck --workspace=web` et `npm run build --workspace=web` passent, et le worker `.mjs` PDF.js est bien présent dans le bundle `web/dist` précaché par Workbox.

**Dépendances :** Tâche 8

**Fichiers touchés :**
- `web/src/components/bookings/BookingsDocumentsTab.tsx` (Create)
- `web/src/components/bookings/AttachmentViewerModal.tsx` (Create)

**Taille estimée :** Small (2 fichiers)

---

### Tâche 11 : Onglet 3 Carte & POI, Onglet 4 Budget (€) et modale d'arbitrage de conflits

**Description :** Compléter les deux derniers onglets de la fiche voyage (Carte OpenStreetMap `L.divIcon` + POI + Budget en euros) ainsi que l'écran d'arbitrage manuel des conflits.

**Critères d'acceptation :**
- [x] `MapAndPoiTab.tsx` affiche les repères sur Leaflet avec `L.divIcon` SVG embarqués (bascule propre en liste ordonnée hors-ligne), liste les fiches sans coordonnées dans « Lieux sans coordonnées sur la carte » avec placement au clic sur la carte, et propose « Chercher des lieux autour dans Google Maps » + import d'URL Google Maps.
- [x] `BudgetTab.tsx` affiche le tableau prévu vs réel (€) par catégorie, l'écart global et un ajout rapide de dépense en 2 taps.
- [x] `ConflictResolverModal.tsx` gère les conflits de modification concurrente (comparaison champ par champ) et les conflits suppression vs modification (« Restaurer et garder ma version » / « Confirmer la suppression »).

**Vérification :**
- [x] `npm run typecheck`, `npm run lint`, `npm test` et `npm run build` passent.
- [x] Lancement `npm run dev:mock` et parcours complet des 4 onglets + simulation de conflit.

**Dépendances :** Tâche 9, Tâche 10

**Fichiers touchés :**
- `web/src/components/map/MapAndPoiTab.tsx` (Create)
- `web/src/components/budget/BudgetTab.tsx` (Create)
- `web/src/components/ConflictResolverModal.tsx` (Create)

**Taille estimée :** Medium (3 fichiers)

---

## Checkpoint Jalon 1 : Validation humaine du prototype visuel Mock-First (après Tâches 5–11)
- [x] `npm run typecheck`, `npm run lint`, `npm run test` et `npm run build` passent sans erreur.
- [x] Le worker `.mjs` de `pdfjs-dist` figure dans la liste de précaching générée du Service Worker (`web/dist/sw.js`).
- [x] Revue visuelle et ergonomique effectuée par le Product Owner en mode `dev:mock` (PC + simulation mobile Pixel 8 / tablette) : validation des 4 onglets, du rendu PDF `<canvas>`, de la carte/liste hors-ligne et de la modale de conflit avant de coder le serveur.

---

## Phase 2 — Jalon 2 : Serveur NAS & Conteneur Docker

### Tâche 12 : Socle serveur Fastify, configuration, schéma SQLite WAL et sauvegarde cohérente

**Description :** Initialiser le workspace `server/`, la configuration runtime, le schéma SQLite initial (avec clés étrangères polymorphes limitées à `trip_id`) et le module base de données gérant migrations pré-sauvegardées, `VACUUM INTO` et purge 30 j.

**Critères d'acceptation :**
- [x] `server/src/db/schema.sql` crée toutes les tables, les index `(trip_id, deleted_at)` et `(server_seq)`, et limite les `FOREIGN KEY` SQL des tables polymorphes `attachments` et `budget_items` à `trip_id`.
- [x] `server/src/db/database.ts` active `journal_mode = WAL`, `foreign_keys = ON`, `busy_timeout = 5000`, crée un backup pré-migration avant toute migration, exécute `VACUUM INTO` (rétention 7 j) et purge les fichiers physiques marqués `deleted_at` depuis plus de 30 jours.

**Vérification :**
- [x] `npm run typecheck --workspace=server` passe sans erreur.

**Dépendances :** Tâche 4

**Fichiers touchés :**
- `server/package.json` (Create)
- `server/tsconfig.json` (Create)
- `server/src/config.ts` (Create)
- `server/src/db/schema.sql` (Create)
- `server/src/db/database.ts` (Create)

**Taille estimée :** Medium (5 fichiers)

---

### Tâche 13 : Moteur de synchronisation transactionnel partiel (`sync-service`) et tests

**Description :** Implémenter la logique serveur de synchronisation (`pushMutations` et `getChangesSince`) gérant le traitement par entité sans rollback global et les conflits suppression vs modification, avec sa suite de tests d'intégration.

**Critères d'acceptation :**
- [x] `pushMutations` traite les mutations dans l'ordre parents → enfants sans rollback global : une mutation divergente retourne `CONFLICT` + `server_record` complet, les autres mutations valides du lot sont validées, et les enfants dont le parent vient d'être rejeté reçoivent `DEFERRED_PARENT_CONFLICT`.
- [x] Une suppression logique (`deleted_at != NULL`) incrémente `version` et `server_seq` et remonte un conflit si une édition concurrente arrive avec l'ancienne version.
- [x] `server/tests/sync-service.test.ts` vérifie ces scénarios sur SQLite temporaire avec ≥ 85 % de couverture de branches.

**Vérification :**
- [x] `npm test --workspace=server -- sync-service.test.ts --coverage` passe.

**Dépendances :** Tâche 12

**Fichiers touchés :**
- `server/src/services/sync-service.ts` (Create)
- `server/tests/sync-service.test.ts` (Create)

**Taille estimée :** Small (2 fichiers)

---

### Tâche 14 : Services pièces jointes idempotents et export ZIP + tests d'intégration

**Description :** Implémenter le stockage sécurisé des pièces jointes (`PUT` et `DELETE` idempotents, contrôle MIME/20 Mo, vérification parente, rétention physique 30 j) et la génération d'archive ZIP autonome par voyage.

**Critères d'acceptation :**
- [x] `attachment-service.ts` n'accepte que `pdf`, `jpeg`, `png`, `webp` ≤ 20 Mo, vérifie l'existence active du parent, renomme en `/data/files/<uuid>.<ext_validee>`, assure l'idempotence `PUT` par `(attachmentId, sha256)` (`200 OK` si identique, `409` si hash différent) et `DELETE` idempotent (`200 OK` si déjà supprimé, soft-delete + nouveau `server_seq`).
- [x] `export-service.ts` génère un ZIP contenant `trip-export.json` et le dossier `documents/` des pièces jointes actives.
- [x] `server/tests/attachment-service.test.ts` vérifie idempotence `PUT`/`DELETE`, rejet MIME/taille/path traversal, `VACUUM INTO`, purge > 30 j et export ZIP (≥ 85 % couverture).

**Vérification :**
- [x] `npm test --workspace=server -- --coverage` passe avec couverture branches ≥ 85 % sur `server/src/services/`.

**Dépendances :** Tâche 13

**Fichiers touchés :**
- `server/src/services/attachment-service.ts` (Create)
- `server/src/services/export-service.ts` (Create)
- `server/tests/attachment-service.test.ts` (Create)

**Taille estimée :** Medium (3 fichiers)

---

### Tâche 15 : Routes HTTP Fastify (`health`, `sync`, `attachments`, `export`)

**Description :** Exposer l'ensemble des endpoints REST attendus par la PWA et le healthcheck Docker avec validation Zod des entrées.

**Critères d'acceptation :**
- [x] `GET /api/health` retourne `{ status: "ok", version: APP_VERSION, sqlite: "wal" }`.
- [x] `POST /api/sync/push` et `GET /api/sync/changes?since=` valident les payloads via `@carnet-de-route/shared`.
- [x] `PUT /api/trips/:tripId/attachments/:attachmentId`, `GET /api/attachments/:attachmentId/content`, `DELETE /api/attachments/:attachmentId` et `GET /api/trips/:tripId/export` délèguent aux services dédiés avec codes HTTP corrects (`200`, `400`, `404`, `409`, `413`).

**Vérification :**
- [x] `npm run typecheck --workspace=server` et `npm run lint` passent.

**Dépendances :** Tâche 14

**Fichiers touchés :**
- `server/src/routes/health.ts` (Create)
- `server/src/routes/sync.ts` (Create)
- `server/src/routes/attachments.ts` (Create)
- `server/src/routes/export.ts` (Create)

**Taille estimée :** Medium (4 fichiers)

---

### Tâche 16 : Assemblage serveur, conteneur Docker `carnet-de-route` et guide utilisateur

**Description :** Assembler l'application Fastify servant l'API et le bundle statique `web/dist`, créer le `Dockerfile` multi-stage `node:22-bookworm-slim` et `docker-compose.yml` (`127.0.0.1:3000:3000`), et rédiger le guide utilisateur NAS + Tailscale + Pixel 8.

**Critères d'acceptation :**
- [x] `server/src/app.ts` et `server/src/index.ts` servent la PWA avec fallback SPA, planifient le backup quotidien `VACUUM INTO` + purge 30 j et ferment SQLite proprement sur `SIGTERM`/`SIGINT`.
- [x] `Dockerfile` utilise `node:22-bookworm-slim`, exécute sous utilisateur non-root `node` et définit `HEALTHCHECK` sur `/api/health`.
- [x] `docker-compose.yml` monte `./data:/data`, mappe strictement `127.0.0.1:3000:3000` et porte `org.opencontainers.image.version`.
- [x] `docs/USER_GUIDE.md` documente Tailscale sur l'hôte DSM (non conteneurisé), `tailscale serve --bg 3000`, l'installation PWA Android, le hors-ligne Google Maps et Synology Hyper Backup.

**Vérification :**
- [x] `npm run build` réussit de bout en bout (`shared`, `web`, `server`).
- [ ] `docker compose build` et `docker compose up -d` démarrent sainement ; `GET http://127.0.0.1:3000/api/health` retourne `200`.

**Dépendances :** Tâche 11, Tâche 15

**Fichiers touchés :**
- `server/src/app.ts` (Create)
- `server/src/index.ts` (Create)
- `Dockerfile` (Create)
- `docker-compose.yml` (Create)
- `docs/USER_GUIDE.md` (Create)

**Taille estimée :** Medium (5 fichiers)

---

## Checkpoint Jalon 2 : Serveur NAS & Conteneur Docker (après Tâches 12–16)
- [x] `npm run typecheck`, `npm run lint` et `npm run build` passent sans erreur.
- [x] `npm test --workspace=server -- --coverage` passe avec ≥ 85 % de couverture sur `server/src/services/`.
- [x] Le serveur compilé démarre et `/api/health` répond `200` avec `sqlite: "wal"` (`version: "0.4.0"`).
- [ ] Validation `docker compose build` + `up -d` sur le NAS Synology (`docker` non installé sur ce poste Windows).

---

## Phase 3 — Jalon 3 : Synchronisation hors-ligne réelle & E2E

### Tâche 17 : Base IndexedDB, moteur `OfflineSyncRepository` et tests `fake-indexeddb`

**Description :** Implémenter le schéma local IndexedDB (`Dexie.js`) et le moteur `OfflineSyncRepository` garantissant un démarrage strict local-first, un timeout de `3000 ms` quand Tailscale est inactif, la synchronisation 3 phases ordonnées et la gestion à la demande des PDF hors-ligne, puis le brancher dans `web/src/main.tsx`.

**Critères d'acceptation :**
- [x] Toutes les lectures/écritures UI passent immédiatement par IndexedDB (aucun blocage au démarrage même sans réseau ni Tailscale) ; les requêtes réseau arrière-plan expirent à `3000 ms` via `AbortController`.
- [x] La synchronisation exécute strictement Phase 1 (`push` parents → enfants) → Phase 2 (`local_blob_outbox` `upload`/`delete` idempotents) → Phase 3 (`pull` + avancée `last_server_seq` dans une seule transaction IndexedDB).
- [x] `prepareTripOffline()` demande `navigator.storage.persist()` et télécharge les Blobs manquants ; `freeTripOfflineStorage()` purge uniquement les Blobs en gardant toutes les données texte ; l'état « PDF prêts hors-ligne » vs « Mise à jour des PDF requise » se calcule dynamiquement.
- [x] `web/tests/offline-sync-repository.test.ts` (avec `fake-indexeddb`) valide le cas Tailscale coupé (`navigator.onLine === true` + timeout 3 s), la transaction atomique, l'arbitrage de conflit et la gestion des PDF avec ≥ 85 % de couverture.

**Vérification :**
- [x] `npm test --workspace=web -- --coverage` passe avec couverture branches ≥ 85 % sur `web/src/data/offline-sync-repository.ts`.

**Dépendances :** Tâche 11, Tâche 16

**Fichiers touchés :**
- `web/src/data/indexeddb.ts` (Create)
- `web/src/data/offline-sync-repository.ts` (Create)
- `web/tests/offline-sync-repository.test.ts` (Create)
- `web/src/main.tsx` (Modify)

**Taille estimée :** Medium (4 fichiers)

---

### Tâche 18 : Tests E2E Playwright (CUJs 1 à 5, mode avion, PDF `<canvas>` et conflits)

**Description :** Écrire et exécuter la suite E2E Playwright contre le serveur réel afin de valider tous les parcours critiques de bout en bout, y compris en mode hors-ligne strict et sur deux appareils concurrents.

**Critères d'acceptation :**
- [x] Valide la création d'un roadbook + segments km/durée entre hébergements (CUJ 1) et l'ajout d'un POI + lien Google Maps (CUJ 2).
- [x] Valide le clic « Préparer les PDF hors-ligne », la coupure réseau (`context.setOffline(true)`), l'affichage immédiat des données texte et le rendu `<canvas>` d'un billet PDF sans réseau (CUJ 3).
- [x] Valide l'ajout/suppression d'une pièce jointe et l'ajout d'une dépense hors-ligne puis leur synchronisation à la reconnexion (CUJ 4) ainsi que les liens itinéraires Google Maps (CUJ 5).
- [x] Valide l'édition concurrente depuis deux contextes navigateur (Pixel 8 + Tablette), y compris suppression vs modification, jusqu'à l'arbitrage complet et la cohérence finale.

**Vérification :**
- [x] `npm run test:e2e` passe intégralement en simulation mobile Pixel 8 et desktop.

**Dépendances :** Tâche 17

**Fichiers touchés :**
- `e2e/playwright.config.ts` (Create)
- `e2e/tests/offline-and-conflicts.spec.ts` (Create)

**Taille estimée :** Small (2 fichiers)

---

## Checkpoint Jalon 3 : Recette complète, validation Pixel 8 & gouvernance finale (après Tâches 17–18)
- [x] Suite complète au vert : `npm run typecheck`, `npm run lint`, `npm run build`, `npm test -- --coverage` (≥ 85 % sur `shared/src/`, `server/src/services/`, `offline-sync-repository.ts`) et `npm run test:e2e`.
- [ ] Validation manuelle sur Pixel 8 via `https://<nas>.<tailnet>.ts.net` : installation PWA, « Préparer les PDF hors-ligne », coupure Tailscale puis mode avion, lecture immédiate des textes et rendu `<canvas>` d'un PDF, saisie d'une dépense hors-ligne, puis réactivation Tailscale et vérification sur PC (ainsi que `docker compose build` / `up -d` sur le NAS Synology).
- [x] Numéro de version incrémenté dans `package.json`, `docker-compose.yml` et `CHANGELOG.md` avant le commit de livraison.
- [x] Production de l'`egm-drift-report`, bilan des tests en 5 lignes et note mémoire Second Cerveau dans `00_INBOX_CERVEAU/`.
