# Architecture Technique — AGNIGBAN IA

## Vue d’ensemble

L’application suit une architecture modulaire full-stack TypeScript (React 19 + Vite + Tailwind CSS v4 en frontend, Express + SQLite `better-sqlite3` en backend unifié sur le port 3000) :

```text
├── server.ts                  # Point d'entrée Express + Vite (dev) / dist (prod)
├── server/
│   ├── app.ts                 # Routes REST publiques, auth, exports CSV/PDF, GeoJSON
│   ├── adminRoutes.ts         # API Control Center (RBAC, datasets CSV/GeoJSON, design, layers, audit)
│   ├── voice.ts               # NLU vocal AGNIGBAN IA VOICE + résolution multi-étapes sur SQLite
│   ├── db.ts                  # Schéma SQLite complet, migrations idempotentes, seeds config/couches
│   ├── auth.ts                # Hachage scrypt, sessions Bearer, RBAC 4 rôles admin, journal d'audit
│   ├── assistant.ts           # Pipeline RAG SQLite + @google/genai (gemini-4-hydrogen) + logs IA
│   ├── seedData.ts            # Données officielles INSEED RGPH-5 2022 & catalogue des sources
│   └── openapi.ts             # Spécification OpenAPI 3.0.3 (/api/openapi.json & /api/docs)
├── data/
│   ├── geojson/               # Limites administratives vérifiées (geoBoundaries / OSM)
│   └── agnigban.db            # Base SQLite locale
├── src/
│   ├── components/
│   │   ├── admin/             # Modules Control Center (Overview, Datasets, Layers, Design, Users, Voice, AI, Audit)
│   │   ├── VoiceAssistant.tsx # Overlay AGNIGBAN IA VOICE (Web Speech + Web Audio + TTS + fallback texte)
│   │   ├── TogoGoogleMap.tsx  # Carte Google Maps Platform + Data GeoJSON + Cluster
│   │   ├── TogoMap.tsx        # Carte OpenStreetMap Leaflet + MarkerCluster
│   │   ├── TerritoryRadarChart.tsx
│   │   └── Layout.tsx         # En-tête 3 zones, centre de notifications, thème Terre Vert
│   ├── pages/                 # MapWorkspace, TerritoriesDirectory, TerritoryDetail, ComparePage, AssistantPage, SourcesPage, AccountPage, AdminControlCenter
│   ├── voiceContext.tsx       # Bus d'actions vocales SPA & carte
│   ├── platformConfigContext.tsx # Synchronisation live du design, couches & annonces publiées
│   ├── authContext.tsx        # Jetons Bearer en mémoire React (jamais en localStorage)
│   └── i18n.tsx               # Dictionnaire FR / EN / EE
└── tests/
    └── api.test.ts            # Suite de tests d'intégration API, Voix & RBAC Admin
```

## Principes de sécurité & fiabilité

1. **Données territoriales ancrées** : aucune statistique inventée ; données manquantes marquées « Donnée non disponible », valeurs illustratives marquées « DÉMONSTRATION — valeur fictive ».
2. **Confidentialité vocale** : écoute uniquement après autorisation explicite dans l’onglet actif, indicateur visuel permanent, arrêt instantané, aucun stockage audio brut côté serveur.
3. **RBAC strict sur `/api/admin/*`** : 4 rôles (`super_admin`, `data_admin`, `content_admin`, `tech_admin`). La profession choisie à l’inscription ne confère jamais de privilèges administrateur.
4. **Journalisation d’audit & anti-XSS** : toutes les actions sensibles sont enregistrées dans `audit_logs`, les URLs `javascript:`/`data:` et balises HTML brutes sont bloquées dans l’éditeur de design.
