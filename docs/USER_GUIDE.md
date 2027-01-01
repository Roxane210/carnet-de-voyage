# Guide d'installation et d'utilisation — Carnet de Route

**Carnet de Route** est votre application personnelle et familiale de planification de voyages, auto-hébergée sur NAS Synology via Docker et installable sur Pixel 8, tablette Android et PC.

---

## 1. Prérequis sur le NAS Synology

1. **Container Manager** (ou Docker) installé sur DSM.
2. **Tailscale installé directement sur l'hôte Synology DSM** (via le Centre de paquets DSM, et **non** dans un conteneur Docker en mode bridge isolé). Cela permet à `tailscale serve` d'atteindre `127.0.0.1:3000` sur le NAS.
3. Dans la console d'administration Tailscale (onglet **DNS**), activer **MagicDNS** et **HTTPS Certificates**.

> **Sécurité réseau :** N'ouvrez aucun port sur votre box Internet et ne remplacez jamais `127.0.0.1:3000:3000` par `3000:3000` dans `docker-compose.yml`. L'accès se fait exclusivement via votre réseau privé Tailscale HTTPS.

---

## 2. Démarrage du conteneur Docker et exposition Tailscale HTTPS

Placez-vous dans le dossier du projet sur le NAS (ex. `/volume1/docker/carnet-de-route`) puis lancez :

```bash
docker compose up -d --build
```

Vérifiez que le conteneur est sain :

```bash
curl -s http://127.0.0.1:3000/api/health
# Attendu : {"status":"ok","version":"...","sqlite":"wal"}
```

Exposez ensuite l'application en HTTPS privé via Tailscale (une seule fois, persistant après redémarrage) :

```bash
sudo tailscale serve --bg 3000
```

Votre application est désormais accessible à l'adresse unique :
`https://<nom-du-nas>.<votre-tailnet>.ts.net`

> **Pourquoi garder Tailscale actif même à la maison ?**
> Chrome Android isole le stockage hors-ligne (IndexedDB) par adresse exacte. Utiliser la même adresse `*.ts.net` sur le Wi-Fi domestique (où Tailscale passe automatiquement en trajet LAN direct) et en 4G/5G à l'étranger garantit qu'une seule et unique base hors-ligne est conservée sur votre Pixel 8 et votre tablette.

---

## 3. Installation de la PWA sur Pixel 8 et tablette Android

1. Activez **Tailscale** sur votre Pixel 8 / tablette.
2. Ouvrez `https://<nom-du-nas>.<votre-tailnet>.ts.net` dans **Chrome Android**.
3. Dans le menu Chrome (`⋮`), appuyez sur **Ajouter à l'écran d'accueil** → **Installer**.
4. Ouvrez l'application installée **Carnet de Route** une première fois tant que Tailscale est actif : toutes les données texte de tous vos voyages sont automatiquement copiées en local.
5. Pensez à nommer votre appareil dans la barre bleue supérieure (`Pixel 8`, `Tablette`, `PC`) pour faciliter la lecture en cas de conflit.

---

## 4. Utilisation en voyage et mode hors-ligne

* **Données texte toujours disponibles (même sans réseau ni Tailscale) :**
  Après la première ouverture, le roadbook jour par jour, les horaires locaux des vols/trains, les numéros de référence, les trajets km/durée entre hébergements, les notes et le budget sont **toujours consultables** en mode avion ou lorsque Tailscale est désactivé.
* **Pièces jointes PDF / captures :**
  * Avant de partir, sur la page **Mes Voyages**, cliquez sur **« Préparer les PDF hors-ligne »** pour télécharger les billets et réservations du voyage sur l'appareil.
  * Au retour, vous pouvez cliquer sur **« Libérer l'espace des PDF »** pour récupérer la mémoire utilisée sur le téléphone sans rien supprimer sur le NAS ni effacer les données texte.
* **Cartes et Google Maps hors-ligne :**
  * Dans l'application Google Maps sur votre Pixel 8, téléchargez les cartes hors-ligne de votre destination.
  * Dans Carnet de Route, les boutons **« Ouvrir l'itinéraire dans Google Maps »** et **« Chercher dans Google Maps »** ouvrent directement l'application Google Maps avec votre compte Google.
  * Pour reporter un trajet entre deux hébergements, consultez la distance et la durée dans Google Maps puis saisissez-les dans le bloc trajet du roadbook.

---

## 5. Arbitrage des conflits de synchronisation

Si vous modifiez une même fiche hors-ligne sur votre Pixel 8 et sur la tablette avant de vous reconnecter, aucun écrasement silencieux n'a lieu :

1. Un badge rouge **« Arbitrer (X) »** apparaît dans la barre supérieure.
2. Cliquez dessus pour comparer champ par champ **Ma version** et **Version NAS**.
3. Choisissez **« Garder ma version »** ou **« Garder la version du NAS »** (ou, en cas de suppression sur un appareil et modification sur l'autre, **« Restaurer et garder ma version »** / **« Confirmer la suppression »**).

---

## 6. Sauvegardes Synology Hyper Backup & Export ZIP

Toutes les données persistantes résident dans le dossier `./data/` monté sur `/data` :

* `./data/backups/voyage-*.db` : snapshot SQLite cohérent créé automatiquement chaque nuit (rétention 7 jours glissants). **Configurez Synology Hyper Backup sur `./data/backups/` et `./data/files/`** plutôt que sur `./data/voyage.db` afin de ne jamais copier une base en cours d'écriture.
* `./data/files/` : pièces jointes PDF et images (les fichiers supprimés sont conservés 30 jours avant purge automatique).
* **Export ZIP autonome :** Depuis la liste des voyages, le bouton **« Exporter ZIP »** télécharge une archive contenant le fichier `trip-export.json` complet et tous les documents du voyage.

---

## 7. Planification avancée (v1.1.0)

* **Aperçu (Tableau de bord) :** Vue de synthèse regroupant vos indicateurs clés (budget réel/prévu, km cumulés, hébergements confirmés, documents), une bande des jours cliquable avec la ville de chaque étape, un graphique budget par catégorie et une mini-carte d'ensemble.
* **Roadbook Split-Screen & Ville par jour :**
  * Sur PC et tablette, l'itinéraire s'affiche à gauche et la carte OpenStreetMap synchronisée à droite (cliquer une étape recentre la carte ; cliquer un repère fait défiler vers l'étape). Sur Pixel 8, utilisez le bouton **« Voir la carte »**.
  * Chaque journée affiche la **ville de l'hébergement actif**, ou une **ville prévue par défaut** éditable en 1 clic (`+ Ville`) avant confirmation de l'hébergement.
  * Le bouton **`+ Étape`** de chaque jour ou **`+ Spectacle / Visite`** dans le Roadbook permet de créer au choix un **Spectacle / Visite** (avec numéro de réservation, billetterie, coût et PDF), un **Hébergement** (Hôtel, Airbnb, Famille, Camping, Autre) ou un **Transport/Location**, avec saisie directe du **coût (€)** intégré automatiquement dans le Budget total.
  * Chaque fiche du Roadbook (hébergement, location, transport, spectacle ou visite) permet aussi de **joindre directement un PDF ou une photo** (`+ PDF / Photo`) depuis la carte ou le formulaire.
  * Les **hébergements sur plusieurs nuits** et les **locations multi-jours** (ex. location de voiture) s'affichent sur toute leur durée (*Début*, *En cours*, *Fin/Restitution*).
  * Le bloc **« Idées non planifiées »** se déplie en haut du Roadbook pour placer vos idées sur un jour en 1 clic, et les visites disposent de boutons rapides **Monter / Descendre / Déplacer vers Jour X**.
* **Page Réservations :** Permet de filtrer notamment **Spectacles / Visites**, d'ajouter, **Modifier**, **Annuler / Réactiver** (badge rouge `Annulée`, retrait automatique du Roadbook et du Budget), **Supprimer** et **Joindre PDF / Photo** sur toutes les réservations (hébergement, location, vol, train, spectacle et visite).
* **Mode sombre :** Activable depuis l'icône Lune/Soleil dans la barre supérieure.

---

## 8. Météo prévisionnelle hors-ligne & Recette Pixel 8 (v1.3.0)

### Météo prévisionnelle par jour (Open-Meteo, sans clé API)
* Pour chaque journée située entre **la veille et J+15**, le Roadbook récupère en arrière-plan la prévision locale (**températures min/max, icône et probabilité de pluie ≥ 15 %**) via **Open-Meteo** (100 % gratuit, sans compte ni clé payante).
* Les données sont mises en cache dans **IndexedDB** (rafraîchissement toutes les 3 h, timeout strict `3 000 ms`, géocodage des villes conservé 30 jours).
* **Sans réseau / hors Tailscale :** aucun blocage au démarrage ; les dernières prévisions connues restent affichées avec la mention **`· Cache JJ/MM`**. Au-delà de 16 jours, la pilule météo reste masquée proprement.

### Checklist courte de recette sur Pixel 8
À valider après redéploiement Arcane sur le NAS :
1. **Mise à jour PWA & hors-ligne :** ouvrir l'application avec Tailscale actif, vérifier le numéro `v1.3.0` dans la barre supérieure, puis activer le **mode avion** et rouvrir le voyage (Roadbook, horaires locaux, budgets, pastilles numérotées et mode sombre lisibles instantanément sans débordement horizontal).
2. **Pièce jointe PDF `<canvas>` :** en mode avion, ouvrir un PDF préalablement mis en cache via *« Préparer les PDF hors-ligne »* et vérifier le rendu net dans `<canvas>` (zoom, pagination, fermeture par touche/bouton).
3. **Météo en cache :** sur un voyage à moins de 16 jours, vérifier la présence de la pilule météo avec réseau, puis sa persistance **`· Cache JJ/MM`** en mode avion.
4. **Retour Tailscale & synchronisation :** effectuer une modification (ex. dépense ou note) en mode avion, couper le mode avion, réactiver Tailscale puis appuyer sur **Synchro** → retour à `Synchronisé NAS`.
5. **Conflit 2 appareils :** modifier une même fiche hors-ligne sur Pixel 8 et tablette, reconnecter les deux et vérifier l'apparition du badge rouge **`Arbitrer (X)`** ainsi que la conservation de la version choisie.

> *Option d'automatisation (en veille) :* si vous souhaitez ultérieurement automatiser la recette Android de bout en bout, l'outil **`google/artemis`** peut être activé **exclusivement sur un émulateur Android ou un téléphone de test** avec des données fictives (jamais sur le Pixel 8 personnel).
