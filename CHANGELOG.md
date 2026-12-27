# Changelog — Carnet de Route

Toutes les évolutions notables de ce projet sont documentées dans ce fichier.
Le format s'inspire de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et suit le [Semantic Versioning](https://semver.org/lang/fr/).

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
