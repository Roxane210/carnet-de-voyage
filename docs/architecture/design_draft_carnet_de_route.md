# Carnet de Route — Application de Planification de Voyages (NAS + PWA)

* **Auteur :** Hugues Cieutat
* **Statut :** Approved
* **Date :** 2026-12-27

--------------------------------------------------------------------------------

## Vue d'ensemble (Overview)

Cette spécification décrit une application personnelle de préparation et de suivi de voyages, inspirée de Wanderlog et Voyage Maker, hébergée en conteneur Docker sur le NAS personnel de l'utilisateur et installable comme application web progressive (PWA) sur smartphone Android (Pixel 8), tablette et PC.

L'application regroupe dans un seul carnet de route chronologique (« roadbook ») l'itinéraire jour par jour, les hébergements, les locations, les billets de transport avec leurs références et pièces jointes (PDF, captures), le suivi des distances et temps de trajet entre points d'hébergement, ainsi qu'un suivi de budget (prévu vs réel). Toutes les opérations géographiques (navigation, calcul de trajets, recherche de points d'intérêt, cartes hors-ligne) s'appuient gratuitement sur des liens directs vers Google Maps et une saisie guidée dans l'application, sans compte Google Cloud ni carte bancaire.

## Le problème (The Problem)

Les applications grand public de planification de voyages (comme Wanderlog ou Voyage Maker) imposent deux freins majeurs pour un usage familial durable :

1. **Coût récurrent et dépendance éditeur :** Le mode hors-ligne et les fonctions avancées de gestion de voyage sont conditionnés à des abonnements payants, et l'historique des voyages reste stocké sur des serveurs tiers.
2. **Complexité et risque financier des API cartographiques :** Reproduire une carte Google Maps intégrée avec calcul automatique de trajets et recherche de points d'intérêt via les API Google Maps Platform impose l'activation d'un compte de facturation Google Cloud (carte bancaire) et une surveillance des quotas.

La solution proposée héberge toutes les données et documents de voyage en local sur le NAS via Docker, synchronise les voyages dans le stockage local du Pixel 8 et de la tablette pour un usage hors-ligne (avec reprise automatique dès que Tailscale est actif, en trajet LAN direct à la maison comme en data/Wi-Fi en déplacement), et délègue gratuitement la cartographie riche, les trajets et la recherche de lieux à l'application Google Maps déjà présente sur les appareils de l'utilisateur.

## Objectifs (Goals)

* **Roadbook chronologique unifié :** Rassembler dans un seul fil par voyage et par jour : les étapes/activités, les hébergements (adresse, dates, numéro de réservation), les locations (voiture, matériel, agence, référence), les billets d'avion ou de train (compagnie, numéro de vol/train, horaires, référence/PNR) et les notes libres.
* **Coffre de documents embarqué :** Joindre des fichiers PDF ou images (billets, confirmations d'hôtel, bons de location) directement aux éléments du roadbook et les rendre consultables sans connexion réseau sur mobile et tablette.
* **Suivi des distances (km) et temps de trajet entre hébergements :** Calculer et afficher automatiquement dans le roadbook chaque segment reliant un hébergement au suivant via un bouton ouvrant l'itinéraire dans Google Maps et des champs guidés pour enregistrer la distance (km), la durée estimée et le mode de transport.
* **Points d'intérêt via Google Maps + saisie guidée :** Depuis n'importe quelle localité ou hébergement du voyage, ouvrir en un clic la recherche Google Maps centrée sur cette zone (avec le compte Google de l'utilisateur), puis enregistrer le point d'intérêt choisi (nom, lien Google Maps, description, catégorie, coordonnées) dans le voyage.
* **Carte de synthèse locale :** Afficher sur une carte gratuite (OpenStreetMap) l'ensemble des hébergements et points d'intérêt du voyage ou d'une journée, chaque repère disposant d'un bouton d'ouverture directe dans Google Maps (mode en ligne ou cartes hors-ligne Google Maps).
* **Suivi de budget simple :** Enregistrer et comparer les dépenses prévues et réelles par catégorie (hébergement, transport, location, repas, activités, divers) avec un total global et par poste.
* **Fonctionnement hors-ligne garanti (sans réseau ni Tailscale) et synchronisation NAS :** L'application et l'ensemble des **données texte/structurées** de tous les voyages (roadbook, références, trajets km/durée, POI, budget) restent **toujours disponibles localement** sur Pixel 8 et tablette après la première ouverture, même sans réseau et même lorsque Tailscale est désactivé. Les pièces jointes lourdes (PDF/captures) sont téléchargées à la demande par voyage pour économiser l'espace local. La saisie de notes ou dépenses fonctionne sans connexion, et la synchronisation avec le NAS reprend automatiquement dès que Tailscale est actif (trajet LAN direct à la maison ou data/Wi-Fi en déplacement).
* **Déploiement Docker autonome :** Fonctionner dans un conteneur Docker sur NAS avec stockage persistant local, zéro abonnement mensuel et zéro clé API payante.

## Non-objectifs (Non-Goals)

* **Pas d'application Android native (APK) :** Un seul client web adaptatif (PWA) dessert le PC, la tablette et le Pixel 8.
* **Pas d'appel aux API payantes Google Maps Platform :** Aucune création de compte Google Cloud, aucune carte bancaire enregistrée, aucun suivi de facturation API.
* **Pas de téléchargement de fonds de carte dans la PWA :** Les cartes hors-ligne détaillées restent gérées nativement par l'application Google Maps sur Android.
* **Pas de gestion multi-utilisateurs publique ni de partage de frais complexe :** L'application vise un foyer unique (utilisateur principal + conjoint(e)/famille proche), sans comptes externes, permissions complexes ni équilibrage de dettes entre groupes d'amis.
* **Pas d'import automatique d'e-mails (Gmail) ni de génération d'itinéraire par IA :** La saisie reste volontairement manuelle et maîtrisée par l'utilisateur.
* **Pas de blog de voyage ni de partage social public :** L'application est strictement privée.
* **Pas d'exposition publique du NAS sur Internet :** L'accès s'appuie exclusivement sur Tailscale HTTPS (`*.ts.net`), y compris sur le Wi-Fi domestique (trajet LAN direct chiffré par Tailscale).

## Questions ouvertes (Open Questions)

Aucune question ouverte en suspens. Les arbitrages suivants ont été figés :

* **Nom de l'application :** **Carnet de Route** (conteneur Docker `carnet-de-route`, nom court PWA `Carnet de Route`).
* **Accès HTTPS (PWA Android) :** **Tailscale HTTPS** (`tailscale serve` en `https://<nom-nas>.<tailnet>.ts.net`), assurant une origine HTTPS unique à la maison comme en voyage, avec le conteneur lié uniquement en local (`127.0.0.1:3000`).

## Parcours utilisateurs critiques (CUJs)

### CUJ 1 : Préparer un roadbook complet et enregistrer les trajets entre hébergements

* **Given :** L'utilisateur est sur PC ou tablette connecté au NAS via Tailscale HTTPS (`*.ts.net`) et crée un nouveau voyage avec dates de début et de fin.
* **When :** Il ajoute les vols/trains (avec références PNR et PDF), les locations de voiture (avec numéro de dossier et bon PDF) et la suite d'hébergements par nuitée. Entre l'hébergement A et l'hébergement B, il clique sur « Calculer dans Google Maps », relève la distance et la durée dans Google Maps, puis les saisit dans le formulaire guidé du segment.
* **Then :** Le roadbook affiche chronologiquement chaque journée avec les références accessibles en un clic, le bloc trajet « Hébergement A → Hébergement B : X km · Y h Z min » figure dans le log du jour de transition, et le total des kilomètres du voyage est mis à jour.

### CUJ 2 : Trouver et ajouter un point d'intérêt autour d'une étape

* **Given :** Un voyage contient au moins une localité ou un hébergement avec son adresse ou ses coordonnées.
* **When :** L'utilisateur clique sur « Chercher des lieux autour dans Google Maps », explore les résultats dans Google Maps avec son compte Google, copie le nom/lien et la description souhaitée, puis remplit la fiche guidée « Ajouter un point d'intérêt » dans l'application.
* **Then :** Le point d'intérêt est rattaché au voyage (et éventuellement à un jour précis), apparaît sur la carte de synthèse OpenStreetMap et dispose d'un bouton permettant de le rouvrir directement dans Google Maps.

### CUJ 3 : Consulter le roadbook et un billet PDF sans réseau ni Tailscale

* **Given :** La PWA a déjà été ouverte au moins une fois sur le Pixel 8 avec Tailscale actif (toutes les données texte de tous les voyages sont donc déjà en cache IndexedDB). Pour les pièces jointes PDF/images, l'utilisateur a cliqué sur « Préparer les PDF hors-ligne » sur ce voyage. Ensuite, le téléphone est soit en mode avion, soit en 4G/Wi-Fi avec **Tailscale désactivé**.
* **When :** L'utilisateur ouvre « Carnet de Route » depuis l'écran d'accueil de son Pixel 8, sélectionne la journée en cours et ouvre une fiche (vol, train, location ou hôtel).
* **Then :** L'application démarre immédiatement depuis le cache local sans attendre le serveur NAS (timeout arrière-plan court de 3 s en cas de Tailscale inactif, bandeau discret « Mode local — NAS injoignable »). Toutes les données texte (horaires, références, adresses, trajets, budget) s'affichent immédiatement, et si les PDF du voyage ont été mis en cache, la pièce jointe s'affiche en `<canvas>` sans erreur réseau.

### CUJ 4 : Enregistrer une dépense ou une note hors-ligne puis synchroniser via Tailscale

* **Given :** Le Pixel 8 est hors-ligne pendant la journée.
* **When :** L'utilisateur ajoute une dépense réelle (ex. restaurant ou carburant) et une note sur une étape ; plus tard, il retrouve du Wi-Fi ou de la data avec Tailscale actif et ouvre l'application.
* **Then :** L'application indique le nombre de modifications en attente tant qu'elle est hors-ligne, puis synchronise automatiquement ces ajouts vers le NAS dès que la connexion revient, les rendant visibles sur la tablette et le PC.

### CUJ 5 : Lancer la navigation vers le prochain hébergement via Google Maps

* **Given :** L'utilisateur consulte le roadbook du jour sur son Pixel 8 (avec data ou cartes hors-ligne Google Maps téléchargées pour la région).
* **When :** Il appuie sur le bouton « Ouvrir l'itinéraire dans Google Maps » sur le segment reliant l'hébergement précédent au suivant (ou sur la fiche de l'hébergement du soir).
* **Then :** L'application Google Maps d'Android s'ouvre directement avec la destination pré-remplie, prête pour la navigation guidée.

--------------------------------------------------------------------------------

## Plan technique (Architecture)

### 1. Vue d'ensemble du système et prérequis HTTPS

L'application repose sur un **conteneur Docker unique** déployé sur le NAS, qui sert à la fois l'interface web (PWA) et l'API de synchronisation. Aucune authentification applicative n'est mise en place : le conteneur est strictement réservé au réseau privé Tailscale (accès en trajet LAN direct à la maison ou via data/Wi-Fi en déplacement) et ne doit **jamais** être exposé publiquement sur Internet.

> **Configuration HTTPS retenue (PWA Android) :** Sur Pixel 8 et tablette Android, Chrome exige HTTPS pour activer le Service Worker (installation PWA + mode hors-ligne) et isole IndexedDB par origine exacte. Le conteneur `carnet-de-route` écoute uniquement sur `127.0.0.1:3000` sur le NAS, et **`tailscale serve`** expose l'application en HTTPS sur une origine unique (`https://<nom-nas>.<tailnet>.ts.net`) utilisée aussi bien en Wi-Fi domestique qu'en data à l'étranger.

```text
+-------------------------------------------------------------------+
|  Appareils (Pixel 8 / Tablette Android / PC)                      |
|  +-------------------------------------------------------------+  |
|  |  PWA (React + TypeScript + Vite + Service Worker)           |  |
|  |  - Interface adaptative (mobile / tablette / desktop)       |  |
|  |  - Carte de synthèse OpenStreetMap (Leaflet, en ligne)      |  |
|  |  - Liens directs vers app Google Maps (trajets, POI, nav.)  |  |
|  |  - Base locale IndexedDB (voyages, file de synchro, PDF)    |  |
|  |  - Écran d'arbitrage de conflits (local vs NAS)             |  |
|  +----------------------------+--------------------------------+  |
+-------------------------------|-----------------------------------+
                                | HTTPS Tailscale (*.ts.net — LAN direct ou data)
                                | REST JSON + Upload/Download PDF
+-------------------------------v-----------------------------------+
|  NAS — Conteneur Docker unique (Node.js 22 Slim + TypeScript)     |
|  +-------------------------------------------------------------+  |
|  |  Serveur HTTP unique (Fastify)                              |  |
|  |  - Sert les fichiers statiques de la PWA                    |  |
|  |  - API /api/sync/* (pull incrémental + push avec versions)  |  |
|  |  - API /api/attachments/* (PDF / images)                    |  |
|  |  - API /api/health (version + statut base SQLite)           |  |
|  |  - Tâche quotidienne de sauvegarde SQLite cohérente         |  |
|  +---------------+-----------------------------+---------------+  |
|                  |                             |                  |
|   Volume /data   v                             v                  |
|   [ /data/voyage.db (SQLite WAL) ]   [ /data/files/<uuid>.ext ]   |
|   [ /data/backups/voyage-YYYYMMDD.db (7 jours glissants) ]        |
+-------------------------------------------------------------------+
```

### 2. Pile technique et développement « Mock-First »

* **Langage unique bout-en-bout :** TypeScript (interface + serveur + contrats de données partagés dans un dossier commun `shared/`), afin de limiter le nombre d'outils à maintenir.
* **Interface (PWA) :** React + Vite + `vite-plugin-pwa` (Service Worker Workbox pour la mise en cache de l'application et du worker PDF.js) + IndexedDB (`Dexie.js`) pour le stockage hors-ligne des données et des pièces jointes + `pdfjs-dist` (rendu natif `<canvas>` des PDF hors-ligne compatible Chrome Android) + Leaflet (carte OpenStreetMap sans clé API avec marqueurs SVG `L.divIcon`).
* **Serveur NAS (conteneur unique) :** Node.js 22 Bookworm Slim (glibc) + Fastify + `better-sqlite3` (SQLite synchrone en mode `WAL`, transactions atomiques pour la détection de conflits).
* **Couche d'abstraction `DataRepository` (Mock-First) :** L'interface ne parle jamais directement à l'API réseau ni à SQLite. Elle passe par une interface `DataRepository` dotée de deux modes :
  1. `MockRepository` : jeu de données complet d'un voyage fictif (vols, hôtels, trajets entre hébergements, PDF exemple, budget, scénario de conflit simulé) stocké dans le navigateur pour valider toute l'ergonomie sur PC, tablette et Pixel 8 avant de brancher le backend.
  2. `OfflineSyncRepository` : lit et écrit toujours d'abord dans IndexedDB (réponse immédiate même hors-ligne), puis synchronise en arrière-plan avec le serveur NAS lorsque joignable.

### 3. Modèle de données (SQLite & IndexedDB)

Toutes les entités synchronisables partagent les métadonnées suivantes pour permettre la synchronisation incrémentale et la détection de conflits :
* `id` (`TEXT`, UUID v4 généré côté client lors de la création, évitant toute collision d'identifiants créés hors-ligne),
* `version` (`INTEGER`, commence à `1`, incrémenté de `1` côté serveur à chaque modification acceptée),
* `server_seq` (`INTEGER`, compteur monotone global attribué par le NAS à chaque écriture ; évite toute dépendance aux horloges des téléphones lors de changements de fuseau horaire),
* `updated_at` (`TEXT`, ISO-8601 UTC),
* `updated_by_device` (`TEXT`, libellé local de l'appareil, ex. « Pixel 8 », « Tablette », « PC »),
* `deleted_at` (`TEXT | NULL`, suppression logique pour propager les suppressions aux autres appareils hors-ligne).

| Table | Rôle | Champs principaux |
| :--- | :--- | :--- |
| `trips` | Voyages | `title`, `start_date`, `end_date`, `notes` |
| `accommodations` | Hébergements d'étape | `trip_id`, `name`, `address`, `lat`, `lng`, `maps_url`, `check_in_date`, `check_in_time`, `check_out_date`, `check_out_time`, `booking_ref`, `provider`, `phone`, `notes`, `sort_order` |
| `accommodation_legs` | Trajets (km / durée) entre hébergements | `trip_id`, `from_accommodation_id`, `to_accommodation_id`, `travel_date`, `transport_mode` (`car`, `train`, `flight`, `ferry`, `bus`, `walk`), `distance_km`, `duration_minutes`, `maps_directions_url`, `notes` |
| `bookings` | Vols, trains, locations (voiture/matériel) et billets | `trip_id`, `type` (`flight`, `train`, `car_rental`, `other_rental`, `ticket`), `title`, `provider`, `booking_ref`, `start_local_datetime`, `start_timezone`, `end_local_datetime`, `end_timezone`, `departure_location`, `arrival_location`, `address`, `lat`, `lng`, `maps_url`, `notes` |
| `places_activities` | Étapes, activités, notes du jour et points d'intérêt (POI) | `trip_id`, `day_date` (nullable pour les idées/POI non planifiés), `start_local_time`, `title`, `category` (`sight`, `restaurant`, `activity`, `note`, `other`), `description`, `address`, `lat`, `lng`, `maps_url`, `status` (`planned`, `idea`, `done`), `notes` |
| `budget_items` | Lignes de budget mono-devise en euros (€) | `trip_id`, `category` (`accommodation`, `transport`, `rental`, `food`, `activity`, `other`), `label`, `planned_eur_cents`, `actual_eur_cents` (entiers en centimes pour éviter tout arrondi flottant), `expense_date`, `linked_entity_type`, `linked_entity_id`, `notes` |
| `attachments` | Pièces jointes immuables (PDF, PNG, JPG, WebP) | `id` (UUID v4 client), `trip_id`, `entity_type`, `entity_id`, `filename`, `mime_type`, `size_bytes`, `sha256`, `storage_path`, `server_seq`, `created_at`, `deleted_at` |

**Politique de dates et fuseaux horaires :**
* Tous les horaires métier du roadbook (`start_local_datetime`, `end_local_datetime`, `check_in_time`, `check_out_time`, `start_local_time`) sont stockés en **heure locale murale telle que saisie sur le billet** (chaîne naïve `YYYY-MM-DDTHH:mm` ou `HH:mm`, sans conversion UTC automatique). Un champ `timezone` optionnel (IANA, ex. `America/New_York`) peut être renseigné à titre informatif sur les vols/trains. Ainsi, un vol saisi à « 14:30 » reste affiché « 14:30 » même lorsque le Pixel 8 change de fuseau horaire.
* Seuls les horodatages techniques de synchronisation et d'audit (`updated_at`, `deleted_at`, `created_at`) sont stockés en ISO-8601 UTC.

**Règle métier sur les trajets entre hébergements :**
Lorsque plusieurs hébergements existent dans un voyage (triés par `check_in_date` puis `sort_order`), la vue roadbook génère automatiquement pour chaque paire consécutive `(Hébergement N → Hébergement N+1)` un bloc de trajet. Sa date d'affichage (`travel_date`) vaut par défaut `check_out_date` de `N`, et reste **modifiable manuellement** par l'utilisateur (utile lorsqu'une nuit de transport en avion/train ou une nuit chez des proches sépare `N` et `N+1`). Si `check_out_date(N) < check_in_date(N+1)`, un indicateur signale le nombre de nuitées intermédiaires sans hébergement enregistré. Si aucun enregistrement `accommodation_legs` n'existe encore pour cette paire, le bloc s'affiche en état « À renseigner » avec le bouton direct « Ouvrir l'itinéraire dans Google Maps » et le formulaire guidé (km, durée, mode). Le total cumulé des kilomètres et durées du voyage est calculé dynamiquement à partir de ces segments.

### 4. Protocole de synchronisation hors-ligne et arbitrage des conflits

Un cycle de synchronisation exécute **strictement 3 phases ordonnées** afin d'éviter toute violation de clé étrangère (ex. téléversement d'un PDF avant la création de sa réservation parente sur le NAS) :

1. **Phase 1 — Push ordonné des entités (`POST /api/sync/push`) :** Les mutations en attente dans `local_outbox` sont envoyées par ordre de dépendance (`trips` d'abord, puis `accommodations`, `bookings`, `places_activities`, `accommodation_legs`, `budget_items`). Dans la transaction SQLite, chaque mutation valide est appliquée sans rollback global en cas de conflit sur une autre fiche du lot : seule la mutation divergente renvoie `CONFLICT` (+ `server_record`), et toute mutation enfant du même lot dont le parent vient d'être rejeté est différée (`DEFERRED_PARENT_CONFLICT`) jusqu'à arbitrage.
2. **Phase 2 — Synchronisation idempotente des pièces jointes (`local_blob_outbox` avec `action: 'upload' | 'delete'`) :**
   * *Ajout (`action: 'upload'`) :* Exécuté uniquement lorsque l'entité parente existe déjà sur le serveur (non bloquée en conflit) via `PUT /api/trips/:tripId/attachments/:attachmentId`. Le client génère l'`id` (UUID v4) et le `sha256` localement : si le serveur possède déjà cet `id` avec le même `sha256` (coupure réseau avant réception de la réponse), il renvoie `200 OK` sans dupliquer le fichier. En cas de `id` existant avec `sha256` différent, le serveur renvoie `409 Conflict`.
   * *Suppression (`action: 'delete'`) :* Exécuté via `DELETE /api/attachments/:attachmentId` de façon idempotente (`200 OK` même si déjà marqué supprimé). Le serveur applique une suppression logique (`deleted_at` + nouveau `server_seq`) et conserve le fichier physique dans `/data/files/` pendant une rétention de 30 jours avant purge par la tâche quotidienne de maintenance (évitant toute disparition prématurée en cas d'arbitrage de conflit sur la fiche parente).
3. **Phase 3 — Pull incrémental atomique (`GET /api/sync/changes?since=<last_server_seq>`) :** Toutes les lignes reçues (entités et métadonnées `attachments`, y compris les suppressions logiques) et la mise à jour du curseur `last_server_seq` sont appliquées dans une **unique transaction IndexedDB**. En cas de fermeture brutale de l'onglet en cours de pull, le curseur n'avance pas et aucune modification n'est sautée au cycle suivant.

```text
[Modification sur Pixel 8 hors-ligne]
        |
        v
1. Écriture immédiate dans IndexedDB (état local)
   + ajout dans local_outbox (entity_type, entity_id, base_version, payload)
   (ou local_blob_outbox : action = 'upload' | 'delete' pour un PDF/image)
        |
        |  (Tailscale actif : LAN direct à la maison ou data/Wi-Fi en voyage)
        v
2. Phase 1 : POST /api/sync/push (parents -> enfants)
   [Serveur NAS SQLite — traitement par entité sans rollback global]
                                |
          +---------------------+---------------------+
          |                                           |
   server.version == base_version              server.version != base_version
   (ou création nouvelle)                      (modifié ou supprimé ailleurs)
          |                                           |
          v                                           v
   Accepté : version++,                        Rejeté : statut CONFLICT
   nouveau server_seq                          + copie complète server_record
          |                                    (enfants dépendants différés)
          v                                           |
   Retrait de local_outbox                            v
                                               Stockage dans local_conflicts
                                               + bandeau « Conflit à arbitrer »
        |
        v
3. Phase 2 : local_blob_outbox (idempotent)
   - action 'upload' -> PUT /api/trips/:tripId/attachments/:attachmentId (UUID+sha256)
   - action 'delete' -> DELETE /api/attachments/:attachmentId (soft-delete + rétention 30 j)
        |
        v
4. Phase 3 : GET /api/sync/changes?since=<last_server_seq>
   Application des changements + maj last_server_seq dans 1 seule transaction IndexedDB
```

**Arbitrage des conflits (y compris suppression vs modification) :**
* Une suppression logique (`deleted_at != NULL`) incrémente `version` au même titre qu'une modification.
* Si l'appareil A supprime une fiche hors-ligne pendant que l'appareil B la modifie (ou y rattache une pièce jointe), le serveur renvoie un conflit avec le `server_record` marqué supprimé.
* L'écran d'arbitrage affiche clairement les deux cas :
  * *Modification concurrente :* comparaison champ par champ entre la version locale (`Pixel 8`) et la version NAS (`Tablette` / `PC`), avec deux actions : **[Garder ma version]** (re-soumet avec `base_version = server.version`) ou **[Garder la version du NAS]** (applique `server_record`).
  * *Suppression vs modification :* bandeau explicite « Supprimé sur [appareil A] / Modifié localement », avec deux actions : **[Restaurer et garder ma version]** (`deleted_at = NULL`, `base_version = server.version`) ou **[Confirmer la suppression]** (abandonne la modification locale et supprime les pièces jointes locales non encore envoyées liées à cette fiche).

**Disponibilité locale permanente (sans réseau ni Tailscale) et gestion des pièces jointes :**
* **Données texte toujours disponibles localement :** Dès la première synchronisation réussie, l'app shell (précaché par Workbox) et l'intégralité des données structurées de tous les voyages (roadbook, hébergements, trajets, références, POI, budget — quelques dizaines de Ko) résident en permanence dans IndexedDB. Au démarrage, l'interface lit **toujours IndexedDB en premier** (rendu immédiat, sans bloquer sur le réseau).
* **Gestion du cas « Wi-Fi/4G actif mais Tailscale désactivé » :** Lorsque le téléphone a Internet (`navigator.onLine === true`) mais que Tailscale est coupé, `https://<nas>.<tailnet>.ts.net` ne répond pas. Les appels de synchronisation en arrière-plan appliquent un **timeout court (`3000 ms`)** via `AbortController` : en cas d'échec ou de timeout, la synchronisation passe silencieusement en veille et la barre d'état affiche « Mode local (NAS injoignable / Tailscale inactif) » sans jamais ralentir ou bloquer la lecture/saisie locale.
* **Pièces jointes (PDF / captures) à la demande et immuables :** Les pièces jointes sont **immuables** (ajout ou suppression uniquement, jamais de modification binaire) : aucun conflit de contenu binaire ne peut se produire.
* Limite applicative : **20 Mo maximum par fichier** (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`). Les fichiers sont enregistrés côté NAS sous `/data/files/<attachment_id>.<ext_validee>` (aucune utilisation directe du nom de fichier utilisateur pour éviter toute traversée de répertoire).
* Un bouton explicite **« Préparer les PDF hors-ligne »** sur chaque voyage demande au navigateur la persistance du stockage (`navigator.storage.persist()`), télécharge l'ensemble des pièces jointes manquantes du voyage dans IndexedDB et affiche le poids stocké sur l'appareil (ex. `14,2 Mo sur cet appareil`). Même sans cliquer sur ce bouton, toutes les données texte du voyage restent disponibles hors-ligne.
* **Détection dynamique d'état hors-ligne des PDF :** L'indicateur du voyage compare en continu les `attachments` actifs connus localement (`deleted_at IS NULL`) aux `Blob` effectivement présents dans IndexedDB. Si un nouveau PDF a été ajouté depuis le PC puis synchronisé en métadonnées, le badge passe automatiquement de « PDF prêts hors-ligne » à **« Mise à jour des PDF requise (X document(s) à télécharger) »**.
* **Libération d'espace local :** Chaque voyage dispose d'une action **« Libérer l'espace des PDF »** qui supprime uniquement les `Blob` (PDF/images) stockés dans IndexedDB sur cet appareil, tout en conservant intactes l'application, les données texte du voyage en local et les fichiers sur le NAS.
* Une pièce jointe ajoutée hors-ligne (ex. photo d'un reçu) est stockée en `Blob` dans IndexedDB avec son `id` UUID et son `sha256`, puis téléversée en Phase 2 lors de la reconnexion.

### 5. Intégration Google Maps sans API payante (Option 1)

* **Itinéraire entre deux hébergements :** Bouton ouvrant `https://www.google.com/maps/dir/?api=1&origin=<origine>&destination=<destination>&travelmode=<mode>` (lance directement l'application Google Maps sur Pixel 8 / tablette, avec support des cartes hors-ligne Google Maps déjà téléchargées).
* **Recherche de points d'intérêt proches :** Bouton ouvrant `https://www.google.com/maps/search/?api=1&query=<requete>+near+<localite_ou_coords>`.
* **Aide à l'import d'un lien Google Maps :** Lorsque l'utilisateur colle une URL Google Maps, le parseur local extrait automatiquement `lat` et `lng` pour les formats courants (`@lat,lng`, `!3dlat!4dlng`, `?q=lat,lng`, `destination=lat,lng`, `ll=lat,lng`) sans aucun appel réseau payant. Pour un lien court (`maps.app.goo.gl/...`) ou une adresse sans coordonnées numériques, l'utilisateur peut soit placer le repère d'un clic sur la carte OpenStreetMap, soit enregistrer la fiche sans coordonnées.
* **Carte de synthèse et fiches non localisées :** Leaflet affiche tous les repères disposant de `lat`/`lng` sur fond OpenStreetMap lorsque l'appareil est en ligne. Les fiches sans coordonnées ne sont pas masquées : elles apparaissent dans une section dédiée **« Lieux sans coordonnées sur la carte »** avec un bouton « Placer sur la carte » et leur bouton « Ouvrir dans Google Maps » (qui utilise l'adresse textuelle). En mode hors-ligne, la carte bascule sur une vue synthétique en liste ordonnée des étapes et hébergements (sans erreur réseau) tout en conservant chaque bouton « Ouvrir dans Google Maps ».

### 6. Interface utilisateur et navigation (Mobile / Tablette / PC)

* **Vue Liste des voyages :** Voyages à venir, en cours et archivés, avec indicateur visuel de synchronisation (« À jour », « Hors-ligne · X modifs en attente », « Conflit à arbitrer ») et état des pièces jointes (« PDF prêts hors-ligne » / « Mise à jour des PDF requise »).
* **Vue Voyage (4 onglets principaux adaptés au pouce sur Pixel 8 et en double colonne sur tablette/PC) :**
  1. **Roadbook (Jour par jour) :** Fil chronologique complet mélangeant transports (vols/trains), locations, hébergements, blocs de trajet entre hébergements (km + durée + bouton Google Maps), activités et pièces jointes accessibles en un tap.
  2. **Réservations & Documents :** Vue filtrée regroupant tous les hébergements, vols, trains, locations avec leurs numéros de référence (bouton « Copier la référence » en un tap) et tous les PDF/captures.
  3. **Carte & Points d'intérêt :** Carte OpenStreetMap des repères + boîte à idées de POI avec boutons « Chercher autour dans Google Maps » et « Ajouter un lieu ».
  4. **Budget (€) :** Tableau prévu vs réel par catégorie, écart global, et bouton d'ajout rapide d'une dépense (utilisable en 2 taps hors-ligne).
* **Barre d'état discrète :** Indique l'état de connexion au NAS, le nom de l'appareil, la version de l'application (`APP_VERSION`) et un bouton de synchronisation manuelle.

### 7. Déploiement Docker NAS et sauvegardes

* **Conteneur unique (`carnet-de-route`, `Dockerfile` multi-stage) :** Image `node:22-bookworm-slim` (glibc, garantissant des binaires natifs précompilés fiables pour `better-sqlite3` sur NAS x86_64 et ARM64) exécutée sous utilisateur non-root (`node`), liée uniquement à l'interface locale (`127.0.0.1:3000:3000`) derrière `tailscale serve --bg 3000` (Tailscale installé sur l'hôte Synology DSM), avec `HEALTHCHECK` sur `GET /api/health`.
* **Volume persistant unique :** `./data:/data` contenant :
  * `/data/voyage.db` (base SQLite en mode `WAL`, `foreign_keys = ON`, `busy_timeout = 5000`),
  * `/data/files/` (pièces jointes binaires),
  * `/data/backups/` (copie cohérente quotidienne produite par `VACUUM INTO` sur 7 jours glissants, afin que Synology Hyper Backup puisse sauvegarder le dossier sans jamais copier un fichier SQLite actif en cours d'écriture).
* **Export / portabilité :** Endpoint `GET /api/trips/:tripId/export` générant une archive ZIP (JSON lisible du voyage + dossier de ses PDF) pour conserver une archive indépendante sur le NAS.

--------------------------------------------------------------------------------

## Alternatives considérées (Alternatives Considered)

### Alternative A : Application Android native (APK) + interface web NAS séparée

* **Avantages :** Accès direct au système de fichiers Android hors-ligne (sans risque de purge navigateur) et intégration native au menu « Partager » d'Android.
* **Inconvénients :** Deux bases de code distinctes à développer, tester et maintenir ; compilation et réinstallation manuelle d'APK sur Pixel 8 et tablette à chaque mise à jour.
* **Motif de rejet :** Rejeté par l'auteur : une PWA unique servie par le NAS évite la double maintenance tout en couvrant le Pixel 8, la tablette et le PC depuis un seul déploiement Docker.

### Alternative B : API Google Maps Platform (tranche gratuite Google Cloud) pour cartes, trajets et POI

* **Avantages :** Calcul automatique des distances/durées entre hébergements et recherche de points d'intérêt (horaires, descriptions, photos) directement intégrés dans l'interface avec les données Google Maps.
* **Inconvénients :** Exige la création d'un compte de facturation Google Cloud (carte bancaire enregistrée), la gestion d'une clé API et la surveillance de quotas dont la grille tarifaire peut évoluer.
* **Motif de rejet :** Rejeté par l'auteur : refus de toute dépendance à un compte Google Cloud facturable ; les liens directs vers l'application Google Maps (avec compte Google et cartes hors-ligne existantes) + saisie guidée répondent au besoin sans frais.

### Alternative C : Mode hybride sans clé Google (calcul routier OpenStreetMap / OSRM + liens Google Maps)

* **Avantages :** Zéro compte Google Cloud et calcul automatique des distances/durées entre hébergements sans recopie manuelle.
* **Inconvénients :** Durées routières estimées pouvant diverger de 10 à 20 % de Google Maps (absence de trafic) et dépendance à la disponibilité/limitation de débit d'un serveur public OSRM.
* **Motif de rejet :** Rejeté par l'auteur : préférence pour les calculs issus directement de Google Maps reportés manuellement entre points d'hébergement.

### Alternative D : Synchronisation hors-ligne « dernière modification gagnante » ou « ajouts seuls »

* **Avantages :** Moteur de synchronisation plus léger, sans interface d'arbitrage de conflits.
* **Inconvénients :** Écrasement silencieux en cas de modification concurrente sur deux appareils (« dernière modification gagnante »), ou blocage de l'édition des réservations et étapes sans connexion (« ajouts seuls »).
* **Motif de rejet :** Rejeté par l'auteur : la détection par numéro de version avec arbitrage manuel évite toute perte silencieuse de données.

### Alternative E : Stockage NAS sur PostgreSQL (2 conteneurs) ou fichiers JSON plats

* **Avantages :** PostgreSQL gère nativement la forte concurrence multi-utilisateurs ; les fichiers JSON plats sont lisibles directement dans l'explorateur du NAS sans moteur SQL.
* **Inconvénients :** PostgreSQL ajoute un second conteneur, plus de mémoire consommée et des migrations de versions majeures manuelles ; les fichiers JSON plats rendent fragile l'atomicité des écritures concurrentes pour la détection de conflits.
* **Motif de rejet :** Rejeté par l'auteur : un conteneur unique avec SQLite (mode WAL), une sauvegarde cohérente quotidienne et un export ZIP par voyage offrent un meilleur compromis simplicité/fiabilité pour un usage familial.

### Alternative F : Authentification applicative (PIN/mot de passe) ou déléguée au reverse proxy

* **Avantages :** Protection supplémentaire contre un accès involontaire depuis le réseau Wi-Fi local, ou identification automatique de chaque membre du foyer via proxy Tailscale.
* **Inconvénients :** Risque de session expirée ou de mot de passe oublié en voyage, ou couche d'administration proxy supplémentaire sur le NAS.
* **Motif de rejet :** Rejeté par l'auteur : accès réservé au réseau privé Tailscale (`*.ts.net`) sans écran de connexion, avec un simple libellé local par appareil pour identifier les modifications lors d'un conflit.

### Alternative G : Budget multi-devises (taux fixe ou API de taux de change)

* **Avantages :** Saisie directe des tickets dans la monnaie locale lors d'un voyage hors zone euro.
* **Inconvénients :** Schéma de budget et formulaire de saisie plus lourds ; ajout d'une dépendance API tierce en mode taux automatique.
* **Motif de rejet :** Rejeté par l'auteur : un budget mono-devise en euros (€) suffit pour la V1.

--------------------------------------------------------------------------------

## Exigences non fonctionnelles (Non-Functional Requirements)

* **Sécurité et confidentialité :**
  * Le conteneur Docker ne doit **jamais** être exposé publiquement sur Internet (accès exclusivement via Tailscale HTTPS `*.ts.net`, avec liaison locale `127.0.0.1:3000`).
  * Les pièces jointes téléversées sont filtrées par type MIME autorisé (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`), plafonnées à **20 Mo par fichier**, et enregistrées sous un nom généré (`/data/files/<uuid>.<ext>`) pour empêcher toute traversée de répertoire.
  * Aucune donnée de voyage n'est transmise à un serveur tiers (seuls les liens sortants vers Google Maps déclenchés par l'utilisateur ouvrent l'application ou le site Google Maps, et les tuiles OpenStreetMap sont chargées en lecture seule lorsque l'appareil est en ligne).
* **Performance et fiabilité hors-ligne :**
  * Ouverture du roadbook et d'un document PDF déjà mis en cache en moins d'une seconde en mode avion sur Pixel 8.
  * Demande explicite de stockage persistant (`navigator.storage.persist()`) lors de l'activation du mode « Préparer les PDF hors-ligne » et affichage de l'espace local utilisé pour éviter une purge silencieuse par Chrome Android.
  * Empreinte mémoire cible du conteneur Docker inférieure à 256 Mo sur le NAS en usage courant.
* **Sauvegarde, migrations et retour arrière :**
  * Les migrations du schéma SQLite s'exécutent automatiquement au démarrage du conteneur après création d'une sauvegarde horodatée préalable dans `/data/backups/`.
  * Une sauvegarde cohérente quotidienne (`VACUUM INTO`) conserve les 7 derniers jours dans `/data/backups/` afin que Synology Hyper Backup sauvegarde un fichier SQLite intègre sans verrou.
  * Le retour à une version antérieure consiste à redéployer le tag Docker précédent et, si une migration de schéma a eu lieu, à restaurer la copie SQLite pré-migration correspondante.

### Améliorations futures (Future Improvements)

* **Web Share Target API (Android) :** Recevoir un lien Google Maps ou un billet PDF directement depuis le menu « Partager » d'Android vers la PWA installée.
* **Export roadbook PDF imprimable :** Générer une version papier synthétique du voyage (horaires, références, adresses, trajets entre hébergements) comme sauvegarde physique de secours.
* **Budget multi-devises optionnel :** Ajouter la saisie en devise étrangère avec taux fixe par voyage si le besoin apparaît pour des voyages hors zone euro.
* **Protection PIN optionnelle :** Activer un code PIN foyer via une variable d'environnement Docker si l'application devait un jour être utilisée sur un réseau partagé.

--------------------------------------------------------------------------------

## Plan d'implémentation détaillé (Detailed Implementation Plan)

### Dépendances et versions cibles (Monorepo npm workspaces)

| Workspace | Dépendances principales (versions figées à l'initialisation) | Rôle |
| :--- | :--- | :--- |
| Racine | `typescript@^5.8`, `vitest@^3.1`, `eslint@^9.24`, `prettier@^3.5`, `@playwright/test@^1.52` | Compilation stricte, tests unitaires/E2E, lint et formatage |
| `shared/` | `zod@^3.24` | Contrats de types, schémas de validation et parseur d'URLs Google Maps partagés |
| `server/` | `fastify@^5.3`, `@fastify/static@^8.1`, `@fastify/multipart@^9.0`, `better-sqlite3@^11.9`, `archiver@^7.0` | Serveur HTTP unique, SQLite WAL, upload/download pièces jointes, export ZIP |
| `web/` | `react@^19.1`, `react-dom@^19.1`, `vite@^6.3`, `vite-plugin-pwa@^1.0`, `dexie@^4.0`, `pdfjs-dist@^5.2`, `leaflet@^1.9`, `lucide-react@^0.500`, `@testing-library/react@^16.3`, `fake-indexeddb@^6.0` (dev) | Interface PWA mobile/tablette/PC, IndexedDB hors-ligne, rendu PDF `<canvas>` Android, carte OpenStreetMap et tests locaux |

### Ordre de livraison incrémental (Mode B séquentiel, Mock-First, lots de max 5 fichiers)

1. **Jalon 0 — Socle & Gouvernance :** Initialisation du monorepo, `CONSTRAINTS.md`, `CHANGELOG.md`, contrats partagés (`shared/`) et parseur d'URLs Google Maps testé unitairement.
2. **Jalon 1 — Prototype visuel Mock-First (`web/` sur `MockRepository`) :** Interface complète (liste des voyages, 4 onglets Roadbook / Réservations & Documents / Carte & POI / Budget €, formulaire trajets entre hébergements, simulation de conflit) validable sur PC, tablette et mobile avant tout branchement backend.
3. **Jalon 2 — Serveur NAS & Conteneur Docker (`server/` + `Dockerfile`) :** Base SQLite WAL avec migrations pré-sauvegardées, API de synchronisation 3 phases, upload idempotent des pièces jointes, backup quotidien `VACUUM INTO`, export ZIP et déploiement `docker-compose.yml` + guide `tailscale serve`.
4. **Jalon 3 — Synchronisation hors-ligne réelle (`OfflineSyncRepository` + E2E) :** Branchement IndexedDB (`Dexie.js`), file `local_outbox` / `local_blob_outbox`, écran d'arbitrage de conflits connecté au serveur, boutons « Préparer les PDF hors-ligne » / « Libérer l'espace des PDF », détection dynamique de mise à jour des PDF hors-ligne et tests E2E Playwright (mode avion, Tailscale coupé + 2 appareils concurrents).

### Liste complète des fichiers à créer

#### A. Gouvernance, configuration racine et documentation

1. `CONSTRAINTS.md` (Create)
   * **Type / Scope :** Règles d'architecture et garde-fous projet.
   * **Changements proposés :** Formalise les invariants non négociables (zéro clé API Google, port Docker lié sur `127.0.0.1` derrière `tailscale serve`, stockage en centimes entiers, horaires métier en heure locale murale, ordre strict de synchro 3 phases, lots ≤ 5 fichiers, incrément de version obligatoire).
2. `CHANGELOG.md` (Create)
   * **Type / Scope :** Journal des versions.
   * **Changements proposés :** Initialisé en `0.1.0` ; mis à jour à chaque évolution ou correctif avant commit.
3. `docs/USER_GUIDE.md` (Create)
   * **Type / Scope :** Guide utilisateur (installation NAS + Tailscale + Pixel 8).
   * **Changements proposés :** Procédure pas à pas en français : déploiement Docker sur Synology (prérequis : Tailscale installé directement sur l'hôte DSM et non dans un conteneur bridge isolé, pour accéder à `127.0.0.1:3000`), activation de `tailscale serve --bg 3000`, installation de la PWA sur Pixel 8 / tablette (Tailscale maintenu actif à la maison comme en voyage pour conserver l'origine unique `*.ts.net`), utilisation hors-ligne avec Google Maps, résolution de conflit et sauvegarde Hyper Backup.
4. `package.json` (Create)
   * **Type / Scope :** Configuration npm workspaces racine + source unique de `APP_VERSION` (`0.1.0`).
   * **Changements proposés :** Déclare les workspaces `shared`, `server`, `web` et les scripts globaux `dev:mock`, `dev`, `build`, `typecheck`, `lint`, `test`, `test:e2e`.
5. `tsconfig.base.json` (Create)
   * **Type / Scope :** Configuration TypeScript stricte partagée.
   * **Changements proposés :** Active `strict: true`, `noUncheckedIndexedAccess: true`, cible ES2022.
6. `eslint.config.mjs` et `.prettierrc` (Create)
   * **Type / Scope :** Qualité et formatage de code.
   * **Changements proposés :** Règles ESLint 9 flat config TypeScript/React + formatage Prettier uniforme.
7. `.gitignore` et `.dockerignore` (Create)
   * **Type / Scope :** Exclusions Git et contexte de build Docker.
   * **Changements proposés :** Exclut `node_modules/`, `dist/`, `data/`, `*.db*`, artefacts de test Playwright.

#### B. Module partagé (`shared/`)

8. `shared/package.json` et `shared/tsconfig.json` (Create)
   * **Type / Scope :** Configuration du package `@carnet-de-route/shared`.
   * **Changements proposés :** Expose les types, schémas Zod et utilitaires purs consommés à la fois par `web/` et `server/`.
9. `shared/src/models.ts` (Create)
   * **Type / Scope :** Modèles métier et métadonnées de synchronisation.
   * **Changements proposés :** Définit les interfaces TypeScript et schémas Zod pour `SyncMetadata`, `Trip`, `Accommodation`, `AccommodationLeg`, `Booking`, `PlaceActivity`, `BudgetItem`, `Attachment`, ainsi que les constantes d'énumération (`BookingType`, `TransportMode`, `BudgetCategory`, `PlaceCategory`).
10. `shared/src/sync-protocol.ts` (Create)
    * **Type / Scope :** Contrat d'API de synchronisation.
    * **Changements proposés :** Définit `SyncMutation`, `SyncPushRequest`, `SyncPushResponse` (résultats `APPLIED`, `CONFLICT` avec `server_record` complet, ou `DEFERRED_PARENT_CONFLICT`), `SyncChangesResponse`, et la constante d'ordre de dépendance `ENTITY_SYNC_ORDER = ['trips', 'accommodations', 'bookings', 'places_activities', 'accommodation_legs', 'budget_items']`.
11. `shared/src/maps-links.ts` (Create)
    * **Type / Scope :** Génération et parsing des liens Google Maps sans API.
    * **Changements proposés :** Fonctions pures `buildGoogleMapsDirectionsUrl(origin, destination, mode)`, `buildGoogleMapsPoiSearchUrl(query, location)`, `buildGoogleMapsPlaceUrl(place)`, et `parseGoogleMapsCoordinates(url)` couvrant `@lat,lng`, `!3dlat!4dlng`, `?q=lat,lng`, `destination=lat,lng`, `ll=lat,lng`.
12. `shared/src/roadbook.ts` (Create)
    * **Type / Scope :** Logique métier pure du roadbook et des segments entre hébergements.
    * **Changements proposés :** Fonctions pures `deriveAccommodationPairs(accommodations, existingLegs)` (génère les paires consécutives `N → N+1`, calcule `travel_date` par défaut = `check_out_date(N)`, détecte les nuitées intermédiaires non contiguës), `computeTripTotals(legs, budgetItems)` (km totaux, durée totale, budget prévu/réel/écart en centimes), et `groupRoadbookByDay(trip, accommodations, legs, bookings, places)`.
13. `shared/src/index.ts` (Create)
    * **Type / Scope :** Point d'entrée barrel du package partagé.
    * **Changements proposés :** Ré-exporte `models`, `sync-protocol`, `maps-links` et `roadbook`.

#### C. Serveur NAS et conteneur Docker (`server/`)

14. `server/package.json` et `server/tsconfig.json` (Create)
    * **Type / Scope :** Configuration du serveur Node.js + Fastify + `better-sqlite3`.
    * **Changements proposés :** Scripts `dev`, `build`, `start`, `test`.
15. `server/src/config.ts` (Create)
    * **Type / Scope :** Configuration runtime (variables d'environnement).
    * **Changements proposés :** Lit `PORT` (défaut `3000`), `HOST` (défaut `0.0.0.0` dans le conteneur, mappé sur `127.0.0.1` par Docker Compose), `DATA_DIR` (défaut `/data`), `MAX_UPLOAD_BYTES` (`20 * 1024 * 1024`), `BACKUP_RETENTION_DAYS` (`7`), `APP_VERSION`.
16. `server/src/db/schema.sql` (Create)
    * **Type / Scope :** Schéma SQLite initial (migration `001`).
    * **Changements proposés :** Crée les tables `schema_migrations`, `sync_meta` (`server_seq`), `trips`, `accommodations`, `accommodation_legs`, `bookings`, `places_activities`, `budget_items`, `attachments`, avec contraintes `FOREIGN KEY` SQL (pour les tables polymorphes `attachments` et `budget_items`, la `FOREIGN KEY` SQL porte uniquement sur `trip_id`, l'intégrité de `entity_id`/`linked_entity_id` étant vérifiée par la couche service), et index sur `(trip_id, deleted_at)` et `(server_seq)`.
17. `server/src/db/database.ts` (Create)
    * **Type / Scope :** Initialisation SQLite, migrations et sauvegardes cohérentes.
    * **Changements proposés :** Ouvre `/data/voyage.db` avec `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`; crée une sauvegarde pré-migration dans `/data/backups/` avant d'appliquer toute nouvelle migration; expose `runConsistentBackup()` utilisant `VACUUM INTO` (rétention 7 jours) et la purge quotidienne des fichiers physiques marqués `deleted_at` depuis plus de 30 jours.
18. `server/src/services/sync-service.ts` (Create)
    * **Type / Scope :** Moteur transactionnel de synchronisation et contrôle de version.
    * **Changements proposés :** Implémente `pushMutations(mutations)` dans une transaction SQLite qui traite chaque mutation du lot sans rollback global en cas de conflit (applique chaque mutation valide, renvoie `CONFLICT` + `server_record` sur chaque divergence, saute les enfants du lot dont le parent vient d'être rejeté avec `DEFERRED_PARENT_CONFLICT`, gère `deleted_at` comme mutation versionnée) et `getChangesSince(sinceSeq)`.
19. `server/src/services/attachment-service.ts` (Create)
    * **Type / Scope :** Stockage sécurisé et idempotent des pièces jointes.
    * **Changements proposés :** Valide le type MIME (`pdf`, `jpeg`, `png`, `webp`) et la taille (≤ 20 Mo), vérifie l'existence de l'entité parente (rejette `404`/`409` si absente ou supprimée), calcule/vérifie le `sha256`, assure l'idempotence `PUT` par `(attachmentId, sha256)` et `DELETE` (retourne `200 OK` même si déjà supprimé), écrit sous `/data/files/<uuid>.<ext_validee>`, gère la lecture streaming et la suppression logique (avec rétention physique de 30 jours avant purge).
20. `server/src/services/export-service.ts` (Create)
    * **Type / Scope :** Export autonome ZIP d'un voyage.
    * **Changements proposés :** Compile `trip-export.json` (toutes les entités actives du voyage) + dossier `documents/` contenant les pièces jointes renommées proprement dans un flux ZIP via `archiver`.
21. `server/src/routes/health.ts`, `server/src/routes/sync.ts`, `server/src/routes/attachments.ts`, `server/src/routes/export.ts` (Create)
    * **Type / Scope :** Routes HTTP Fastify.
    * **Changements proposés :** Exposent respectivement `GET /api/health`, `POST /api/sync/push` + `GET /api/sync/changes`, `PUT /api/trips/:tripId/attachments/:attachmentId` + `GET /api/attachments/:attachmentId/content` + `DELETE /api/attachments/:attachmentId`, et `GET /api/trips/:tripId/export`.
22. `server/src/app.ts` et `server/src/index.ts` (Create)
    * **Type / Scope :** Assemblage Fastify, service des fichiers statiques PWA et planificateur de backup.
    * **Changements proposés :** Monte les routes API, sert `web/dist` en fallback SPA, déclenche la tâche quotidienne de backup `VACUUM INTO`, gère l'arrêt propre (`SIGTERM`/`SIGINT` fermant SQLite proprement).
23. `Dockerfile` et `docker-compose.yml` (Create)
    * **Type / Scope :** Empaquetage conteneur unique `carnet-de-route` pour NAS.
    * **Changements proposés :** Build multi-stage basé sur `node:22-bookworm-slim` (compilation `shared` + `web` + `server`, image finale glibc non-root `node` compatible `better-sqlite3` sans compilation musl), volume `./data:/data`, ports `127.0.0.1:3000:3000`, `restart: unless-stopped`, `HEALTHCHECK` sur `/api/health`, label `org.opencontainers.image.version`.

#### D. Interface PWA et stockage hors-ligne (`web/`)

24. `web/package.json`, `web/tsconfig.json`, `web/vite.config.ts`, `web/index.html` (Create)
    * **Type / Scope :** Configuration Vite + `vite-plugin-pwa` (manifest `Carnet de Route`, icônes PWA, Service Worker Workbox précachant l'app shell et le worker local `pdfjs-dist`).
    * **Changements proposés :** Configure la PWA installable sur Pixel 8 / tablette, configure explicitement `workbox.globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg}']` afin d'inclure le worker `.mjs` de `pdfjs-dist@^5.2` dans le précaching hors-ligne (aucun appel CDN), gère `VITE_DATA_MODE` (`mock` ou `sync`) et le proxy dev vers le serveur local.
25. `web/public/icons/icon-192.png`, `web/public/icons/icon-512.png`, `web/public/icons/icon-maskable-512.png` (Create)
    * **Type / Scope :** Icônes PWA Android (Pixel 8 / tablette).
    * **Changements proposés :** Icônes dédiées « Carnet de Route » référencées par le manifeste Web App.
26. `web/src/data/repository.ts` (Create)
    * **Type / Scope :** Interface `DataRepository` (abstraction Mock-First).
    * **Changements proposés :** Contrat unique utilisé par l'UI pour lire/écrire les voyages, hébergements, trajets, réservations, POI, budget, pièces jointes, conflits et état hors-ligne.
27. `web/src/data/mock-repository.ts` et `web/src/data/mock-seed.ts` (Create)
    * **Type / Scope :** Implémentation Mock-First avec jeu de données réaliste.
    * **Changements proposés :** Fournit un voyage de démonstration complet (vol + PNR, location voiture, 3 hébergements dont 1 nuit intermédiaire, trajets km/durée, POI, budget prévu/réel, PDF exemple, et un bouton dev pour simuler un conflit de synchronisation) afin de valider toute l'ergonomie dès le Jalon 1.
28. `web/src/data/indexeddb.ts` (Create)
    * **Type / Scope :** Base locale IndexedDB (`Dexie.js`).
    * **Changements proposés :** Définit les tables miroir des entités + `local_outbox`, `local_blob_outbox` (`action: 'upload' | 'delete'`), `local_blobs` (PDF/images mis en cache), `local_conflicts` et `sync_state` (`last_server_seq`, `device_label`).
29. `web/src/data/offline-sync-repository.ts` (Create)
    * **Type / Scope :** Moteur client de synchronisation 3 phases et gestion hors-ligne.
    * **Changements proposés :** Exécute toutes les lectures et écritures en strict local-first dans IndexedDB (données texte de tous les voyages toujours disponibles sans réseau ni Tailscale), applique un timeout `AbortController` de `3000 ms` sur les appels NAS en arrière-plan pour ne jamais bloquer quand Tailscale est inactif malgré du Wi-Fi/4G, lance les 3 phases ordonnées (`push` parents → enfants sans rollback global, `PUT`/`DELETE` idempotents de `local_blob_outbox`, `pull` + avancée atomique de `last_server_seq`), calcule dynamiquement l'état hors-ligne des PDF (« PDF prêts hors-ligne » vs « Mise à jour des PDF requise »), implémente `prepareTripOffline()` (avec `navigator.storage.persist()`) et `freeTripOfflineStorage()` (purge des Blobs seuls, données texte conservées), et expose `resolveConflict(conflictId, choice)`.
30. `web/src/styles/tokens.css` et `web/src/styles/app.css` (Create)
    * **Type / Scope :** Design system adaptatif mobile-first (Pixel 8) / tablette / PC.
    * **Changements proposés :** Palette lisible en extérieur, zones tactiles ≥ 44 px sur mobile, barre d'onglets basse sur Pixel 8 et mise en page double colonne sur tablette/desktop.
31. `web/src/components/StatusBar.tsx` et `web/src/components/ConflictResolverModal.tsx` (Create)
    * **Type / Scope :** Barre d'état de synchronisation et écran d'arbitrage de conflits.
    * **Changements proposés :** Affiche le statut réseau, le nombre de modifications en attente, le nom d'appareil éditable, la version `APP_VERSION`, et le comparateur champ par champ pour conflits de modification ou de suppression vs modification.
32. `web/src/pages/TripsListPage.tsx` (Create)
    * **Type / Scope :** Écran d'accueil (liste des voyages).
    * **Changements proposés :** Liste voyages à venir/en cours/archivés, badges hors-ligne (« PDF prêts hors-ligne », « Mise à jour des PDF requise », poids local), boutons « Préparer les PDF hors-ligne », « Libérer l'espace des PDF », « Exporter ZIP » et création d'un voyage.
33. `web/src/pages/TripLayoutPage.tsx` (Create)
    * **Type / Scope :** Coquille de navigation d'un voyage (4 onglets).
    * **Changements proposés :** Affiche l'en-tête synthétique du voyage (dates, km cumulés entre hébergements, budget consommé) et bascule entre les 4 onglets.
34. `web/src/components/roadbook/RoadbookTab.tsx`, `web/src/components/roadbook/AccommodationLegCard.tsx`, `web/src/components/roadbook/ItemFormDrawer.tsx` (Create)
    * **Type / Scope :** Onglet 1 — Roadbook chronologique jour par jour.
    * **Changements proposés :** Affiche le fil chronologique unifié (vols/trains en heure locale murale, locations, hébergements, activités, pièces jointes en 1 tap) et les blocs trajets `Hébergement N → Hébergement N+1` avec bouton Google Maps, alerte de nuitée intermédiaire et saisie guidée km/durée/date.
35. `web/src/components/bookings/BookingsDocumentsTab.tsx` et `web/src/components/bookings/AttachmentViewerModal.tsx` (Create)
    * **Type / Scope :** Onglet 2 — Coffre des réservations et documents.
    * **Changements proposés :** Liste filtrable (hébergements, vols, trains, locations) avec bouton « Copier la référence » en 1 tap, ajout/suppression de PDF/photo (y compris hors-ligne) et visionneuse locale depuis IndexedDB rendant les PDF dans un `<canvas>` via `pdfjs-dist` (worker local précaché, compatible Chrome Android sans `iframe` ni réseau) avec bouton « Télécharger / Ouvrir dans une app externe ».
36. `web/src/components/map/MapAndPoiTab.tsx` (Create)
    * **Type / Scope :** Onglet 3 — Carte OpenStreetMap et points d'intérêt.
    * **Changements proposés :** Carte Leaflet en ligne utilisant exclusivement des marqueurs SVG embarqués via `L.divIcon` (évitant les erreurs 404 d'icônes PNG sous Vite et hors-ligne), bascule propre en liste hors-ligne, section dédiée « Lieux sans coordonnées sur la carte » avec placement au clic sur la carte, bouton « Chercher des lieux autour dans Google Maps » et formulaire d'ajout de POI avec extraction automatique des coordonnées depuis l'URL Google Maps collée.
37. `web/src/components/budget/BudgetTab.tsx` (Create)
    * **Type / Scope :** Onglet 4 — Suivi de budget (€).
    * **Changements proposés :** Synthèse prévu vs réel par catégorie, écart global, liste des dépenses et formulaire d'ajout rapide en 2 taps (opérationnel hors-ligne).
38. `web/src/App.tsx` et `web/src/main.tsx` (Create)
    * **Type / Scope :** Point d'entrée React et enregistrement du Service Worker PWA.
    * **Changements proposés :** Instancie le `DataRepository` (`mock` ou `sync`), gère les routes client et déclenche les synchronisations automatiques au retour réseau (`online` event + reprise d'onglet).

#### E. Suite de tests (`shared/`, `server/`, `web/`, `e2e/`)

39. `shared/tests/maps-links.test.ts` et `shared/tests/roadbook.test.ts` (Create)
    * **Type / Scope :** Tests unitaires de la logique métier pure.
    * **Changements proposés :** Vérifie tous les formats d'URL Google Maps (`@lat,lng`, `!3d!4d`, `?q=`, `destination=`, `ll=`, liens courts), le calcul des paires d'hébergements contiguës et non contiguës, les totaux km/durée et les arrondis en centimes.
40. `server/tests/sync-service.test.ts` et `server/tests/attachment-service.test.ts` (Create)
    * **Type / Scope :** Tests d'intégration serveur sur base SQLite temporaire.
    * **Changements proposés :** Teste l'incrémentation `version`/`server_seq`, les conflits de modification concurrente sans rollback global du lot, le report des enfants dépendants (`DEFERRED_PARENT_CONFLICT`), les conflits suppression vs modification, l'idempotence `PUT` sur `(UUID, sha256)` et `DELETE` (rétention physique 30 j), le rejet des MIME non autorisés / fichiers > 20 Mo / path traversal, le backup `VACUUM INTO` et l'export ZIP.
41. `web/tests/offline-sync-repository.test.ts` et `web/tests/roadbook-ui.test.tsx` (Create)
    * **Type / Scope :** Tests unitaires et composants frontend (Vitest + fake-indexeddb + Testing Library).
    * **Changements proposés :** Teste le démarrage strict local-first et le timeout court (`3000 ms`) lorsque le NAS est injoignable malgré `navigator.onLine === true` (cas Tailscale coupé), la transaction atomique `last_server_seq`, le passage « PDF prêts hors-ligne » → « Mise à jour des PDF requise », `freeTripOfflineStorage()` (données texte préservées), le rendu des horaires locaux sans décalage UTC et l'affichage de la section « Lieux sans coordonnées ».
42. `e2e/playwright.config.ts` et `e2e/tests/offline-and-conflicts.spec.ts` (Create)
    * **Type / Scope :** Tests bout-en-bout Playwright (CUJs 1 à 5).
    * **Changements proposés :** Exécute les scénarios critiques contre le serveur réel : préparation d'un roadbook + trajets entre hébergements, mise en cache hors-ligne, coupure réseau (`context.setOffline(true)`), vérification du rendu `<canvas>` d'un billet PDF via `pdfjs-dist` sans réseau, ajout et suppression d'une pièce jointe hors-ligne, ajout d'une dépense hors-ligne, édition concurrente depuis deux contextes navigateur (Pixel 8 + Tablette) suivie d'un arbitrage de conflit et d'une vérification de cohérence finale.

### Plan de vérification (Verification Plan)

* **Analyse statique et typage :** `npm run typecheck` et `npm run lint` (0 erreur, 0 avertissement bloquant).
* **Build complet :** `npm run build` (compile `shared`, bundle PWA `web/dist` avec Service Worker + manifeste, et serveur `server/dist`).
* **Tests unitaires et d'intégration :** `npm run test -- --coverage` (couverture de branches ≥ 85 % exigée sur `shared/src/`, `server/src/services/` et `web/src/data/offline-sync-repository.ts`).
* **Tests E2E hors-ligne et conflits :** `npm run test:e2e` (les 5 CUJs passent en simulation mobile Pixel 8 et desktop, y compris en mode hors-ligne strict).
* **Validation Docker NAS :**
  * `docker compose build` et `docker compose up -d`
  * Vérification `GET http://127.0.0.1:3000/api/health` → statut `200`, `version: "0.1.0"`, SQLite `wal` actif.
  * Vérification manuelle sur Pixel 8 via `https://<nas>.<tailnet>.ts.net` : installation PWA sur l'écran d'accueil, clic « Préparer les PDF hors-ligne », coupure de Tailscale puis passage en mode avion, ouverture immédiate des données texte et rendu `<canvas>` d'un billet PDF, ajout d'une dépense hors-ligne, puis réactivation de Tailscale et vérification de la synchronisation sur PC.

--------------------------------------------------------------------------------

*Drafted with EGM*
