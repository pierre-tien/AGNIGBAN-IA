import { useState, useEffect } from 'react';
import { Volume2, Pause, Play, Square } from 'lucide-react';
import { useI18n } from '../i18n';

interface AudioControlsProps {
  text: string;
}

export function AudioControls({ text }: AudioControlsProps) {
  const { lang, t } = useI18n();
  const [status, setStatus] = useState<'idle' | 'speaking' | 'paused'>('idle');
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setSupported(false);
    }
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setStatus('idle');
    }
  }, [lang, text]);

  if (lang === 'ee') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
        <Volume2 className="h-3.5 w-3.5 shrink-0" />
        <span>Synthèse vocale désactivée en Ewe (qualité linguistique non vérifiée)</span>
      </span>
    );
  }

  if (!supported) {
    return (
      <span className="text-xs text-slate-500 dark:text-slate-400">
        Synthèse vocale non prise en charge par ce navigateur.
      </span>
    );
  }

  const handlePlay = () => {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const targetPrefix = lang === 'en' ? 'en' : 'fr';
    const voices = synth.getVoices();
    const matched = voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix));
    if (matched) {
      utterance.voice = matched;
    }
    utterance.lang = lang === 'en' ? 'en-US' : 'fr-FR';
    utterance.rate = 0.98;
    utterance.onend = () => setStatus('idle');
    utterance.onerror = () => setStatus('idle');
    synth.speak(utterance);
    setStatus('speaking');
  };

  const handlePause = () => {
    window.speechSynthesis.pause();
    setStatus('paused');
  };

  const handleResume = () => {
    window.speechSynthesis.resume();
    setStatus('speaking');
  };

  const handleStop = () => {
    window.speechSynthesis.cancel();
    setStatus('idle');
  };

  return (
    <div className="inline-flex items-center gap-1.5">
      {status === 'idle' && (
        <button
          type="button"
          onClick={handlePlay}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/15 bg-white px-3 py-1.5 text-xs font-medium text-emerald-950 transition-colors hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-600 dark:border-emerald-500/25 dark:bg-[#0d281e] dark:text-emerald-100 dark:hover:bg-emerald-900/50 whitespace-nowrap shrink-0"
        >
          <Volume2 className="h-3.5 w-3.5 text-emerald-700 dark:text-amber-400" />
          <span>{t('audioRead')}</span>
        </button>
      )}
      {status === 'speaking' && (
        <button
          type="button"
          onClick={handlePause}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-600 whitespace-nowrap shrink-0"
        >
          <Pause className="h-3.5 w-3.5" />
          <span>{t('audioPause')}</span>
        </button>
      )}
      {status === 'paused' && (
        <button
          type="button"
          onClick={handleResume}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-600 whitespace-nowrap shrink-0"
        >
          <Play className="h-3.5 w-3.5" />
          <span>{t('audioResume')}</span>
        </button>
      )}
      {status !== 'idle' && (
        <button
          type="button"
          onClick={handleStop}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/15 bg-white px-3 py-1.5 text-xs font-medium text-emerald-950 transition-colors hover:bg-emerald-50 dark:border-emerald-500/25 dark:bg-[#0d281e] dark:text-emerald-100 dark:hover:bg-emerald-900/50 whitespace-nowrap shrink-0"
        >
          <Square className="h-3.5 w-3.5" />
          <span>{t('audioStop')}</span>
        </button>
      )}
    </div>
  );
}
