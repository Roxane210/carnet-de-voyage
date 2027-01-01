# Contraintes et Invariants — Carnet de Route

Ce document regroupe les règles non négociables issues de la spécification approuvée ([docs/architecture/design_draft_carnet_de_route.md](./docs/architecture/design_draft_carnet_de_route.md)). Toute évolution doit respecter ces invariants sauf mise à jour préalable de la spécification.

## 1. Géographie sans coût ni compte Google Cloud

* **Aucune clé API Google Maps Platform :** Ne jamais introduire de dépendance à Google Cloud, à un compte de facturation ou à une API cartographique payante.
* **Liens directs Google Maps + saisie guidée :** Les itinéraires entre hébergements, la navigation hors-ligne et la recherche de points d'intérêt ouvrent directement l'application ou le site Google Maps. Le parseur local extrait `lat`/`lng` sans appel réseau pour `@lat,lng`, `!3dlat!4dlng`, `?q=lat,lng`, `destination=lat,lng` et `ll=lat,lng`.
* **Carte de synthèse Leaflet / OpenStreetMap :** Utiliser exclusivement des marqueurs SVG embarqués via `L.divIcon` (jamais les PNG par défaut de Leaflet susceptibles d'échouer en 404 sous Vite ou hors-ligne). Les fiches sans coordonnées restent visibles dans la section dédiée « Lieux sans coordonnées sur la carte ».

## 2. Sécurité réseau et déploiement NAS

* **Exposition privée uniquement via Tailscale HTTPS :** Aucune authentification applicative n'est intégrée. Le conteneur Docker `carnet-de-route` doit être lié exclusivement à `127.0.0.1:3000:3000` et exposé en HTTPS privé via `tailscale serve` (`https://<nom-nas>.<tailnet>.ts.net`), assurant une origine HTTPS unique à la maison comme en voyage.
* **Interdiction absolue d'exposition publique :** Ne jamais exposer le port Docker sur `0.0.0.0` côté hôte ni ouvrir de port sur la box Internet.
* **Conteneur unique glibc :** Image `node:22-bookworm-slim` (glibc pour binaires précompilés `better-sqlite3`), utilisateur non-root `node`, volume unique `/data`, `HEALTHCHECK` sur `GET /api/health`.

## 3. Disponibilité hors-ligne garantie (sans réseau ni Tailscale)

* **Strict local-first :** Toutes les lectures et écritures de l'interface passent immédiatement par IndexedDB (`Dexie.js`). L'application et toutes les données texte de tous les voyages restent toujours consultables sans réseau et même lorsque Tailscale est désactivé.
* **Timeout court si Tailscale est inactif :** Tout appel réseau de synchronisation en arrière-plan applique un timeout `AbortController` de `3000 ms` afin de ne jamais bloquer le démarrage quand `navigator.onLine === true` (Wi-Fi/4G actif) mais que `*.ts.net` est injoignable.
* **Pièces jointes PDF/images à la demande :**
  * Plafond strict de `20 Mo` par fichier et liste blanche MIME (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`).
  * Renommage serveur obligatoire en `/data/files/<attachment_id>.<ext_validee>` (aucune utilisation directe du nom de fichier utilisateur pour prévenir le path traversal).
  * Gestion locale explicite via **« Préparer les PDF hors-ligne »** (`navigator.storage.persist()`) et **« Libérer l'espace des PDF »** (qui ne supprime jamais les données texte).
  * **Rendu PDF Android :** Rendre les PDF dans un `<canvas>` via `pdfjs-dist@^6.5` avec worker `.mjs` local précaché dans `workbox.globPatterns` (`**/*.{js,mjs,css,html,ico,png,svg}`). Interdiction d'utiliser `<iframe>` ou `<object>` pour afficher un PDF local, et interdiction d'appel CDN.

## 4. Protocole de synchronisation 3 phases et arbitrage des conflits

* **Ordre strict d'un cycle de synchro :**
  1. Phase 1 — `POST /api/sync/push` par ordre de dépendance (`trips` → `accommodations`, `bookings`, `places_activities`, `accommodation_legs`, `budget_items`), traitement par entité **sans rollback global** (`APPLIED`, `CONFLICT` + `server_record`, `DEFERRED_PARENT_CONFLICT`).
  2. Phase 2 — Traitement idempotent de `local_blob_outbox` (`action: 'upload' | 'delete'`) : `PUT` idempotent par `(attachmentId, sha256)` et `DELETE` idempotent (suppression logique + rétention physique 30 jours avant purge).
  3. Phase 3 — `GET /api/sync/changes?since=<last_server_seq>` : application des changements et avancée du curseur `last_server_seq` dans une **unique transaction IndexedDB**.
* **Zéro perte silencieuse :** Toute divergence de `version` (y compris suppression logique `deleted_at` vs modification concurrente) déclenche l'écran d'arbitrage manuel.

## 5. Intégrité des données métier et SQLite

* **Horaires métier en heure locale murale :** Stocker `start_local_datetime`, `end_local_datetime`, `check_in_time`, `check_out_time` et `start_local_time` en chaînes naïves locales (`YYYY-MM-DDTHH:mm` ou `HH:mm`), sans conversion UTC automatique. Seuls `updated_at`, `deleted_at` et `created_at` sont en ISO-8601 UTC.
* **Budget mono-devise en centimes entiers :** Stocker tous les montants en euros sous forme d'entiers (`planned_eur_cents`, `actual_eur_cents`) — aucun nombre flottant.
* **SQLite WAL et sauvegardes cohérentes :** Activer `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`. Sur les tables polymorphes (`attachments`, `budget_items`), limiter la `FOREIGN KEY` SQL à `trip_id`. Créer une sauvegarde pré-migration automatique et un snapshot quotidien `VACUUM INTO` conservé 7 jours dans `/data/backups/`.

## 6. Gouvernance de développement

* **Mode B séquentiel & Mock-First :** Lots de 5 fichiers maximum par tâche ; validation complète du prototype visuel sur `MockRepository` avant branchement du serveur.
* **Qualité et versionning :** Couverture de branches ≥ 85 % exigée sur `shared/src/`, `server/src/services/` et `web/src/data/offline-sync-repository.ts`. À chaque évolution ou correctif, incrémenter la version (`package.json`, `docker-compose.yml` et `CHANGELOG.md`) et exécuter les tests avant tout commit atomique.
