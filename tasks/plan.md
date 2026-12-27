# Plan d'implémentation : Carnet de Route

* **Spec source :** [docs/architecture/design_draft_carnet_de_route.md](../docs/architecture/design_draft_carnet_de_route.md) (Statut : Approved, 5/5 PASS Goldfish)
* **Dépôt GitHub :** https://github.com/Roxane210/carnet-de-voyage
* **Mode d'exécution :** Mode B séquentiel, Mock-First, lots de 5 fichiers maximum par tâche (incrément de version + `CHANGELOG.md` avant commit à chaque évolution).

## Vue d'ensemble

« Carnet de Route » est une application web progressive (PWA) personnelle et familiale de planification de voyages, hébergée dans un conteneur Docker unique (`carnet-de-route`) sur NAS Synology et installable sur Pixel 8, tablette Android et PC. Elle regroupe le roadbook chronologique jour par jour (hébergements, locations, billets de transport avec références, segments de distance et durée entre hébergements), un coffre de pièces jointes (PDF/captures) consultable sans connexion, un suivi de budget en euros et une carte OpenStreetMap couplée à des liens directs gratuits vers Google Maps.

## Décisions d'architecture clés

* **Cartographie et itinéraires sans compte Google Cloud :** Carte de synthèse OpenStreetMap via Leaflet (`L.divIcon` SVG embarqués pour éviter les erreurs 404 sous Vite et hors-ligne) ; ouverture directe de Google Maps pour les itinéraires entre hébergements, la navigation hors-ligne et la recherche de points d'intérêt proches, avec saisie guidée et extraction locale des coordonnées (`@lat,lng`, `!3dlat!4dlng`, `?q=`, `destination=`, `ll=`).
* **Disponibilité hors-ligne permanente (sans réseau ni Tailscale) :** Démarrage strictement local-first depuis IndexedDB (`Dexie.js`) afin que l'application et toutes les données texte de tous les voyages restent toujours accessibles même sans réseau et même si Tailscale est désactivé. Un timeout court (`3000 ms` via `AbortController`) empêche tout blocage lorsque le Wi-Fi/4G est actif mais que Tailscale est coupé.
* **Pièces jointes PDF/images compatibles Chrome Android :** Téléchargement à la demande par voyage (« Préparer les PDF hors-ligne » / « Libérer l'espace des PDF ») avec `navigator.storage.persist()`, plafond à 20 Mo par fichier, et rendu `<canvas>` via `pdfjs-dist@^5.2` (worker `.mjs` précaché par Workbox via `globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg}']`, aucune `iframe`).
* **Synchronisation en 3 phases et arbitrage des conflits :**
  1. `POST /api/sync/push` par ordre de dépendance (`trips` → entités enfants), traitement par entité sans rollback global en cas de conflit (`CONFLICT` + `server_record`, enfants dépendants marqués `DEFERRED_PARENT_CONFLICT`).
  2. Traitement idempotent de `local_blob_outbox` (`PUT` par `attachmentId` + `sha256`, `DELETE` logique idempotent avec rétention physique de 30 jours).
  3. `GET /api/sync/changes?since=<last_server_seq>` avec application des changements et avancée du curseur `last_server_seq` dans une seule transaction IndexedDB.
  Écran d'arbitrage manuel pour modifications concurrentes et conflits suppression vs modification.
* **Serveur Docker unique et fiabilité Synology :** Image `node:22-bookworm-slim` (glibc pour binaires `better-sqlite3` précompilés fiables), Fastify + SQLite en mode WAL (`foreign_keys = ON`, `busy_timeout = 5000`), liaison locale stricte `127.0.0.1:3000:3000` exposée uniquement en HTTPS privé via `tailscale serve` (`*.ts.net`, origine HTTPS unique à la maison comme en voyage), sauvegardes pré-migration et quotidiennes cohérentes (`VACUUM INTO` sur 7 jours) + export ZIP autonome par voyage.
* **Précision métier :** Horaires métier stockés en heure locale murale telle que saisie (`YYYY-MM-DDTHH:mm`, sans décalage UTC lors des changements de fuseau), budget mono-devise en euros stocké en centimes entiers (`*_eur_cents`), et nuitées non contiguës gérées sur les segments entre hébergements.

## Graphe de dépendances

```text
Phase 0 : Socle, Gouvernance & Contrats partagés (shared/)
    │
    ▼
Phase 1 : Prototype visuel Mock-First (web/ sur MockRepository)
    │
    ├──► [Checkpoint Jalon 1 : Validation humaine UX sur PC / Tablette / Pixel 8]
    │
    ▼
Phase 2 : Serveur SQLite WAL, API Sync/Attachments/Export & Docker (server/)
    │
    ▼
Phase 3 : Moteur hors-ligne IndexedDB (OfflineSyncRepository) & Tests E2E Playwright
```

## Index des phases et tâches

Suivi détaillé (critères d'acceptation, commandes de vérification, fichiers exacts) dans [tasks/todo.md](./todo.md).

### Phase 0 — Jalon 0 : Socle & Contrats partagés
- [x] Tâche 1 : Gouvernance projet et configuration racine du monorepo (5 fichiers)
- [x] Tâche 2 : Qualité de code (ESLint/Prettier) et exclusions Docker (3 fichiers)
- [x] Tâche 3 : Modèles Zod et contrat du protocole de synchronisation dans `shared/` (4 fichiers)
- [x] Tâche 4 : Logique métier pure Google Maps + roadbook et tests unitaires `shared/` (5 fichiers)
- [x] **Checkpoint Jalon 0 :** `typecheck`, `lint`, `build` et tests unitaires `shared/` (≥ 85 % couverture) passent.

### Phase 1 — Jalon 1 : Prototype visuel Mock-First
- [x] Tâche 5 : Configuration Vite + PWA (`vite-plugin-pwa`, manifest « Carnet de Route », précaching `.mjs`) (4 fichiers)
- [x] Tâche 6 : Icônes PWA Android et design system adaptatif mobile/tablette/PC (5 fichiers)
- [x] Tâche 7 : Contrat `DataRepository`, jeu de données réaliste et `MockRepository` avec simulation de conflit (3 fichiers)
- [x] Tâche 8 : Coquille applicative, barre d'état, page liste des voyages et layout 4 onglets (5 fichiers)
- [x] Tâche 9 : Onglet 1 Roadbook chronologique (heures locales murales + segments hébergements) et tests UI (4 fichiers)
- [x] Tâche 10 : Onglet 2 Réservations & Documents et visionneuse PDF `<canvas>` via `pdfjs-dist` (2 fichiers)
- [x] Tâche 11 : Onglet 3 Carte OpenStreetMap (`L.divIcon`) & POI, Onglet 4 Budget (€) et modale d'arbitrage de conflits (3 fichiers)
- [x] **Checkpoint Jalon 1 (Validation humaine UX) :** Prototype navigable validé en mode `mock` sur PC, tablette et mobile avant tout branchement serveur.

### Phase 2 — Jalon 2 : Serveur NAS & Conteneur Docker
- [x] Tâche 12 : Socle serveur Fastify, configuration, schéma SQLite WAL, migrations pré-sauvegardées et backup `VACUUM INTO` (5 fichiers)
- [x] Tâche 13 : Moteur de synchronisation transactionnel partiel (`sync-service`) et tests d'intégration (2 fichiers)
- [x] Tâche 14 : Services pièces jointes (`PUT`/`DELETE` idempotents, rétention 30 j) et export ZIP + tests d'intégration (3 fichiers)
- [x] Tâche 15 : Routes HTTP Fastify (`health`, `sync`, `attachments`, `export`) (4 fichiers)
- [x] Tâche 16 : Assemblage serveur, conteneur Docker `carnet-de-route` (`node:22-bookworm-slim`) et guide Synology/Tailscale (5 fichiers)
- [x] **Checkpoint Jalon 2 :** Tests d'intégration serveur ≥ 85 %, `/api/health` à `200` (`sqlite: "wal"`) vérifié sur serveur compilé (`docker compose build` à exécuter sur le NAS, `docker` absent sur ce poste Windows).

### Phase 3 — Jalon 3 : Synchronisation hors-ligne réelle & E2E
- [x] Tâche 17 : Base IndexedDB (`Dexie.js`), `OfflineSyncRepository` (local-first, timeout 3 s, 3 phases, gestion PDF hors-ligne) et tests `fake-indexeddb` (4 fichiers)
- [x] Tâche 18 : Tests E2E Playwright des 5 CUJs (mode avion, rendu `<canvas>` PDF, pièces jointes hors-ligne, conflits 2 appareils) (2 fichiers)
- [ ] **Checkpoint Jalon 3 (Recette complète & Gouvernance finale) :** Tous tests unitaires, d'intégration et E2E au vert (`typecheck`, `lint`, `build`, couvertures ≥ 85 %, Playwright E2E 2/2) ; reste validation manuelle sur matériel réel (build Docker sur NAS Synology + test physique Pixel 8 via `https://<nas>.<tailnet>.ts.net`). Version passée à `1.0.0`, `CHANGELOG.md`, `egm-drift-report` et note Second Cerveau produits.

## Risques et mitigations

| Risque | Impact | Stratégie de mitigation |
| :--- | :--- | :--- |
| Rendu PDF impossible en `iframe` sur Chrome Android hors-ligne (CUJ 3) | Élevé | Utiliser `pdfjs-dist@^5.2` en rendu `<canvas>` avec worker `.mjs` précaché explicitement dans `workbox.globPatterns`, complété par un bouton de téléchargement local. |
| Tailscale coupé alors que le Wi-Fi/4G est actif (`navigator.onLine === true`) | Élevé | Lecture/écriture strictement local-first dans IndexedDB dès l'ouverture ; timeout `AbortController` de `3000 ms` sur la synchro en arrière-plan avec bascule silencieuse en mode local. |
| Échec de compilation native `better-sqlite3` sur Alpine (musl) | Moyen | Utiliser `node:22-bookworm-slim` (glibc) dans le `Dockerfile` pour disposer de binaires précompilés fiables sur x86_64 et ARM64. |
| Corruption de `voyage.db` lors d'une sauvegarde NAS Synology Hyper Backup à chaud | Élevé | Générer chaque nuit une copie cohérente via `VACUUM INTO` dans `/data/backups/` (rétention 7 jours) afin que Hyper Backup sauvegarde des snapshots statiques intègres. |
| Scission d'IndexedDB sur Android si deux URLs différentes sont utilisées (LAN vs Tailscale) | Élevé | Imposer une origine HTTPS unique `https://<nom-nas>.<tailnet>.ts.net` via `tailscale serve` avec le conteneur lié uniquement sur `127.0.0.1:3000`. |
| Purge silencieuse du cache navigateur sur Pixel 8 | Moyen | Appeler `navigator.storage.persist()` lors du clic « Préparer les PDF hors-ligne », conserver les textes légers séparément des PDF, et offrir « Libérer l'espace des PDF ». |

## Questions ouvertes

Aucune question ouverte en suspens (toutes les décisions fonctionnelles et architecturales ont été tranchées et validées dans la spécification).
