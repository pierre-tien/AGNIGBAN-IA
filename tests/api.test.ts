import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { getDb } from '../server/db.ts';
import { createApiApp } from '../server/app.ts';
import { assertSafePortalUrl } from '../server/portalSync.ts';
import { buildPopulationSeries } from '../src/components/TerritoryPopulationBarChart.tsx';
import { getZoneColorMeta } from '../src/utils/zoneColors.ts';
import type { Indicator, Territory } from '../src/types.ts';

let server: http.Server;
let baseUrl = '';

describe('AGNIGBAN IA — Tests Backend, Voix & Control Center', () => {
  before(async () => {
    const db = getDb(':memory:');
    const app = createApiApp(db);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('retourne la liste des sources documentées', async () => {
    const res = await fetch(`${baseUrl}/api/sources`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as { sources: Array<{ id: string }> };
    assert.ok(data.sources.length >= 6);
    assert.ok(data.sources.some((s) => s.id === 'src-inseed-rgph5'));
  });

  it('recherche les territoires du Togo et retourne les effectifs RGPH-5', async () => {
    const res = await fetch(`${baseUrl}/api/territoires/search?q=Kara`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as { territories: Array<{ code: string; population_total: number }> };
    assert.ok(data.territories.some((t) => t.code === 'REG-KAR' && t.population_total === 985512));
  });

  it('récupère la fiche détaillée d’un territoire avec ses indicateurs et lieux', async () => {
    const res = await fetch(`${baseUrl}/api/territoires/PREF-KOZ`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      territory: { name: string; population_total: number };
      indicators: Array<{ key: string }>;
      places: Array<{ name: string }>;
    };
    assert.equal(data.territory.name, 'Kozah');
    assert.equal(data.territory.population_total, 283738);
    assert.ok(data.indicators.length > 0);
    assert.ok(data.places.length > 0);
  });

  it('compare jusqu’à 4 territoires et signale les incompatibilités d’échelle', async () => {
    const res = await fetch(`${baseUrl}/api/territoires/compare?codes=REG-GL,PREF-TON`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as { territories: unknown[]; warnings: string[]; matrix: unknown[] };
    assert.equal(data.territories.length, 2);
    assert.ok(data.warnings.length >= 1);
    assert.ok(data.matrix.length > 0);
  });

  it('filtre les lieux par bbox et niveau de zoom', async () => {
    const res = await fetch(`${baseUrl}/api/lieux?bbox=-0.5,5.8,2.2,11.3&zoom=9&limit=50`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as { items: unknown[]; total: number };
    assert.ok(data.total > 20);
    assert.ok(data.items.length > 0);
  });

  it('exporte une fiche territoriale en CSV et en PDF', async () => {
    const csvRes = await fetch(`${baseUrl}/api/territoires/REG-SAV/export.csv`);
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('REG-SAV'));
    assert.ok(csvText.includes('1143520'));

    const pdfRes = await fetch(`${baseUrl}/api/territoires/REG-SAV/export.pdf`);
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    const buf = Buffer.from(await pdfRes.arrayBuffer());
    assert.ok(buf.subarray(0, 4).toString() === '%PDF');
  });

  it('gère le cycle complet inscription, connexion, favoris, profil et suppression', async () => {
    const unauth = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(unauth.status, 401);

    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'chercheur@togo-data.tg',
        password: 'MotDePasseSecurise123',
        full_name: 'Kossi Mensah',
        profession: 'Chercheur',
        preferred_lang: 'fr'
      })
    });
    assert.equal(regRes.status, 201);
    const regData = (await regRes.json()) as { token: string; user: { role: string; profession: string } };
    assert.equal(regData.user.role, 'user');
    assert.equal(regData.user.profession, 'Chercheur');

    const favAdd = await fetch(`${baseUrl}/api/favorites`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regData.token}`
      },
      body: JSON.stringify({ territory_code: 'REG-KAR' })
    });
    assert.equal(favAdd.status, 201);

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${regData.token}` }
    });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${regData.token}` }
    });
    assert.equal(afterLogout.status, 401);
  });

  it('interroge l’assistant territorial sans inventer de fausses données et gère l’historique multi-tours', async () => {
    const res = await fetch(`${baseUrl}/api/assistant/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'Et pour l’accès à l’électricité là-bas ?',
        territoryCode: 'REG-SAV',
        lang: 'fr',
        topic: 'energie',
        history: [
          { role: 'user', text: 'Quelle est la population de la région des Savanes ?' },
          { role: 'model', text: 'La région des Savanes compte 1 143 520 habitants selon le RGPH-5 2022.' }
        ]
      })
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      answer: string;
      territories: Array<{ code: string }>;
      places: unknown[];
      sources: unknown[];
    };
    assert.ok(data.answer.length > 20);
    assert.ok(data.territories.some((t) => t.code === 'REG-SAV'));
  });

  it('analyse les commandes vocales AGNIGBAN IA VOICE (wake, multi-étapes, clarification, confirmation, Ewe)', async () => {
    const settingsRes = await fetch(`${baseUrl}/api/voice/settings`);
    assert.equal(settingsRes.status, 200);
    const settings = (await settingsRes.json()) as { enabled: boolean; wake_phrase: string };
    assert.equal(settings.enabled, true);
    assert.equal(settings.wake_phrase, 'AGNIGBAN IA');

    // Multi-step compare command
    const cmpRes = await fetch(`${baseUrl}/api/voice/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: 'Trouve les centres de santé de la région Plateaux et compare avec Maritime',
        lang: 'fr'
      })
    });
    assert.equal(cmpRes.status, 200);
    const cmpData = (await cmpRes.json()) as {
      actionType: string;
      targetRoute: string;
      territoryCodes: string[];
      categoryFilter: string;
    };
    assert.equal(cmpData.actionType, 'compare');
    assert.ok(cmpData.targetRoute.startsWith('/comparateur?codes='));
    assert.ok(cmpData.territoryCodes.includes('REG-PLA'));
    assert.ok(cmpData.territoryCodes.includes('REG-MAR'));
    assert.equal(cmpData.categoryFilter, 'sante');

    // Clarifying question when 2nd territory is missing
    const clarifyRes = await fetch(`${baseUrl}/api/voice/intent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'Compare la région Kara', lang: 'fr' })
    });
    const clarifyData = (await clarifyRes.json()) as { actionType: string; missingInfoQuestion?: string };
    assert.equal(clarifyData.actionType, 'clarify');
    assert.ok(Boolean(clarifyData.missingInfoQuestion));

    // Hidden admin protection: voice assistant must never leak or route to /admin
    const adminVoiceRes = await fetch(`${baseUrl}/api/voice/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'Ouvre le tableau de bord admin', lang: 'fr' })
    });
    const adminVoiceData = (await adminVoiceRes.json()) as {
      targetRoute: string | null;
      spokenReply: string;
      displayText: string;
    };
    assert.notEqual(adminVoiceData.targetRoute, '/admin');
    assert.ok(!adminVoiceData.spokenReply.includes('/admin'));
    assert.ok(!adminVoiceData.displayText.includes('/admin'));

    // Ewe text-only safeguard
    const eweRes = await fetch(`${baseUrl}/api/voice/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'Zoome sur Grand Lomé', lang: 'ee' })
    });
    const eweData = (await eweRes.json()) as { isEweTextOnlyNotice?: string; mapAction?: { selectTerritoryCode?: string } };
    assert.ok(Boolean(eweData.isEweTextOnlyNotice));
    assert.equal(eweData.mapAction?.selectTerritoryCode, 'REG-GL');

    // Wake-word inline command + conversational territory explanation
    const kozahVoiceRes = await fetch(`${baseUrl}/api/voice/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'AGNIGBAN IA Parle-moi de Kozah', lang: 'fr' })
    });
    assert.equal(kozahVoiceRes.status, 200);
    const kozahVoiceData = (await kozahVoiceRes.json()) as {
      intent: string;
      targetRoute: string;
      spokenReply: string;
    };
    assert.equal(kozahVoiceData.intent, 'open_territory');
    assert.equal(kozahVoiceData.targetRoute, '/territoire/PREF-KOZ');
    assert.ok(kozahVoiceData.spokenReply.includes('Kozah'));
    assert.ok(!kozahVoiceData.spokenReply.includes('**'));

    // Specific place routing + explanation
    const placeVoiceRes = await fetch(`${baseUrl}/api/voice/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'Où se trouve le Barrage de Nangbéto ?', lang: 'fr' })
    });
    const placeVoiceData = (await placeVoiceRes.json()) as {
      intent: string;
      targetRoute: string;
      mapAction?: { focusCoords?: { lat: number; lng: number }; searchQuery?: string };
      spokenReply: string;
    };
    assert.equal(placeVoiceData.intent, 'locate_place');
    assert.equal(placeVoiceData.targetRoute, '/');
    assert.ok(Boolean(placeVoiceData.mapAction?.focusCoords));
    assert.ok(placeVoiceData.spokenReply.includes('Nangbéto'));

    // Sources route + spoken explanation
    const srcVoiceRes = await fetch(`${baseUrl}/api/voice/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'Montre les sources officielles', lang: 'fr' })
    });
    const srcVoiceData = (await srcVoiceRes.json()) as { targetRoute: string; spokenReply: string };
    assert.equal(srcVoiceData.targetRoute, '/sources');
    assert.ok(srcVoiceData.spokenReply.includes('sources'));

    // Open-ended analytical question routes to /assistant?q=... with clean TTS
    const qaVoiceRes = await fetch(`${baseUrl}/api/voice/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: 'Quelles sont les limites des indices FSI et FRI au Togo ?',
        lang: 'fr'
      })
    });
    const qaVoiceData = (await qaVoiceRes.json()) as { targetRoute: string; spokenReply: string };
    assert.ok(qaVoiceData.targetRoute.startsWith('/assistant?q='));
    assert.ok(qaVoiceData.spokenReply.length > 20);
    assert.ok(!qaVoiceData.spokenReply.includes('**') && !qaVoiceData.spokenReply.includes('##'));

    // Audio transcription route validates MIME type & audio payload strictly
    const badTranscribeRes = await fetch(`${baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64: 'short', mimeType: 'text/plain', lang: 'fr' })
    });
    assert.equal(badTranscribeRes.status, 400);
  });

  it('applique RBAC strict sur le Control Center, bootstrap unique, datasets CSV/GeoJSON, design XSS-safe, utilisateurs et audit', async () => {
    // 1. Unauthenticated rejected
    const unauthDash = await fetch(`${baseUrl}/api/admin/dashboard`);
    assert.equal(unauthDash.status, 401);

    // 2. Regular user rejected (403) even with Administration publique profession
    const userReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'citoyen.test@togo.tg',
        password: 'PasswordSolide123',
        full_name: 'Koffi Citoyen',
        profession: 'Administration publique',
        preferred_lang: 'fr'
      })
    });
    assert.equal(userReg.status, 201);
    const userJson = (await userReg.json()) as { token: string; user: { id: number; role: string } };
    assert.equal(userJson.user.role, 'user');

    const deniedDash = await fetch(`${baseUrl}/api/admin/dashboard`, {
      headers: { Authorization: `Bearer ${userJson.token}` }
    });
    assert.equal(deniedDash.status, 403);

    // 3. First-run super_admin bootstrap succeeds once, then locks
    const bootRes = await fetch(`${baseUrl}/api/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'owner@agnigban.tg',
        password: 'SuperAdminPassword123',
        full_name: 'Propriétaire AGNIGBAN'
      })
    });
    assert.equal(bootRes.status, 201);
    const bootJson = (await bootRes.json()) as { token: string; user: { role: string } };
    assert.equal(bootJson.user.role, 'super_admin');

    const secondBoot = await fetch(`${baseUrl}/api/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'attaquant@agnigban.tg',
        password: 'AttaquePassword123',
        full_name: 'Attaquant'
      })
    });
    assert.equal(secondBoot.status, 403);

    // 4. Dashboard metrics
    const dashRes = await fetch(`${baseUrl}/api/admin/dashboard`, {
      headers: { Authorization: `Bearer ${bootJson.token}` }
    });
    assert.equal(dashRes.status, 200);
    const dashData = (await dashRes.json()) as { counts: { territories: number; users: number } };
    assert.ok(dashData.counts.territories >= 40);
    assert.ok(dashData.counts.users >= 2);

    // 5. Malformed CSV blocked from publication, valid CSV validated & published
    const badCsvRes = await fetch(`${baseUrl}/api/admin/datasets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bootJson.token}` },
      body: JSON.stringify({
        title: 'CSV invalide',
        description: 'Test erreur',
        format: 'csv',
        category: 'sante',
        source_name: 'Test',
        reference_year: '2024',
        raw_payload: 'col1;col2\nonlyone'
      })
    });
    assert.equal(badCsvRes.status, 201);
    const badCsvJson = (await badCsvRes.json()) as { dataset: { id: number }; validation: { valid: boolean } };
    assert.equal(badCsvJson.validation.valid, false);

    const publishBlocked = await fetch(`${baseUrl}/api/admin/datasets/${badCsvJson.dataset.id}/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bootJson.token}` }
    });
    assert.equal(publishBlocked.status, 400);

    const goodCsvRes = await fetch(`${baseUrl}/api/admin/datasets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bootJson.token}` },
      body: JSON.stringify({
        title: 'Centres de santé 2024',
        description: 'Liste structurée',
        format: 'csv',
        category: 'sante',
        source_name: 'Ministère Santé',
        reference_year: '2024',
        raw_payload: 'code;nom;statut\nPREF-KOZ;CHU Kara;Opérationnel'
      })
    });
    const goodCsvJson = (await goodCsvRes.json()) as { dataset: { id: number }; validation: { valid: boolean } };
    assert.equal(goodCsvJson.validation.valid, true);

    const publishOk = await fetch(`${baseUrl}/api/admin/datasets/${goodCsvJson.dataset.id}/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bootJson.token}` }
    });
    assert.equal(publishOk.status, 200);

    // 6. Design Editor blocks javascript: URLs and publishes safe updates live
    const badDesign = await fetch(`${baseUrl}/api/admin/design`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bootJson.token}` },
      body: JSON.stringify({
        site_name: 'AGNIGBAN IA',
        slogan: 'Slogan test valide',
        logo_url: 'javascript:alert(1)',
        primary_color: '#047857',
        secondary_color: '#f59e0b',
        button_color: '#059669',
        bg_overlay_opacity: 0.2,
        font_family: 'Plus Jakarta Sans',
        banner_enabled: false,
        banner_text: '',
        footer_text: 'Footer test',
        default_theme: 'dark',
        nav_labels: { map: 'Carte', territories: 'Territoires', compare: 'Comparateur', assistant: 'Assistant', sources: 'Sources' }
      })
    });
    assert.equal(badDesign.status, 400);

    const goodDesign = await fetch(`${baseUrl}/api/admin/design`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bootJson.token}` },
      body: JSON.stringify({
        site_name: 'AGNIGBAN IA',
        slogan: 'Slogan mis à jour en sécurité.',
        logo_url: '/src/assets/images/agnigban_ia_logo_1795388531793.jpg',
        primary_color: '#047857',
        secondary_color: '#f59e0b',
        button_color: '#059669',
        bg_overlay_opacity: 0.22,
        font_family: 'Plus Jakarta Sans',
        banner_enabled: true,
        banner_text: 'Données RGPH-5 actives.',
        footer_text: 'Footer test',
        default_theme: 'dark',
        nav_labels: { map: 'Carte', territories: 'Territoires', compare: 'Comparateur', assistant: 'Assistant', sources: 'Sources' }
      })
    });
    assert.equal(goodDesign.status, 200);

    const pubDesign = await fetch(`${baseUrl}/api/admin/design/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bootJson.token}` },
      body: JSON.stringify({ note: 'Test publication' })
    });
    assert.equal(pubDesign.status, 200);

    const publicCfg = await fetch(`${baseUrl}/api/public/config`);
    const publicCfgJson = (await publicCfg.json()) as { design: { slogan: string; banner_enabled: boolean } };
    assert.equal(publicCfgJson.design.slogan, 'Slogan mis à jour en sécurité.');
    assert.equal(publicCfgJson.design.banner_enabled, true);

    // 7. User suspension revokes access immediately
    const suspendRes = await fetch(`${baseUrl}/api/admin/users/${userJson.user.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bootJson.token}` },
      body: JSON.stringify({ is_active: false })
    });
    assert.equal(suspendRes.status, 200);

    const suspendedAttempt = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${userJson.token}` }
    });
    assert.equal(suspendedAttempt.status, 401);

    // 8. Custom dynamic voice intent works immediately
    const addIntentRes = await fetch(`${baseUrl}/api/admin/voice/intents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bootJson.token}` },
      body: JSON.stringify({
        intent_key: 'open_methodology',
        label: 'Méthodologie officielle',
        keywords_csv: 'protocole scientifique,methodologie togo',
        action_type: 'navigate',
        target_route: '/sources',
        response_template: 'Ouverture du protocole et des sources officielles.',
        requires_confirmation: false,
        enabled: true
      })
    });
    assert.equal(addIntentRes.status, 201);

    const customVoiceHit = await fetch(`${baseUrl}/api/voice/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'Ouvre le protocole scientifique', lang: 'fr' })
    });
    const customVoiceJson = (await customVoiceHit.json()) as { intent: string; targetRoute: string };
    assert.equal(customVoiceJson.intent, 'open_methodology');
    assert.equal(customVoiceJson.targetRoute, '/sources');

    // 9. Audit logs recorded all operations including denied access
    const auditRes = await fetch(`${baseUrl}/api/admin/audit-logs`, {
      headers: { Authorization: `Bearer ${bootJson.token}` }
    });
    assert.equal(auditRes.status, 200);
    const auditJson = (await auditRes.json()) as { logs: Array<{ action: string; result: string }> };
    assert.ok(auditJson.logs.some((l) => l.action === 'admin_access_denied' && l.result === 'denied'));
    assert.ok(auditJson.logs.some((l) => l.action === 'design_publish' && l.result === 'success'));
  });

  it('intègre les vraies données officielles de geodata.gouv.tg et opendata.gouv.tg et applique la liste blanche stricte', async () => {
    // 1. Strict SSRF allowlist checks
    assert.ok(assertSafePortalUrl('https://opendata.gouv.tg/api/1/site/').hostname === 'opendata.gouv.tg');
    assert.ok(assertSafePortalUrl('https://api.geodata.gouv.tg/app/themes').hostname === 'api.geodata.gouv.tg');
    assert.throws(() => assertSafePortalUrl('http://opendata.gouv.tg/api/1/site/'));
    assert.throws(() => assertSafePortalUrl('https://127.0.0.1/admin'));
    assert.throws(() => assertSafePortalUrl('https://169.254.169.254/latest/meta-data/'));
    assert.throws(() => assertSafePortalUrl('https://evil.example.org/payload.csv'));

    // 2. Official synced sources & datasets present in DB
    const srcRes = await fetch(`${baseUrl}/api/sources`);
    assert.equal(srcRes.status, 200);
    const srcJson = (await srcRes.json()) as { sources: Array<{ id: string }> };
    for (const id of ['src-opendata-bepc', 'src-opendata-pharmacies', 'src-opendata-marches', 'src-opendata-eau']) {
      assert.ok(srcJson.sources.some((s) => s.id === id), `Source officielle manquante : ${id}`);
    }

    // 3. Real geolocated places (> 1000 synced facilities) & official indicators on Kozah / Plateaux
    const placesRes = await fetch(`${baseUrl}/api/lieux?bbox=-0.5,5.8,2.2,11.3&zoom=9&limit=50`);
    const placesJson = (await placesRes.json()) as { total: number };
    assert.ok(placesJson.total >= 1000, `Attendu >= 1000 lieux officiels, reçu ${placesJson.total}`);

    const kozRes = await fetch(`${baseUrl}/api/territoires/PREF-KOZ`);
    const kozJson = (await kozRes.json()) as { indicators: Array<{ key: string; value_numeric: number | null }> };
    const bepc = kozJson.indicators.find((i) => i.key === 'taux_reussite_bepc');
    assert.ok(bepc && bepc.value_numeric !== null, 'Indicateur BEPC réel manquant sur PREF-KOZ');

    // 4. Sync endpoint rejects anonymous callers
    const unauthSync = await fetch(`${baseUrl}/api/admin/sync-portals`, { method: 'POST' });
    assert.equal(unauthSync.status, 401);
  });

  it('construit la série chronologique de population (année actuelle vs années précédentes si disponibles)', () => {
    const sampleTerritory: Territory = {
      code: 'PREF-KOZ',
      name: 'Kozah',
      type: 'prefecture',
      region_code: 'REG-KAR',
      region_name: 'Kara',
      chef_lieu: 'Kara',
      lat: 9.55,
      lng: 1.18,
      population_total: 283738,
      population_male: 140000,
      population_female: 143738,
      area_km2: null,
      electricity_access_pct: null,
      electricity_scope: 'Régional',
      geojson_shape_name: 'Kozah',
      data_year: '2022',
      data_limits: ''
    };

    // Cas 1 : aucune année précédente disponible -> seule l'année actuelle
    const singleSeries = buildPopulationSeries(sampleTerritory, []);
    assert.equal(singleSeries.length, 1);
    assert.equal(singleSeries[0].year, '2022');
    assert.equal(singleSeries[0].population, 283738);
    assert.equal(singleSeries[0].isCurrent, true);

    // Cas 2 : série historique disponible + indicateur démo ignoré
    const indicators: Indicator[] = [
      {
        id: 1,
        territory_code: 'PREF-KOZ',
        category: 'population',
        key: 'population_totale',
        label: 'Population RGPH-4',
        value_numeric: 225259,
        value_text: '225 259 hab.',
        unit: 'habitants',
        year: '2010',
        source_id: 'src-inseed-rgph5',
        is_demo: 0,
        limits: '',
        source_name: 'INSEED RGPH-4',
        source_producer: 'INSEED',
        source_url: 'https://inseed.tg/'
      },
      {
        id: 2,
        territory_code: 'PREF-KOZ',
        category: 'population',
        key: 'population_totale',
        label: 'Population fictive',
        value_numeric: 999999,
        value_text: '999 999',
        unit: 'habitants',
        year: '2000',
        source_id: 'src-demo',
        is_demo: 1,
        limits: '',
        source_name: 'Demo',
        source_producer: 'Demo',
        source_url: 'https://inseed.tg/'
      }
    ];

    const multiSeries = buildPopulationSeries(sampleTerritory, indicators);
    assert.equal(multiSeries.length, 2);
    assert.equal(multiSeries[0].year, '2010');
    assert.equal(multiSeries[0].population, 225259);
    assert.equal(multiSeries[1].year, '2022');
    assert.equal(multiSeries[1].population, 283738);
    assert.ok((multiSeries[1].deltaPct ?? 0) > 25);
  });

  it('exécute les ordres vocaux cartographiques (Maritime, zoom, couleurs distinctes par zone et explication vocale)', async () => {
    // 1. Distinct colors per Maritime prefecture
    const marCodes = ['PREF-ZIO', 'PREF-LAC', 'PREF-VO', 'PREF-YOT', 'PREF-AVE', 'PREF-BMO'];
    const distinctHex = new Set(marCodes.map((c) => getZoneColorMeta(c).hex));
    assert.equal(distinctHex.size, 6);

    // 2. "Montre-moi la région Maritime" -> map '/', adm2, zones theme, REG-MAR filter, zoom >= 9, spoken zone colors
    const marRes = await fetch(`${baseUrl}/api/voice/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'Montre-moi la région Maritime', lang: 'fr' })
    });
    assert.equal(marRes.status, 200);
    const marData = (await marRes.json()) as {
      actionType: string;
      targetRoute: string;
      mapAction?: {
        boundaryLevel?: string;
        choroplethTheme?: string;
        regionFilter?: string;
        selectTerritoryCode?: string;
        focusCoords?: { zoom?: number };
      };
      spokenReply: string;
    };
    assert.equal(marData.actionType, 'map_control');
    assert.equal(marData.targetRoute, '/');
    assert.equal(marData.mapAction?.boundaryLevel, 'adm2');
    assert.equal(marData.mapAction?.choroplethTheme, 'zones');
    assert.equal(marData.mapAction?.regionFilter, 'REG-MAR');
    assert.equal(marData.mapAction?.selectTerritoryCode, 'REG-MAR');
    assert.ok((marData.mapAction?.focusCoords?.zoom ?? 0) >= 9);
    assert.ok(marData.spokenReply.includes('Zio'));
    assert.ok(marData.spokenReply.includes('Lacs'));
    assert.ok(marData.spokenReply.includes('vert émeraude'));
    assert.ok(marData.spokenReply.includes('bleu azur'));

    // 3. Even when asking to explain ("et explique les zones"), explicit map order keeps routing to map '/'
    const marExplainRes = await fetch(`${baseUrl}/api/voice/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: 'Amène-moi sur la région Maritime et explique les zones en couleur',
        lang: 'fr'
      })
    });
    assert.equal(marExplainRes.status, 200);
    const marExplainData = (await marExplainRes.json()) as {
      actionType: string;
      targetRoute: string;
      mapAction?: { choroplethTheme?: string; regionFilter?: string };
    };
    assert.equal(marExplainData.actionType, 'map_control');
    assert.equal(marExplainData.targetRoute, '/');
    assert.equal(marExplainData.mapAction?.choroplethTheme, 'zones');
    assert.equal(marExplainData.mapAction?.regionFilter, 'REG-MAR');
  });
});
