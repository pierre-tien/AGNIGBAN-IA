import React, { useState } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Pause,
  Play,
  Square,
  RotateCcw,
  Send,
  X,
  ShieldCheck,
  Sparkles,
  Trash2,
  ThumbsUp,
  ThumbsDown,
  SlidersHorizontal,
  Radio,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useVoice } from '../voiceContext';
import { useI18n } from '../i18n';
import { usePlatformConfig } from '../platformConfigContext';

const VOICE_SUGGESTIONS = [
  'Montre-moi la région Maritime',
  'Parle-moi de Kozah',
  'Où se trouve le Barrage de Nangbéto ?',
  'Montre les centres de santé de la région Plateaux',
  'Compare Maritime et Plateaux'
];

export function VoiceAssistant() {
  const { lang } = useI18n();
  const { config } = usePlatformConfig();
  const {
    voiceEnabled,
    speechSupported,
    panelOpen,
    setPanelOpen,
    voiceState,
    wakeModeActive,
    micActive,
    micPermissionState,
    micPermissionError,
    interimTranscript,
    lastTranscript,
    lastResult,
    history,
    audioLevels,
    volumeLevel,
    isUserSpeaking,
    speechSpeed,
    setSpeechSpeed,
    autoRead,
    setAutoRead,
    voices,
    selectedVoiceURI,
    setSelectedVoiceURI,
    isSpeaking,
    isPaused,
    authorizeMicrophoneAndWake,
    startManualListening,
    finishManualRecording,
    toggleWakeListening,
    stopAllVoice,
    submitTextVoiceCommand,
    confirmPendingAction,
    pauseSpeech,
    resumeSpeech,
    stopSpeech,
    repeatLastReply,
    clearHistory,
    sendFeedback
  } = useVoice();

  const [manualInput, setManualInput] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [feedbackSent, setFeedbackSent] = useState<string | null>(null);

  if (!voiceEnabled) return null;

  const stateLabel = (() => {
    switch (voiceState) {
      case 'wake_standby':
        return `En écoute du mot-clé « ${config.voice.wake_phrase} »…`;
      case 'listening':
        return 'Je vous écoute… Parlez maintenant';
      case 'analyzing':
        return 'Transcription, analyse & redirection…';
      case 'executing':
        return 'Redirection & explication vocale…';
      case 'speaking':
        return 'Explication vocale en cours…';
      case 'confirming':
        return 'Confirmation utilisateur requise';
      case 'error':
        return 'Attention requise';
      default:
        return 'Prêt à vous guider et expliquer à voix haute';
    }
  })();

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    const cmd = manualInput.trim();
    setManualInput('');
    await submitTextVoiceCommand(cmd);
  };

  return (
    <>
      {/* Floating Voice Dock Launcher */}
      <div className="fixed bottom-4 left-4 z-[450] flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setPanelOpen(!panelOpen);
          }}
          aria-label="Ouvrir AGNIGBAN IA VOICE"
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-xl backdrop-blur-xl transition-all ${
            micActive
              ? 'border-amber-400 bg-emerald-800/95 text-white ring-2 ring-amber-400/50'
              : 'border-emerald-500/35 bg-[#072118]/92 text-emerald-50 hover:bg-emerald-900'
          }`}
        >
          <span className="relative flex h-2.5 w-2.5">
            {(isUserSpeaking || micActive) && (
              <span
                style={{ '--voice-vol': volumeLevel.toFixed(2) } as React.CSSProperties}
                className={`absolute inline-flex h-full w-full rounded-full ${
                  isUserSpeaking ? 'voice-speaking-ring bg-amber-400' : 'animate-ping bg-amber-400 opacity-75'
                }`}
              />
            )}
            <span
              className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                isUserSpeaking ? 'bg-amber-300' : micActive ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
            />
          </span>
          <Mic className="h-3.5 w-3.5 text-amber-400" />
          <span>{wakeModeActive ? `Mot-clé « ${config.voice.wake_phrase} » ACTIF` : 'AGNIGBAN IA VOICE'}</span>
        </button>

        {!micActive && (
          <button
            type="button"
            onClick={() => void authorizeMicrophoneAndWake('wake')}
            title={`Autoriser le microphone et activer le mot-clé « ${config.voice.wake_phrase} »`}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-[#072118]/92 px-3 py-2.5 text-xs font-semibold text-amber-200 shadow-lg backdrop-blur-xl hover:bg-emerald-900"
          >
            <Radio className="h-3.5 w-3.5 text-amber-400" />
            <span>Autoriser micro & mot-clé</span>
          </button>
        )}

        {micActive && (
          <button
            type="button"
            onClick={stopAllVoice}
            title="Arrêter l’écoute immédiatement"
            className="inline-flex items-center gap-1 rounded-xl border border-red-400/50 bg-red-950/90 px-2.5 py-2.5 text-xs font-semibold text-red-100 shadow-lg hover:bg-red-900"
          >
            <MicOff className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Stop micro</span>
          </button>
        )}
      </div>

      {/* Interactive Voice Overlay Drawer */}
      <AnimatePresence>
        {panelOpen && (
          <motion.section
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.97 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            aria-label="Interface vocale AGNIGBAN IA VOICE"
            className="earth-card fixed bottom-16 left-4 z-[460] w-[calc(100vw-2rem)] sm:w-[445px] max-h-[82vh] flex flex-col rounded-2xl border border-emerald-500/35 shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-emerald-900/15 bg-gradient-to-r from-emerald-900/95 to-[#062419]/95 px-4 py-3 text-white dark:border-emerald-500/20">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-300 shrink-0">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold tracking-tight">AGNIGBAN IA VOICE</div>
                  <div className="text-[11px] text-emerald-200/85 truncate">{stateLabel}</div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowSettings((s) => !s)}
                  aria-label="Réglages vocaux"
                  className="rounded-lg p-1.5 text-emerald-100/80 hover:bg-emerald-800 hover:text-white"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPanelOpen(false)}
                  aria-label="Fermer l’interface vocale"
                  className="rounded-lg p-1.5 text-emerald-100/80 hover:bg-emerald-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Privacy & Mic Permission Status Banner */}
            <div className="flex items-center justify-between gap-2 bg-emerald-50/90 px-4 py-1.5 text-[11px] text-emerald-900 border-b border-emerald-900/10 dark:bg-[#051811] dark:text-emerald-200/85 dark:border-emerald-500/15">
              <span className="inline-flex items-center gap-1.5 truncate">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  {micPermissionState === 'granted'
                    ? 'Micro autorisé · Aucun audio archivé'
                    : micPermissionState === 'denied'
                      ? 'Micro bloqué par le navigateur'
                      : 'Autorisation micro requise · Aucun audio archivé'}
                </span>
              </span>
              {isUserSpeaking ? (
                <span className="font-semibold text-amber-700 dark:text-amber-300 shrink-0 tabular-nums">
                  Voix captée · {Math.max(8, Math.round(volumeLevel * 100))}%
                </span>
              ) : micActive ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300 shrink-0 tabular-nums">
                  <CheckCircle2 className="h-3 w-3" />
                  <span>{wakeModeActive ? `Mot-clé · ${Math.round(volumeLevel * 100)}%` : `Micro · ${Math.round(volumeLevel * 100)}%`}</span>
                </span>
              ) : null}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {/* One-Click Authorization & Wake-Word Onboarding Card when standby isn't active */}
              {!micActive && (
                <div className="rounded-xl border border-amber-400/45 bg-gradient-to-br from-emerald-900/95 via-[#07261b] to-[#051b13] p-3 text-white shadow-sm space-y-2">
                  <div className="flex items-start gap-2.5">
                    {micPermissionState === 'denied' ? (
                      <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                    ) : (
                      <Radio className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                    )}
                    <div className="text-[11px] leading-relaxed text-emerald-50/95">
                      Dites <strong className="text-amber-300">« {config.voice.wake_phrase} »</strong> suivi de n’importe
                      quelle demande : l’assistant vous y <strong>redirige automatiquement</strong> et vous l’
                      <strong>explique en voix vocale</strong>.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void authorizeMicrophoneAndWake('wake')}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-emerald-950 shadow hover:bg-amber-400 transition-colors"
                  >
                    <Mic className="h-3.5 w-3.5" />
                    <span>
                      {micPermissionState === 'granted'
                        ? `Activer le mot-clé « ${config.voice.wake_phrase} »`
                        : `Autoriser le micro & activer « ${config.voice.wake_phrase} »`}
                    </span>
                  </button>
                </div>
              )}

              {/* Live CSS Audio-Wave & Activation Controls */}
              <div
                className={`rounded-xl border p-3 transition-colors ${
                  isUserSpeaking
                    ? 'border-amber-400/60 bg-emerald-50/90 dark:border-amber-400/45 dark:bg-[#08251a]'
                    : 'border-emerald-900/15 bg-emerald-50/60 dark:border-emerald-500/20 dark:bg-[#061a12]'
                }`}
              >
                <div className="flex items-center justify-between gap-2.5">
                  {/* Reactive CSS audio-wave bars driven by real-time microphone volume */}
                  <div
                    className="voice-wave-strip flex-1 px-1"
                    style={{ '--voice-vol': volumeLevel.toFixed(3) } as React.CSSProperties}
                    aria-hidden="true"
                  >
                    {audioLevels.map((lvl, idx) => {
                      const stateClass = isUserSpeaking
                        ? 'voice-wave-bar--user-speaking'
                        : micActive
                          ? 'voice-wave-bar--listening-quiet'
                          : isSpeaking
                            ? 'voice-wave-bar--assistant-speaking'
                            : 'bg-emerald-900/20 dark:bg-emerald-500/25';

                      return (
                        <div
                          key={idx}
                          style={
                            {
                              '--bar-amp': lvl.toFixed(3),
                              '--bar-delay': `${(idx % 6) * 65}ms`,
                              transform:
                                isUserSpeaking || micActive || isSpeaking
                                  ? undefined
                                  : `scaleY(${Math.max(0.14, lvl * 0.45).toFixed(2)})`
                            } as React.CSSProperties
                          }
                          className={`voice-wave-bar ${stateClass}`}
                        />
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {micActive && voiceState === 'listening' && !wakeModeActive ? (
                      <button
                        type="button"
                        onClick={finishManualRecording}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-emerald-950 shadow-sm hover:bg-amber-400"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Envoyer</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={startManualListening}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-600"
                      >
                        <Mic className="h-3.5 w-3.5" />
                        <span>Parler</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={toggleWakeListening}
                      title={`Écoute du mot-clé « ${config.voice.wake_phrase} » dans cet onglet`}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                        wakeModeActive
                          ? 'border-amber-400 bg-amber-500/20 text-amber-800 dark:text-amber-200'
                          : 'border-emerald-900/20 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-500/30 dark:text-emerald-100 dark:hover:bg-emerald-900/50'
                      }`}
                    >
                      <Radio className="h-3.5 w-3.5" />
                      <span>{wakeModeActive ? 'Veille ON' : 'Mot-clé'}</span>
                    </button>
                  </div>
                </div>

                {!speechSupported && (
                  <p className="mt-2 text-[11px] text-amber-800 dark:text-amber-300">
                    Web Speech API non supportée par ce navigateur : tapez votre commande ci-dessous pour obtenir la
                    redirection automatique et l’explication vocale.
                  </p>
                )}

                {micPermissionError && (
                  <p className="mt-2 text-[11px] font-medium text-red-700 dark:text-red-300">{micPermissionError}</p>
                )}

                {(interimTranscript || lastTranscript) && (
                  <div className="mt-2.5 rounded-lg bg-white/80 px-2.5 py-1.5 text-xs text-emerald-950 dark:bg-[#09241a] dark:text-emerald-50 border border-emerald-900/10 dark:border-emerald-500/20">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-amber-300 block">
                      Vous avez dit :
                    </span>
                    <span className="italic">« {interimTranscript || lastTranscript} »</span>
                  </div>
                )}
              </div>

              {/* Optional TTS & Voice Settings Drawer */}
              {showSettings && (
                <div className="rounded-xl border border-emerald-900/15 bg-white/85 p-3 space-y-2.5 text-xs dark:border-emerald-500/20 dark:bg-[#071e15]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-emerald-950 dark:text-white">Explication vocale automatique</span>
                    <button
                      type="button"
                      onClick={() => setAutoRead(!autoRead)}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${
                        autoRead
                          ? 'bg-emerald-700 text-white'
                          : 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-200'
                      }`}
                    >
                      {autoRead ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
                      <span>{autoRead ? 'Activée' : 'Muet'}</span>
                    </button>
                  </div>

                  <div>
                    <label className="flex items-center justify-between text-[11px] text-emerald-900/80 dark:text-emerald-200/80 mb-1">
                      <span>Vitesse de lecture</span>
                      <span className="font-mono font-semibold">{speechSpeed.toFixed(2)}x</span>
                    </label>
                    <input
                      type="range"
                      min="0.7"
                      max="1.5"
                      step="0.05"
                      value={speechSpeed}
                      onChange={(e) => setSpeechSpeed(Number(e.target.value))}
                      className="w-full accent-emerald-600"
                    />
                  </div>

                  {voices.length > 0 && (
                    <div>
                      <label className="block text-[11px] text-emerald-900/80 dark:text-emerald-200/80 mb-1">
                        Voix du navigateur
                      </label>
                      <select
                        value={selectedVoiceURI}
                        onChange={(e) => setSelectedVoiceURI(e.target.value)}
                        className="w-full rounded-lg border border-emerald-900/15 bg-white px-2 py-1.5 text-[11px] text-emerald-950 dark:border-emerald-500/25 dark:bg-[#051610] dark:text-emerald-100"
                      >
                        {voices.slice(0, 20).map((v) => (
                          <option key={v.voiceURI} value={v.voiceURI}>
                            {v.name} ({v.lang})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={clearHistory}
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-red-700 hover:underline dark:text-red-300"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Effacer l’historique vocal de cette session</span>
                    </button>
                  )}
                </div>
              )}

              {/* Ewe Language Safeguard */}
              {lang === 'ee' && (
                <div className="rounded-lg border border-amber-400/50 bg-amber-50 px-3 py-2 text-[11px] text-amber-950 dark:bg-amber-950/50 dark:text-amber-200">
                  Mode Ewe : synthèse vocale désactivée (affichage textuel uniquement afin de ne pas déformer la langue).
                </div>
              )}

              {/* Current Assistant Reply */}
              {lastResult && (
                <div className="rounded-xl border border-emerald-600/30 bg-white/95 p-3.5 space-y-2.5 dark:bg-[#09241a]/95 dark:border-emerald-500/30">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-amber-300">
                      Réponse AGNIGBAN IA ({lastResult.intent})
                    </span>
                    <div className="flex items-center gap-1">
                      {isSpeaking ? (
                        <>
                          <button
                            type="button"
                            onClick={isPaused ? resumeSpeech : pauseSpeech}
                            title={isPaused ? 'Reprendre' : 'Pause'}
                            className="rounded p-1 text-emerald-800 hover:bg-emerald-100 dark:text-emerald-200 dark:hover:bg-emerald-900"
                          >
                            {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={stopSpeech}
                            title="Arrêter la lecture"
                            className="rounded p-1 text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-900/40"
                          >
                            <Square className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={repeatLastReply}
                          title="Réécouter l’explication vocale"
                          className="rounded p-1 text-emerald-800 hover:bg-emerald-100 dark:text-emerald-200 dark:hover:bg-emerald-900"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {lastResult.targetRoute && (
                    <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      Redirection : {lastResult.targetRoute.split('?')[0]}
                    </div>
                  )}

                  <p className="text-xs leading-relaxed text-emerald-950 dark:text-emerald-50 whitespace-pre-line">
                    {lastResult.displayText}
                  </p>

                  {lastResult.missingInfoQuestion && (
                    <p className="rounded-lg bg-amber-50 p-2 text-[11px] font-medium text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                      {lastResult.missingInfoQuestion}
                    </p>
                  )}

                  {lastResult.requiresConfirmation && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => confirmPendingAction(true)}
                        className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600"
                      >
                        Confirmer
                      </button>
                      <button
                        type="button"
                        onClick={() => confirmPendingAction(false)}
                        className="rounded-lg border border-emerald-900/20 px-3 py-1.5 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:text-emerald-100"
                      >
                        Annuler
                      </button>
                    </div>
                  )}

                  {lastResult.sourcesCited.length > 0 && (
                    <div className="text-[10px] text-emerald-800/75 dark:text-emerald-200/70 pt-1 border-t border-emerald-900/10 dark:border-emerald-500/15">
                      Sources : {lastResult.sourcesCited.join(' · ')}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1 text-[11px] text-emerald-800/70 dark:text-emerald-200/70">
                    <span>Cette réponse vous a aidé ?</span>
                    {feedbackSent === lastResult.intent ? (
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">Merci pour votre retour</span>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setFeedbackSent(lastResult.intent);
                            sendFeedback(lastResult.intent, true);
                          }}
                          className="rounded p-1 hover:bg-emerald-100 dark:hover:bg-emerald-900"
                          title="Utile"
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFeedbackSent(lastResult.intent);
                            sendFeedback(lastResult.intent, false);
                          }}
                          className="rounded p-1 hover:bg-red-50 dark:hover:bg-red-900/40"
                          title="Incompréhension"
                        >
                          <ThumbsDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Quick Voice Suggestions */}
              {!lastResult && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-emerald-900/75 dark:text-emerald-200/80">
                    Exemples (dites « AGNIGBAN IA » puis votre demande) :
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {VOICE_SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => submitTextVoiceCommand(s)}
                        className="rounded-lg border border-emerald-900/15 bg-white/80 px-2.5 py-1.5 text-left text-[11px] font-medium text-emerald-950 hover:bg-emerald-50 dark:border-emerald-500/25 dark:bg-[#082218] dark:text-emerald-100 dark:hover:bg-emerald-900/60"
                      >
                        « {s} »
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Session History */}
              {history.length > 1 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800/70 dark:text-emerald-200/65">
                    Dernières commandes
                  </div>
                  {history.slice(1, 4).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => submitTextVoiceCommand(item.transcript)}
                      className="w-full text-left rounded-lg border border-emerald-900/10 bg-white/50 px-2.5 py-1.5 text-[11px] text-emerald-900 hover:bg-white dark:border-emerald-500/15 dark:bg-[#061811]/70 dark:text-emerald-200 truncate"
                    >
                      {item.transcript}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Text Fallback / Quick Command Bar */}
            <form
              onSubmit={handleManualSubmit}
              className="border-t border-emerald-900/15 bg-white/90 p-3 flex items-center gap-2 dark:border-emerald-500/20 dark:bg-[#061a12]"
            >
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Dictez ou écrivez n’importe quelle demande…"
                className="flex-1 rounded-lg border border-emerald-900/15 bg-emerald-50/50 px-3 py-1.5 text-xs text-emerald-950 placeholder:text-emerald-800/45 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/25 dark:bg-[#04140e] dark:text-white dark:placeholder:text-emerald-200/45"
              />
              <button
                type="submit"
                aria-label="Envoyer la commande vocale"
                className="inline-flex items-center justify-center rounded-lg bg-emerald-700 p-2 text-white hover:bg-emerald-600 shrink-0"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
