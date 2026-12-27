# Changelog — Carnet de Route

Toutes les évolutions notables de ce projet sont documentées dans ce fichier.
Le format s'inspire de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et suit le [Semantic Versioning](https://semver.org/lang/fr/).

## [1.0.2] - 2026-12-27

### Corrigé
- Utilisation de `npm ci --ignore-scripts` dans [Dockerfile](./Dockerfile) (étapes `builder` et `runner`) + test de chargement SQLite en fin de build : empêche `npm 10` (`node:22-bookworm-slim`) de tenter `node-gyp rebuild` sans Python alors que `better-sqlite3@13.2.0` embarque déjà ses binaires précompilés Linux (`prebuilds/`).

## [1.0.1] - 2026-12-27

### Modifié
- Ajout de `pull_policy: build` dans [docker-compose.yml](./docker-compose.yml) afin de forcer la construction locale de l'image depuis le `Dockerfile` lors d'un déploiement GitOps sous Arcane (sans tentative de `docker pull` sur un registre distant).

## [1.0.0] - 2026-12-27

### Ajouté
- Base locale IndexedDB (`Dexie.js` dans `web/src/data/indexeddb.ts`) et moteur `OfflineSyncRepository` (`web/src/data/offline-sync-repository.ts`) branché par défaut dans `web/src/main.tsx` : lecture/écriture strictement local-first, timeout réseau `3000 ms` via `AbortController` lorsque Tailscale est inactif, synchronisation 3 phases ordonnées (`push` parents→enfants, `local_blob_outbox` idempotente, `pull` atomique avec curseur `last_server_seq`), gestion à la demande « Préparer les PDF hors-ligne » / « Libérer l'espace des PDF » avec `navigator.storage.persist()`.
- Tests unitaires `OfflineSyncRepository` (`fake-indexeddb`, couverture de branches ≥ 85 %) validant démarrage hors-ligne, timeout 3 s Tailscale, arbitrage de conflits et téléchargement sélectif des PDF.
- Suite E2E Playwright (`e2e/playwright.config.ts`, `e2e/tests/offline-and-conflicts.spec.ts`) validant les CUJs 1 à 5 contre le serveur réel : roadbook, trajets entre hébergements, POI + Google Maps, mise en cache et rendu `<canvas>` PDF en mode avion strict, ajout/suppression hors-ligne puis synchro, et arbitrage multi-appareils (Pixel 8 + Tablette) dont suppression vs modification.

### Modifié
- Mise à jour de `better-sqlite3` vers `^13.2.0` (`engines.node: >=22`) pour compatibilité native sans crash sous Node.js 24 (en plus de Node 22 dans Docker).

## [0.4.0] - 2026-12-27

### Ajouté
- Serveur NAS Fastify + SQLite WAL (`server/`) avec migrations pré-sauvegardées, snapshots quotidiens cohérents (`VACUUM INTO`, rétention 7 j) et purge des pièces jointes supprimées après 30 jours.
- Moteur de synchronisation transactionnel partiel (`sync-service.ts`) sans rollback global, gestion `DEFERRED_PARENT_CONFLICT` et conflits suppression vs modification.
- Stockage sécurisé et idempotent des pièces jointes (`PUT`/`DELETE`, validation MIME, plafond 20 Mo, anti path traversal) et export ZIP autonome par voyage (`export-service.ts`).
- Routes REST `/api/health`, `/api/sync/*`, `/api/trips/:tripId/attachments/:attachmentId`, `/api/attachments/*` et `/api/trips/:tripId/export`, servant le bundle statique PWA.
- Conteneur Docker multi-stage `node:22-bookworm-slim` (`Dockerfile`, `docker-compose.yml` lié sur `127.0.0.1:3000`) et guide d'installation Synology/Tailscale/Pixel 8 ([docs/USER_GUIDE.md](./docs/USER_GUIDE.md)).

## [0.3.0] - 2026-12-27

### Ajouté
- Prototype visuel complet **Mock-First** (`web/` sur `MockRepository` avec voyage de démonstration Italie du Nord + simulation de conflits).
- Configuration PWA (`vite-plugin-pwa`, manifeste « Carnet de Route », icônes Android 192/512/maskable, précaching Workbox incluant le worker `.mjs` de `pdfjs-dist`).
- Interface adaptative mobile Pixel 8 / tablette / PC (`StatusBar`, `TripsListPage`, `TripLayoutPage` à 4 onglets).
- Onglet Roadbook chronologique (`RoadbookTab`, `AccommodationLegCard` avec nuitées intermédiaires et liens Google Maps, `ItemFormDrawer` avec extraction auto de coordonnées Google Maps).
- Onglet Réservations & Documents (`BookingsDocumentsTab` avec copie de référence en 1 tap, `AttachmentViewerModal` rendant les PDF en `<canvas>` via `pdfjs-dist` sans `iframe`).
- Onglet Carte & POI (`MapAndPoiTab` avec OpenStreetMap `L.divIcon`, mode hors-ligne en liste, section « Lieux sans coordonnées sur la carte » + placement au clic, recherche Google Maps).
- Onglet Budget (€) (`BudgetTab` prévu vs réel en centimes entiers) et modale d'arbitrage des conflits (`ConflictResolverModal`, incluant suppression vs modification).

## [0.2.0] - 2026-12-27

### Ajouté
- Qualité et configuration outillage : ESLint 9 flat config (`eslint.config.mjs`), `.prettierrc` et `.dockerignore`.
- Package partagé `@carnet-de-route/shared` : schémas Zod (heures locales murales, montants en centimes entiers), contrat de synchronisation 3 phases (`APPLIED`, `CONFLICT`, `DEFERRED_PARENT_CONFLICT`), générateur/parseur d'URLs Google Maps sans clé API et logique métier pure du roadbook (paires d'hébergements consécutives, nuitées intermédiaires, totaux km/durée/budget).
- Suite de tests unitaires `shared/` (16+ tests Vitest avec couverture de branches ≥ 85 %).

## [0.1.0] - 2026-12-27

### Ajouté
- Spécification d'architecture validée (`docs/architecture/design_draft_carnet_de_route.md`, 5/5 PASS Goldfish).
- Plan d'implémentation incrémental et liste de tâches (`tasks/plan.md`, `tasks/todo.md`).
- Socle de gouvernance et configuration racine du monorepo (`CONSTRAINTS.md`, `CHANGELOG.md`, `package.json`, `tsconfig.base.json`, `.gitignore`).
