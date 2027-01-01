# DESIGN.md — Carnet de Route (Direction Wanderlog)

Charte graphique et système de composants de **Carnet de Route** (`v1.3.0+`), inspirée de la clarté opérationnelle de **Wanderlog** (itinéraire chronologique à rail vertical, pastilles numérotées synchronisées avec la carte, vue split-screen permanente sur tablette/PC) tout en respectant strictement les invariants de [CONSTRAINTS.md](./CONSTRAINTS.md) (**zéro CDN, strict local-first, hors-ligne sans Tailscale, accessibilité WCAG 2.2 AA, Pixel 8**).

---

## 1. Direction visuelle & Principes

1. **Clarté Wanderlog, lisibilité extérieur** : fond neutre lumineux, cartes blanches épurées à bordure fine, ombres discrètes, hiérarchie typographique nette pour consulter une réservation ou un horaire en plein soleil sur Pixel 8.
2. **Lien visuel immédiat Liste ↔ Carte** : chaque étape du jour porte une **pastille ronde numérotée** (`1`, `2`, `3`…) aux couleurs de sa catégorie, reliée par un rail vertical discret, en écho direct aux marqueurs SVG `L.divIcon` numérotés de la carte OpenStreetMap.
3. **Respiration & zéro surcharge de badges** : chaque carte suit une anatomie stricte en **3 lignes** (horaire + catégorie + modifier / titre + lieu / actions rapides souples), sans dupliquer les montants ni empiler plus de 2–3 badges informatifs.
4. **Hors-ligne assumé et non bloquant** : les états réseau (`Synchronisé NAS`, `Mode local (NAS injoignable)`) et de cache météo (`Cache 09/07`) sont discrets mais explicites ; l'interface s'affiche instantanément depuis IndexedDB.
5. **Mode sombre vrai** (`[data-theme='dark']`) : contrastes élevés sans blanc pur agressif, adapté à la consultation nocturne en voyage.

---

## 2. Palette Clair & Sombre (WCAG 2.2 AA vérifiée)

> Objectif minimal : **≥ 4,5:1** pour le texte courant et les badges, **≥ 3:1** pour les grands titres, icônes structurantes et bordures actives. Ratios calculés par luminance relative WCAG (marge de sécurité intégrée).

| Rôle CSS | Token | Mode clair | Contraste (clair) | Mode sombre (`[data-theme='dark']`) | Contraste (sombre) | Usage |
|---|---|---|---|---|---|---|
| Fond de page | `--bg` | `#f6f7f9` | — | `#0f141a` | — | Arrière-plan global neutre |
| Fond secondaire | `--bg-subtle` | `#eceff3` | — | `#1a222d` | — | En-têtes de jour, rails, zones d'action |
| Surface carte | `--surface` | `#ffffff` | — | `#161d26` | — | Cartes d'étapes, barres, modales |
| Surface élevée | `--surface-elevated` | `#fafbfc` | — | `#1d2632` | — | Bandeaux multi-jours, connecteurs trajet |
| Bordure | `--border` | `#e2e6ec` | — | `#2b3645` | — | Séparateurs fins, contours de cartes |
| Bordure forte | `--border-strong` | `#c4ccd6` | — | `#3f4f63` | — | Boutons secondaires, champs de saisie |
| Texte principal | `--ink` | `#1a202c` | **~16,3:1** (`#fff`) | `#eef2f6` | **~15,1:1** (`#161d26`) | Titres, noms d'hôtels, montants |
| Texte secondaire | `--ink-secondary` | `#434f60` | **~8,3:1** (`#fff`) | `#c2ccd8` | **~10,4:1** (`#161d26`) | Adresses, trajets, sous-titres |
| Texte discret | `--muted` | `#5c6878` | **~5,7:1** (`#fff`) | `#8e9cad` | **~6,0:1** (`#161d26`) | Métadonnées, horodatages, aides |
| Action Wanderlog (texte/icône) | `--brand` | `#c93c27` | **~5,1:1** (`#fff`) | `#ff8570` | **~7,1:1** (`#161d26`) | Onglet actif, repères principaux |
| Action Wanderlog (fond bouton) | `--brand-bg` | `#c93c27` | **~5,1:1** (texte `#fff`) | `#b83420` | **~5,9:1** (texte `#fff`) | Bouton primaire, pilule jour active |
| Action Wanderlog (hover) | `--brand-hover` | `#a9301e` | **~6,7:1** (texte `#fff`) | `#cf3d26` | **~5,0:1** (texte `#fff`) | État survol/actif bouton primaire |
| Action Wanderlog (soft) | `--brand-soft` | `#fdebe8` | texte `#a9301e` (**~5,6:1**) | `rgba(255,133,112,0.14)` | texte `#ff8570` (**≥ 5,0:1**) | Fond d'onglet actif, surbrillance douce |
| Hébergement / Pétrole | `--primary` | `#0f5c6e` | **~7,6:1** (`#fff`) | `#56c4dc` | **~8,3:1** (`#161d26`) | Pastilles hébergement, barre de statut |
| Hébergement (fond) | `--primary-bg` | `#0f5c6e` | **~7,6:1** (texte `#fff`) | `#115566` | **~8,0:1** (texte `#fff`) | Barre d'état haute, bouton pétrole |
| Hébergement (soft) | `--primary-soft` | `#e4f2f5` | texte `#0f5c6e` (**~6,6:1**) | `rgba(86,196,220,0.14)` | texte `#56c4dc` (**≥ 5,5:1**) | Carte sélectionnée, fond badge séjour |
| Transport / Vol / Train | `--transport` | `#2b5ea7` | **~6,4:1** (`#fff`) | `#82b7ff` | **~8,2:1** (`#161d26`) | Pastilles vol, train, location |
| Transport (soft) | `--transport-soft` | `#e8f0fc` | texte `#2b5ea7` (**~5,5:1**) | `rgba(130,183,255,0.14)` | texte `#82b7ff` (**≥ 5,5:1**) | Badge type de transport |
| Visite / Lieu / Succès | `--success` | `#157a49` | **~5,4:1** (`#fff`) | `#4ade80` | **~9,7:1** (`#161d26`) | Pastilles POI/visite/spectacle, Confirmé |
| Succès (soft) | `--success-soft` | `#e7f6ee` | texte `#136b40` (**~5,6:1**) | `rgba(74,222,128,0.14)` | texte `#4ade80` (**≥ 6,0:1**) | Badge Confirmé, Synchronisé |
| Alerte / À confirmer | `--warning` | `#9a4a06` | **~6,3:1** (`#fff`) | `#f4b04c` | **~9,0:1** (`#161d26`) | Nuitée manquante, À confirmer, Hors-ligne |
| Alerte (soft) | `--warning-soft` | `#fef3dc` | texte `#8a4105` (**~6,2:1**) | `rgba(244,176,76,0.14)` | texte `#f4b04c` (**≥ 5,8:1**) | Encart nuitée sans hébergement |
| Erreur / Annulé / Conflit | `--danger` | `#b91c1c` | **~6,4:1** (`#fff`) | `#ff7b7b` | **~6,8:1** (`#161d26`) | Annulé, erreur validation, conflit |
| Erreur (soft) | `--danger-soft` | `#fdeaea` | texte `#9f1a1a` (**~6,2:1**) | `rgba(255,123,123,0.14)` | texte `#ff7b7b` (**≥ 5,0:1**) | Alerte upload, carte annulée |
| Météo Open-Meteo (fond) | `--weather-bg` | `#eaf2fc` | texte `#1e4f8a` (**~7,2:1**) | `#1b2d45` | texte `#9ec9ff` (**~8,3:1**) | Pilule météo prévisionnelle en cache |
| Météo Open-Meteo (bord) | `--weather-border` | `#c5daf5` | — | `#2f4b6e` | — | Contour discret de la pilule météo |

> **Couleurs des pastilles numérotées & marqueurs SVG `L.divIcon`** : Hébergement `#0f5c6e` (sombre `#1e7e96` pour texte blanc), Transport/Vol/Location `#2b5ea7` (sombre `#2c63b0`), Visite/Spectacle/Lieu `#157a49` (sombre `#1f7a4c`), Sélection active : anneau `#f59e0b` (3 px) + léger agrandissement.

---

## 3. Typographie & Formatage des données

Aucune police distante ni Google Fonts CDN : utilisation des polices système pour un démarrage instantané hors-ligne.

- **Texte & UI (`--font-sans`)** : `'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, Roboto, sans-serif`
- **Données techniques (`--font-mono`)** : `'Cascadia Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
- **Alignement numérique** : `font-variant-numeric: tabular-nums` obligatoire sur les horaires muraux (`08:15`), références PNR (`AF842K`), distances/durées (`76,4 km · 1 h 25`), températures (`16° / 27°`) et montants (`438,50 €`).

| Niveau | Taille / Graisse | Hauteur de ligne | Usage |
|---|---|---|---|
| Titre du voyage (`h1`) | `1.35rem` / `700` | `1.25` | En-tête de voyage |
| En-tête de journée (`h3`) | `1.05rem` / `700` | `1.3` | `Jour 1 · ven. 10 juil.` |
| Titre de carte étape (`h4`) | `0.98rem` / `700` | `1.35` | `Vol aller Paris CDG → Milan MXP` |
| Corps / adresse / note | `0.86rem` / `400` | `1.45` | Adresse, itinéraire, notes utiles |
| Badge / pilule / action courte | `0.78rem` / `600` | `1.2` | Catégorie, ville, météo, PNR, PDF |
| Libellé barre basse mobile | `0.70rem` / `600` | `1.15` | 5 onglets Pixel 8 |

---

## 4. Rayons, Espacements, Ombres & Tactile Pixel 8

- **Grille d'espacement** : multiple de `4px` (`4`, `8`, `12`, `16`, `20`, `24px`).
- **Rayons** : `--radius-sm: 8px` (champs, boutons), `--radius-md: 12px` (cartes d'étapes), `--radius-lg: 16px` (modales, panneaux bottom-sheet mobile), `--radius-pill: 999px` (pilules de jours, météo, actions rapides, badges).
- **Ombres** :
  - Clair : `--shadow-sm: 0 1px 2px rgba(26,32,44,0.05)`, `--shadow-md: 0 6px 20px rgba(26,32,44,0.09)`
  - Sombre : `--shadow-sm: 0 1px 3px rgba(0,0,0,0.35)`, `--shadow-md: 0 8px 24px rgba(0,0,0,0.48)`
- **Cibles tactiles Android (Pixel 8)** : `--tap-min: 44px` sur tous les boutons principaux, onglets (`54px`) et champs de saisie ; `40px` minimum sur les pilules secondaires et actions en pied de carte (espacement `≥ 6px`).
- **Points de rupture responsive** :
  - **Mobile `< 768px` (Pixel 8, `412×915`)** : barre basse fixe 5 onglets (`Aperçu`, `Roadbook`, `Réservations`, `Carte & POI`, `Budget (€)`), bascule `Voir la carte` / `Voir la liste`, modales en bottom-sheet.
  - **Tablette portrait `768px–1023px`** : barre haute 5 onglets compacte, grille 2 colonnes dans les formulaires, modales centrées.
  - **Tablette paysage & PC `≥ 1024px` (split-screen Wanderlog)** : **55 % Roadbook scrollable** à gauche / **45 % Carte OpenStreetMap sticky** pleine hauteur (`calc(100dvh - 108px)`) à droite, bouton `Voir la carte` masqué.

---

## 5. Anatomie des composants Roadbook (`v1.3.0`)

### 5.1 Barre d'outils & Pilules de jours
- Ligne 1 : boutons rapides compacts (`+ Hébergement` en `--brand-bg`, `+ Transport / Location`, `+ Spectacle / Visite`, et `Voir la carte` sur mobile).
- Ligne 2 : ruban horizontal scrollable de pilules `Tout le voyage`, `J1 · Milan`, `J2 · Milan`, `J3 · Côme`… (`aria-selected`, état actif en `--brand-bg` texte blanc).

### 5.2 En-tête de journée + Météo Open-Meteo mise en cache
Disposition sur 2 niveaux fluides (1 ligne sur desktop, retour propre sur Pixel 8) :
- À gauche : titre `Jour X · date` + puce **Ville** cliquable (pétrole si hébergement, ambre si saisie manuelle, neutre `+ Ville`).
- Juste à côté : **pilule météo prévisionnelle Open-Meteo** (mise en cache IndexedDB, timeout réseau `3000 ms`) :
  - Format compact : `[icône SVG météo] 16° / 27° · 10 %`
  - État hors-ligne / cache : ajout discret `· Cache 09/07` (ou infobulle/attribut `title` avec la date de mise à jour).
  - Règle d'absence : si le jour est hors fenêtre prévisionnelle (16 jours) ou sans coordonnées/ville connue et sans cache, **ne rien afficher** (aucun bloc vide ni spinner bloquant).
- À droite : bouton discret `+ Étape`.

### 5.3 Rail chronologique & Carte d'étape en 3 lignes
Chaque entrée ponctuelle (`vol`, `train`, `location`, `hébergement arrivée/départ`, `visite`, `spectacle`, `restaurant`) s'aligne sur une grille 2 colonnes :
- **Colonne gauche (rail, `28px`)** : pastille numérotée `24×24px` (`1`, `2`, `3`…) reliée verticalement par un trait `2px solid var(--border)`.
- **Colonne droite (carte `.entry-card`)** :
  1. **Ligne 1 (en-tête)** : heure murale `HH:mm` (mono gras) + puce catégorie/prestataire (max 1 badge statut si `Confirmé` ou `À confirmer` ou `Idée`) + `Réf.` mono optionnelle + bouton crayon `Modifier`.
  2. **Ligne 2 (corps)** : titre `h4` + adresse ou trajet `Départ → Arrivée` + note courte sur 1–2 lignes discrètes si renseignée.
  3. **Ligne 3 (pied d'actions souple)** : pilules légères `Google Maps`, pièces jointes `Billet.pdf` (style primaire doux), `+ PDF / Photo`, et **pilule coût unique** (`438,50 €` ou `+ Coût (€)` — ne plus dupliquer le montant dans l'en-tête). Pour les visites/lieux, le sélecteur compact `Déplacer vers…` et les flèches Monter/Descendre restent intégrés proprement.

### 5.4 Bandeaux multi-jours compacts (`ongoing`)
- `Séjour en cours · Nuit 2/2` et `En cours · Jour 2/5` rendus en **bandeau compact 1 ligne** (`padding: 9px 12px`, bordure gauche colorée `3px`, surface `--surface-elevated`) afin de ne pas alourdir le programme de la journée.

### 5.5 Connecteur trajet entre hébergements (`AccommodationLegCard`)
- Intercalé entre deux étapes d'hébergement consécutives comme une barre d'itinéraire inter-étapes Wanderlog : fond `--surface-elevated`, bordure gauche `3px solid --brand`, icône route/mode, titre `Hôtel A → Hôtel B`, résumé gras `76,4 km · 1 h 25 · Voiture`, lien `Ouvrir l'itinéraire dans Google Maps` et bouton `Saisir` / `Modifier`.
- **Alerte nuitée manquante** (`gapNights > 0`) : bandeau `--warning-soft` lisible en haut du connecteur (`1 nuit(s) intermédiaire(s) sans hébergement`).

### 5.6 Carte synchronisée (split-screen tablette / PC)
- Bordure arrondie `--radius-md`, ombre `--shadow-sm`, hauteur sticky plein cadre.
- Marqueurs SVG `L.divIcon` numérotés (`1`, `2`, `3`…) assortis aux couleurs du rail chronologique, reliés visuellement (tracé indicatif optionnel), et légende compacte en bas de carte (`Hébergement · Transport · Visite`).

---

## 6. Règles « À faire / À éviter »

### À faire
- Conserver strictement les libellés accessibles et sélecteurs utilisés par les tests E2E/unitaires (`Hébergement`, `Transport / Location`, `Spectacle / Visite`, `Voir la carte`, `+ Étape`, `Saisir`, `Modifier`, `article.entry-card`, `Ouvrir l'itinéraire dans Google Maps`, `aria-label="Modifier <nom>"`, `aria-label="Joindre PDF ou photo à <nom>"`, `aria-label="Déplacer <nom> vers un autre jour"`).
- Embarquer toutes les icônes en SVG local (`lucide-react` ou SVG inline) et toutes les polices en pile système.
- Garder `font-variant-numeric: tabular-nums` sur tous les chiffres alignés.
- Tester tout changement de contraste sur fond clair **et** sombre (`[data-theme='dark']`).

### À éviter
- Jamais de police Google Fonts CDN, d'icône PNG externe Leaflet ou de ressource CDN bloquante hors-ligne.
- Jamais d'`<iframe>` / `<object>` pour afficher un PDF (rendu `<canvas>` `pdfjs-dist` obligatoire).
- Jamais d'appel météo bloquant l'affichage initial du Roadbook (toujours afficher IndexedDB d'abord, timeout `3000 ms`, zéro erreur bloquante hors-ligne).
- Jamais de conversion UTC des horaires muraux ni de montant en nombre flottant (centimes entiers uniquement).
- Jamais de duplication du montant budgétaire à la fois dans l'en-tête ET dans le bouton `+ Coût (€)` de la même carte.
