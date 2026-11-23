# Guide de déploiement — AGNIGBAN IA

## Variables d’environnement requises en production

Configurer dans votre plateforme d’hébergement (sans jamais commiter `.env`) :

- `GEMINI_API_KEY` : clé API Gemini côté serveur (optionnelle ; sans clé, l’assistant bascule sur la recherche structurée documentée).
- `PORT` : port d’écoute HTTP (`3000` par défaut).
- `SQLITE_DB_PATH` : chemin persistant vers le fichier SQLite sur disque monté (ou chaîne de connexion PostgreSQL/PostGIS pour la montée en charge).
- `NODE_ENV=production`

## Build et démarrage en production

```bash
npm install
npm run build
npm start
```

## Architecture cible Production (Vercel / Render / Cloud Run + PostgreSQL/PostGIS)

- **Hébergement unifié (Cloud Run / Render / VPS)** : le serveur Express sert à la fois les routes `/api/*` et les fichiers statiques compilés dans `dist/` via HTTPS.
- **Base géographique évolutive** : pour dépasser plusieurs dizaines de milliers de localités et parcelles agricoles, migrer les tables `territories`, `places` et les géométries GeoJSON vers PostgreSQL + PostGIS avec index `GIST` sur les colonnes géométriques.
- **Sauvegardes** : planifier des sauvegardes automatiques quotidiennes de la base de données et vérifier les quotas d’API avant mise en production publique.
