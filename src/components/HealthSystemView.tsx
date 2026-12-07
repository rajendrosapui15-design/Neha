import { useState, useEffect, useCallback, type FormEvent } from 'react';
import {
  HeartPulse,
  Ear,
  AlertTriangle,
  ShieldCheck,
  Volume2,
  CalendarClock,
  Trash2,
  Plus,
  Send,
  Sparkles,
} from 'lucide-react';
import type {
  HealthAskResponse,
  HealthMemoryState,
  HealthModuleType,
  HealthReminderItem,
} from '../types/NEHA';
import { ApiError, nehaApi } from '../lib/api';
import { detectTextLocale, speakText } from '../lib/voiceEngine';

interface HealthSystemViewProps {
  token: string;
  onUnauthorized: () => void;
}

const GENERAL_PROMPTS = [
  'জ্বর হয়েছে',
  'fever',
  'মাথা ব্যথা',
  'স্বাস্থ্য তথ্য',
  'chest pain',
];

const HEARING_PROMPTS = [
  'শুনতে সমস্যা হচ্ছে',
  'কানে শব্দ (tinnitus)',
  'কানে ব্যথা',
  'audiometry test',
  'sudden hearing loss',
];

export function HealthSystemView({ token, onUnauthorized }: HealthSystemViewProps) {
  const [module, setModule] = useState<HealthModuleType>('general');
  const [question, setQuestion] = useState('');
  const [useCloudAi, setUseCloudAi] = useState(false);
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<HealthAskResponse | null>(null);
  const [history, setHistory] = useState<HealthAskResponse[]>([]);

  const [healthMemory, setHealthMemory] = useState<HealthMemoryState>({
    consentEnabled: false,
    notes: [],
  });
  const [noteInput, setNoteInput] = useState('');
  const [memoryNotice, setMemoryNotice] = useState<string | null>(null);

  const [reminders, setReminders] = useState<HealthReminderItem[]>([]);
  const [remTitle, setRemTitle] = useState('');
  const [remDate, setRemDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [remTime, setRemTime] = useState('09:00');
  const [error, setError] = useState<string | null>(null);

  const loadHealthData = useCallback(async () => {
    try {
      const [memRes, remRes] = await Promise.all([
        nehaApi.getHealthMemory(token),
        nehaApi.getHealthReminders(token),
      ]);
      setHealthMemory(memRes);
      setReminders(remRes.reminders);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
      }
    }
  }, [token, onUnauthorized]);

  useEffect(() => {
    void loadHealthData();
  }, [loadHealthData]);

  async function submitQuestion(text: string) {
    const clean = text.trim();
    if (!clean || asking) return;
    setAsking(true);
    setError(null);
    try {
      const res = await nehaApi.askHealthAi(token, module, clean, useCloudAi);
      setResult(res);
      setHistory((prev) => [res, ...prev].slice(0, 8));
      setQuestion('');
      const voiceText = res.safety.urgent
        ? `${res.safety.message} ${res.answer !== res.safety.message ? res.answer : ''}`
        : res.answer;
      void speakText(voiceText, detectTextLocale(voiceText), { token });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to process health inquiry.');
    } finally {
      setAsking(false);
    }
  }

  function handleAskSubmit(e: FormEvent) {
    e.preventDefault();
    void submitQuestion(question);
  }

  async function handleToggleConsent() {
    setError(null);
    setMemoryNotice(null);
    try {
      const updated = await nehaApi.setHealthMemoryConsent(
        token,
        !healthMemory.consentEnabled,
      );
      setHealthMemory(updated);
      setMemoryNotice(
        updated.consentEnabled
          ? 'Health memory consent enabled.'
          : 'Health memory consent disabled. Stored notes hidden.',
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to update health memory consent.');
    }
  }

  async function handleSaveHealthNote(e: FormEvent) {
    e.preventDefault();
    if (!noteInput.trim()) return;
    setError(null);
    setMemoryNotice(null);
    try {
      const res = await nehaApi.saveHealthNote(token, noteInput.trim());
      setHealthMemory(res.state);
      if (!res.saved) {
        setMemoryNotice('Enable consent first before saving personal health notes.');
      } else {
        setNoteInput('');
        setMemoryNotice('Saved note to consent-gated Health Memory.');
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to save health note.');
    }
  }

  async function handleDeleteAllNotes() {
    setError(null);
    setMemoryNotice(null);
    try {
      const res = await nehaApi.deleteAllHealthNotes(token);
      setHealthMemory(res.state);
      setMemoryNotice(
        res.deleted
          ? 'All saved health notes cleared.'
          : 'Enable consent to manage or clear stored health notes.',
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to clear health notes.');
    }
  }

  async function handleAddReminder(e: FormEvent) {
    e.preventDefault();
    if (!remTitle.trim() || !remDate || !remTime) return;
    setError(null);
    try {
      const res = await nehaApi.addHealthReminder(token, remTitle.trim(), remDate, remTime);
      setReminders(res.reminders);
      setRemTitle('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to save health reminder.');
    }
  }

  async function handleDeleteReminder(id: string) {
    setError(null);
    try {
      const res = await nehaApi.deleteHealthReminder(token, id);
      setReminders(res.reminders);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to delete reminder.');
    }
  }

  const quickPrompts = module === 'hearing' ? HEARING_PROMPTS : GENERAL_PROMPTS;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            NEHA AI Health & Hearing System
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Multilingual General Health, Hearing Care, Emergency Keyword Safety, Consent-Gated Memory & Reminders
          </p>
        </div>

        <button
          type="button"
          onClick={() => setUseCloudAi((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
            useCloudAi
              ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
              : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {useCloudAi ? 'Cloud AI Education: ON' : 'Exact Rule Engine: ON'}
        </button>
      </div>

      {/* Safety Notice / Screening Banner */}
      {result?.safety.urgent ? (
        <div
          role="alert"
          className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-4 flex items-start gap-3"
        >
          <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <div className="font-semibold text-red-800 dark:text-red-300">
              Urgent Health Safety Alert
            </div>
            <p className="text-red-700 dark:text-red-300">{result.safety.message}</p>
            {result.safety.matchedTerms.length > 0 && (
              <p className="font-mono text-[11px] text-red-600 dark:text-red-400">
                Detected: {result.safety.matchedTerms.join(', ')}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/20 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            {result?.safety.message ||
              'For general health and hearing education only — not a medical diagnosis. Seek emergency services immediately for urgent symptoms.'}
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* Module Selector + Ask Neha */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setModule('general')}
            className={`flex items-center gap-3 rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
              module === 'general'
                ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/40 text-sky-900 dark:text-sky-100'
                : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
            }`}
          >
            <HeartPulse className="h-5 w-5 text-sky-600 dark:text-sky-400 shrink-0" />
            <div>
              <div className="text-sm font-semibold">1. General Health (HealthAI)</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Fever, headache, wellness in বাংলা / English / हिन्दी
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setModule('hearing')}
            className={`flex items-center gap-3 rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
              module === 'hearing'
                ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/40 text-sky-900 dark:text-sky-100'
                : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
            }`}
          >
            <Ear className="h-5 w-5 text-sky-600 dark:text-sky-400 shrink-0" />
            <div>
              <div className="text-sm font-semibold">2. Hearing Care (HearingAI)</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Hearing check, tinnitus, ear pain & Pure Tone Audiometry
              </div>
            </div>
          </button>
        </div>

        <form onSubmit={handleAskSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={2000}
            placeholder={
              module === 'hearing'
                ? 'Ask Neha Hearing AI (e.g. কানে শব্দ, tinnitus, audiometry)...'
                : 'Ask Neha Health AI (e.g. জ্বর, মাথা ব্যথা, fever)...'
            }
            className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
          />
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Send className="h-4 w-4" />
            {asking ? 'Checking...' : 'Ask Neha'}
          </button>
        </form>

        <div className="flex flex-wrap gap-2">
          {quickPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => void submitQuestion(prompt)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>

        {result && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Neha ({result.module === 'hearing' ? 'HearingAI' : 'HealthAI'} ·{' '}
                {result.source === 'cloud' ? 'Cloud Guidance' : 'Rule Engine'})
              </span>
              <button
                type="button"
                onClick={() =>
                  void speakText(result.answer, detectTextLocale(result.answer), { token })
                }
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Volume2 className="h-3 w-3" />
                Speak
              </button>
            </div>
            <p className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed">
              {result.answer}
            </p>
          </div>
        )}

        {history.length > 1 && (
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Recent Health Checks
            </div>
            <div className="space-y-1.5">
              {history.slice(1).map((item, idx) => (
                <div
                  key={`${item.question}-${idx}`}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs flex flex-col gap-0.5"
                >
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    [{item.module === 'hearing' ? 'Hearing' : 'General'}] {item.question}
                  </span>
                  <span className="text-slate-600 dark:text-slate-400">{item.answer}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Consent-Gated Health Memory & Health Reminders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Consent-Gated HealthMemory */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Consent-Gated HealthMemory
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  neha_health_memory.json · Save/Read/Delete blocked until consent is enabled
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleToggleConsent()}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  healthMemory.consentEnabled
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {healthMemory.consentEnabled ? 'Consent Enabled' : 'Enable Consent'}
              </button>

              <button
                type="button"
                onClick={() => void handleDeleteAllNotes()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete All
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveHealthNote} className="flex gap-2">
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              maxLength={1000}
              placeholder="Save a symptom timeline or ENT visit note..."
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!noteInput.trim()}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Save Note
            </button>
          </form>

          {memoryNotice && (
            <p className="text-xs text-sky-700 dark:text-sky-400">{memoryNotice}</p>
          )}

          {!healthMemory.consentEnabled ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Health note storage and reading are disabled until explicit consent is granted.
            </p>
          ) : healthMemory.notes.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Consent active. No health notes saved yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              {healthMemory.notes.map((entry) => (
                <li
                  key={entry.id}
                  className="px-3.5 py-2.5 text-xs flex items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-950/40"
                >
                  <span className="text-slate-900 dark:text-slate-100">{entry.note}</span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                    {new Date(entry.createdAt).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Health Reminders */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Health & Appointment Reminders
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                health_reminders.json · Track Audiologist, ENT, or medication schedules
              </p>
            </div>
          </div>

          <form onSubmit={handleAddReminder} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              maxLength={160}
              placeholder="Reminder title (e.g. ENT checkup)"
              className="sm:col-span-5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <input
              type="date"
              aria-label="Reminder date"
              value={remDate}
              onChange={(e) => setRemDate(e.target.value)}
              className="sm:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <input
              type="time"
              aria-label="Reminder time"
              value={remTime}
              onChange={(e) => setRemTime(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!remTitle.trim() || !remDate || !remTime}
              className="sm:col-span-2 rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              Add
            </button>
          </form>

          {reminders.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No health reminders scheduled yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              {reminders.map((rem) => (
                <li
                  key={rem.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-slate-50/50 dark:bg-slate-950/40"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {rem.title}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {rem.date} · {rem.time}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteReminder(rem.id)}
                    aria-label={`Delete reminder ${rem.title}`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 transition-colors shrink-0 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
