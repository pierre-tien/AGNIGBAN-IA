# AGNIGBAN IA — Plateforme d’intelligence territoriale du Togo

**Slogan :** « Comprendre chaque territoire. Mieux anticiper ses vulnérabilités. »

AGNIGBAN IA est une plateforme web d’intelligence territoriale consacrée au Togo permettant d’explorer, de comparer et d’analyser les 5 régions administratives, le District Autonome du Grand Lomé et les 39 préfectures à partir de données géographiques et statistiques documentées.

## Fonctionnalités principales

- **Carte interactive du Togo (Leaflet + OpenStreetMap + GeoJSON + MarkerCluster)** : affichage immédiat centré sur le Togo, couches administratives vérifiées (`ADM1` 5 régions ODbL 1.0 et `ADM2` 37 polygones OSM/geoBoundaries CC-BY-SA 2.0), choroplèthe population/électricité, clustering progressif selon le niveau de zoom, liste synchronisée par zone visible (`bbox`) et alternative textuelle accessible au clavier.
- **Fiches territoriales & Répertoire** : chiffres officiels INSEED RGPH-5 (2022) pour l’ensemble du Togo (`8 095 498` habitants), suivi régional de l’électrification, infrastructures répertoriées, graphiques Recharts, synthèse vocale en français et en anglais, export CSV UTF-8 et export PDF.
- **Comparateur territorial** : comparaison jusqu’à 4 territoires avec contrôle automatique des incompatibilités d’échelle ou d’année de référence et lien de partage.
- **Assistant AGNIGBAN IA (RAG sourcé)** : recherche documentaire SQLite couplée à Gemini (`gemini-4-hydrogen`) côté serveur, avec repli transparent vers une recherche structurée si la clé API n’est pas connectée (sans jamais simuler d’IA ni inventer de statistiques).
- **Comptes utilisateurs sécurisés** : inscription avec choix de profession/statut (sans privilège administratif automatique), hachage `scrypt`, sessions par jeton `Bearer`, favoris, historique des recherches, modification et suppression de compte.
- **Multilingue & Accessibilité** : Français, Anglais et Ewe (explicitement signalé « traduction à valider » et sans synthèse vocale dégradée).

## Lancement rapide en local

```bash
npm install
npx tsx scripts/import_data.ts
npm run dev
```

L’application est accessible sur `http://localhost:3000` et la documentation OpenAPI sur `http://localhost:3000/api/docs`.

## Tests & Vérification

```bash
npm run lint
npm test
npm run build
```

## Documentation complémentaire

- Architecture technique : `docs/ARCHITECTURE.md`
- Guide d’installation Windows : `docs/WINDOWS_INSTALL.md`
- Guide de déploiement : `docs/DEPLOYMENT.md`
