import { useState, useEffect, useCallback } from 'react';
import {
  Bot,
  Laptop,
  Database,
  Code2,
  Blocks,
  RefreshCw,
  Sun,
  Moon,
  Lock,
  Menu,
  X,
  CheckCircle2,
  XCircle,
  Cpu,
  KeyRound,
  HeartPulse,
  Sparkles,
  ExternalLink,
  BellRing,
  Workflow,
  Download,
} from 'lucide-react';
import type {
  AllowedApp,
  ArchitectureFile,
  AuthStatus,
  BackupRecord,
  BridgeCommandRecord,
  BridgeDeviceRole,
  ChatTurn,
  CodeDraft,
  ComponentVersion,
  HealthResponse,
  LaunchRecord,
  LedState,
  MemoryItem,
  NehaCustomConfig,
  NehaCustomTheme,
  NehaStructuredMemory,
  NehaSystemConfig,
  PluginItem,
} from './types/NEHA';
import { ApiError, nehaApi } from './lib/api';
import { primeAudioPlayback, setFemaleVoicePreferred, speakText } from './lib/voiceEngine';
import { useDeviceBridge } from './lib/useDeviceBridge';
import { sendSerialLine } from './lib/webSerial';
import { AuthGateCard } from './components/AuthGateCard';
import { CommandConsoleView } from './components/CommandConsoleView';
import { DeviceLauncherView } from './components/DeviceLauncherView';
import { MemoryVaultView } from './components/MemoryVaultView';
import { CodingEngineView } from './components/CodingEngineView';
import { PluginsModulesView } from './components/PluginsModulesView';
import { UpdateSystemView } from './components/UpdateSystemView';
import { HardwareLedView } from './components/HardwareLedView';
import { HealthSystemView } from './components/HealthSystemView';
import { HumanoidView } from './components/HumanoidView';
import { ChangePasscodeModal } from './components/ChangePasscodeModal';
import { NehaDashboardView } from './components/NehaDashboardView';
import {
  InstallDevicesModal,
  OfflineIndicator,
  PWAInstallButton,
} from './components/InstallAppModal';
import type { HologramAnimationPreset } from './components/hologram/femaleHologramModel';

export type NavKey =
  | 'console'
  | 'automation'
  | 'humanoid'
  | 'health'
  | 'launcher'
  | 'hardware'
  | 'memory'
  | 'coding'
  | 'plugins'
  | 'updates';

const NAV_ITEMS: Array<{ key: NavKey; label: string; icon: typeof Bot }> = [
  { key: 'console', label: 'Command Console', icon: Bot },
  { key: 'automation', label: 'AI Automation', icon: Workflow },
  { key: 'humanoid', label: 'Humanoid HUD', icon: Sparkles },
  { key: 'health', label: 'Health & Hearing AI', icon: HeartPulse },
  { key: 'launcher', label: 'Device Launcher', icon: Laptop },
  { key: 'hardware', label: 'Arduino LED', icon: Cpu },
  { key: 'memory', label: 'Memory Vault', icon: Database },
  { key: 'coding', label: 'Coding Engine', icon: Code2 },
  { key: 'plugins', label: 'Installed Modules', icon: Blocks },
  { key: 'updates', label: 'Update & Backups', icon: RefreshCw },
];

export default function App() {
  const [activeTheme, setActiveTheme] = useState<NehaCustomTheme>('Holographic');
  const [activeNav, setActiveNav] = useState<NavKey>('console');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Session Bearer token held strictly in React state memory
  const [token, setToken] = useState<string | null>(null);
  const [authBooting, setAuthBooting] = useState(true);
  const [manualLock, setManualLock] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    configured: false,
    mode: 'unclaimed',
    securityConfig: {
      requirePassword: false,
      requirePasscode: false,
      startupLock: false,
    },
  });
  const [health, setHealth] = useState<HealthResponse | null>(null);

  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [plugins, setPlugins] = useState<PluginItem[]>([]);
  const [apps, setApps] = useState<AllowedApp[]>([]);
  const [launchLogs, setLaunchLogs] = useState<LaunchRecord[]>([]);
  const [drafts, setDrafts] = useState<CodeDraft[]>([]);
  const [versions, setVersions] = useState<ComponentVersion[]>([]);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [architectureFiles, setArchitectureFiles] = useState<ArchitectureFile[]>([]);
  const [ledState, setLedState] = useState<LedState | null>(null);
  const [nehaConfig, setNehaConfig] = useState<NehaSystemConfig | null>(null);
  const [nehaCustomConfig, setNehaCustomConfig] = useState<NehaCustomConfig | null>(null);
  const [structuredMemory, setStructuredMemory] = useState<NehaStructuredMemory | null>(null);

  const [pendingDraftSeed, setPendingDraftSeed] = useState<{
    filename: string;
    code: string;
  } | null>(null);
  const [pendingLaunchRequest, setPendingLaunchRequest] = useState<{
    name: string;
    nonce: number;
  } | null>(null);
  const [remoteHoloAnim, setRemoteHoloAnim] = useState<{
    preset: HologramAnimationPreset;
    nonce: number;
  } | null>(null);
  const [remoteBanner, setRemoteBanner] = useState<{
    title: string;
    detail: string;
    url?: string;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showPasscodeModal, setShowPasscodeModal] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('neha_notifications_enabled') !== 'false';
    } catch {
      return true;
    }
  });
  const [mobilePcSyncEnabled, setMobilePcSyncEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('neha_mobile_pc_sync') === 'true';
    } catch {
      return false;
    }
  });

  function handleToggleNotifications(enabled: boolean) {
    setNotificationsEnabled(enabled);
    try {
      window.localStorage.setItem('neha_notifications_enabled', String(enabled));
    } catch {
      // Ignore storage errors
    }
  }

  function handleToggleMobilePcSync(enabled: boolean) {
    setMobilePcSyncEnabled(enabled);
    try {
      window.localStorage.setItem('neha_mobile_pc_sync', String(enabled));
    } catch {
      // Ignore storage errors
    }
  }

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.nehaTheme = activeTheme;
    if (activeTheme !== 'Light') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [activeTheme]);

  const refreshPublicState = useCallback(async () => {
    try {
      const [h, a, arch] = await Promise.all([
        nehaApi.getHealth(),
        nehaApi.getAuthStatus(),
        nehaApi.getArchitecture(),
      ]);
      setHealth(h);
      setAuthStatus(a);
      setArchitectureFiles(arch.files);

      const sec = a.securityConfig;
      const directAllowed =
        a.mode !== 'env' &&
        sec !== undefined &&
        !sec.requirePassword &&
        !sec.requirePasscode &&
        !sec.startupLock;

      if (directAllowed && !manualLock) {
        try {
          const direct = await nehaApi.startDirectSession();
          setToken((prev) => prev || direct.token);
        } catch {
          // Fall back to AuthGateCard if direct launch is unavailable
        }
      }
    } catch {
      setHealth(null);
    } finally {
      setAuthBooting(false);
    }
  }, [manualLock]);

  const applyNehaConfig = useCallback((cfg: NehaSystemConfig) => {
    setNehaConfig(cfg);
    setFemaleVoicePreferred(cfg.voice === 'female');
  }, []);

  const applyNehaCustomConfig = useCallback((custom: NehaCustomConfig) => {
    setNehaCustomConfig(custom);
    setActiveTheme(custom.theme);
    setFemaleVoicePreferred(custom.voice.toLowerCase() === 'female');
  }, []);

  const refreshProtectedData = useCallback(async (activeToken: string) => {
    try {
      const [memRes, pluginRes, pcRes, draftsRes, updRes, ledRes, cfgRes, customRes, structRes] =
        await Promise.all([
          nehaApi.getMemories(activeToken),
          nehaApi.getPlugins(activeToken),
          nehaApi.getPcApps(activeToken),
          nehaApi.getDrafts(activeToken),
          nehaApi.getUpdateStatus(activeToken),
          nehaApi.getLedState(activeToken),
          nehaApi.getNehaConfig(activeToken),
          nehaApi.getNehaCustomConfig(activeToken),
          nehaApi.getNehaStructuredMemory(activeToken),
        ]);
      setMemories(memRes.items);
      setPlugins(pluginRes);
      setApps(pcRes.apps);
      setLaunchLogs(pcRes.logs);
      setDrafts(draftsRes.drafts);
      setVersions(updRes.versions);
      setBackups(updRes.backups);
      setLedState(ledRes);
      applyNehaConfig(cfgRes);
      applyNehaCustomConfig(customRes);
      setStructuredMemory(structRes);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setToken(null);
      }
    }
  }, [applyNehaConfig, applyNehaCustomConfig]);

  useEffect(() => {
    void refreshPublicState();
  }, [refreshPublicState]);

  useEffect(() => {
    const onGesture = () => {
      primeAudioPlayback();
    };
    window.addEventListener('pointerdown', onGesture, { once: true });
    window.addEventListener('keydown', onGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, []);

  useEffect(() => {
    if (token) {
      void refreshProtectedData(token);
    }
  }, [token, refreshProtectedData]);

  function showNotice(message: string) {
    setToast(message);
    setTimeout(() => setToast(null), 4000);
  }

  function playAttentionChime() {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      [880, 1174.66].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.14);
        gain.gain.setValueAtTime(0.001, now + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.14 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.14);
        osc.stop(now + idx * 0.14 + 0.3);
      });
      window.setTimeout(() => {
        void ctx.close().catch(() => {});
      }, 900);
    } catch {
      // Ignore audio chime failure when browser audio is not yet unlocked
    }
  }

  const handleIncomingBridgeCommand = useCallback(
    async (command: BridgeCommandRecord): Promise<{ ok: boolean; detail?: string }> => {
      const senderLabel = command.fromRole === 'mobile' ? 'Mobile' : 'PC';
      const defaultLocale = /[\u0980-\u09FF]/.test(JSON.stringify(command.payload))
        ? 'bn-IN'
        : 'en-IN';

      if (command.action === 'speak') {
        const text = command.payload.text || '';
        const locale = command.payload.locale || defaultLocale;
        showNotice(`${senderLabel} order — Speak: ${text}`);
        void speakText(text, locale, { token: token || undefined });
        return { ok: true, detail: `Spoke "${text.slice(0, 48)}"` };
      }

      if (command.action === 'notify' || command.action === 'alarm') {
        const text = command.payload.text || 'Attention alert, Boss!';
        if (notificationsEnabled || command.action === 'alarm') {
          playAttentionChime();
          setRemoteBanner({
            title: command.action === 'alarm' ? `${senderLabel} Ring / Alarm` : `Order from ${senderLabel}`,
            detail: text,
          });
          showNotice(`${senderLabel}: ${text}`);
        }
        void speakText(
          command.action === 'alarm'
            ? `Boss, ${senderLabel === 'Mobile' ? 'মোবাইল' : 'পিসি'} থেকে অ্যালার্ট এসেছে। ${text}`
            : text,
          defaultLocale,
          { token: token || undefined },
        );
        return { ok: true, detail: `Alert displayed: ${text.slice(0, 48)}` };
      }

      if (command.action === 'open_tab') {
        const tab = (command.payload.tab || 'console') as NavKey;
        setActiveNav(tab);
        showNotice(`${senderLabel} opened workspace tab: ${tab}`);
        void speakText(
          `Boss, ${senderLabel === 'Mobile' ? 'মোবাইল' : 'পিসি'} অর্ডারে ${tab} খোলা হয়েছে।`,
          'bn-IN',
          { token: token || undefined },
        );
        return { ok: true, detail: `Opened tab ${tab}` };
      }

      if (command.action === 'hologram_anim') {
        const preset = (command.payload.preset || 'wave') as HologramAnimationPreset;
        setActiveNav('humanoid');
        setRemoteHoloAnim({ preset, nonce: Date.now() });
        showNotice(`${senderLabel} triggered 3D Hologram: ${preset}`);
        void speakText(`Boss, থ্রিডি হলোগ্রাম ${preset} অ্যানিমেশন চালু হয়েছে।`, 'bn-IN', {
          token: token || undefined,
        });
        return { ok: true, detail: `Hologram animation ${preset}` };
      }

      if (command.action === 'set_theme') {
        const theme = (command.payload.theme || 'Holographic') as NehaCustomTheme;
        setActiveTheme(theme);
        if (token) {
          void nehaApi.updateNehaCustomConfig(token, { theme }).then(setNehaCustomConfig).catch(() => {});
        }
        showNotice(`${senderLabel} switched theme to ${theme}`);
        void speakText(`Boss, ${theme} থিম চালু করা হয়েছে।`, 'bn-IN', {
          token: token || undefined,
        });
        return { ok: true, detail: `Switched theme to ${theme}` };
      }

      if (command.action === 'open_url') {
        const url = command.payload.url || '';
        const label = command.payload.label || url;
        playAttentionChime();
        if (url && /^https?:\/\//i.test(url)) {
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
        }
        setRemoteBanner({
          title: `${senderLabel} opened ${label}`,
          detail: `Launched ${label} directly`,
          url,
        });
        showNotice(`${senderLabel} opened: ${label}`);
        void speakText(`Boss, সরাসরি ${label} ওপেন করা হয়েছে।`, 'bn-IN', {
          token: token || undefined,
        });
        return { ok: true, detail: `Opened ${label}` };
      }

      if (command.action === 'led') {
        const cmd = command.payload.command === 'turn off the led' ? 'turn off the led' : 'turn on the led';
        const sentUsb = await sendSerialLine(cmd);
        if (token) {
          await nehaApi.sendLedCommand(
            token,
            cmd,
            sentUsb ? 'web-serial' : 'relay',
            sentUsb ? 'USB-Serial' : 'COM3',
          );
          await refreshProtectedData(token);
        }
        showNotice(`${senderLabel} triggered LED: ${cmd}`);
        void speakText(
          cmd === 'turn on the led' ? 'Boss, এলইডি লাইট অন করেছি।' : 'Boss, এলইডি লাইট অফ করেছি।',
          'bn-IN',
          { token: token || undefined },
        );
        return { ok: true, detail: `LED ${cmd}` };
      }

      if (command.action === 'launch_app') {
        const appId = command.payload.appId || '';
        const label = command.payload.label || appId;
        if (token) {
          try {
            await nehaApi.launchApp(token, appId, true);
            await refreshProtectedData(token);
            showNotice(`${senderLabel} launched ${label}`);
            void speakText(`Boss, ${label} সরাসরি চালু করা হয়েছে।`, 'bn-IN', {
              token: token || undefined,
            });
            return { ok: true, detail: `Dispatched ${label}` };
          } catch {
            // Fall through to launcher view if allowlist rejected
          }
        }
        setPendingLaunchRequest({ name: appId, nonce: Date.now() });
        setActiveNav('launcher');
        showNotice(`${senderLabel} requested launch: ${label}`);
        void speakText(
          `Boss, ${senderLabel === 'Mobile' ? 'মোবাইল' : 'পিসি'} থেকে ${label} খোলার অর্ডার এসেছে।`,
          'bn-IN',
          { token: token || undefined },
        );
        return { ok: true, detail: `Opened launcher guard for ${label}` };
      }

      return { ok: false, detail: 'Unsupported action' };
    },
    [notificationsEnabled, refreshProtectedData, token],
  );

  const bridge = useDeviceBridge(token, handleIncomingBridgeCommand);

  async function handleRunSuggestedCommand(
    command: NonNullable<ChatTurn['suggestedCommand']>,
  ) {
    if (!token) return;
    if (command.type === 'memory' && command.payload.note) {
      await nehaApi.addMemory(token, command.payload.note, 'general');
      await refreshProtectedData(token);
      showNotice('Saved note to Memory Vault.');
      return;
    }
    if (command.type === 'draft') {
      setPendingDraftSeed({
        filename: command.payload.filename || 'draft.py',
        code: command.payload.code || '',
      });
      setActiveNav('coding');
      return;
    }
    if (command.type === 'launch') {
      const targetName = command.payload.name?.trim();
      if (!targetName) {
        setActiveNav('launcher');
        return;
      }
      if (command.payload.confirmed === 'true') {
        try {
          const res = await nehaApi.launchApp(token, targetName, true);
          await refreshProtectedData(token);
          showNotice(`Dispatched ${String(res.label || targetName)} (${String(res.executable || targetName)}).`);
          return;
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            setToken(null);
            return;
          }
          if (err instanceof ApiError && err.status === 403) {
            showNotice(`Blocked: "${targetName}" is not on the server allowlist.`);
          }
        }
      }
      setPendingLaunchRequest({ name: targetName, nonce: Date.now() });
      setActiveNav('launcher');
    }
  }

  const currentNavLabel = NAV_ITEMS.find((n) => n.key === activeNav)?.label ?? 'Command Console';
  const showAuthGate = !token && activeNav !== 'plugins' && activeNav !== 'humanoid';

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            Neha AI
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Primary Workspace Navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveNav(item.key);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 dark:text-slate-400 space-y-2.5">
          <div>
            <div className="font-medium text-slate-700 dark:text-slate-300">
              Cross-Platform Suite
            </div>
            <div>Android · Windows-PC · AI-BRAIN</div>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowInstallModal(true);
              setMobileMenuOpen(false);
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-sky-500 hover:text-sky-600 dark:hover:text-sky-400 transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Install Mobile &amp; Windows
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 dark:text-slate-400 hidden sm:inline whitespace-nowrap">
                Workspace
              </span>
              <span className="text-slate-400 dark:text-slate-600 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 text-xs">
              {health?.status === 'online' ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    API Online
                  </span>
                </>
              ) : (
                <>
                  <XCircle className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                  <span className="text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    API Offline
                  </span>
                </>
              )}
            </div>

            <PWAInstallButton onOpenInstallCenter={() => setShowInstallModal(true)} />

            {token && (
              <select
                aria-label="This Device Role"
                value={bridge.deviceRole}
                onChange={(e) => {
                  const nextRole = e.target.value as BridgeDeviceRole;
                  bridge.setDeviceRole(nextRole);
                  showNotice(
                    `This device is now registered as ${nextRole === 'mobile' ? 'Mobile' : 'PC'}.`,
                  );
                }}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:border-sky-500 focus:outline-none cursor-pointer"
              >
                <option value="pc">
                  Device: PC ({bridge.presence.pcOnline} PC · {bridge.presence.mobileOnline} Mobile)
                </option>
                <option value="mobile">
                  Device: Mobile ({bridge.presence.mobileOnline} Mobile · {bridge.presence.pcOnline} PC)
                </option>
              </select>
            )}

            <select
              aria-label="Workspace Theme"
              value={activeTheme}
              onChange={(e) => {
                const nextTheme = e.target.value as NehaCustomTheme;
                setActiveTheme(nextTheme);
                if (token) {
                  void nehaApi
                    .updateNehaCustomConfig(token, { theme: nextTheme })
                    .then((updated) => {
                      setNehaCustomConfig(updated);
                      showNotice(`Theme switched to ${updated.theme}.`);
                    })
                    .catch(() => {
                      // Theme still active visually in workspace
                    });
                }
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:border-sky-500 focus:outline-none cursor-pointer"
            >
              <option value="Holographic">Theme: Holographic</option>
              <option value="Iron Man">Theme: Iron Man</option>
              <option value="Cyberpunk">Theme: Cyberpunk</option>
              <option value="Aurora">Theme: Aurora</option>
              <option value="Dark">Theme: Dark</option>
              <option value="Light">Theme: Light</option>
            </select>

            <button
              type="button"
              onClick={() => {
                const nextTheme: NehaCustomTheme = activeTheme === 'Light' ? 'Holographic' : 'Light';
                setActiveTheme(nextTheme);
                if (token) {
                  void nehaApi.updateNehaCustomConfig(token, { theme: nextTheme }).then(setNehaCustomConfig).catch(() => {});
                }
              }}
              aria-label={activeTheme !== 'Light' ? 'Switch to light theme' : 'Switch to holographic theme'}
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {activeTheme !== 'Light' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {token && (
              <button
                type="button"
                onClick={() => setShowPasscodeModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Security &amp; Lock
              </button>
            )}

            {token && (
              <button
                type="button"
                onClick={() => {
                  setManualLock(true);
                  setToken(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5" />
                Lock Session
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {remoteBanner && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 text-xs">
                <BellRing className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {remoteBanner.title}:{' '}
                  </span>
                  <span className="text-slate-700 dark:text-slate-300">{remoteBanner.detail}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {remoteBanner.url && (
                  <a
                    href={remoteBanner.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setRemoteBanner(null)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 transition-colors"
                  >
                    <span>Open Link</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setRemoteBanner(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {toast && (
            <div
              role="status"
              className="mb-5 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300"
            >
              {toast}
            </div>
          )}

          {showAuthGate && authBooting ? (
            <div className="mx-auto max-w-lg py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              Opening Neha AI dashboard...
            </div>
          ) : showAuthGate ? (
            <AuthGateCard
              authStatus={authStatus}
              onAuthenticated={(newToken) => {
                primeAudioPlayback();
                setManualLock(false);
                setToken(newToken);
              }}
              onAuthStatusChange={refreshPublicState}
            />
          ) : (
            <>
              {activeNav === 'console' && token && (
                <CommandConsoleView
                  token={token}
                  memories={memories}
                  plugins={plugins}
                  allowedApps={apps}
                  customConfig={nehaCustomConfig}
                  bridge={bridge}
                  onCustomConfigUpdated={applyNehaCustomConfig}
                  onOpenHumanoid={() => setActiveNav('humanoid')}
                  onOpenPasscodeModal={() => setShowPasscodeModal(true)}
                  onNavigateTab={(tab) => setActiveNav(tab as NavKey)}
                  onRunSuggestedCommand={handleRunSuggestedCommand}
                  onHardwareUpdated={() => refreshProtectedData(token)}
                  onMemoriesUpdated={() => refreshProtectedData(token)}
                  onUnauthorized={() => setToken(null)}
                />
              )}

              {activeNav === 'automation' && token && (
                <NehaDashboardView
                  token={token}
                  health={health}
                  customConfig={nehaCustomConfig}
                  architectureFiles={architectureFiles}
                  bridge={bridge}
                  notificationsEnabled={notificationsEnabled}
                  mobilePcSyncEnabled={mobilePcSyncEnabled}
                  onToggleNotifications={handleToggleNotifications}
                  onToggleMobilePcSync={handleToggleMobilePcSync}
                  onCustomConfigUpdated={applyNehaCustomConfig}
                  onRunSuggestedCommand={handleRunSuggestedCommand}
                  onRefresh={() => refreshProtectedData(token)}
                  onUnauthorized={() => setToken(null)}
                />
              )}

              {activeNav === 'humanoid' && (
                <HumanoidView
                  activeTheme={activeTheme}
                  token={token}
                  alwaysOnMic={nehaCustomConfig?.alwaysOnMic ?? true}
                  remoteAnimRequest={remoteHoloAnim}
                />
              )}

              {activeNav === 'health' && token && (
                <HealthSystemView token={token} onUnauthorized={() => setToken(null)} />
              )}

              {activeNav === 'launcher' && token && (
                <DeviceLauncherView
                  token={token}
                  apps={apps}
                  logs={launchLogs}
                  bridge={bridge}
                  initialLaunchRequest={pendingLaunchRequest}
                  onConsumeLaunchRequest={() => setPendingLaunchRequest(null)}
                  onRefresh={() => refreshProtectedData(token)}
                  onUnauthorized={() => setToken(null)}
                />
              )}

              {activeNav === 'hardware' && token && (
                <HardwareLedView
                  token={token}
                  ledState={ledState}
                  onRefresh={() => refreshProtectedData(token)}
                  onUnauthorized={() => setToken(null)}
                />
              )}

              {activeNav === 'memory' && token && (
                <MemoryVaultView
                  token={token}
                  memories={memories}
                  nehaConfig={nehaConfig}
                  nehaCustomConfig={nehaCustomConfig}
                  structuredMemory={structuredMemory}
                  onConfigUpdated={(cfg) => {
                    applyNehaConfig(cfg);
                    showNotice('Neha system configuration saved.');
                  }}
                  onCustomConfigUpdated={(custom) => {
                    applyNehaCustomConfig(custom);
                    showNotice(`Saved Neha Custom Settings (${custom.theme} theme).`);
                  }}
                  onRefresh={() => refreshProtectedData(token)}
                  onUnauthorized={() => setToken(null)}
                />
              )}

              {activeNav === 'coding' && token && (
                <CodingEngineView
                  token={token}
                  drafts={drafts}
                  initialDraft={pendingDraftSeed}
                  onRefresh={() => refreshProtectedData(token)}
                  onUnauthorized={() => setToken(null)}
                />
              )}

              {activeNav === 'plugins' && (
                <PluginsModulesView
                  token={token}
                  plugins={plugins}
                  architectureFiles={architectureFiles}
                  onRefreshPlugins={async () => {
                    if (token) await refreshProtectedData(token);
                  }}
                  onUnauthorized={() => setToken(null)}
                />
              )}

              {activeNav === 'updates' && token && (
                <UpdateSystemView
                  token={token}
                  versions={versions}
                  backups={backups}
                  onRefresh={() => refreshProtectedData(token)}
                  onUnauthorized={() => setToken(null)}
                />
              )}
            </>
          )}
        </main>
      </div>

      {showPasscodeModal && token && (
        <ChangePasscodeModal
          token={token}
          authMode={authStatus.mode}
          securityConfig={authStatus.securityConfig}
          onSecurityConfigUpdated={(cfg) => {
            setAuthStatus((prev) => ({ ...prev, securityConfig: cfg }));
            showNotice(
              !cfg.requirePassword && !cfg.requirePasscode && !cfg.startupLock
                ? 'Startup lock disabled — Neha AI opens directly.'
                : 'Security lock settings updated.',
            );
          }}
          onClose={() => setShowPasscodeModal(false)}
          onPasscodeUpdated={(newToken) => {
            setToken(newToken);
            void refreshPublicState();
            showNotice('Passcode accepted & updated.');
          }}
          onUnauthorized={() => {
            setShowPasscodeModal(false);
            setToken(null);
          }}
        />
      )}
      {showInstallModal && (
        <InstallDevicesModal
          architectureFiles={architectureFiles}
          onOpenBlueprints={() => setActiveNav('plugins')}
          onClose={() => setShowInstallModal(false)}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
