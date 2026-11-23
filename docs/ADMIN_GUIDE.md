# Guide Administrateur — AGNIGBAN IA CONTROL CENTER (`/admin`)

## 1. Premier accès Super Administrateur

1. Ouvrez `/admin` (ou cliquez sur **Control Center** dans la barre utilitaire).
2. Lors de la toute première exécution (aucun `super_admin` en base), le formulaire d’initialisation propriétaire s’affiche.
3. Si `ADMIN_BOOTSTRAP_PASSCODE` est défini dans `.env`, saisissez ce code ; sinon, créez directement votre compte Super Administrateur.
4. Une fois le premier `super_admin` créé, cette route se verrouille définitivement (`403`).

## 2. Rôles RBAC disponibles

- `super_admin` : accès complet, gestion des rôles et suspension de comptes.
- `data_admin` : import, validation CSV/GeoJSON, publication, archivage, restauration de versions et gestion des couches carte.
- `content_admin` : éditeur de design (brouillon/publication/rollback), versions et annonces.
- `tech_admin` : paramètres vocaux, intentions personnalisées, paramètres IA/RAG (sans jamais exposer les secrets `.env`).

## 3. Flux de publication sécurisé

- **Données CSV / GeoJSON** : tout jeu importé passe par `validateDatasetPayload` avant publication. Les fichiers malformés sont bloqués (`400`). Chaque mise à jour crée une version restaurable.
- **Design Editor** : modifiez en brouillon avec aperçu en direct, puis cliquez sur **Publier en production** pour appliquer au site et créer un snapshot restaurable. Les balises HTML et URLs `javascript:` sont rejetées.
- **Journal d’Audit** : chaque création, publication, modification de rôle, suspension ou accès refusé est horodaté dans l’onglet **Journal d’Audit**.
