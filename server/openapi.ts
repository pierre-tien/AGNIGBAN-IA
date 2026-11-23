export const OPENAPI_SPEC = {
  openapi: '3.0.3',
  info: {
    title: 'AGNIGBAN IA — API d’Intelligence Territoriale du Togo',
    version: '1.0.0',
    description:
      'API REST documentée pour la recherche géographique, la consultation des fiches territoriales, les comparaisons multi-territoires, l’export CSV/PDF, l’assistant RAG sourcé et la gestion sécurisée des comptes.'
  },
  servers: [{ url: '/api', description: 'Serveur API AGNIGBAN IA' }],
  paths: {
    '/auth/register': { post: { summary: 'Créer un compte utilisateur avec profession/statut', tags: ['Authentification'] } },
    '/auth/login': { post: { summary: 'Connexion par email et mot de passe (retourne un jeton Bearer)', tags: ['Authentification'] } },
    '/auth/logout': { post: { summary: 'Déconnexion et révocation du jeton de session', tags: ['Authentification'] } },
    '/auth/me': {
      get: { summary: 'Consulter le profil authentifié', tags: ['Authentification'] },
      patch: { summary: 'Modifier le profil et la langue préférée', tags: ['Authentification'] },
      delete: { summary: 'Supprimer définitivement le compte utilisateur', tags: ['Authentification'] }
    },
    '/territoires/search': {
      get: {
        summary: 'Rechercher régions, préfectures et localités',
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' } },
          { name: 'type', in: 'query', schema: { type: 'string', enum: ['region', 'prefecture'] } },
          { name: 'region', in: 'query', schema: { type: 'string' } }
        ],
        tags: ['Territoires']
      }
    },
    '/territoires/compare': {
      get: {
        summary: 'Comparer jusqu’à 4 territoires avec contrôle de compatibilité des années et échelles',
        parameters: [{ name: 'codes', in: 'query', required: true, schema: { type: 'string' } }],
        tags: ['Territoires']
      }
    },
    '/territoires/{code}': {
      get: {
        summary: 'Consulter la fiche complète d’un territoire',
        parameters: [{ name: 'code', in: 'path', required: true, schema: { type: 'string' } }],
        tags: ['Territoires']
      }
    },
    '/territoires/{code}/export.csv': {
      get: { summary: 'Exporter les indicateurs et sources d’un territoire en CSV UTF-8', tags: ['Export'] }
    },
    '/territoires/{code}/export.pdf': {
      get: { summary: 'Exporter la fiche territoriale et ses limites méthodologiques en PDF', tags: ['Export'] }
    },
    '/lieux': {
      get: {
        summary: 'Lister les lieux géographiques par bounding box (bbox), niveau de zoom et catégorie',
        parameters: [
          { name: 'bbox', in: 'query', schema: { type: 'string' }, description: 'minLng,minLat,maxLng,maxLat' },
          { name: 'zoom', in: 'query', schema: { type: 'integer' } },
          { name: 'category', in: 'query', schema: { type: 'string' } },
          { name: 'page', in: 'query', schema: { type: 'integer' } },
          { name: 'limit', in: 'query', schema: { type: 'integer' } }
        ],
        tags: ['Cartographie']
      }
    },
    '/geojson/{level}': {
      get: { summary: 'Récupérer les limites administratives GeoJSON vérifiées (adm1 ou adm2)', tags: ['Cartographie'] }
    },
    '/assistant/ask': {
      post: { summary: 'Interroger l’assistant territorial AGNIGBAN IA (RAG sourcé)', tags: ['Assistant'] }
    },
    '/sources': {
      get: { summary: 'Consulter le catalogue complet des sources, licences et limites méthodologiques', tags: ['Sources'] }
    },
    '/public/config': {
      get: { summary: 'Configuration publiée (design, voix, IA) consommée par le frontend public', tags: ['Configuration publique'] }
    },
    '/public/map-layers': {
      get: { summary: 'Couches cartographiques actives de la plateforme', tags: ['Configuration publique'] }
    },
    '/public/announcements': {
      get: { summary: 'Annonces et notes de mise à jour publiées', tags: ['Configuration publique'] }
    },
    '/voice/settings': {
      get: { summary: 'Paramètres vocaux publics AGNIGBAN IA VOICE', tags: ['Assistant Vocal'] }
    },
    '/voice/intent': {
      post: { summary: 'Analyser une transcription vocale et résoudre l’intention + actions carte/navigation', tags: ['Assistant Vocal'] }
    },
    '/voice/command': {
      post: { summary: 'Exécuter une commande vocale structurée sur la base territoriale', tags: ['Assistant Vocal'] }
    },
    '/voice/feedback': {
      post: { summary: 'Signaler un retour qualité sur une commande vocale', tags: ['Assistant Vocal'] }
    }
  }
};
