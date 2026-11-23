import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Send,
  ExternalLink,
  Info,
  AlertCircle,
  RotateCcw,
  Sparkles,
  Compass,
  ShieldAlert,
  GraduationCap,
  Sprout,
  Zap,
  MapPin
} from 'lucide-react';
import { motion } from 'motion/react';
import { apiFetch } from '../api';
import { useI18n } from '../i18n';
import { useAuth } from '../authContext';
import { AudioControls } from '../components/AudioControls';
import type { Territory } from '../types';

interface AssistantReply {
  mode: 'rag_ai' | 'structured_search';
  aiConnected: boolean;
  notice?: string;
  answer: string;
  territories: Array<{
    code: string;
    name: string;
    type: string;
    region_name: string;
    population_total: number;
    data_year: string;
  }>;
  places?: Array<{
    name: string;
    category: string;
    subcategory: string;
    territory_code: string;
  }>;
  sources: Array<{ id: string; name: string; producer: string; url: string; reference_year: string }>;
}

interface ConversationMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  mode?: 'rag_ai' | 'structured_search';
  aiConnected?: boolean;
  notice?: string;
  territories?: AssistantReply['territories'];
  places?: AssistantReply['places'];
  sources?: AssistantReply['sources'];
}

const TOPICS = [
  {
    id: 'general',
    label: 'Tout sujet & Orientation',
    icon: Compass,
    prompt: 'Je découvre la plateforme : comment explorer une préfecture et comprendre ses forces et faiblesses ?'
  },
  {
    id: 'risques',
    label: 'Inquiétudes & Risques',
    icon: ShieldAlert,
    prompt: 'J’ai des inquiétudes sur les risques d’inondation et la fiabilité des indices FSI/FRI dans ma région. Que disent les données ?'
  },
  {
    id: 'energie',
    label: 'Énergie & Projets',
    icon: Zap,
    prompt: 'Où l’accès à l’électricité est-il encore faible au Togo et comment comparer deux régions pour un projet ?'
  },
  {
    id: 'education',
    label: 'Éducation & Jeunes',
    icon: GraduationCap,
    prompt: 'Quels grands pôles universitaires et infrastructures éducatives sont répertoriés entre Grand Lomé et Kara ?'
  },
  {
    id: 'agriculture',
    label: 'Agriculture & Marchés',
    icon: Sprout,
    prompt: 'Quels marchés agricoles majeurs sont documentés dans les régions des Plateaux, Centrale et Savanes ?'
  }
] as const;

export function AssistantPage() {
  const { lang } = useI18n();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const initialTerritory = searchParams.get('territory') || '';
  const initialQuery = searchParams.get('q') || '';

  const [input, setInput] = useState('');
  const [territoryCode, setTerritoryCode] = useState(initialTerritory);
  const [activeTopic, setActiveTopic] = useState<string>('general');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const lastAutoQueryRef = useRef<string>('');

  const territoriesQuery = useQuery({
    queryKey: ['assistant-territories'],
    queryFn: () => apiFetch<{ territories: Territory[] }>('/api/territoires/search?limit=60')
  });

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (textToSend: string, topicOverride?: string, territoryOverride?: string) => {
    const trimmed = textToSend.trim();
    if (trimmed.length < 2 || loading) return;

    const userMsg: ConversationMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed
    };

    const historyPayload = messages.slice(-12).map((m) => ({
      role: m.role,
      text: m.text
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const scopeCode = territoryOverride !== undefined ? territoryOverride : territoryCode;
      const res = await apiFetch<AssistantReply>('/api/assistant/ask', {
        method: 'POST',
        body: JSON.stringify({
          question: trimmed,
          territoryCode: scopeCode || undefined,
          lang,
          topic: topicOverride || activeTopic,
          history: historyPayload
        })
      });

      const aiMsg: ConversationMessage = {
        id: `m-${Date.now()}`,
        role: 'model',
        text: res.answer,
        mode: res.mode,
        aiConnected: res.aiConnected,
        notice: res.notice,
        territories: res.territories,
        places: res.places,
        sources: res.sources
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la requête.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const nextQ = initialQuery.trim();
    const nextT = initialTerritory.trim();
    if (nextT) setTerritoryCode(nextT);
    const sig = `${nextQ}::${nextT}`;
    if (nextQ.length >= 2 && lastAutoQueryRef.current !== sig) {
      lastAutoQueryRef.current = sig;
      void sendMessage(nextQ, undefined, nextT);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery, initialTerritory]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  const handleReset = () => {
    setMessages([]);
    setError(null);
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 flex-1 flex flex-col gap-5">
      {/* Header Banner with Custom Logo */}
      <div className="earth-card earth-enter rounded-2xl border p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-4 min-w-0">
          <img
            src="/src/assets/images/agnigban_ia_logo_1795388531793.jpg"
            alt="AGNIGBAN IA"
            referrerPolicy="no-referrer"
            className="h-14 w-14 rounded-xl object-cover ring-2 ring-amber-400/50 shadow-md shrink-0"
          />
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-emerald-950 dark:text-white flex items-center gap-2">
              <span>Dialogue & Accompagnement AGNIGBAN IA</span>
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-emerald-900/75 dark:text-emerald-200/80 max-w-2xl">
              {user
                ? `Bienvenue ${user.full_name.split(' ')[0]} (${user.profession}). `
                : ''}
              Posez vos questions, partagez vos inquiétudes sur un territoire du Togo et laissez-vous guider à partir de nos données vérifiées et sourcées.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            id="assistant-scope"
            aria-label="Cibler un territoire"
            value={territoryCode}
            onChange={(e) => setTerritoryCode(e.target.value)}
            className="rounded-lg border border-emerald-900/20 bg-white px-3 py-2 text-xs font-medium text-emerald-950 dark:border-emerald-500/30 dark:bg-[#071a13] dark:text-emerald-100"
          >
            <option value="">Tout le Togo</option>
            {(territoriesQuery.data?.territories || []).map((t) => (
              <option key={t.code} value={t.code}>
                {t.name} ({t.type === 'region' ? 'Région' : t.region_name})
              </option>
            ))}
          </select>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/15 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-emerald-100 dark:hover:bg-emerald-900/50 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Nouvelle discussion</span>
            </button>
          )}
        </div>
      </div>

      {/* Topic Selector Pills (Interactive Dialogue Starters) */}
      <div className="earth-enter-delay-1 flex flex-wrap gap-2">
        {TOPICS.map((topic) => {
          const Icon = topic.icon;
          const active = activeTopic === topic.id;
          return (
            <button
              key={topic.id}
              type="button"
              onClick={() => {
                setActiveTopic(topic.id);
                if (messages.length === 0) {
                  sendMessage(topic.prompt, topic.id);
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                active
                  ? 'border-emerald-600 bg-emerald-700 text-white shadow-sm dark:border-amber-400/60 dark:bg-emerald-600'
                  : 'border-emerald-900/15 bg-white/85 text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/20 dark:bg-[#092319]/80 dark:text-emerald-100 dark:hover:bg-emerald-900/50 backdrop-blur-md'
              }`}
            >
              <Icon className="h-3.5 w-3.5 text-amber-400" />
              <span>{topic.label}</span>
            </button>
          );
        })}
      </div>

      {/* Multi-turn Conversation Thread */}
      <div className="earth-card earth-enter-delay-2 flex-1 rounded-2xl border flex flex-col min-h-[420px] max-h-[64vh] overflow-hidden shadow-sm">
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {messages.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center py-8 px-4 space-y-5">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-amber-300">
                <Sparkles className="h-6 w-6" />
              </div>
              <div className="max-w-lg space-y-2">
                <h2 className="font-display text-lg font-bold text-emerald-950 dark:text-white">
                  De quoi souhaitez-vous discuter aujourd’hui ?
                </h2>
                <p className="text-xs sm:text-sm text-emerald-900/70 dark:text-emerald-200/75 leading-relaxed">
                  Je peux répondre à vos questions statistiques, écouter vos inquiétudes sur un territoire (inondations, énergie, accès aux soins), vous orienter vers les bonnes préfectures ou vous guider pas à pas sur AGNIGBAN IA.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-2xl">
                {TOPICS.slice(0, 4).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveTopic(t.id);
                      sendMessage(t.prompt, t.id);
                    }}
                    className="rounded-xl border border-emerald-900/15 bg-emerald-50/70 p-3 text-left text-xs text-emerald-950 hover:border-emerald-600 hover:bg-emerald-50 transition-colors dark:border-emerald-500/20 dark:bg-[#071a13]/80 dark:text-emerald-100 dark:hover:border-amber-400/50"
                  >
                    <div className="font-semibold text-emerald-800 dark:text-amber-300 mb-1">{t.label}</div>
                    <div className="line-clamp-2 opacity-85">{t.prompt}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3.5 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-emerald-700 text-white dark:bg-emerald-600 shadow-sm'
                    : 'border border-emerald-900/15 bg-emerald-50/60 text-emerald-950 dark:border-emerald-500/25 dark:bg-[#071a13]/90 dark:text-emerald-50 space-y-3'
                }`}
              >
                {msg.role === 'model' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-900/10 pb-2 dark:border-emerald-500/20">
                    <span className="text-[11px] font-semibold text-emerald-800 dark:text-amber-300">
                      AGNIGBAN IA · {msg.aiConnected ? 'Dialogue RAG Gemini + SQLite' : 'Accompagnement structuré sourcé'}
                    </span>
                    <AudioControls text={msg.text} />
                  </div>
                )}

                {msg.notice && (
                  <div className="rounded-lg border border-amber-300/60 bg-amber-50 p-2.5 text-xs text-amber-950 flex items-start gap-2 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200">
                    <Info className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{msg.notice}</span>
                  </div>
                )}

                <div className="whitespace-pre-wrap">{msg.text}</div>

                {msg.territories && msg.territories.length > 0 && (
                  <div className="pt-2 border-t border-emerald-900/10 dark:border-emerald-500/20 space-y-1.5">
                    <div className="text-[11px] font-semibold text-emerald-800/80 dark:text-emerald-300">
                      Territoires évoqués :
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {msg.territories.map((t) => (
                        <Link
                          key={t.code}
                          to={`/territoire/${t.code}`}
                          className="rounded-lg border border-emerald-900/15 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-900 hover:border-emerald-600 dark:border-emerald-500/25 dark:bg-[#0d281e] dark:text-emerald-100 dark:hover:border-amber-400"
                        >
                          {t.name} · {t.population_total.toLocaleString('fr-FR')} hab.
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                {msg.places && msg.places.length > 0 && (
                  <div className="pt-1.5 flex flex-wrap gap-1.5 text-[11px] text-emerald-800/80 dark:text-emerald-200/80">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <MapPin className="h-3 w-3 text-amber-500" />
                      Points d’appui :
                    </span>
                    {msg.places.slice(0, 4).map((p, idx) => (
                      <span key={idx}>
                        {p.name} ({p.subcategory}){idx < Math.min(msg.places!.length, 4) - 1 ? ' · ' : ''}
                      </span>
                    ))}
                  </div>
                )}

                {msg.sources && msg.sources.length > 0 && (
                  <div className="pt-2 border-t border-emerald-900/10 dark:border-emerald-500/20 space-y-1">
                    <div className="text-[11px] font-semibold text-emerald-800/80 dark:text-emerald-300">
                      Sources vérifiées :
                    </div>
                    <ul className="space-y-0.5 text-[11px] text-emerald-900/75 dark:text-emerald-200/75">
                      {msg.sources.map((s) => (
                        <li key={s.id} className="flex flex-wrap items-center gap-1.5">
                          <span>• {s.name} ({s.producer}, {s.reference_year})</span>
                          <a
                            href={s.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 text-emerald-700 hover:underline dark:text-amber-300"
                          >
                            <span>Lien</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </motion.div>
          ))}

          {loading && (
            <div className="flex items-start">
              <div className="rounded-2xl border border-emerald-900/15 bg-emerald-50/70 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-500/25 dark:bg-[#071a13]/90 dark:text-emerald-200">
                AGNIGBAN IA analyse votre message et les données territoriales…
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-300/60 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2 dark:border-red-500/40 dark:bg-red-950/50 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div ref={threadEndRef} />
        </div>

        {/* Bottom Sticky Composer */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-emerald-900/15 bg-white/95 p-3 sm:p-4 dark:border-emerald-500/20 dark:bg-[#092118]/95 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end"
        >
          <div className="flex-1">
            <label htmlFor="assistant-chat-input" className="sr-only">
              Votre message ou inquiétude
            </label>
            <textarea
              id="assistant-chat-input"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage(input);
                }
              }}
              placeholder="Écrivez votre question, inquiétude ou demande d’orientation (Entrée pour envoyer)…"
              className="w-full resize-none rounded-xl border border-emerald-900/15 bg-emerald-50/50 px-3.5 py-2.5 text-sm text-emerald-950 placeholder:text-emerald-800/45 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-emerald-50 dark:placeholder:text-emerald-200/40 dark:focus:border-amber-400"
            />
          </div>

          <button
            type="submit"
            disabled={loading || input.trim().length < 2}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-600 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap shrink-0"
          >
            <Send className="h-4 w-4" />
            <span>{loading ? 'Envoi…' : 'Discuter'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
