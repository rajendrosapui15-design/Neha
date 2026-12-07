import { useState, type FormEvent } from 'react';
import { Plus, Search, Trash2, ShieldCheck, Sliders, RotateCcw, Lock } from 'lucide-react';
import type {
  MemoryItem,
  NehaCustomConfig,
  NehaCustomTheme,
  NehaStructuredMemory,
  NehaSystemConfig,
  StructuredMemoryCategory,
} from '../types/NEHA';
import { ApiError, nehaApi } from '../lib/api';

interface MemoryVaultViewProps {
  token: string;
  memories: MemoryItem[];
  nehaConfig: NehaSystemConfig | null;
  nehaCustomConfig: NehaCustomConfig | null;
  structuredMemory: NehaStructuredMemory | null;
  onConfigUpdated: (config: NehaSystemConfig) => void;
  onCustomConfigUpdated: (custom: NehaCustomConfig) => void;
  onRefresh: () => Promise<void>;
  onUnauthorized: () => void;
}

export function MemoryVaultView({
  token,
  memories,
  nehaConfig,
  nehaCustomConfig,
  structuredMemory,
  onConfigUpdated,
  onCustomConfigUpdated,
  onRefresh,
  onUnauthorized,
}: MemoryVaultViewProps) {
  const [note, setNote] = useState('');
  const [category, setCategory] = useState<MemoryItem['category']>('general');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | MemoryItem['category']>('all');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [structCategory, setStructCategory] = useState<StructuredMemoryCategory>('settings');
  const [structKey, setStructKey] = useState('');
  const [structValue, setStructValue] = useState('');
  const [structNotice, setStructNotice] = useState<string | null>(null);
  const [configBusy, setConfigBusy] = useState(false);

  const filtered = memories.filter((item) => {
    const matchesCat = catFilter === 'all' || item.category === catFilter;
    const matchesText =
      !search.trim() || item.note.toLowerCase().includes(search.trim().toLowerCase());
    return matchesCat && matchesText;
  });

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!note.trim() || saving) return;
    setError(null);
    setSaving(true);
    try {
      await nehaApi.addMemory(token, note.trim(), category);
      setNote('');
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to save memory note.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await nehaApi.deleteMemory(token, id);
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to delete memory note.');
    }
  }

  async function handleToggleConsent() {
    if (!structuredMemory) return;
    setStructNotice(null);
    setError(null);
    try {
      await nehaApi.setNehaMemoryConsent(token, !structuredMemory.enabled);
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to update memory consent.');
    }
  }

  async function handleSaveStructured(e: FormEvent) {
    e.preventDefault();
    if (!structKey.trim() || !structValue.trim()) return;
    setError(null);
    setStructNotice(null);
    try {
      const res = await nehaApi.saveNehaStructuredMemory(
        token,
        structCategory,
        structKey.trim(),
        structValue.trim(),
      );
      if (!res.saved) {
        setStructNotice('Memory collection consent is disabled. Enable consent to save entries.');
      } else {
        setStructKey('');
        setStructValue('');
        setStructNotice(`Saved ${structCategory}.${structKey.trim()} to neha_memory.json.`);
      }
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to save structured memory.');
    }
  }

  async function handleResetStructured() {
    setError(null);
    setStructNotice(null);
    try {
      await nehaApi.resetNehaStructuredMemory(token);
      setStructNotice('Cleared structured neha_memory.json categories.');
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to reset structured memory.');
    }
  }

  async function handleConfigChange(updates: Partial<NehaSystemConfig>) {
    if (configBusy) return;
    setConfigBusy(true);
    setError(null);
    try {
      const updated = await nehaApi.updateNehaConfig(token, updates);
      onConfigUpdated(updated);
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to update system configuration.');
    } finally {
      setConfigBusy(false);
    }
  }

  async function handleCustomConfigChange(updates: Partial<NehaCustomConfig>) {
    if (configBusy) return;
    setConfigBusy(true);
    setError(null);
    try {
      const updated = await nehaApi.updateNehaCustomConfig(token, updates);
      onCustomConfigUpdated(updated);
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to update custom settings.');
    } finally {
      setConfigBusy(false);
    }
  }

  const structuredEntries: Array<{
    category: StructuredMemoryCategory;
    key: string;
    value: string;
  }> = [];
  if (structuredMemory?.enabled) {
    for (const cat of ['settings', 'commands', 'project'] as const) {
      for (const [k, v] of Object.entries(structuredMemory[cat])) {
        structuredEntries.push({ category: cat, key: k, value: v });
      }
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Persistent Memory Vault & System Customizer
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          GET / POST /memory · Consent-gated MemoryManager (neha_memory.json) & SystemCustomizer (neha_config.json)
        </p>
      </div>

      {/* System Customizer + Consent-Gated Structured Memory */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                System Customizer
              </h3>
            </div>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              neha_config.json
            </span>
          </div>

          {nehaConfig ? (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="cfg-assistant" className="text-slate-600 dark:text-slate-400">
                  Assistant
                </label>
                <select
                  id="cfg-assistant"
                  value={nehaConfig.assistant}
                  disabled={configBusy}
                  onChange={(e) => void handleConfigChange({ assistant: e.target.value })}
                  className="w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                >
                  <option value="Neha">Neha</option>
                  <option value="Neha AI">Neha AI</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-3">
                <label htmlFor="cfg-voice" className="text-slate-600 dark:text-slate-400">
                  Voice Engine
                </label>
                <select
                  id="cfg-voice"
                  value={nehaConfig.voice}
                  disabled={configBusy}
                  onChange={(e) =>
                    void handleConfigChange({
                      voice: e.target.value as NehaSystemConfig['voice'],
                    })
                  }
                  className="w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                >
                  <option value="female">female</option>
                  <option value="standard">standard</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-3">
                <label htmlFor="cfg-language" className="text-slate-600 dark:text-slate-400">
                  Language
                </label>
                <select
                  id="cfg-language"
                  value={nehaConfig.language}
                  disabled={configBusy}
                  onChange={(e) =>
                    void handleConfigChange({
                      language: e.target.value as NehaSystemConfig['language'],
                    })
                  }
                  className="w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                >
                  <option value="bn">bn (বাংলা)</option>
                  <option value="en">en (English)</option>
                  <option value="hi">hi (हिन्दी)</option>
                  <option value="auto">auto</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-3">
                <label htmlFor="cfg-theme" className="text-slate-600 dark:text-slate-400">
                  Theme
                </label>
                <select
                  id="cfg-theme"
                  value={nehaConfig.theme}
                  disabled={configBusy}
                  onChange={(e) =>
                    void handleConfigChange({
                      theme: e.target.value as NehaSystemConfig['theme'],
                    })
                  }
                  className="w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                >
                  <option value="holographic">holographic</option>
                  <option value="dark">dark</option>
                  <option value="light">light</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-3">
                <label htmlFor="cfg-brain" className="text-slate-600 dark:text-slate-400">
                  Brain Mode
                </label>
                <select
                  id="cfg-brain"
                  value={nehaConfig.brain}
                  disabled={configBusy}
                  onChange={(e) =>
                    void handleConfigChange({
                      brain: e.target.value as NehaSystemConfig['brain'],
                    })
                  }
                  className="w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                >
                  <option value="cloud_local">cloud_local</option>
                  <option value="cloud">cloud</option>
                  <option value="local">local</option>
                </select>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">Loading config...</p>
          )}

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Neha Custom Settings
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                neha_custom.json
              </span>
            </div>

            {nehaCustomConfig ? (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="custom-theme" className="text-slate-600 dark:text-slate-400">
                    Theme
                  </label>
                  <select
                    id="custom-theme"
                    value={nehaCustomConfig.theme}
                    disabled={configBusy}
                    onChange={(e) =>
                      void handleCustomConfigChange({
                        theme: e.target.value as NehaCustomTheme,
                      })
                    }
                    className="w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                  >
                    <option value="Holographic">Holographic</option>
                    <option value="Iron Man">Iron Man</option>
                    <option value="Cyberpunk">Cyberpunk</option>
                    <option value="Aurora">Aurora</option>
                    <option value="Dark">Dark</option>
                    <option value="Light">Light</option>
                  </select>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="custom-character" className="text-slate-600 dark:text-slate-400">
                    Character
                  </label>
                  <select
                    id="custom-character"
                    value={nehaCustomConfig.character}
                    disabled={configBusy}
                    onChange={(e) =>
                      void handleCustomConfigChange({ character: e.target.value })
                    }
                    className="w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                  >
                    <option value="Neha">Neha</option>
                    <option value="Neha AI">Neha AI</option>
                  </select>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="custom-language" className="text-slate-600 dark:text-slate-400">
                    Language
                  </label>
                  <select
                    id="custom-language"
                    value={nehaCustomConfig.language}
                    disabled={configBusy}
                    onChange={(e) =>
                      void handleCustomConfigChange({ language: e.target.value })
                    }
                    className="w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                  >
                    <option value="Bengali">Bengali</option>
                    <option value="English">English</option>
                    <option value="Hindi">Hindi</option>
                    <option value="Auto">Auto</option>
                  </select>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="custom-voice" className="text-slate-600 dark:text-slate-400">
                    Voice
                  </label>
                  <select
                    id="custom-voice"
                    value={nehaCustomConfig.voice}
                    disabled={configBusy}
                    onChange={(e) =>
                      void handleCustomConfigChange({ voice: e.target.value })
                    }
                    className="w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                  >
                    <option value="Female">Female</option>
                    <option value="Standard">Standard</option>
                  </select>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-slate-600 dark:text-slate-400">Automation</span>
                  <button
                    type="button"
                    disabled={configBusy}
                    onClick={() =>
                      void handleCustomConfigChange({
                        automation: !nehaCustomConfig.automation,
                      })
                    }
                    className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                      nehaCustomConfig.automation
                        ? 'bg-sky-600 text-white'
                        : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {nehaCustomConfig.automation ? 'Enabled' : 'Disabled'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-600 dark:text-slate-400">Memory Sync</span>
                  <button
                    type="button"
                    disabled={configBusy}
                    onClick={() =>
                      void handleCustomConfigChange({ memory: !nehaCustomConfig.memory })
                    }
                    className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                      nehaCustomConfig.memory
                        ? 'bg-emerald-600 text-white'
                        : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {nehaCustomConfig.memory ? 'Enabled' : 'Disabled'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-600 dark:text-slate-400">Always-On Mic</span>
                  <button
                    type="button"
                    disabled={configBusy}
                    onClick={() =>
                      void handleCustomConfigChange({
                        alwaysOnMic: !nehaCustomConfig.alwaysOnMic,
                      })
                    }
                    className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                      nehaCustomConfig.alwaysOnMic
                        ? 'bg-emerald-600 text-white'
                        : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {nehaCustomConfig.alwaysOnMic ? 'On' : 'Paused'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-600 dark:text-slate-400">Always-On Speaker</span>
                  <button
                    type="button"
                    disabled={configBusy}
                    onClick={() =>
                      void handleCustomConfigChange({
                        alwaysOnSpeaker: !nehaCustomConfig.alwaysOnSpeaker,
                      })
                    }
                    className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                      nehaCustomConfig.alwaysOnSpeaker
                        ? 'bg-sky-600 text-white'
                        : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {nehaCustomConfig.alwaysOnSpeaker ? 'On' : 'Muted'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-600 dark:text-slate-400">Approval Guard</span>
                  <span
                    title="Approval cannot be disabled"
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    <Lock className="h-3 w-3" />
                    Locked ON
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">Loading custom settings...</p>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Consent-Gated MemoryManager
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  neha_memory.json · Stores settings, commands, and project memory only when user consent is enabled.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleToggleConsent()}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  structuredMemory?.enabled
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {structuredMemory?.enabled ? 'Consent Enabled' : 'Enable Consent'}
              </button>

              <button
                type="button"
                onClick={() => void handleResetStructured()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveStructured} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <select
              aria-label="Structured memory category"
              value={structCategory}
              onChange={(e) => setStructCategory(e.target.value as StructuredMemoryCategory)}
              className="sm:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="settings">settings</option>
              <option value="commands">commands</option>
              <option value="project">project</option>
            </select>
            <input
              type="text"
              value={structKey}
              onChange={(e) => setStructKey(e.target.value)}
              maxLength={80}
              placeholder="Key (e.g. theme)"
              className="sm:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <input
              type="text"
              value={structValue}
              onChange={(e) => setStructValue(e.target.value)}
              maxLength={500}
              placeholder="Value (e.g. holographic)"
              className="sm:col-span-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!structKey.trim() || !structValue.trim()}
              className="sm:col-span-2 rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              Save Key
            </button>
          </form>

          {structNotice && (
            <p className="text-xs text-sky-700 dark:text-sky-400">{structNotice}</p>
          )}

          {!structuredMemory?.enabled ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Memory collection is currently disabled. Enable user consent above to store and read structured settings, commands, and project entries.
            </p>
          ) : structuredEntries.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Consent active. Add a key-value entry above (for example settings / theme / holographic).
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              {structuredEntries.map((entry) => (
                <div
                  key={`${entry.category}.${entry.key}`}
                  className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs bg-slate-50/50 dark:bg-slate-950/40"
                >
                  <div className="font-mono text-slate-700 dark:text-slate-300">
                    <span className="text-sky-700 dark:text-sky-400">{entry.category}</span>
                    <span>.{entry.key}</span>
                  </div>
                  <span className="font-mono text-slate-900 dark:text-slate-100 truncate">
                    {entry.value}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Add Memory Form */}
      <form
        onSubmit={handleAdd}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-8">
            <label htmlFor="memory-note-input" className="sr-only">
              Memory Note
            </label>
            <input
              id="memory-note-input"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={2000}
              placeholder="Store a preference, workflow rule, or project fact for Neha AI..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="memory-category-select" className="sr-only">
              Category
            </label>
            <select
              id="memory-category-select"
              value={category}
              onChange={(e) => setCategory(e.target.value as MemoryItem['category'])}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="general">General</option>
              <option value="preference">Preference</option>
              <option value="task">Task</option>
              <option value="system">System</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={saving || !note.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Save Note
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        )}
      </form>

      {/* Filter Toolbar & List */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="border-b border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter memories..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-1 self-start">
            {(['all', 'general', 'preference', 'task', 'system'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  catFilter === cat
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No matching memory entries
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add a note above or clear your search filter to inspect stored operator context.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map((item) => (
              <li
                key={item.id}
                className="px-5 py-3.5 flex items-start justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
              >
                <div className="min-w-0">
                  <p className="text-sm text-slate-900 dark:text-slate-100">{item.note}</p>
                  <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="capitalize">{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(item.id)}
                  aria-label={`Delete memory ${item.id}`}
                  className="rounded-lg p-2 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 transition-colors shrink-0 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
