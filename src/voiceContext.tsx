import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiFetch } from './api';
import { useI18n } from './i18n';
import { usePlatformConfig } from './platformConfigContext';
import type { VoiceCommandResult, VoiceMapAction } from './types';

export type VoiceState =
  | 'idle'
  | 'wake_standby'
  | 'listening'
  | 'analyzing'
  | 'executing'
  | 'speaking'
  | 'confirming'
  | 'error';

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';
export type CaptureEngine = 'hybrid' | 'gemini_audio';

export interface VoiceHistoryEntry {
  id: string;
  transcript: string;
  result: VoiceCommandResult;
  timestamp: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface VoiceContextValue {
  voiceEnabled: boolean;
  speechSupported: boolean;
  ttsSupported: boolean;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  voiceState: VoiceState;
  captureEngine: CaptureEngine;
  wakeModeActive: boolean;
  micActive: boolean;
  micPermissionState: MicPermissionState;
  micPermissionError: string | null;
  interimTranscript: string;
  lastTranscript: string;
  lastResult: VoiceCommandResult | null;
  history: VoiceHistoryEntry[];
  audioLevels: number[];
  volumeLevel: number;
  isUserSpeaking: boolean;
  speechSpeed: number;
  setSpeechSpeed: (s: number) => void;
  autoRead: boolean;
  setAutoRead: (v: boolean) => void;
  voices: SpeechSynthesisVoice[];
  selectedVoiceURI: string;
  setSelectedVoiceURI: (uri: string) => void;
  isSpeaking: boolean;
  isPaused: boolean;
  activeTerritoryCode: string | null;
  setActiveTerritoryCode: (code: string | null) => void;
  pendingMapAction: VoiceMapAction | null;
  consumeMapAction: () => void;
  authorizeMicrophoneAndWake: (mode?: 'wake' | 'manual') => Promise<boolean>;
  startManualListening: () => void;
  finishManualRecording: () => void;
  toggleWakeListening: () => void;
  stopAllVoice: () => void;
  submitTextVoiceCommand: (text: string) => Promise<void>;
  confirmPendingAction: (accepted: boolean) => void;
  pauseSpeech: () => void;
  resumeSpeech: () => void;
  stopSpeech: () => void;
  repeatLastReply: () => void;
  clearHistory: () => void;
  sendFeedback: (intent: string, helpful: boolean) => Promise<void>;
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

function normalizeWake(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function extractAfterWakePhrase(raw: string, wakePhrase: string): { matched: boolean; after: string } {
  const escapedWake = wakePhrase
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '\\s+');

  const wakeRegex = new RegExp(
    `(?:\\b(?:${escapedWake}|agnigban\\s*ia|agniban\\s*ia|anigban\\s*ia|anyigban\\s*ia|annigban\\s*ia|agnigba\\s*ia|agnigban|agniban|anyigban|agbani\\s*ia|a\\s*n\\s*i\\s*g\\s*b\\s*a\\s*n)\\b)`,
    'i'
  );

  const rawMatch = raw.match(wakeRegex);
  if (rawMatch && rawMatch.index !== undefined) {
    const after = raw
      .slice(rawMatch.index + rawMatch[0].length)
      .replace(/^[\s,.:;!?-]+/, '')
      .trim();
    return { matched: true, after };
  }

  const norm = normalizeWake(raw);
  const normMatch = norm.match(wakeRegex);
  if (normMatch && normMatch.index !== undefined) {
    const after = norm
      .slice(normMatch.index + normMatch[0].length)
      .replace(/^[\s,.:;!?-]+/, '')
      .trim();
    return { matched: true, after };
  }

  return { matched: false, after: raw.trim() };
}

function cleanSpeechOutput(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/[*_`~>]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function playConfirmationTone(freq = 660, durationMs = 110): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.25, ctx.currentTime + durationMs / 1000);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, durationMs + 60);
  } catch {
    // Ignore autoplay restriction errors
  }
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  for (const c of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(c)) {
      return c;
    }
  }
  return '';
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('Impossible de lire l’enregistrement audio.'));
    reader.readAsDataURL(blob);
  });
}

export function VoiceProvider({ children }: { children: React.ReactNode }) {
  const { lang } = useI18n();
  const { config } = usePlatformConfig();
  const navigate = useNavigate();
  const location = useLocation();

  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? ((window as unknown as Record<string, unknown>).SpeechRecognition ||
          (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as
          | (new () => SpeechRecognitionLike)
          | undefined
      : undefined;

  const speechSupported = Boolean(SpeechRecognitionCtor);
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const mediaSupported = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

  const [panelOpen, setPanelOpen] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [captureEngine, setCaptureEngine] = useState<CaptureEngine>(speechSupported ? 'hybrid' : 'gemini_audio');
  const [wakeModeActive, setWakeModeActive] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [micPermissionState, setMicPermissionState] = useState<MicPermissionState>(
    mediaSupported ? 'prompt' : 'unsupported'
  );
  const [micPermissionError, setMicPermissionError] = useState<string | null>(null);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [lastResult, setLastResult] = useState<VoiceCommandResult | null>(null);
  const [history, setHistory] = useState<VoiceHistoryEntry[]>([]);
  const [audioLevels, setAudioLevels] = useState<number[]>(new Array(16).fill(0.12));
  const [volumeLevel, setVolumeLevel] = useState(0);
  const [audioStreamAvailable, setAudioStreamAvailable] = useState(false);

  const [speechSpeed, setSpeechSpeed] = useState<number>(config.voice.default_speed || 1.0);
  const [autoRead, setAutoRead] = useState<boolean>(config.voice.auto_read_replies);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const [activeTerritoryCode, setActiveTerritoryCode] = useState<string | null>(null);
  const [pendingMapAction, setPendingMapAction] = useState<VoiceMapAction | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recorderChunksRef = useRef<Blob[]>([]);
  const recorderStopActionRef = useRef<'transcribe' | 'discard'>('transcribe');
  const manualMaxTimerRef = useRef<number | null>(null);
  const silenceMonitorTimerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const speechSafetyTimerRef = useRef<number | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const volumeRef = useRef(0);
  const wakeActiveRef = useRef(false);
  const wakeTriggeredRef = useRef(false);
  const manualSessionRef = useRef(false);
  const manualResolvedRef = useRef(false);
  const webSpeechBrokenRef = useRef(!speechSupported);
  const vadLoopActiveRef = useRef(false);
  const isTranscribingRef = useRef(false);

  const lastSpokenRef = useRef('');
  const isSpeakingRef = useRef(false);
  const ignoreSpeechUntilRef = useRef(0);

  wakeActiveRef.current = wakeModeActive;

  useEffect(() => {
    setSpeechSpeed(config.voice.default_speed || 1.0);
    setAutoRead(config.voice.auto_read_replies);
  }, [config.voice.default_speed, config.voice.auto_read_replies]);

  // Monitor browser microphone permission state
  useEffect(() => {
    if (!mediaSupported) {
      setMicPermissionState('unsupported');
      return;
    }
    let mounted = true;
    let statusObj: PermissionStatus | null = null;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          if (!mounted) return;
          const mapState = (s: PermissionState): MicPermissionState =>
            s === 'granted' ? 'granted' : s === 'denied' ? 'denied' : 'prompt';
          setMicPermissionState(mapState(status.state));
          statusObj = status;
          status.onchange = () => {
            if (!mounted) return;
            setMicPermissionState(mapState(status.state));
          };
        })
        .catch(() => {
          // Ignore if Permissions API doesn't expose microphone query
        });
    }
    return () => {
      mounted = false;
      if (statusObj) statusObj.onchange = null;
    };
  }, [mediaSupported]);

  useEffect(() => {
    if (!ttsSupported) return;
    const loadVoices = () => {
      const available = window.speechSynthesis.getVoices();
      setVoices(available);
      if (!selectedVoiceURI && available.length > 0) {
        const pref = available.find((v) => v.lang.toLowerCase().startsWith(lang === 'en' ? 'en' : 'fr'));
        if (pref) setSelectedVoiceURI(pref.voiceURI);
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, [ttsSupported, lang, selectedVoiceURI]);

  const clearVoiceTimers = useCallback(() => {
    if (manualMaxTimerRef.current) {
      clearTimeout(manualMaxTimerRef.current);
      manualMaxTimerRef.current = null;
    }
    if (silenceMonitorTimerRef.current) {
      clearInterval(silenceMonitorTimerRef.current);
      silenceMonitorTimerRef.current = null;
    }
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stopRecorder = useCallback((action: 'transcribe' | 'discard') => {
    recorderStopActionRef.current = action;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
  }, []);

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    volumeRef.current = 0;
    setAudioLevels(new Array(16).fill(0.12));
    setVolumeLevel(0);
    setAudioStreamAvailable(false);
  }, []);

  const attachAudioMeterToStream = useCallback((stream: MediaStream) => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current && streamRef.current !== stream) {
      streamRef.current.getTracks().forEach((t) => t.stop());
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    streamRef.current = stream;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(analyser);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const timeData = new Uint8Array(analyser.fftSize);
      setAudioStreamAvailable(true);

      const tick = () => {
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);

        // Accurate time-domain RMS amplitude (handles quiet mics reliably)
        let timeSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const centered = (timeData[i] - 128) / 128;
          timeSq += centered * centered;
        }
        const timeRms = Math.min(1, Math.sqrt(timeSq / timeData.length) * 3.6);

        const bars: number[] = [];
        for (let i = 0; i < 16; i++) {
          const val = freqData[i] || 0;
          const boosted = Math.max(val / 135, timeRms * (0.65 + (i % 4) * 0.12));
          bars.push(Math.max(0.08, Math.min(1, boosted)));
        }

        setAudioLevels(bars);
        setVolumeLevel((prev) => {
          const smoothed = prev * 0.3 + timeRms * 0.7;
          volumeRef.current = smoothed;
          return smoothed;
        });
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      setAudioStreamAvailable(false);
    }
  }, []);

  const requestMicStream = useCallback(async (): Promise<MediaStream | null> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicPermissionState('unsupported');
      setMicPermissionError('Votre navigateur ne permet pas la capture audio dans cette fenêtre.');
      return null;
    }
    try {
      if (streamRef.current && streamRef.current.active) {
        return streamRef.current;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      setMicPermissionState('granted');
      setMicPermissionError(null);
      attachAudioMeterToStream(stream);
      return stream;
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        setMicPermissionState('denied');
        setMicPermissionError(
          'Accès au microphone bloqué par le navigateur. Cliquez sur l’icône cadenas/micro dans la barre d’adresse pour autoriser le micro, puis réessayez.'
        );
      } else {
        setMicPermissionError('Aucun microphone actif détecté ou erreur audio. Vérifiez votre périphérique.');
      }
      setAudioStreamAvailable(false);
      return null;
    }
  }, [attachAudioMeterToStream]);

  const stopSpeech = useCallback(() => {
    if (speechSafetyTimerRef.current) {
      clearTimeout(speechSafetyTimerRef.current);
      speechSafetyTimerRef.current = null;
    }
    isSpeakingRef.current = false;
    ignoreSpeechUntilRef.current = 0;
    if (!ttsSupported) return;
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
    setIsPaused(false);
  }, [ttsSupported]);

  const speakText = useCallback(
    (text: string) => {
      const cleanText = cleanSpeechOutput(text);
      lastSpokenRef.current = cleanText;
      if (!ttsSupported || lang === 'ee' || !cleanText) return;
      if (speechSafetyTimerRef.current) {
        clearTimeout(speechSafetyTimerRef.current);
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = lang === 'en' ? 'en-US' : 'fr-FR';
      utterance.rate = speechSpeed;
      const chosen = voices.find((v) => v.voiceURI === selectedVoiceURI);
      if (chosen) utterance.voice = chosen;

      const finishSpeech = () => {
        if (speechSafetyTimerRef.current) {
          clearTimeout(speechSafetyTimerRef.current);
          speechSafetyTimerRef.current = null;
        }
        isSpeakingRef.current = false;
        ignoreSpeechUntilRef.current = Date.now() + 320;
        setIsSpeaking(false);
        setIsPaused(false);
        setVoiceState((prev) =>
          prev === 'speaking'
            ? wakeActiveRef.current
              ? wakeTriggeredRef.current
                ? 'listening'
                : 'wake_standby'
              : 'idle'
            : prev
        );
      };

      isSpeakingRef.current = true;
      utterance.onstart = () => {
        isSpeakingRef.current = true;
        setIsSpeaking(true);
        setIsPaused(false);
      };
      utterance.onend = finishSpeech;
      utterance.onerror = finishSpeech;

      // Fail-safe: Chrome iframes sometimes omit onend; prevent permanent speech lock
      const maxWaitMs = Math.min(45000, Math.max(4000, Math.round((cleanText.length * 95) / Math.max(0.7, speechSpeed))));
      speechSafetyTimerRef.current = window.setTimeout(finishSpeech, maxWaitMs);

      setVoiceState('speaking');
      window.speechSynthesis.speak(utterance);
    },
    [ttsSupported, lang, speechSpeed, voices, selectedVoiceURI]
  );

  const executeCommandResult = useCallback(
    (result: VoiceCommandResult, transcript: string) => {
      setLastResult(result);
      setHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          transcript,
          result,
          timestamp: new Date().toISOString()
        },
        ...prev.slice(0, 14)
      ]);

      if (result.requiresConfirmation) {
        setVoiceState('confirming');
        if (autoRead) speakText(result.spokenReply);
        return;
      }

      setVoiceState('executing');

      if (result.mapAction) {
        setPendingMapAction({
          ...result.mapAction,
          ...(result.mapAction.focusCoords ? { focusCoords: { ...result.mapAction.focusCoords } } : {})
        });
      }

      if (result.targetRoute && result.targetRoute !== `${location.pathname}${location.search}`) {
        navigate(result.targetRoute);
      }

      if (autoRead) {
        speakText(result.spokenReply);
      } else {
        setVoiceState(wakeActiveRef.current ? 'wake_standby' : 'idle');
      }
    },
    [autoRead, location.pathname, location.search, navigate, speakText]
  );

  const processTranscript = useCallback(
    async (transcript: string) => {
      const cleaned = transcript.trim();
      if (!cleaned) return;
      setLastTranscript(cleaned);
      setInterimTranscript('');
      setVoiceState('analyzing');

      try {
        const result = await apiFetch<VoiceCommandResult>('/api/voice/command', {
          method: 'POST',
          body: JSON.stringify({
            transcript: cleaned,
            lang,
            currentRoute: location.pathname,
            activeTerritoryCode: activeTerritoryCode ?? undefined
          })
        });
        executeCommandResult(result, cleaned);
      } catch (err) {
        setVoiceState('error');
        setMicPermissionError(err instanceof Error ? err.message : 'Erreur d’analyse vocale.');
      }
    },
    [lang, location.pathname, activeTerritoryCode, executeCommandResult]
  );

  const transcribeRecordedBlob = useCallback(
    async (blob: Blob, mode: 'manual' | 'wake') => {
      if (blob.size < 1200) {
        if (mode === 'manual') {
          setMicPermissionError('Aucune parole détectée. Rapprochez-vous du micro et parlez clairement.');
          setVoiceState('idle');
        }
        return;
      }
      if (isTranscribingRef.current) return;
      isTranscribingRef.current = true;
      setVoiceState('analyzing');
      setInterimTranscript('Transcription audio en cours…');

      try {
        const audioBase64 = await blobToBase64(blob);
        const res = await apiFetch<{ transcript: string }>('/api/voice/transcribe', {
          method: 'POST',
          body: JSON.stringify({
            audioBase64,
            mimeType: blob.type || 'audio/webm',
            lang
          })
        });

        const text = (res.transcript || '').trim();
        setInterimTranscript('');
        if (!text) {
          if (mode === 'manual') {
            setMicPermissionError('Parole non comprise. Répétez votre demande ou utilisez la zone texte.');
            setVoiceState('idle');
          } else {
            setVoiceState(wakeTriggeredRef.current ? 'listening' : 'wake_standby');
          }
          return;
        }

        if (mode === 'wake' && !wakeTriggeredRef.current) {
          const wakeParsed = extractAfterWakePhrase(text, config.voice.wake_phrase || 'AGNIGBAN IA');
          if (wakeParsed.matched) {
            setPanelOpen(true);
            playConfirmationTone(700, 120);
            if (wakeParsed.after.length >= 2) {
              wakeTriggeredRef.current = false;
              await processTranscript(wakeParsed.after);
            } else {
              wakeTriggeredRef.current = true;
              setLastTranscript(text);
              setVoiceState('listening');
              if (autoRead) speakText(config.voice.greeting_text);
            }
          } else {
            setLastTranscript(text);
            setVoiceState('wake_standby');
          }
          return;
        }

        const wakeParsed = extractAfterWakePhrase(text, config.voice.wake_phrase || 'AGNIGBAN IA');
        const cmd = wakeParsed.matched && wakeParsed.after.length >= 2 ? wakeParsed.after : text;
        wakeTriggeredRef.current = false;
        await processTranscript(cmd);
      } catch (err) {
        setInterimTranscript('');
        if (mode === 'manual') {
          setVoiceState('error');
          setMicPermissionError(
            err instanceof Error ? err.message : 'Erreur lors de la capture vocale audio.'
          );
        } else {
          setVoiceState('wake_standby');
        }
      } finally {
        isTranscribingRef.current = false;
      }
    },
    [autoRead, config.voice.greeting_text, config.voice.wake_phrase, lang, processTranscript, speakText]
  );

  const stopRecognition = useCallback(() => {
    manualSessionRef.current = false;
    wakeActiveRef.current = false;
    wakeTriggeredRef.current = false;
    vadLoopActiveRef.current = false;
    clearVoiceTimers();
    stopRecorder('discard');
    setWakeModeActive(false);
    setMicActive(false);
    stopAudioMeter();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setVoiceState('idle');
  }, [clearVoiceTimers, stopAudioMeter, stopRecorder]);

  // VAD-driven MediaRecorder loop for wake mode when Web Speech fails or is unavailable
  const startVadWakeLoop = useCallback(
    (stream: MediaStream) => {
      if (vadLoopActiveRef.current || typeof MediaRecorder === 'undefined') return;
      vadLoopActiveRef.current = true;
      setCaptureEngine('gemini_audio');
      setMicPermissionError(null);

      let heardSpeech = false;
      let speechStartAt = 0;
      let lastVoiceAt = 0;
      const mimeType = pickSupportedRecorderMime();

      silenceMonitorTimerRef.current = window.setInterval(() => {
        if (!wakeActiveRef.current || !vadLoopActiveRef.current) return;
        if (isSpeakingRef.current || Date.now() < ignoreSpeechUntilRef.current || isTranscribingRef.current) {
          return;
        }

        const vol = volumeRef.current;
        const now = Date.now();

        if (!heardSpeech && vol > 0.055) {
          heardSpeech = true;
          speechStartAt = now;
          lastVoiceAt = now;
          recorderChunksRef.current = [];
          try {
            const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
            recorderRef.current = rec;
            rec.ondataavailable = (ev) => {
              if (ev.data.size > 0) recorderChunksRef.current.push(ev.data);
            };
            rec.onstop = () => {
              const chunks = [...recorderChunksRef.current];
              recorderChunksRef.current = [];
              if (recorderStopActionRef.current === 'transcribe' && chunks.length > 0) {
                const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
                void transcribeRecordedBlob(blob, 'wake');
              }
            };
            recorderStopActionRef.current = 'transcribe';
            rec.start(250);
          } catch {
            heardSpeech = false;
          }
        } else if (heardSpeech) {
          if (vol > 0.042) {
            lastVoiceAt = now;
          }
          const silentLongEnough = now - lastVoiceAt > 1150;
          const tooLong = now - speechStartAt > 6500;
          if (silentLongEnough || tooLong) {
            heardSpeech = false;
            if (now - speechStartAt < 350) {
              stopRecorder('discard');
            } else {
              stopRecorder('transcribe');
            }
          }
        }
      }, 120);
    },
    [stopRecorder, transcribeRecordedBlob]
  );

  // Start manual push-to-talk capture using MediaRecorder + Web Speech in parallel
  const startManualCapture = useCallback(
    (stream: MediaStream) => {
      clearVoiceTimers();
      stopRecorder('discard');
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }

      manualSessionRef.current = true;
      manualResolvedRef.current = false;
      wakeActiveRef.current = false;
      vadLoopActiveRef.current = false;
      setWakeModeActive(false);
      setMicActive(true);
      setPanelOpen(true);
      setInterimTranscript('');
      setMicPermissionError(null);
      setVoiceState('listening');
      playConfirmationTone(640, 95);

      // 1. Start MediaRecorder immediately as reliable audio capture backbone
      let recAvailable = false;
      if (typeof MediaRecorder !== 'undefined') {
        try {
          const mimeType = pickSupportedRecorderMime();
          const mediaRec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
          recorderChunksRef.current = [];
          mediaRec.ondataavailable = (ev) => {
            if (ev.data.size > 0) recorderChunksRef.current.push(ev.data);
          };
          mediaRec.onstop = () => {
            const chunks = [...recorderChunksRef.current];
            recorderChunksRef.current = [];
            if (
              recorderStopActionRef.current === 'transcribe' &&
              !manualResolvedRef.current &&
              chunks.length > 0
            ) {
              manualResolvedRef.current = true;
              const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
              setMicActive(false);
              stopAudioMeter();
              void transcribeRecordedBlob(blob, 'manual');
            }
          };
          recorderStopActionRef.current = 'transcribe';
          mediaRec.start(250);
          recorderRef.current = mediaRec;
          recAvailable = true;
        } catch {
          recAvailable = false;
        }
      }

      // 2. Also run Web Speech API in parallel if available and not flagged broken
      if (SpeechRecognitionCtor && !webSpeechBrokenRef.current) {
        const rec = new SpeechRecognitionCtor();
        rec.continuous = false;
        rec.interimResults = true;
        rec.lang = lang === 'en' ? 'en-US' : 'fr-FR';

        rec.onresult = (event) => {
          let interim = '';
          let finalStr = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const piece = event.results[i][0]?.transcript || '';
            if (event.results[i].isFinal) finalStr += piece;
            else interim += piece;
          }
          setInterimTranscript(interim || finalStr);

          if (finalStr.trim() && !manualResolvedRef.current) {
            manualResolvedRef.current = true;
            clearVoiceTimers();
            stopRecorder('discard');
            try {
              rec.stop();
            } catch {
              // ignore
            }
            setMicActive(false);
            stopAudioMeter();
            void processTranscript(finalStr.trim());
          }
        };

        rec.onerror = (ev) => {
          if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
            if (!recAvailable) {
              setMicPermissionState('denied');
              setMicPermissionError('Accès au microphone refusé par le navigateur.');
              stopRecognition();
            }
          } else if (ev.error === 'network' || ev.error === 'audio-capture' || ev.error === 'language-not-supported') {
            webSpeechBrokenRef.current = true;
            setCaptureEngine('gemini_audio');
          }
        };

        rec.onend = () => {
          // If Web Speech ended without resolving and MediaRecorder is capturing audio, keep MediaRecorder running!
          if (!manualResolvedRef.current && !recAvailable) {
            setMicActive(false);
            stopAudioMeter();
            setVoiceState((prev) => (prev === 'listening' ? 'idle' : prev));
          }
        };

        recognitionRef.current = rec;
        try {
          rec.start();
        } catch {
          // MediaRecorder fallback remains active
        }
      } else {
        setCaptureEngine('gemini_audio');
      }

      // 3. Auto-stop on natural pause after user speaks (VAD) OR max 11 seconds
      let heardSpeech = false;
      let lastVoiceAt = Date.now();
      const startedAt = Date.now();

      silenceMonitorTimerRef.current = window.setInterval(() => {
        if (manualResolvedRef.current) {
          clearVoiceTimers();
          return;
        }
        const vol = volumeRef.current;
        const now = Date.now();
        if (vol > 0.048) {
          if (!heardSpeech) heardSpeech = true;
          lastVoiceAt = now;
        }
        if (heardSpeech && now - lastVoiceAt > 1350) {
          clearVoiceTimers();
          if (recognitionRef.current) {
            try {
              recognitionRef.current.stop();
            } catch {
              // ignore
            }
          }
          stopRecorder('transcribe');
        } else if (!heardSpeech && now - startedAt > 8500) {
          // User pressed Parler and stayed silent for 8.5s -> send whatever was captured or stop cleanly
          clearVoiceTimers();
          stopRecorder('transcribe');
        }
      }, 140);

      manualMaxTimerRef.current = window.setTimeout(() => {
        if (!manualResolvedRef.current) {
          clearVoiceTimers();
          if (recognitionRef.current) {
            try {
              recognitionRef.current.stop();
            } catch {
              // ignore
            }
          }
          stopRecorder('transcribe');
        }
      }, 12000);
    },
    [
      SpeechRecognitionCtor,
      clearVoiceTimers,
      lang,
      processTranscript,
      stopAudioMeter,
      stopRecognition,
      stopRecorder,
      transcribeRecordedBlob
    ]
  );

  const finishManualRecording = useCallback(() => {
    if (!micActive || !manualSessionRef.current) return;
    clearVoiceTimers();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    stopRecorder('transcribe');
  }, [clearVoiceTimers, micActive, stopRecorder]);

  const startWakeCapture = useCallback(
    (stream: MediaStream) => {
      clearVoiceTimers();
      stopRecorder('discard');
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }

      manualSessionRef.current = false;
      wakeActiveRef.current = true;
      wakeTriggeredRef.current = false;
      vadLoopActiveRef.current = false;
      setWakeModeActive(true);
      setMicActive(true);
      setMicPermissionError(null);
      setInterimTranscript('');
      setVoiceState('wake_standby');
      playConfirmationTone(580, 90);

      if (!SpeechRecognitionCtor || webSpeechBrokenRef.current) {
        startVadWakeLoop(stream);
        return;
      }

      setCaptureEngine('hybrid');
      const rec = new SpeechRecognitionCtor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = lang === 'en' ? 'en-US' : 'fr-FR';

      let receivedAnySttResult = false;
      let userSpokeWithoutSttMs = 0;
      const wakeTarget = config.voice.wake_phrase || 'AGNIGBAN IA';

      // Watchdog: if user clearly speaks into mic but Web Speech produces 0 results, switch seamlessly to MediaRecorder VAD!
      const watchdog = window.setInterval(() => {
        if (!wakeActiveRef.current || vadLoopActiveRef.current) {
          clearInterval(watchdog);
          return;
        }
        if (receivedAnySttResult) {
          userSpokeWithoutSttMs = 0;
          return;
        }
        if (!isSpeakingRef.current && volumeRef.current > 0.065) {
          userSpokeWithoutSttMs += 150;
          if (userSpokeWithoutSttMs >= 1600) {
            clearInterval(watchdog);
            webSpeechBrokenRef.current = true;
            try {
              rec.abort();
            } catch {
              // ignore
            }
            recognitionRef.current = null;
            startVadWakeLoop(stream);
          }
        }
      }, 150);

      rec.onresult = (event) => {
        receivedAnySttResult = true;
        if (isSpeakingRef.current || Date.now() < ignoreSpeechUntilRef.current) {
          return;
        }

        let interim = '';
        let finalStr = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) finalStr += piece;
          else interim += piece;
        }

        // Always show recognized speech so user knows the mic hears them!
        const liveText = (interim || finalStr).trim();
        if (liveText) setInterimTranscript(liveText);

        if (!finalStr.trim()) return;
        const wakeParsed = extractAfterWakePhrase(finalStr, wakeTarget);

        if (!wakeTriggeredRef.current) {
          if (wakeParsed.matched) {
            setPanelOpen(true);
            playConfirmationTone(700, 120);
            if (wakeParsed.after.length >= 2) {
              wakeTriggeredRef.current = false;
              void processTranscript(wakeParsed.after);
            } else {
              wakeTriggeredRef.current = true;
              setInterimTranscript('');
              setVoiceState('listening');
              if (autoRead) {
                speakText(config.voice.greeting_text);
              }
            }
          }
          return;
        }

        const commandText = wakeParsed.matched && wakeParsed.after.length >= 2 ? wakeParsed.after : finalStr.trim();
        wakeTriggeredRef.current = false;
        void processTranscript(commandText);
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          clearInterval(watchdog);
          // Try MediaRecorder VAD directly if stream is authorized!
          if (stream.active) {
            webSpeechBrokenRef.current = true;
            startVadWakeLoop(stream);
          } else {
            setMicPermissionState('denied');
            setMicPermissionError(
              'Accès au microphone refusé par le navigateur. Autorisez le micro dans la barre d’adresse.'
            );
            stopRecognition();
          }
        } else if (ev.error === 'network' || ev.error === 'audio-capture' || ev.error === 'language-not-supported') {
          clearInterval(watchdog);
          webSpeechBrokenRef.current = true;
          try {
            rec.abort();
          } catch {
            // ignore
          }
          recognitionRef.current = null;
          startVadWakeLoop(stream);
        }
      };

      rec.onend = () => {
        clearInterval(watchdog);
        if (wakeActiveRef.current && !vadLoopActiveRef.current) {
          restartTimerRef.current = window.setTimeout(() => {
            if (!wakeActiveRef.current || vadLoopActiveRef.current) return;
            try {
              rec.start();
            } catch {
              startVadWakeLoop(stream);
            }
          }, 220);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch {
        clearInterval(watchdog);
        startVadWakeLoop(stream);
      }
    },
    [
      SpeechRecognitionCtor,
      autoRead,
      clearVoiceTimers,
      config.voice.greeting_text,
      config.voice.wake_phrase,
      lang,
      processTranscript,
      speakText,
      startVadWakeLoop,
      stopRecognition,
      stopRecorder
    ]
  );

  const authorizeMicrophoneAndWake = useCallback(
    async (mode: 'wake' | 'manual' = 'wake'): Promise<boolean> => {
      if (!config.voice.enabled) {
        setPanelOpen(true);
        setMicPermissionError('L’assistant vocal est actuellement désactivé par l’administrateur.');
        return false;
      }

      setPanelOpen(true);
      setAutoRead(true);
      stopSpeech();

      if (ttsSupported) {
        try {
          window.speechSynthesis.resume();
        } catch {
          // ignore
        }
      }

      const stream = await requestMicStream();
      if (!stream) {
        return false;
      }

      if (mode === 'manual') {
        startManualCapture(stream);
      } else {
        startWakeCapture(stream);
      }
      return true;
    },
    [config.voice.enabled, requestMicStream, startManualCapture, startWakeCapture, stopSpeech, ttsSupported]
  );

  const startManualListening = useCallback(() => {
    void authorizeMicrophoneAndWake('manual');
  }, [authorizeMicrophoneAndWake]);

  const toggleWakeListening = useCallback(() => {
    if (wakeModeActive) {
      stopRecognition();
    } else {
      void authorizeMicrophoneAndWake('wake');
    }
  }, [authorizeMicrophoneAndWake, stopRecognition, wakeModeActive]);

  const stopAllVoice = useCallback(() => {
    stopSpeech();
    stopRecognition();
  }, [stopRecognition, stopSpeech]);

  const submitTextVoiceCommand = useCallback(
    async (text: string) => {
      playConfirmationTone(640, 80);
      setPanelOpen(true);
      await processTranscript(text);
    },
    [processTranscript]
  );

  const confirmPendingAction = useCallback(
    (accepted: boolean) => {
      if (!lastResult) return;
      if (!accepted) {
        setVoiceState(wakeActiveRef.current ? 'wake_standby' : 'idle');
        if (autoRead) speakText('Action annulée.');
        return;
      }
      if (lastResult.targetRoute) {
        navigate(lastResult.targetRoute);
      }
      setVoiceState(wakeActiveRef.current ? 'wake_standby' : 'idle');
    },
    [autoRead, lastResult, navigate, speakText]
  );

  const pauseSpeech = () => {
    if (!ttsSupported) return;
    window.speechSynthesis.pause();
    setIsPaused(true);
  };

  const resumeSpeech = () => {
    if (!ttsSupported) return;
    window.speechSynthesis.resume();
    setIsPaused(false);
  };

  const repeatLastReply = () => {
    if (lastResult?.spokenReply) {
      speakText(lastResult.spokenReply);
    } else if (lastSpokenRef.current) {
      speakText(lastSpokenRef.current);
    }
  };

  const clearHistory = () => {
    setHistory([]);
    setLastResult(null);
    setLastTranscript('');
  };

  const sendFeedback = async (intent: string, helpful: boolean) => {
    await apiFetch('/api/voice/feedback', {
      method: 'POST',
      body: JSON.stringify({ intent, helpful })
    }).catch(() => {});
  };

  // Stop listening automatically if page hides to respect privacy strictly
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && (micActive || wakeActiveRef.current)) {
        stopRecognition();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [micActive, stopRecognition]);

  useEffect(() => {
    return () => {
      stopAllVoice();
    };
  }, [stopAllVoice]);

  const isUserSpeaking =
    micActive &&
    !isSpeaking &&
    (interimTranscript.trim().length > 0 ||
      (audioStreamAvailable ? volumeLevel > 0.045 : voiceState === 'listening'));

  return (
    <VoiceContext.Provider
      value={{
        voiceEnabled: config.voice.enabled,
        speechSupported: speechSupported || mediaSupported,
        ttsSupported,
        panelOpen,
        setPanelOpen,
        voiceState,
        captureEngine,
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
        activeTerritoryCode,
        setActiveTerritoryCode,
        pendingMapAction,
        consumeMapAction: () => setPendingMapAction(null),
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
      }}
    >
      {children}
    </VoiceContext.Provider>
  );
}

export function useVoice() {
  const ctx = useContext(VoiceContext);
  if (!ctx) throw new Error('useVoice must be used inside VoiceProvider');
  return ctx;
}
