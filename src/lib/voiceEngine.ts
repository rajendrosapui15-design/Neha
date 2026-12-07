import { nehaApi } from './api';

export type VoiceLanguage =
  | 'en-US'
  | 'en-IN'
  | 'bn-IN'
  | 'bn-BD'
  | 'hi-IN'
  | 'es-ES'
  | 'fr-FR'
  | 'ar-SA'
  | 'ja-JP';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getRecognitionCtor() !== null;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

let ttsVolume = 1.0;
let selectedVoiceURI = '';
let femaleVoicePreferred = true;

const FEMALE_VOICE_MARKERS = [
  'female',
  'woman',
  'neha',
  'heera',
  'kalpana',
  'priya',
  'tanisha',
  'lekha',
  'veena',
  'samantha',
  'victoria',
  'karen',
  'zira',
  'aria',
  'jenny',
  'sonia',
  'libby',
  'natasha',
  'susan',
  'hazel',
  'elsa',
  'google বাংলা',
  'google हिन्दी',
  'google us english',
  'google uk english female',
  'tanisha',
  'nabanita',
  'bengali',
  'bangla',
  'বাংলা',
];

const MALE_VOICE_MARKERS = [
  'male',
  'david',
  'mark',
  'george',
  'daniel',
  'rishi',
  'hemant',
  'prabhat',
  'madhur',
  'bashkar',
  'pradeep',
  'guy',
  'ryan',
  'alex',
];

export function getTtsVolume(): number {
  return ttsVolume;
}

export function adjustTtsVolume(delta: number): number {
  ttsVolume = Math.min(1, Math.max(0.1, Number((ttsVolume + delta).toFixed(2))));
  return ttsVolume;
}

export function getAvailableVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSynthesisSupported()) return [];
  return window.speechSynthesis.getVoices();
}

export function getSelectedVoiceURI(): string {
  return selectedVoiceURI;
}

export function setSelectedVoiceURI(uri: string): void {
  selectedVoiceURI = uri;
}

export function getFemaleVoicePreferred(): boolean {
  return femaleVoicePreferred;
}

export function setFemaleVoicePreferred(enabled: boolean): void {
  femaleVoicePreferred = enabled;
}

export function detectTextLocale(text: string, fallback: string = 'bn-IN'): string {
  if (/[\u0980-\u09FF]/.test(text)) return 'bn-IN';
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN';
  if (/[\u0600-\u06FF]/.test(text)) return 'ar-SA';
  if (/[\u3040-\u30FF\u4E00-\u9FAF]/.test(text)) return 'ja-JP';
  return fallback || 'bn-IN';
}

export function selectFemaleVoice(langTag: string): SpeechSynthesisVoice | undefined {
  const voices = getAvailableVoices();
  if (voices.length === 0) return undefined;
  const normalized = langTag.toLowerCase();
  const baseLang = normalized.split('-')[0] || 'en';

  const exactMatches = voices.filter((v) => v.lang.toLowerCase() === normalized);
  const langMatches =
    exactMatches.length > 0
      ? exactMatches
      : voices.filter((v) => v.lang.toLowerCase().startsWith(baseLang));
  const pool = langMatches.length > 0 ? langMatches : voices;

  const explicitFemale = pool.find((v) => {
    const name = v.name.toLowerCase();
    return FEMALE_VOICE_MARKERS.some((marker) => name.includes(marker));
  });
  if (explicitFemale) return explicitFemale;

  const nonMale = pool.find((v) => {
    const name = v.name.toLowerCase();
    return !MALE_VOICE_MARKERS.some((marker) => name.includes(marker));
  });
  return nonMale ?? pool[0];
}

export type FemaleVoicePreset =
  | 'neha-kore'
  | 'neha-zephyr'
  | 'neha-calm'
  | 'browser-female';

let femaleVoicePreset: FemaleVoicePreset = 'neha-kore';
let activeAudio: HTMLAudioElement | null = null;
let voiceGesturePrimed = false;
let sharedAudioContext: AudioContext | null = null;

export class VoiceRecognitionError extends Error {
  code: 'permission-denied' | 'audio-capture' | 'network' | 'unsupported' | 'start-failed';

  constructor(
    code: 'permission-denied' | 'audio-capture' | 'network' | 'unsupported' | 'start-failed',
    message: string,
  ) {
    super(message);
    this.code = code;
  }
}

export async function ensureMicrophoneAccess(): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // ignore stop error
      }
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
      throw new VoiceRecognitionError(
        'permission-denied',
        'Boss, ব্রাউজারে মাইক্রোফোনের পারমিশন দেওয়া নেই। অ্যাড্রেস বার থেকে Microphone Allow করুন অথবা নতুন ট্যাবে খুলে চেষ্টা করুন।',
      );
    }
    if (name === 'NotFoundError' || name === 'NotReadableError' || name === 'AbortError') {
      throw new VoiceRecognitionError(
        'audio-capture',
        'Boss, কোনো মাইক্রোফোন পাওয়া যায়নি বা অন্য অ্যাপ ব্যবহার করছে। অনুগ্রহ করে মাইক্রোফোন চেক করুন।',
      );
    }
  }
}

export function isVoiceGesturePrimed(): boolean {
  return voiceGesturePrimed;
}

export function primeAudioPlayback(): void {
  voiceGesturePrimed = true;
  if (typeof window === 'undefined') return;

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      if (!sharedAudioContext) {
        sharedAudioContext = new AudioCtx();
      }
      if (sharedAudioContext.state === 'suspended') {
        void sharedAudioContext.resume().catch(() => {});
      }
      const buffer = sharedAudioContext.createBuffer(1, 1, 22050);
      const source = sharedAudioContext.createBufferSource();
      source.buffer = buffer;
      source.connect(sharedAudioContext.destination);
      source.start(0);
    }
  } catch {
    // Ignore AudioContext restriction errors
  }

  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.getVoices();
    } catch {
      // Ignore voices query failure
    }
  }
}

export function waitAbortable(ms: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      resolve(false);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export function getFemaleVoicePreset(): FemaleVoicePreset {
  return femaleVoicePreset;
}

export function setFemaleVoicePreset(preset: FemaleVoicePreset): void {
  femaleVoicePreset = preset;
}

let playbackWatchdogTimer: number | null = null;

function clearPlaybackWatchdog(): void {
  if (playbackWatchdogTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(playbackWatchdogTimer);
    playbackWatchdogTimer = null;
  }
}

export function stopSpeaking(): void {
  clearPlaybackWatchdog();
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // Ignore audio stop errors
    }
    activeAudio = null;
  }
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}

function playWavBase64(base64: string, volume: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (err?: unknown) => {
      if (settled) return;
      settled = true;
      clearPlaybackWatchdog();
      if (err) reject(err);
      else resolve();
    };

    try {
      const audio = new Audio(`data:audio/wav;base64,${base64}`);
      activeAudio = audio;
      audio.volume = volume;
      playbackWatchdogTimer = window.setTimeout(() => {
        if (activeAudio === audio) {
          try {
            audio.pause();
          } catch {
            // ignore
          }
          activeAudio = null;
        }
        done();
      }, 45000);

      audio.onended = () => {
        if (activeAudio === audio) activeAudio = null;
        done();
      };
      audio.onerror = () => {
        if (activeAudio === audio) activeAudio = null;
        done(new Error('Audio playback failed'));
      };
      const playPromise = audio.play();
      if (playPromise) {
        playPromise.catch((err) => {
          if (activeAudio === audio) activeAudio = null;
          done(err);
        });
      }
    } catch (err) {
      done(err);
    }
  });
}

function speakWithBrowser(text: string, lang: string): Promise<void> {
  return new Promise((resolve) => {
    if (!isSpeechSynthesisSupported() || !text.trim()) {
      resolve();
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearPlaybackWatchdog();
      resolve();
    };

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const effectiveLang = detectTextLocale(text, lang || 'en-IN');
      utterance.lang = effectiveLang;

      const allVoices = window.speechSynthesis.getVoices();
      const baseLang = effectiveLang.toLowerCase().split('-')[0] || 'en';

      if (selectedVoiceURI) {
        const manual = allVoices.find((v) => v.voiceURI === selectedVoiceURI);
        if (manual && manual.lang.toLowerCase().startsWith(baseLang)) {
          utterance.voice = manual;
        }
      }

      if (!utterance.voice && femaleVoicePreferred) {
        const femaleVoice = selectFemaleVoice(effectiveLang);
        if (femaleVoice) {
          utterance.voice = femaleVoice;
        }
      }

      utterance.rate = 1.0;
      utterance.pitch = femaleVoicePreferred ? 1.06 : 1.0;
      utterance.volume = ttsVolume;
      utterance.onend = finish;
      utterance.onerror = finish;

      const maxDurationMs = Math.min(35000, Math.max(9000, text.length * 140));
      playbackWatchdogTimer = window.setTimeout(finish, maxDurationMs);

      window.speechSynthesis.speak(utterance);
    } catch {
      finish();
    }
  });
}

function normalizeSpokenBossPronunciation(text: string): string {
  return text
    .replace(/(^|[\s,।!?.;:"'()])(?:বস|বৎস|boos)(?=$|[\s,।!?.;:"'()])/gi, '$1Boss')
    .trim();
}

export async function speakText(
  text: string,
  lang: string = 'bn-IN',
  options?: { token?: string; preset?: FemaleVoicePreset },
): Promise<void> {
  const spokenText = normalizeSpokenBossPronunciation(text);
  if (!spokenText) return;
  stopSpeaking();

  const activePreset = options?.preset ?? femaleVoicePreset;
  const effectiveLang = detectTextLocale(spokenText, lang || 'bn-IN');

  if (options?.token && femaleVoicePreferred && activePreset !== 'browser-female') {
    try {
      const res = await nehaApi.speakNeuralVoice(
        options.token,
        spokenText.slice(0, 1500),
        activePreset,
        effectiveLang,
      );
      if (res.audioBase64) {
        await playWavBase64(res.audioBase64, ttsVolume);
        return;
      }
    } catch {
      // Fallback gracefully to browser SpeechSynthesis female voice
    }
  }

  await speakWithBrowser(spokenText, effectiveLang);
}

export function listenOnce(
  lang: VoiceLanguage,
  abortSignal: AbortSignal,
  options?: { onInterim?: (text: string) => void },
): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      reject(
        new VoiceRecognitionError(
          'unsupported',
          'Browser speech recognition is not supported in this browser. Please use Chrome or Edge.',
        ),
      );
      return;
    }
    if (abortSignal.aborted) {
      resolve(null);
      return;
    }

    const recognition = new Ctor();
    recognition.lang = lang;
    recognition.interimResults = Boolean(options?.onInterim);
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    let settled = false;
    let transcriptResult: string | null = null;
    let latestInterim = '';

    const cleanup = () => {
      abortSignal.removeEventListener('abort', onAbort);
    };

    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const onAbort = () => {
      try {
        recognition.abort();
      } catch {
        // Ignore abort errors
      }
      finish(null);
    };

    abortSignal.addEventListener('abort', onAbort, { once: true });

    recognition.onresult = (event) => {
      const len = event.results?.length ?? 0;
      const finals: string[] = [];
      const interims: string[] = [];
      for (let i = 0; i < len; i++) {
        const res = event.results[i];
        const part = res?.[0]?.transcript?.trim();
        if (!part) continue;
        if (res?.isFinal === false) {
          interims.push(part);
        } else {
          finals.push(part);
        }
      }

      const finalJoined = finals.join(' ').trim();
      const previewJoined = [...finals, ...interims].join(' ').trim();
      if (previewJoined) {
        latestInterim = previewJoined;
        options?.onInterim?.(previewJoined);
      }
      if (finalJoined) {
        transcriptResult = finalJoined;
      }
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        if (!settled) {
          settled = true;
          cleanup();
          reject(
            new VoiceRecognitionError(
              'permission-denied',
              'Boss, মাইক্রোফোনের পারমিশন প্রয়োজন। "Arm Mic & Speaker" ক্লিক করুন এবং ব্রাউজারে Microphone Allow করুন।',
            ),
          );
        }
        return;
      }
      if (event.error === 'audio-capture') {
        if (!settled) {
          settled = true;
          cleanup();
          reject(
            new VoiceRecognitionError(
              'audio-capture',
              'Boss, মাইক্রোফোন থেকে অডিও পাওয়া যাচ্ছে না। অনুগ্রহ করে ডিভাইসের মাইক্রোফোন চেক করুন।',
            ),
          );
        }
        return;
      }
      if (event.error === 'network') {
        if (!settled) {
          settled = true;
          cleanup();
          const netMsg = lang.startsWith('bn')
            ? 'Speech recognition এর জন্য ইন্টারনেট কানেকশন চেক করুন।'
            : 'Network error during speech recognition. Please check your internet connection.';
          reject(new VoiceRecognitionError('network', netMsg));
        }
        return;
      }
      // For no-speech or aborted, resolve captured interim or null so the always-on loop continues smoothly
      finish(transcriptResult || (event.error !== 'aborted' && latestInterim ? latestInterim : null));
    };

    recognition.onend = () => {
      finish(transcriptResult || (latestInterim ? latestInterim : null));
    };

    try {
      recognition.start();
    } catch (err) {
      if (!settled) {
        settled = true;
        cleanup();
        reject(
          new VoiceRecognitionError(
            'start-failed',
            err instanceof Error ? err.message : 'Unable to start microphone listener.',
          ),
        );
      }
    }
  });
}
