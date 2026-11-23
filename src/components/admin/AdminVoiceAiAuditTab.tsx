import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Mic, Bot, FileText, Trash2, Play, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../api';
import { useAuth } from '../../authContext';
import { usePlatformConfig } from '../../platformConfigContext';
import type { AuditLogEntry } from '../../types';

interface VoiceAdminResponse {
  settings: {
    enabled: number;
    wake_phrase: string;
    greeting_text: string;
    default_speed: number;
    auto_read_replies: number;
    default_lang: 'fr' | 'en';
    privacy_no_audio_storage: number;
  };
  intents: Array<{
    id: number;
    intent_key: string;
    label: string;
    keywords_csv: string;
    action_type: string;
    target_route: string | null;
    response_template: string;
    requires_confirmation: number;
    enabled: number;
  }>;
  logs: Array<{
    id: number;
    transcript_preview: string;
    detected_intent: string;
    lang: string;
    success: number;
    error_message: string | null;
    latency_ms: number;
    created_at: string;
  }>;
}

export function AdminVoiceTab() {
  const { token } = useAuth();
  const { refreshPlatformConfig } = usePlatformConfig();
  const qc = useQueryClient();

  const voiceQuery = useQuery({
    queryKey: ['admin-voice'],
    queryFn: () => apiFetch<VoiceAdminResponse>('/api/admin/voice/settings', {}, token)
  });

  const [enabled, setEnabled] = useState(true);
  const [wakePhrase, setWakePhrase] = useState('AGNIGBAN IA');
  const [greeting, setGreeting] = useState('AGNIGBAN IA est à votre écoute. Que souhaitez-vous faire ?');
  const [speed, setSpeed] = useState(1.0);
  const [autoRead, setAutoRead] = useState(true);
  const [defaultLang, setDefaultLang] = useState<'fr' | 'en'>('fr');
  const [noAudioStorage, setNoAudioStorage] = useState(true);

  const [intentKey, setIntentKey] = useState('');
  const [intentLabel, setIntentLabel] = useState('');
  const [keywords, setKeywords] = useState('');
  const [targetRoute, setTargetRoute] = useState('/sources');
  const [responseTpl, setResponseTpl] = useState('');
  const [reqConfirm, setReqConfirm] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const s = voiceQuery.data?.settings;
    if (!s) return;
    setEnabled(Boolean(s.enabled));
    setWakePhrase(s.wake_phrase);
    setGreeting(s.greeting_text);
    setSpeed(s.default_speed);
    setAutoRead(Boolean(s.auto_read_replies));
    setDefaultLang(s.default_lang === 'en' ? 'en' : 'fr');
    setNoAudioStorage(Boolean(s.privacy_no_audio_storage));
  }, [voiceQuery.data]);

  const saveVoiceSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    await apiFetch(
      '/api/admin/voice/settings',
      {
        method: 'PUT',
        body: JSON.stringify({
          enabled,
          wake_phrase: wakePhrase,
          greeting_text: greeting,
          default_speed: Number(speed),
          auto_read_replies: autoRead,
          default_lang: defaultLang,
          privacy_no_audio_storage: noAudioStorage
        })
      },
      token
    );
    setMsg('Configuration vocale enregistrée et appliquée en direct.');
    qc.invalidateQueries({ queryKey: ['admin-voice'] });
    refreshPlatformConfig();
  };

  const addIntent = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    await apiFetch(
      '/api/admin/voice/intents',
      {
        method: 'POST',
        body: JSON.stringify({
          intent_key: intentKey.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_'),
          label: intentLabel,
          keywords_csv: keywords,
          action_type: 'navigate',
          target_route: targetRoute,
          response_template: responseTpl,
          requires_confirmation: reqConfirm,
          enabled: true
        })
      },
      token
    );
    setIntentKey('');
    setIntentLabel('');
    setKeywords('');
    setResponseTpl('');
    setMsg('Intention vocale personnalisée enregistrée.');
    qc.invalidateQueries({ queryKey: ['admin-voice'] });
  };

  const deleteIntent = async (id: number) => {
    await apiFetch(`/api/admin/voice/intents/${id}`, { method: 'DELETE' }, token);
    qc.invalidateQueries({ queryKey: ['admin-voice'] });
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <form onSubmit={saveVoiceSettings} className="earth-card rounded-xl border p-5 space-y-3 text-xs">
          <h3 className="font-display text-base font-bold text-emerald-950 dark:text-white flex items-center gap-2">
            <Mic className="h-4 w-4 text-emerald-600 dark:text-amber-400" />
            <span>Paramètres AGNIGBAN IA VOICE</span>
          </h3>

          <label className="flex items-center gap-2 font-semibold">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            <span>Activer l’assistant vocal sur la plateforme publique</span>
          </label>

          <label className="block space-y-1">
            <span className="font-semibold">Phrase d’activation autorisée</span>
            <input
              value={wakePhrase}
              onChange={(e) => setWakePhrase(e.target.value)}
              className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-semibold">Message d’accueil vocal</span>
            <input
              value={greeting}
              onChange={(e) => setGreeting(e.target.value)}
              className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-semibold block">Vitesse par défaut ({speed}x)</span>
              <input
                type="range"
                min="0.7"
                max="1.4"
                step="0.05"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="w-full accent-emerald-600"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold block">Langue vocale par défaut</span>
              <select
                value={defaultLang}
                onChange={(e) => setDefaultLang(e.target.value as 'fr' | 'en')}
                className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
              >
                <option value="fr">Français (fr-FR)</option>
                <option value="en">Anglais (en-US)</option>
              </select>
            </label>
          </div>

          <label className="flex items-center gap-2">
            <input type="checkbox" checked={autoRead} onChange={(e) => setAutoRead(e.target.checked)} />
            <span>Lecture automatique des réponses vocales</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={noAudioStorage} onChange={(e) => setNoAudioStorage(e.target.checked)} />
            <span>Politique stricte : aucun enregistrement audio brut stocké côté serveur</span>
          </label>

          {msg && <p className="text-emerald-700 dark:text-amber-300 font-medium">{msg}</p>}

          <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-600">
            Enregistrer la configuration vocale
          </button>
        </form>

        {/* Custom Intents */}
        <div className="earth-card rounded-xl border p-5 space-y-4 text-xs">
          <h4 className="font-display text-sm font-bold text-emerald-950 dark:text-white">
            Intentions vocales dynamiques ({voiceQuery.data?.intents.length ?? 0})
          </h4>
          <form onSubmit={addIntent} className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                value={intentKey}
                onChange={(e) => setIntentKey(e.target.value)}
                placeholder="Clé (ex. open_rapports)"
                className="rounded-lg border border-emerald-900/15 bg-white/80 px-2.5 py-1.5 dark:border-emerald-500/25 dark:bg-[#051610]"
              />
              <input
                required
                value={intentLabel}
                onChange={(e) => setIntentLabel(e.target.value)}
                placeholder="Libellé"
                className="rounded-lg border border-emerald-900/15 bg-white/80 px-2.5 py-1.5 dark:border-emerald-500/25 dark:bg-[#051610]"
              />
            </div>
            <input
              required
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="Mots-clés séparés par virgule (ex. rapport,methode,documentation)"
              className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-2.5 py-1.5 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={targetRoute}
                onChange={(e) => setTargetRoute(e.target.value)}
                placeholder="Route cible (ex. /sources)"
                className="rounded-lg border border-emerald-900/15 bg-white/80 px-2.5 py-1.5 dark:border-emerald-500/25 dark:bg-[#051610]"
              />
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={reqConfirm} onChange={(e) => setReqConfirm(e.target.checked)} />
                <span>Demander confirmation</span>
              </label>
            </div>
            <input
              required
              value={responseTpl}
              onChange={(e) => setResponseTpl(e.target.value)}
              placeholder="Réponse vocale prononcée"
              className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-2.5 py-1.5 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
            <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-600">
              Ajouter l’intention
            </button>
          </form>

          <div className="space-y-1.5 max-h-56 overflow-y-auto pt-2">
            {(voiceQuery.data?.intents ?? []).map((it) => (
              <div
                key={it.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-emerald-900/10 bg-white/70 px-3 py-2 dark:border-emerald-500/20 dark:bg-[#061811]"
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate">{it.label} ({it.intent_key})</div>
                  <div className="text-[10px] text-emerald-800/75 dark:text-emerald-200/75 truncate">
                    Mots-clés : {it.keywords_csv} · Route : {it.target_route || '—'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteIntent(it.id)}
                  className="rounded p-1 text-red-700 hover:bg-red-50 dark:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Voice Telemetry Logs */}
      <div className="earth-card rounded-xl border p-5">
        <h4 className="font-display text-sm font-bold text-emerald-950 dark:text-white mb-3">
          Journaux récents de commandes vocales
        </h4>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-emerald-900/15 dark:border-emerald-500/20">
              <tr>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Intention</th>
                <th className="py-2 pr-3">Extrait</th>
                <th className="py-2">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-900/10 dark:divide-emerald-500/15">
              {(voiceQuery.data?.logs ?? []).map((l) => (
                <tr key={l.id}>
                  <td className="py-2 pr-3 font-mono text-[11px]">{l.created_at}</td>
                  <td className="py-2 pr-3 font-semibold">{l.detected_intent}</td>
                  <td className="py-2 pr-3">{l.transcript_preview}</td>
                  <td className="py-2">
                    <span className={l.success ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-300'}>
                      {l.success ? 'OK' : l.error_message || 'Erreur'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function AdminAiTab() {
  const { token } = useAuth();
  const { refreshPlatformConfig } = usePlatformConfig();
  const qc = useQueryClient();

  const aiQuery = useQuery({
    queryKey: ['admin-ai'],
    queryFn: () =>
      apiFetch<{
        settings: {
          enabled: number;
          model: string;
          max_history_turns: number;
          rate_limit_per_min: number;
          rag_enabled: number;
          system_tone: string;
          custom_notice: string;
        };
        allowedModels: string[];
        geminiKeyConfigured: boolean;
        logs: Array<{
          id: number;
          question_preview: string;
          mode: string;
          model: string;
          success: number;
          error_message: string | null;
          latency_ms: number;
          created_at: string;
        }>;
      }>('/api/admin/ai/settings', {}, token)
  });

  const [enabled, setEnabled] = useState(true);
  const [model, setModel] = useState('gemini-4-hydrogen');
  const [maxTurns, setMaxTurns] = useState(12);
  const [rateLimit, setRateLimit] = useState(20);
  const [ragEnabled, setRagEnabled] = useState(true);
  const [tone, setTone] = useState('bienveillant_rigoureux');
  const [customNotice, setCustomNotice] = useState('');
  const [testPrompt, setTestPrompt] = useState('Quelle est la population de la région Kara ?');
  const [testResult, setTestResult] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    const s = aiQuery.data?.settings;
    if (!s) return;
    setEnabled(Boolean(s.enabled));
    setModel(s.model);
    setMaxTurns(s.max_history_turns);
    setRateLimit(s.rate_limit_per_min);
    setRagEnabled(Boolean(s.rag_enabled));
    setTone(s.system_tone);
    setCustomNotice(s.custom_notice);
  }, [aiQuery.data]);

  const saveAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    await apiFetch(
      '/api/admin/ai/settings',
      {
        method: 'PUT',
        body: JSON.stringify({
          enabled,
          model,
          max_history_turns: Number(maxTurns),
          rate_limit_per_min: Number(rateLimit),
          rag_enabled: ragEnabled,
          system_tone: tone,
          custom_notice: customNotice
        })
      },
      token
    );
    setSavedMsg('Paramètres IA & RAG enregistrés.');
    qc.invalidateQueries({ queryKey: ['admin-ai'] });
    refreshPlatformConfig();
  };

  const runTest = async () => {
    setTestResult('Test en cours…');
    try {
      const res = await apiFetch<{ mode: string; answer: string }>(
        '/api/admin/ai/test',
        { method: 'POST', body: JSON.stringify({ question: testPrompt }) },
        token
      );
      setTestResult(`[${res.mode}] ${res.answer}`);
      qc.invalidateQueries({ queryKey: ['admin-ai'] });
    } catch (err) {
      setTestResult(err instanceof Error ? err.message : 'Erreur de test.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <form onSubmit={saveAi} className="earth-card rounded-xl border p-5 space-y-3 text-xs">
          <h3 className="font-display text-base font-bold text-emerald-950 dark:text-white flex items-center gap-2">
            <Bot className="h-4 w-4 text-emerald-600 dark:text-amber-400" />
            <span>Configuration Assistant IA & RAG</span>
          </h3>

          <div className="rounded-lg border border-emerald-500/30 bg-emerald-50/70 p-2.5 flex items-center gap-2 dark:bg-emerald-900/35">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              Clé serveur Gemini :{' '}
              <strong>
                {aiQuery.data?.geminiKeyConfigured
                  ? 'Configurée côté serveur (protégée dans les variables d’environnement)'
                  : 'Absente (mode repli structuré actif — configurez GEMINI_API_KEY côté serveur)'}
              </strong>
            </span>
          </div>

          <label className="flex items-center gap-2 font-semibold">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            <span>Activer le moteur conversationnel IA</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={ragEnabled} onChange={(e) => setRagEnabled(e.target.checked)} />
            <span>Activer le RAG territorial (ancrage strict sur SQLite & sources officielles)</span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="font-semibold block">Modèle Gemini</span>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-2.5 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
              >
                {(aiQuery.data?.allowedModels ?? ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold block">Tours d’historique max</span>
              <input
                type="number"
                min={2}
                max={20}
                value={maxTurns}
                onChange={(e) => setMaxTurns(Number(e.target.value))}
                className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-2.5 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold block">Quota req./min</span>
              <input
                type="number"
                min={5}
                max={120}
                value={rateLimit}
                onChange={(e) => setRateLimit(Number(e.target.value))}
                className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-2.5 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-semibold">Ton & posture de réponse</span>
            <input
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-semibold">Message d’avertissement personnalisé (facultatif)</span>
            <input
              value={customNotice}
              onChange={(e) => setCustomNotice(e.target.value)}
              className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
          </label>

          {savedMsg && <p className="text-emerald-700 dark:text-amber-300 font-medium">{savedMsg}</p>}
          <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-600">
            Enregistrer la configuration IA
          </button>
        </form>

        {/* AI Test Sandbox */}
        <div className="earth-card rounded-xl border p-5 space-y-3 text-xs">
          <h4 className="font-display text-sm font-bold text-emerald-950 dark:text-white">
            Banc de test RAG & diagnostic IA
          </h4>
          <textarea
            rows={3}
            value={testPrompt}
            onChange={(e) => setTestPrompt(e.target.value)}
            className="w-full rounded-lg border border-emerald-900/15 bg-white/80 p-3 dark:border-emerald-500/25 dark:bg-[#051610]"
          />
          <button
            type="button"
            onClick={runTest}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 font-semibold text-white hover:bg-emerald-600"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Tester le prompt côté serveur</span>
          </button>
          {testResult && (
            <div className="rounded-lg border border-emerald-900/15 bg-white/80 p-3 whitespace-pre-line dark:border-emerald-500/20 dark:bg-[#051610]">
              {testResult}
            </div>
          )}
        </div>
      </div>

      {/* AI Logs */}
      <div className="earth-card rounded-xl border p-5">
        <h4 className="font-display text-sm font-bold text-emerald-950 dark:text-white mb-3">
          Journaux d’appels Assistant IA
        </h4>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-emerald-900/15 dark:border-emerald-500/20">
              <tr>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Mode</th>
                <th className="py-2 pr-3">Modèle</th>
                <th className="py-2 pr-3">Question</th>
                <th className="py-2">Latence / État</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-900/10 dark:divide-emerald-500/15">
              {(aiQuery.data?.logs ?? []).map((l) => (
                <tr key={l.id}>
                  <td className="py-2 pr-3 font-mono text-[11px]">{l.created_at}</td>
                  <td className="py-2 pr-3 font-semibold">{l.mode}</td>
                  <td className="py-2 pr-3">{l.model}</td>
                  <td className="py-2 pr-3">{l.question_preview}</td>
                  <td className="py-2">{l.success ? `${l.latency_ms} ms` : l.error_message || 'Erreur'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function AdminAuditLogsTab() {
  const { token } = useAuth();
  const [actionFilter, setActionFilter] = useState('');
  const [resultFilter, setResultFilter] = useState('');
  const [q, setQ] = useState('');

  const auditQuery = useQuery({
    queryKey: ['admin-audit-logs', actionFilter, resultFilter, q],
    queryFn: () => {
      const params = new URLSearchParams();
      if (actionFilter.trim()) params.set('action', actionFilter.trim());
      if (resultFilter) params.set('result', resultFilter);
      if (q.trim()) params.set('q', q.trim());
      return apiFetch<{ logs: AuditLogEntry[] }>(`/api/admin/audit-logs?${params.toString()}`, {}, token);
    }
  });

  const logs = auditQuery.data?.logs ?? [];

  return (
    <div className="earth-card rounded-xl border p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-base font-bold text-emerald-950 dark:text-white flex items-center gap-2">
          <FileText className="h-4 w-4 text-emerald-600 dark:text-amber-400" />
          <span>Journal d’Audit Sécurité & Administration ({logs.length})</span>
        </h3>
        <div className="flex flex-wrap gap-2 text-xs">
          <input
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            placeholder="Filtrer action…"
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-2.5 py-1.5 dark:border-emerald-500/25 dark:bg-[#051610]"
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Acteur ou détails…"
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-2.5 py-1.5 dark:border-emerald-500/25 dark:bg-[#051610]"
          />
          <select
            value={resultFilter}
            onChange={(e) => setResultFilter(e.target.value)}
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-2.5 py-1.5 dark:border-emerald-500/25 dark:bg-[#051610]"
          >
            <option value="">Tous résultats</option>
            <option value="success">success</option>
            <option value="denied">denied</option>
            <option value="error">error</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-emerald-900/15 dark:border-emerald-500/20">
            <tr>
              <th className="py-2 pr-3">Horodatage</th>
              <th className="py-2 pr-3">Acteur & Rôle</th>
              <th className="py-2 pr-3">Action</th>
              <th className="py-2 pr-3">Cible</th>
              <th className="py-2 pr-3">Résultat</th>
              <th className="py-2">Détails</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-900/10 dark:divide-emerald-500/15">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="py-2 pr-3 font-mono text-[11px] whitespace-nowrap">{l.created_at}</td>
                <td className="py-2 pr-3">
                  <div className="font-medium">{l.actor_email}</div>
                  <div className="text-[10px] text-emerald-800/70 dark:text-amber-300/80">{l.actor_role}</div>
                </td>
                <td className="py-2 pr-3 font-semibold">{l.action}</td>
                <td className="py-2 pr-3">
                  {l.target_type} {l.target_id ? `#${l.target_id}` : ''}
                </td>
                <td className="py-2 pr-3">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      l.result === 'success'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                        : 'bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-200'
                    }`}
                  >
                    {l.result}
                  </span>
                </td>
                <td className="py-2">{l.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
