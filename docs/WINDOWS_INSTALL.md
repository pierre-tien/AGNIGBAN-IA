# Guide d’installation Windows & VS Code — AGNIGBAN IA

## Prérequis

1. **Node.js 20 LTS ou 22 LTS** (`https://nodejs.org`, cocher *Add to PATH*).
2. **VS Code** (`https://code.visualstudio.com`) + **Git for Windows**.
3. *(Si nécessaire pour la compilation native de `better-sqlite3`)* : Visual Studio Build Tools (« Développement Desktop en C++ »).

## Démarrage pas à pas dans VS Code (Terminal PowerShell)

```powershell
# 1. Extraire le projet (ou cloner le dépôt) puis ouvrir le dossier dans VS Code
cd agnigban-ia

# 2. Installer les dépendances
npm install

# 3. Créer le fichier .env à partir de .env.example
Copy-Item .env.example .env
```

Complétez `.env` selon vos besoins :
- `GEMINI_API_KEY="..."` : active le moteur conversationnel Gemini côté serveur (sinon le repli structuré vérifié s’applique sans simulation).
- `VITE_GOOGLE_MAPS_API_KEY="..."` : active Google Maps Platform (sinon OpenStreetMap/Leaflet reste pleinement opérationnel).
- `ADMIN_BOOTSTRAP_PASSCODE=""` : optionnel ; laissez vide en local pour initialiser directement le premier Super Administrateur sur `/admin`.

```powershell
# 4. Initialiser / vérifier la base SQLite locale
npx tsx scripts/import_data.ts

# 5. Lancer l'application complète (Frontend + API sur le port 3000)
npm run dev
```

Ouvrez ensuite `http://localhost:3000` dans Chrome ou Edge (navigateurs recommandés pour la reconnaissance vocale Web Speech API).

## Commandes de vérification

```powershell
npm run lint
npm test
npm run build
```
