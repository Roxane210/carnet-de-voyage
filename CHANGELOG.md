# Changelog — Carnet de Route

Toutes les évolutions notables de ce projet sont documentées dans ce fichier.
Le format s'inspire de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et suit le [Semantic Versioning](https://semver.org/lang/fr/).

## [1.3.0] - 2027-01-01

### Sécurité
- **Dépendances de production durcies (`npm audit --omit=dev` + `google/osv-scanner`) :**
  - Mise à jour de `pdfjs-dist` (`5.7.284` → `^6.5.438`) corrigeant la vulnérabilité élevée `GHSA-hq66-cqwq-w95j`, avec adaptation du nettoyage `loadingTask.destroy()` dans [AttachmentViewerModal.tsx](./web/src/components/bookings/AttachmentViewerModal.tsx) et mise à jour de [CONSTRAINTS.md](./CONSTRAINTS.md).
  - Mise à jour de `@fastify/static` (`8.3.0` → `^11.0.0`), éliminant les 4 vulnérabilités directes.
  - Migration de `zod` (`3.25.76` → `^4.6.7`) avec typage explicite des clés `z.record(z.string(), z.unknown())` dans [sync-protocol.ts](./shared/src/sync-protocol.ts).
  - Résultat production : **0 vulnérabilité critique ou élevée** (`npm audit --omit=dev` : 3 alertes modérées transitives résiduelles `glob`/`minimatch` sous `@fastify/static@11`, sans exposition utilisateur sur Tailscale privé ; `osv-scanner` : 22 → 18 alertes dont 0 critique/élevée en production).

### Ajouté & Amélioré
- **Charte [DESIGN.md](./DESIGN.md) & Refonte Roadbook style Wanderlog :**
  - Création de [DESIGN.md](./DESIGN.md) (palette clair/sombre WCAG 2.2 AA, typographie système sans CDN, chiffres `tabular-nums`, règles *à faire / à éviter*) validée via maquettes Stitch Mock-First (`Pixel 8` clair/sombre + `Tablette/PC` split-screen).
  - Nouveau rail chronologique vertical à pastilles rondes numérotées (`1`, `2`, `3`…) assorties aux marqueurs SVG `L.divIcon` numérotés sur la carte OpenStreetMap + légende (`Hébergement`, `Transport`, `Visite`).
  - Cartes allégées en 3 lignes (suppression de la duplication du montant budgétaire dans l'en-tête), bandeaux multi-jours compacts sur 1 ligne, connecteur trajet entre hébergements (`AccommodationLegCard`) à liseré corail et bandeau d'alerte nuitée manquante, dates courtes lisibles (`Jour 1 · ven. 10 juil.`), et cibles tactiles élargies sur les puces Ville pour Pixel 8.
- **Météo prévisionnelle Open-Meteo mise en cache hors-ligne :**
  - Intégration 100 % gratuite et sans clé API de **Open-Meteo** (`forecast` 16 jours + `geocoding`) dans [weather.ts](./web/src/utils/weather.ts) avec migration Dexie non destructive `version(2)` (`weather_cache` & `geocode_cache` dans [indexeddb.ts](./web/src/data/indexeddb.ts)).
  - Timeout court `AbortController` `3000 ms`, zéro appel réseau en mode avion (`navigator.onLine === false`), conservation silencieuse du cache (`· Cache JJ/MM`) en cas de panne ou hors Tailscale, et masquage propre hors fenêtre prévisionnelle.
- **Recette Pixel 8 :** ajout d'une checklist de validation mobile/hors-ligne et rappel de l'option **`google/artemis`** (en veille — émulateur ou téléphone de test uniquement) dans [docs/USER_GUIDE.md](./docs/USER_GUIDE.md).

## [1.2.2] - 2026-12-30

### Ajouté & Amélioré
- **Fenêtre dédiée de saisie du coût sur chaque fiche :** chaque fiche d'hébergement, vol, train, location, billet ou spectacle/visite (dans **Réservations** et dans le **Roadbook**) dispose d'un bouton direct `+ Coût (€)` / montant cliquable ouvrant [ReservationCostModal.tsx](./web/src/components/bookings/ReservationCostModal.tsx) pour saisir ou modifier le coût réel, le coût prévu, la catégorie et les notes, ou retirer le coût, avec prise en compte immédiate dans le Budget total du voyage.
- **Factorisation & validation budgétaire :** extraction de la logique partagée dans [linked-budget.ts](./web/src/utils/linked-budget.ts) (réutilisée par `ReservationCostModal` et `ItemFormDrawer`) avec validation explicite des montants saisis.

## [1.2.1] - 2026-12-30

### Corrigé & Renforcé
- **Sécurité des liens & téléchargements :** validation stricte `http:`/`https:` sur les URL d'itinéraires (`maps_directions_url`) via `sanitizeHttpUrl` et en-tête RFC 5987 (`filename*=UTF-8''`) lors du téléchargement de pièces jointes côté serveur.
- **Fiabilité hors-ligne & pièces jointes :** délai étendu (`45 s`) pour le transfert de gros PDF/photos sans bloquer la synchro JSON rapide (`3 s`), purge automatique des entrées fantômes si le serveur refuse un fichier (`400`/`404`/`409`/`413`), nettoyage systématique des pièces jointes et blobs orphelins à la suppression d'un voyage, hébergement, réservation ou spectacle, et verrou de soumission dans le tiroir pour éviter tout doublon en cas d'échec d'upload.
- **Ergonomie & accessibilité :** bouton d'ajout PDF/Photo utilisable au clavier (`AttachmentUploadButton`), rejet des fichiers vides (`0 octet`), conservation du statut (`confirmed`, etc.) lors du déplacement d'un spectacle vers un autre jour, touche `Échap` isolée sur la visionneuse PDF sans fermer le tiroir sous-jacent, et mise à jour fluide des marqueurs sélectionnés sur la carte Leaflet.
- **Qualité & factorisation :** factorisation des formateurs et libellés dans `web/src/utils/format.ts`, validation partagée des fichiers dans `web/src/utils/attachments.ts`, pré-indexation des budgets/pièces jointes, et ajout de tests ciblés (migration SQLite `v1.1 -> v1.2`, purge hors-ligne, nettoyage à la suppression, accessibilité & `Échap`).

## [1.2.0] - 2026-12-30

### Ajouté
- **Pièces jointes PDF / Photos partout dans le Roadbook :** chaque carte du Roadbook (hébergements, transports/locations, spectacles et visites) dispose du bouton direct `+ PDF / Photo`, et le tiroir de création/édition permet désormais de joindre des PDF/photos dès la création ou en modification pour tous les types de fiches.
- **Spectacles / Visites complets dans le Roadbook :** création directe d'un spectacle (`show`) ou d'une visite avec catégorie, statut (`Planifié`, `Confirmé / Réservé`, `Idée POI`, `Fait`, `Annulé`), numéro de réservation / billet (`booking_ref`), billetterie / organisateur (`provider`), coût (€) lié au Budget et pièces jointes.
- **Onglet Réservations enrichi (« Spectacles / Visites ») :** nouveau filtre `Spectacles / Visites`, bouton `+ Spectacle / Visite`, et édition/annulation/réactivation/suppression/PDF disponibles sur 100 % des réservations (hébergements, transports, locations, billets, spectacles et visites).
- **Migration SQLite `003_v1_2_place_bookings`** automatique avec sauvegarde pré-migration `VACUUM INTO` ajoutant `booking_ref` et `provider` à `places_activities`.

## [1.1.2] - 2026-12-30

### Corrigé
- Correction d'un appel `uniqueDbName()` dans [web/tests/offline-sync-repository.test.ts](./web/tests/offline-sync-repository.test.ts) qui faisait échouer `tsc` (`npm run build`) lors de la construction de l'image Docker.

## [1.1.1] - 2026-12-29

### Corrigé
- **Carte interactive (`InteractiveTripMap`) :** Correction du rechargement des marqueurs au retour du réseau (`online`), ajout d'un `ResizeObserver` appelant `map.invalidateSize()` (évite les tuiles grises sur Pixel 8 lors du basculement « Voir la carte »), montage à la demande sur mobile, filtrage des réservations multi-jours sur les jours intermédiaires et construction DOM sécurisée des popups sans HTML brut.
- **Unification Carte & POI :** `MapAndPoiTab` réutilise `InteractiveTripMap` (suppression de ~180 lignes dupliquées) et exclut les hébergements/réservations annulés de la carte et du sélecteur « Autour de ».
- **Budget & Réactivation :** Annuler puis réactiver un hébergement ou une réservation préserve son coût lié ; les trajets et budgets liés à des éléments annulés sont exclus automatiquement de `computeTripTotals` (avec badge `Annulé (exclu)` dans l'onglet Budget).
- **Export ZIP & Migration SQLite :** Désérialisation propre de `trip.day_cities` dans `export-service.ts`, exécution transactionnelle de la migration `002_v1_1_planning` avec test dédié `v1.0 → v1.1` et garde-fou `MAX_SPAN_DAYS` contre les fautes de frappe d'année.
- **Validation formulaire & UX Roadbook :** Validation des bornes `lat`/`lng` et `end >= start` dans `ItemFormDrawer` (empêche tout blocage HTTP 400 en synchronisation), boutons « Monter / Descendre » limités au même créneau horaire, édition de ville cohérente lorsqu'un hébergement couvre le jour, et affichage lisible des objets `day_cities` dans `ConflictResolverModal`.
- **Accessibilité & Mode sombre WCAG AA :** Passage des 4 cartes KPI du Tableau de bord en vrais `<button>`, ajout d'`aria-label` sur les boutons d'édition du Roadbook, fermeture `Escape` sur les modales, contrastes ≥ 4,5:1 en mode sombre (`--primary-bg` / `--accent-bg`) et fond lisible sur le champ d'appareil dans `StatusBar`.

## [1.1.0] - 2026-12-29

### Ajouté
- **Localisation (ville) sur chaque jour du Roadbook** : affichage automatique de la ville de l'hébergement couvrant la journée, ou ville par défaut éditable en 1 clic directement dans l'en-tête du jour avant confirmation de l'hébergement (`day_cities` sur `trips`, `city` et `accommodation_type` sur `accommodations`).
- **Formulaire unifié « + Étape »** : le bouton `+ Étape` de chaque jour permet de choisir entre **Étape / Visite**, **Hébergement** (Hôtel, Airbnb, Famille, Camping, Autre) et **Transport / Location**, pré-rempli à la date et à la ville du jour.
- **Coût (€) intégré aux hébergements et réservations** : saisie du coût prévu et réel directement dans la fiche, synchronisée automatiquement avec l'onglet **Budget (€)** et les totaux du voyage (retirée automatiquement en cas d'annulation ou suppression).
- **Support multi-jours dans le Roadbook** : les hébergements sur plusieurs nuits (*Arrivée*, *Séjour en cours · Nuit X/N*, *Départ*) et les réservations multi-jours comme les locations de voiture (*Début*, *En cours · Jour X/N*, *Fin / Restitution*) apparaissent sur toute leur durée.
- **Page Réservations enrichie** : ajout direct, **Modifier**, **Annuler / Réactiver** (badge rouge `Annulée`, retrait automatique du Roadbook et du Budget), **Supprimer**, filtre des réservations annulées et gestion des pièces jointes PDF/photos.
- **Design Split-Screen, Tableau de bord & Mode sombre** :
  - Vue **Split-Screen** sur PC/tablette (Roadbook filtrable par pilules de jours à gauche + carte OpenStreetMap synchronisée à droite ; bascule Liste/Carte sur Pixel 8).
  - Bloc **« Idées non planifiées »** repliable + boutons rapides (*Monter*, *Descendre*, *Déplacer vers Jour X*).
  - Nouvel onglet **Aperçu (Tableau de bord)** : KPI synthétiques, bande des jours cliquable, graphique budget par catégorie et mini-carte d'ensemble.
  - **Mode sombre** activable dans la barre supérieure et mémorisé localement.
- **Migration SQLite `002_v1_1_planning`** automatique avec sauvegarde pré-migration `VACUUM INTO` (zéro perte sur les voyages existants).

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
