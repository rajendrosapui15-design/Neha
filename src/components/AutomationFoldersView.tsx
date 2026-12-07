import { useState, useEffect, type FormEvent } from 'react';
import {
  Check,
  Code2,
  Copy,
  FolderCog,
  FolderOpen,
  Lock,
  Play,
  Plus,
  Save,
  Trash2,
  Workflow,
} from 'lucide-react';
import type {
  ArchitectureFile,
  AutomationActionType,
  AutomationRule,
  AutomationTriggerType,
  FolderSettings,
  NehaCustomConfig,
} from '../types/NEHA';
import { ApiError, nehaApi } from '../lib/api';
import { speakText } from '../lib/voiceEngine';

interface AutomationFoldersViewProps {
  token: string;
  customConfig: NehaCustomConfig | null;
  architectureFiles: ArchitectureFile[];
  onCustomConfigUpdated: (custom: NehaCustomConfig) => void;
  onRefresh: () => Promise<void>;
  onUnauthorized: () => void;
}

const FOLDER_GROUPS = ['Android', 'Windows-PC', 'AI-BRAIN', 'UPDATE-SYSTEM'] as const;

export function AutomationFoldersView({
  token,
  customConfig,
  architectureFiles,
  onCustomConfigUpdated,
  onRefresh,
  onUnauthorized,
}: AutomationFoldersViewProps) {
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [folders, setFolders] = useState<FolderSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const [ruleName, setRuleName] = useState('');
  const [triggerType, setTriggerType] = useState<AutomationTriggerType>('voice');
  const [triggerValue, setTriggerValue] = useState('');
  const [actionType, setActionType] = useState<AutomationActionType>('speak');
  const [actionPayload, setActionPayload] = useState('');

  const [winDir, setWinDir] = useState('NEHA-AI/Windows-PC');
  const [androidDir, setAndroidDir] = useState('NEHA-AI/Android');
  const [exportsDir, setExportsDir] = useState('neha-data/exports');
  const [autoSaveDrafts, setAutoSaveDrafts] = useState(true);
  const [watchDraftsFolder, setWatchDraftsFolder] = useState(true);
  const [retentionDays, setRetentionDays] = useState(30);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [codeTab, setCodeTab] = useState<'module' | 'config'>('module');
  const [activeFolderGroup, setActiveFolderGroup] =
    useState<(typeof FOLDER_GROUPS)[number]>('Windows-PC');
  const [selectedFilePath, setSelectedFilePath] = useState<string>(
    'Windows-PC/file_manager.py',
  );
  const [copiedCode, setCopiedCode] = useState(false);

  const loadData = async () => {
    try {
      const [autoRes, folderRes] = await Promise.all([
        nehaApi.getAutomationRules(token),
        nehaApi.getFolderSettings(token),
      ]);
      setRules(autoRes.rules);
      setFolders(folderRes);
      setWinDir(folderRes.windowsScriptsDir);
      setAndroidDir(folderRes.androidWorkspaceDir);
      setExportsDir(folderRes.exportsDir);
      setAutoSaveDrafts(folderRes.autoSaveDrafts);
      setWatchDraftsFolder(folderRes.watchDraftsFolder);
      setRetentionDays(folderRes.backupRetentionDays);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to load automation and folder settings.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function handleToggleMasterAutomation() {
    if (!customConfig || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const updated = await nehaApi.updateNehaCustomConfig(token, {
        automation: !customConfig.automation,
      });
      onCustomConfigUpdated(updated);
      setNotice({
        kind: 'ok',
        text: `Automation engine ${updated.automation ? 'enabled' : 'paused'} in neha_custom.json.`,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setNotice({ kind: 'err', text: 'Unable to update master automation toggle.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddRule(e: FormEvent) {
    e.preventDefault();
    if (!ruleName.trim() || !triggerValue.trim() || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await nehaApi.addAutomationRule(token, {
        name: ruleName.trim(),
        triggerType,
        triggerValue: triggerValue.trim(),
        actionType,
        actionPayload: actionPayload.trim(),
      });
      setRules(res.rules);
      setRuleName('');
      setTriggerValue('');
      setActionPayload('');
      setNotice({ kind: 'ok', text: `Added automation rule "${res.rule.name}".` });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to create automation rule.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleRule(rule: AutomationRule) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await nehaApi.toggleAutomationRule(token, rule.id, !rule.enabled);
      setRules(res.rules);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onUnauthorized();
    } finally {
      setBusy(false);
    }
  }

  async function handleRunRule(rule: AutomationRule) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await nehaApi.runAutomationRule(token, rule.id);
      setRules(res.rules);
      setNotice({ kind: 'ok', text: res.outcome });
      if (res.spokenText) {
        void speakText(res.spokenText, 'en-IN', { token, preset: 'neha-kore' });
      }
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setNotice({ kind: 'err', text: 'Failed to execute automation rule.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteRule(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await nehaApi.deleteAutomationRule(token, id);
      setRules(res.rules);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onUnauthorized();
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveFolders(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const updated = await nehaApi.updateFolderSettings(token, {
        windowsScriptsDir: winDir,
        androidWorkspaceDir: androidDir,
        exportsDir,
        autoSaveDrafts,
        watchDraftsFolder,
        backupRetentionDays: retentionDays,
      });
      setFolders(updated);
      setNotice({ kind: 'ok', text: 'Saved folder settings to neha_folders.json.' });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setNotice({ kind: 'err', text: 'Unable to save folder settings.' });
    } finally {
      setBusy(false);
    }
  }

  const groupFiles = architectureFiles.filter((f) => f.group === activeFolderGroup);
  const selectedFile =
    architectureFiles.find((f) => f.path === selectedFilePath) ?? groupFiles[0] ?? null;

  const liveConfigCode = JSON.stringify(
    {
      automationEngine: {
        enabled: customConfig?.automation ?? false,
        approvalGuard: 'LOCKED_ON',
        activeRules: rules.map((r) => ({
          id: r.id,
          name: r.name,
          trigger: `${r.triggerType}:${r.triggerValue}`,
          action: r.actionType,
          enabled: r.enabled,
        })),
      },
      folderSettings: folders ?? {
        windowsScriptsDir: winDir,
        androidWorkspaceDir: androidDir,
        exportsDir,
        autoSaveDrafts,
        watchDraftsFolder,
        backupRetentionDays: retentionDays,
      },
    },
    null,
    2,
  );

  const displayedCode = codeTab === 'module' ? selectedFile?.code ?? '' : liveConfigCode;
  const displayedTitle =
    codeTab === 'module'
      ? `NEHA-AI/${selectedFile?.path ?? 'Select a file'}`
      : 'neha-data/neha_automation.json + neha_folders.json';

  async function handleCopyDisplayedCode() {
    if (!displayedCode) return;
    try {
      await navigator.clipboard.writeText(displayedCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard blocked in restricted browser contexts
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Automation Panel, Folder Settings &amp; Code Display
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage automated routines, workspace directories, and inspect which source files live in every folder.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start">
          <span
            title="Approval cannot be disabled"
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300"
          >
            <Lock className="h-3.5 w-3.5" />
            Approval Guard ON
          </span>
          <button
            type="button"
            disabled={busy || !customConfig}
            onClick={() => void handleToggleMasterAutomation()}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              customConfig?.automation
                ? 'bg-sky-600 text-white hover:bg-sky-700'
                : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Workflow className="h-3.5 w-3.5" />
            <span>Automation: {customConfig?.automation ? 'Enabled' : 'Disabled'}</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
            notice.kind === 'ok'
              ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
              : 'border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Top Grid: Automation Panel + Folder Settings */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Automation Panel */}
        <section className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Workflow className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Automation Routines ({rules.length})
              </h3>
            </div>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              neha_automation.json
            </span>
          </div>

          <form
            onSubmit={handleAddRule}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3"
          >
            <input
              type="text"
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              placeholder="Routine name (e.g. Evening LED Cue)"
              className="sm:col-span-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <select
              aria-label="Trigger type"
              value={triggerType}
              onChange={(e) => setTriggerType(e.target.value as AutomationTriggerType)}
              className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="voice">voice</option>
              <option value="schedule">schedule</option>
              <option value="event">event</option>
            </select>
            <input
              type="text"
              value={triggerValue}
              onChange={(e) => setTriggerValue(e.target.value)}
              placeholder="Phrase / HH:MM"
              className="sm:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <select
              aria-label="Automation action"
              value={actionType}
              onChange={(e) => setActionType(e.target.value as AutomationActionType)}
              className="sm:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="speak">Speak Voice</option>
              <option value="backup">Create Backup</option>
              <option value="led_on">Arduino LED ON</option>
              <option value="led_off">Arduino LED OFF</option>
              <option value="sync_memory">Sync Memory/Drafts</option>
            </select>
            <input
              type="text"
              value={actionPayload}
              onChange={(e) => setActionPayload(e.target.value)}
              placeholder="Action message or target folder (optional)"
              className="sm:col-span-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !ruleName.trim() || !triggerValue.trim()}
              className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Rule
            </button>
          </form>

          {loading ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Loading automation rules...</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              {rules.map((rule) => (
                <div
                  key={rule.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {rule.name}
                      </span>
                      <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:text-slate-300">
                        {rule.triggerType}: {rule.triggerValue}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Action: <code className="font-mono">{rule.actionType}</code> ·{' '}
                      {rule.actionPayload} · Runs: {rule.runCount}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRunRule(rule)}
                      className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 cursor-pointer"
                    >
                      <Play className="h-3 w-3" />
                      Run
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleRule(rule)}
                      className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold cursor-pointer ${
                        rule.enabled
                          ? 'bg-emerald-600 text-white'
                          : 'border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {rule.enabled ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteRule(rule.id)}
                      aria-label={`Delete ${rule.name}`}
                      className="rounded-md p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Folder Settings */}
        <section className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FolderCog className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Folder Settings
              </h3>
            </div>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              neha_folders.json
            </span>
          </div>

          {folders && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-1.5 text-[11px] font-mono">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Drafts Folder:</span>
                <span className="text-slate-900 dark:text-slate-100 truncate">
                  {folders.counts.draftFiles} files · {folders.resolvedPaths.draftsDir}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Backups Folder:</span>
                <span className="text-slate-900 dark:text-slate-100 truncate">
                  {folders.counts.backupFiles} snapshots · {folders.resolvedPaths.backupsDir}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">HUD Folder:</span>
                <span className="text-slate-900 dark:text-slate-100 truncate">
                  {folders.resolvedPaths.graphicsDir}
                </span>
              </div>
            </div>
          )}

          <form onSubmit={handleSaveFolders} className="space-y-3 text-xs">
            <div>
              <label
                htmlFor="folder-win"
                className="block font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Windows-PC Scripts Folder
              </label>
              <input
                id="folder-win"
                type="text"
                value={winDir}
                onChange={(e) => setWinDir(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="folder-android"
                className="block font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Android Kotlin Folder
              </label>
              <input
                id="folder-android"
                type="text"
                value={androidDir}
                onChange={(e) => setAndroidDir(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="folder-exports"
                  className="block font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Exports Folder
                </label>
                <input
                  id="folder-exports"
                  type="text"
                  value={exportsDir}
                  onChange={(e) => setExportsDir(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="folder-retention"
                  className="block font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Backup Retention (Days)
                </label>
                <input
                  id="folder-retention"
                  type="number"
                  min={1}
                  max={365}
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(Number(e.target.value) || 30)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-slate-600 dark:text-slate-400">Auto-Save Code Drafts</span>
              <button
                type="button"
                onClick={() => setAutoSaveDrafts((v) => !v)}
                className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold cursor-pointer ${
                  autoSaveDrafts
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                {autoSaveDrafts ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-400">Watch Drafts Folder</span>
              <button
                type="button"
                onClick={() => setWatchDraftsFolder((v) => !v)}
                className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold cursor-pointer ${
                  watchDraftsFolder
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                {watchDraftsFolder ? 'ON' : 'OFF'}
              </button>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              Save Folder Settings
            </button>
          </form>
        </section>
      </div>

      {/* Bottom: Folder Explorer & Live Code Display */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Folder-Wise Code Display ({architectureFiles.length} Blueprints)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Select any folder to see which files live inside it and inspect the live source code.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => setCodeTab('module')}
              className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                codeTab === 'module'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Module Source Code
            </button>
            <button
              type="button"
              onClick={() => setCodeTab('config')}
              className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                codeTab === 'config'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Live Automation &amp; Folder JSON
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Folder & File Picker */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 p-3 space-y-3">
            <div className="grid grid-cols-2 gap-1.5">
              {FOLDER_GROUPS.map((group) => {
                const count = architectureFiles.filter((f) => f.group === group).length;
                const active = activeFolderGroup === group;
                return (
                  <button
                    key={group}
                    type="button"
                    onClick={() => {
                      setActiveFolderGroup(group);
                      setCodeTab('module');
                      const first = architectureFiles.find((f) => f.group === group);
                      if (first) setSelectedFilePath(first.path);
                    }}
                    className={`flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-sky-500/60 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{group}</span>
                    </span>
                    <span className="font-mono text-[10px] opacity-75">{count}</span>
                  </button>
                );
              })}
            </div>

            <ul className="max-h-[340px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-lg">
              {groupFiles.map((file) => {
                const isSelected = selectedFile?.path === file.path && codeTab === 'module';
                return (
                  <li key={file.path}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFilePath(file.path);
                        setCodeTab('module');
                      }}
                      className={`w-full px-3 py-2 text-left text-xs font-mono transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 font-semibold'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {file.path}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Code Display Viewer */}
          <div className="lg:col-span-8 flex flex-col">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {displayedTitle}
                </div>
                {codeTab === 'module' && selectedFile && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {selectedFile.summary}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => void handleCopyDisplayedCode()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
              >
                {copiedCode ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Code</span>
                  </>
                )}
              </button>
            </div>

            <pre className="max-h-[420px] overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
              <code>{displayedCode}</code>
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
