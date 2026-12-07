import { useState, type FormEvent } from 'react';
import {
  Bot,
  Check,
  CheckCircle2,
  FolderCog,
  Laptop,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  Workflow,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ArchitectureFile,
  ChatTurn,
  HealthResponse,
  NehaCustomConfig,
} from '../types/NEHA';
import type { DeviceBridgeController } from '../lib/useDeviceBridge';
import { ApiError, nehaApi } from '../lib/api';
import { primeAudioPlayback, speakText, stopSpeaking } from '../lib/voiceEngine';
import { AutomationFoldersView } from './AutomationFoldersView';

interface NehaDashboardViewProps {
  token: string;
  health: HealthResponse | null;
  customConfig: NehaCustomConfig | null;
  architectureFiles: ArchitectureFile[];
  bridge: DeviceBridgeController;
  notificationsEnabled: boolean;
  mobilePcSyncEnabled: boolean;
  onToggleNotifications: (enabled: boolean) => void;
  onToggleMobilePcSync: (enabled: boolean) => void;
  onCustomConfigUpdated: (custom: NehaCustomConfig) => void;
  onRunSuggestedCommand: (command: NonNullable<ChatTurn['suggestedCommand']>) => Promise<void>;
  onRefresh: () => Promise<void>;
  onUnauthorized: () => void;
}

type DashboardSubTab = 'overview' | 'rules';

export function NehaDashboardView({
  token,
  health,
  customConfig,
  architectureFiles,
  bridge,
  notificationsEnabled,
  mobilePcSyncEnabled,
  onToggleNotifications,
  onToggleMobilePcSync,
  onCustomConfigUpdated,
  onRunSuggestedCommand,
  onRefresh,
  onUnauthorized,
}: NehaDashboardViewProps) {
  const [subTab, setSubTab] = useState<DashboardSubTab>('overview');
  const [message, setMessage] = useState('');
  const [reply, setReply] = useState('Hello Boss! আমি Neha AI।');
  const [translation, setTranslation] = useState<string | null>(null);
  const [replyLocale, setReplyLocale] = useState('bn-IN');
  const [history, setHistory] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<NonNullable<ChatTurn['suggestedCommand']> | null>(
    null,
  );
  const [permissionRequired, setPermissionRequired] = useState(true);
  const [settingsBusyKey, setSettingsBusyKey] = useState<string | null>(null);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);

  const voiceEnabled = customConfig?.alwaysOnSpeaker ?? true;
  const automationEnabled = customConfig?.automation ?? true;
  const isOnline = health?.status === 'online';

  async function askAI(e?: FormEvent) {
    if (e) e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || loading) return;

    primeAudioPlayback();
    setLoading(true);
    setPendingAction(null);
    setTranslation(null);

    try {
      const data = await nehaApi.chat(token, trimmed, history.slice(-10), 'auto');
      setReply(data.reply);
      setTranslation(data.translation);
      setReplyLocale(data.detectedLocale || 'bn-IN');
      setHistory((prev) =>
        [
          ...prev,
          { role: 'user' as const, content: trimmed },
          { role: 'assistant' as const, content: data.reply },
        ].slice(-12),
      );
      setMessage('');

      if (voiceEnabled && data.reply.trim()) {
        void speakText(data.reply, data.detectedLocale || 'bn-IN', { token });
      }

      if (data.suggestedCommand) {
        const requiresPrompt =
          permissionRequired || data.suggestedCommand.type === 'launch';
        if (requiresPrompt) {
          setPendingAction(data.suggestedCommand);
        } else {
          await onRunSuggestedCommand(data.suggestedCommand);
          setSettingsNotice(`Auto-executed "${data.suggestedCommand.label}" (Permission Guard OFF for notes/drafts).`);
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setReply('AI connection পাওয়া যাচ্ছে না। Server check করুন।');
    } finally {
      setLoading(false);
    }
  }

  async function handleApproveAction() {
    if (!pendingAction || actionBusy) return;
    setActionBusy(true);
    const current = pendingAction;
    try {
      const commandToRun: NonNullable<ChatTurn['suggestedCommand']> =
        current.type === 'launch'
          ? {
              ...current,
              payload: { ...current.payload, confirmed: 'true' },
            }
          : current;
      await onRunSuggestedCommand(commandToRun);
      setPendingAction(null);
      const okMsg = `Boss, "${current.label}" অনুমোদিত হয়েছে এবং সম্পন্ন করা হয়েছে।`;
      setReply(okMsg);
      setTranslation(null);
      if (voiceEnabled) {
        void speakText(okMsg, 'bn-IN', { token });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setSettingsNotice(err instanceof Error ? err.message : 'Unable to execute approved action.');
    } finally {
      setActionBusy(false);
    }
  }

  function handleRejectAction() {
    if (!pendingAction || actionBusy) return;
    const rejectedLabel = pendingAction.label;
    setPendingAction(null);
    const cancelMsg = `Boss, "${rejectedLabel}" অ্যাকশনটি বাতিল করা হয়েছে।`;
    setReply(cancelMsg);
    setTranslation(null);
    if (voiceEnabled) {
      void speakText(cancelMsg, 'bn-IN', { token });
    }
  }

  async function handleToggleVoice() {
    if (settingsBusyKey) return;
    const nextVal = !voiceEnabled;
    if (!nextVal) {
      stopSpeaking();
    } else {
      primeAudioPlayback();
    }
    setSettingsBusyKey('voice');
    setSettingsNotice(null);
    try {
      const updated = await nehaApi.updateNehaCustomConfig(token, { alwaysOnSpeaker: nextVal });
      onCustomConfigUpdated(updated);
      setSettingsNotice(`Voice output ${nextVal ? 'enabled' : 'muted'}.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setSettingsNotice(err instanceof Error ? err.message : 'Unable to update voice setting.');
    } finally {
      setSettingsBusyKey(null);
    }
  }

  async function handleToggleAutomation() {
    if (settingsBusyKey) return;
    const nextVal = !automationEnabled;
    setSettingsBusyKey('automation');
    setSettingsNotice(null);
    try {
      const updated = await nehaApi.updateNehaCustomConfig(token, { automation: nextVal });
      onCustomConfigUpdated(updated);
      setSettingsNotice(`Automation engine ${nextVal ? 'ON' : 'OFF'}.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setSettingsNotice(err instanceof Error ? err.message : 'Unable to update automation setting.');
    } finally {
      setSettingsBusyKey(null);
    }
  }

  function handleToggleNotifications() {
    const nextVal = !notificationsEnabled;
    onToggleNotifications(nextVal);
    setSettingsNotice(`Workspace notifications & chimes ${nextVal ? 'enabled' : 'muted'}.`);
  }

  function handleToggleMobilePC() {
    const nextVal = !mobilePcSyncEnabled;
    onToggleMobilePcSync(nextVal);
    setSettingsNotice(
      nextVal
        ? `Mobile + Windows PC sync active (${bridge.presence.pcOnline} PC · ${bridge.presence.mobileOnline} Mobile).`
        : 'Mobile + PC bridge sync paused for local-only mode.',
    );
  }

  function handleTogglePermission() {
    const nextVal = !permissionRequired;
    setPermissionRequired(nextVal);
    setSettingsNotice(
      nextVal
        ? 'Permission Guard ON — AI actions ask for Approve / Reject before execution.'
        : 'Permission Guard relaxed for notes/drafts (PC app launches remain safety-guarded).',
    );
  }

  const settingsRows = [
    {
      key: 'voice',
      label: 'Voice',
      description: 'Speak AI replies aloud via Neha neural/browser voice',
      enabled: voiceEnabled,
      busy: settingsBusyKey === 'voice',
      onToggle: handleToggleVoice,
    },
    {
      key: 'automation',
      label: 'Automation',
      description: 'Run scheduled, voice, and event-triggered workflows',
      enabled: automationEnabled,
      busy: settingsBusyKey === 'automation',
      onToggle: handleToggleAutomation,
    },
    {
      key: 'notifications',
      label: 'Notifications',
      description: 'Play attention chimes and display remote command alerts',
      enabled: notificationsEnabled,
      busy: false,
      onToggle: handleToggleNotifications,
    },
    {
      key: 'mobilePC',
      label: 'Mobile + PC Sync',
      description: `Bridge role: ${bridge.deviceRole.toUpperCase()} (${bridge.presence.pcOnline} PC · ${bridge.presence.mobileOnline} Mobile online)`,
      enabled: mobilePcSyncEnabled,
      busy: false,
      onToggle: handleToggleMobilePC,
    },
    {
      key: 'permission',
      label: 'Permission',
      description: 'Require Approve / Reject confirmation before running AI actions',
      enabled: permissionRequired,
      busy: false,
      onToggle: handleTogglePermission,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-sky-600 dark:text-sky-400 shrink-0" />
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              AI Automation Dashboard
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Command assistant with Approve/Reject execution guard and live Cloud + Local + Mobile/Windows controls.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-medium">
            {isOnline ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-slate-700 dark:text-slate-200 whitespace-nowrap">Online</span>
              </>
            ) : (
              <>
                <XCircle className="h-3.5 w-3.5 text-red-600 dark:text-red-400 shrink-0" />
                <span className="text-slate-700 dark:text-slate-200 whitespace-nowrap">Offline</span>
              </>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Automation dashboard views"
            className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'overview'}
              onClick={() => setSubTab('overview')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'overview'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              <Workflow className="h-3.5 w-3.5" />
              Assistant &amp; Controls
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'rules'}
              onClick={() => setSubTab('rules')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'rules'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              <FolderCog className="h-3.5 w-3.5" />
              Rules &amp; Folders
            </button>
          </div>
        </div>
      </div>

      {subTab === 'overview' ? (
        <>
          <section className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            {/* Left Panel: AI Assistant */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    AI Assistant
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    primeAudioPlayback();
                    void speakText(reply, replyLocale, { token });
                  }}
                  aria-label="Speak current reply"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Speak
                </button>
              </div>

              <div className="min-h-32 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2">
                <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap">
                  {reply}
                </p>
                {translation && (
                  <p className="border-t border-slate-200 dark:border-slate-800 pt-2 text-xs text-slate-500 dark:text-slate-400 whitespace-pre-wrap">
                    {translation}
                  </p>
                )}
              </div>

              <form onSubmit={askAI} className="flex gap-2">
                <input
                  type="text"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Boss, আমাকে একটি কমান্ড দিন..."
                  aria-label="Command for AI Assistant"
                  className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading || !message.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                  <span>{loading ? '...' : 'Send'}</span>
                </button>
              </form>

              {pendingAction && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-3"
                >
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="h-4 w-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Permission Required: {pendingAction.label}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Action type: <span className="font-mono">{pendingAction.type}</span> · Verified allowlist &amp; device controller guard active.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleApproveAction()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={handleRejectAction}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Right Panel: Automation Settings */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Automation Settings
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    bridge.setDeviceRole(bridge.deviceRole === 'mobile' ? 'pc' : 'mobile')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Laptop className="h-3.5 w-3.5" />
                  Role: {bridge.deviceRole.toUpperCase()}
                </button>
              </div>

              {settingsNotice && (
                <div
                  role="status"
                  className="rounded-lg border border-sky-200 dark:border-sky-800/70 bg-sky-50 dark:bg-sky-950/30 px-3 py-2 text-xs text-sky-800 dark:text-sky-200"
                >
                  {settingsNotice}
                </div>
              )}

              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {settingsRows.map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-4 py-3.5 first:pt-1 last:pb-1"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {row.label}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {row.description}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={row.busy}
                      aria-pressed={row.enabled}
                      onClick={() => void row.onToggle()}
                      className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                        row.enabled
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      {row.enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <footer className="border-t border-slate-200 dark:border-slate-800 pt-4 text-center text-xs text-slate-500 dark:text-slate-400">
            Neha AI · Cloud + Local AI · Mobile + Windows
          </footer>
        </>
      ) : (
        <AutomationFoldersView
          token={token}
          customConfig={customConfig}
          architectureFiles={architectureFiles}
          onCustomConfigUpdated={onCustomConfigUpdated}
          onRefresh={onRefresh}
          onUnauthorized={onUnauthorized}
        />
      )}
    </div>
  );
}
