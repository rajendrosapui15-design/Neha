import { useState, useEffect, useRef, type FormEvent } from 'react';
import {
  Play,
  ShieldAlert,
  CheckCircle2,
  Ban,
  Clock,
  Terminal,
  Smartphone,
  Monitor,
  ArrowLeftRight,
  BellRing,
  Sparkles,
  Volume2,
  Lightbulb,
  BatteryCharging,
  BatteryFull,
  BatteryMedium,
  BatteryLow,
  BatteryWarning,
  RefreshCw,
  Thermometer,
  Zap,
} from 'lucide-react';
import type {
  AllowedApp,
  BridgeCommandAction,
  BridgeDeviceRole,
  DeviceBatteryStatus,
  LaunchRecord,
} from '../types/NEHA';
import type { DeviceBridgeController } from '../lib/useDeviceBridge';
import { ApiError, nehaApi } from '../lib/api';

function formatBatteryDuration(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return null;
  const totalMins = Math.round(seconds / 60);
  if (totalMins < 1) return '<1m';
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours === 0) return `${mins}m`;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

function getBatteryHealthSummary(battery?: DeviceBatteryStatus | null): {
  label: string;
  tone: 'emerald' | 'amber' | 'red' | 'sky' | 'slate';
} {
  if (!battery) {
    return { label: 'Awaiting Sync', tone: 'slate' };
  }
  if (!battery.supported || battery.levelPercent === null) {
    return { label: 'Telemetry Unavailable', tone: 'slate' };
  }
  switch (battery.health) {
    case 'good':
      return { label: 'Good', tone: 'emerald' };
    case 'low':
      return { label: 'Low Battery', tone: 'amber' };
    case 'critical':
      return { label: 'Critical', tone: 'red' };
    case 'overheat':
      return { label: 'Overheating', tone: 'red' };
    case 'over_voltage':
      return { label: 'Over Voltage', tone: 'red' };
    case 'dead':
      return { label: 'Dead Cell', tone: 'red' };
    case 'cold':
      return { label: 'Cold', tone: 'sky' };
    default:
      return { label: 'Unknown', tone: 'slate' };
  }
}

interface DeviceLauncherViewProps {
  token: string;
  apps: AllowedApp[];
  logs: LaunchRecord[];
  bridge?: DeviceBridgeController;
  initialLaunchRequest?: { name: string; nonce: number } | null;
  onConsumeLaunchRequest?: () => void;
  onRefresh: () => Promise<void>;
  onUnauthorized: () => void;
}

export function DeviceLauncherView({
  token,
  apps,
  logs,
  bridge,
  initialLaunchRequest,
  onConsumeLaunchRequest,
  onRefresh,
  onUnauthorized,
}: DeviceLauncherViewProps) {
  const [platformFilter, setPlatformFilter] = useState<'all' | 'Windows-PC' | 'Android'>('all');
  const [remoteTarget, setRemoteTarget] = useState<BridgeDeviceRole>(() =>
    bridge?.deviceRole === 'mobile' ? 'pc' : 'mobile',
  );
  const [remoteSpeech, setRemoteSpeech] = useState('');
  const [bridgeBusy, setBridgeBusy] = useState(false);
  const [batteryBusy, setBatteryBusy] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    app: string;
    label: string;
    platform: string;
    executable: string;
  } | null>(null);
  const [customAppName, setCustomAppName] = useState('');
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [busyApp, setBusyApp] = useState<string | null>(null);
  const lastConsumedNonceRef = useRef<number | null>(null);

  const mobileDevices = (bridge?.presence.devices ?? [])
    .filter((d) => d.role === 'mobile')
    .sort((a, b) => {
      const aAndroid = /android/i.test(a.deviceName) ? 1 : 0;
      const bAndroid = /android/i.test(b.deviceName) ? 1 : 0;
      return bAndroid - aAndroid;
    });
  const primaryAndroidDevice = mobileDevices[0] ?? null;

  const filteredApps = apps.filter((app) =>
    platformFilter === 'all' ? true : app.platform === platformFilter,
  );

  async function requestLaunch(appId: string, confirmed: boolean) {
    setBusyApp(appId);
    setFeedback(null);
    try {
      const res = await nehaApi.launchApp(token, appId, confirmed);
      setPendingConfirm(null);
      setFeedback({
        kind: 'success',
        text: `Dispatched ${String(res.label || appId)} (${String(res.executable || appId)})`,
      });
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          onUnauthorized();
          return;
        }
        if (err.status === 409) {
          setPendingConfirm({
            app: String(err.payload.app || appId),
            label: String(err.payload.label || appId),
            platform: String(err.payload.platform || 'Windows-PC'),
            executable: String(err.payload.executable || appId),
          });
          setFeedback({
            kind: 'warning',
            text: `409 Confirmation required for "${appId}". Confirm below to dispatch.`,
          });
          await onRefresh();
          return;
        }
        if (err.status === 403) {
          setPendingConfirm(null);
          setFeedback({
            kind: 'error',
            text: `403 App not allowed: "${appId}" is outside the server allowlist.`,
          });
          await onRefresh();
          return;
        }
        setFeedback({ kind: 'error', text: err.message });
      }
    } finally {
      setBusyApp(null);
    }
  }

  useEffect(() => {
    if (!initialLaunchRequest || !initialLaunchRequest.name) return;
    if (lastConsumedNonceRef.current === initialLaunchRequest.nonce) return;
    lastConsumedNonceRef.current = initialLaunchRequest.nonce;
    void requestLaunch(initialLaunchRequest.name, false);
    onConsumeLaunchRequest?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialLaunchRequest]);

  useEffect(() => {
    if (!bridge) return;
    setRemoteTarget(bridge.deviceRole === 'mobile' ? 'pc' : 'mobile');
  }, [bridge?.deviceRole]);

  useEffect(() => {
    if (!bridge) return;
    void bridge.refreshBridge();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function dispatchRemoteOrder(
    action: BridgeCommandAction,
    payload: Record<string, string>,
    targetOverride?: BridgeDeviceRole,
  ) {
    if (!bridge) return;
    const target = targetOverride ?? remoteTarget;
    setBridgeBusy(true);
    setFeedback(null);
    try {
      const cmd = await bridge.sendCommand({
        targetRole: target,
        action,
        payload,
      });
      if (cmd) {
        const targetLabel = target === 'pc' ? 'PC' : 'Mobile';
        setFeedback({
          kind: cmd.status === 'delivered' ? 'success' : 'warning',
          text:
            cmd.status === 'delivered'
              ? `Order "${action}" delivered live to ${targetLabel}.`
              : `Order "${action}" queued for ${targetLabel} (will execute automatically when ${targetLabel} connects).`,
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to send cross-device order.',
      });
    } finally {
      setBridgeBusy(false);
    }
  }

  async function handleFetchBatteryStatus() {
    if (!bridge) return;
    setBatteryBusy(true);
    setFeedback(null);
    try {
      const cmd = await bridge.refreshAndroidBattery();
      if (cmd) {
        setFeedback({
          kind: cmd.status === 'delivered' ? 'success' : 'warning',
          text:
            cmd.status === 'delivered'
              ? 'Requested live battery health status from connected Android device via device bridge.'
              : 'Battery status request queued for Android device.',
        });
      } else {
        setFeedback({
          kind: 'warning',
          text: 'Refreshed device bridge state. Connect an Android device as Mobile to stream battery health.',
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to fetch Android battery status.',
      });
    } finally {
      setBatteryBusy(false);
    }
  }

  function handleSendRemoteSpeech(e: FormEvent) {
    e.preventDefault();
    const msg = remoteSpeech.trim();
    if (!msg) return;
    setRemoteSpeech('');
    void dispatchRemoteOrder('speak', { text: msg });
  }

  function handleCustomPolicyTest(e: FormEvent) {
    e.preventDefault();
    if (!customAppName.trim()) return;
    void requestLaunch(customAppName.trim(), false);
  }

  return (
    <div className="space-y-6">
      {/* Cross-Device Mobile <-> PC Control Bridge */}
      {bridge && (
        <section className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                <ArrowLeftRight className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Mobile ↔ PC Live Control Bridge
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Open this workspace on both Mobile and PC with the same passcode — send orders either way via WebSocket ({bridge.connected ? 'Bridge Connected' : 'Reconnecting...'}).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-1">
                <button
                  type="button"
                  onClick={() => bridge.setDeviceRole('pc')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    bridge.deviceRole === 'pc'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" />
                  This is PC ({bridge.presence.pcOnline})
                </button>
                <button
                  type="button"
                  onClick={() => bridge.setDeviceRole('mobile')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    bridge.deviceRole === 'mobile'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  This is Mobile ({bridge.presence.mobileOnline})
                </button>
              </div>
            </div>
          </div>

          {/* Connected Android Device Battery Health Indicator */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  {(() => {
                    const bat = primaryAndroidDevice?.battery;
                    if (!primaryAndroidDevice || !bat?.supported || bat.levelPercent === null) {
                      return <Smartphone className="h-4 w-4 text-slate-400" />;
                    }
                    if (bat.charging) {
                      return <BatteryCharging className="h-4 w-4 text-emerald-500" />;
                    }
                    if (bat.health === 'critical' || bat.health === 'overheat' || bat.health === 'dead') {
                      return <BatteryWarning className="h-4 w-4 text-red-500" />;
                    }
                    if (bat.levelPercent >= 80) {
                      return <BatteryFull className="h-4 w-4 text-emerald-500" />;
                    }
                    if (bat.levelPercent >= 30) {
                      return <BatteryMedium className="h-4 w-4 text-sky-500" />;
                    }
                    return <BatteryLow className="h-4 w-4 text-amber-500" />;
                  })()}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Android Battery Health
                    </h3>
                    {primaryAndroidDevice ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        {primaryAndroidDevice.deviceName}
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Offline
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {primaryAndroidDevice
                      ? primaryAndroidDevice.battery?.updatedAt
                        ? `Last synced via device bridge at ${new Date(primaryAndroidDevice.battery.updatedAt).toLocaleTimeString()}`
                        : 'Connected to bridge · Waiting for battery telemetry'
                      : 'Connect your Android device as Mobile to monitor battery health'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={batteryBusy}
                onClick={() => void handleFetchBatteryStatus()}
                className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-sky-500 disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${batteryBusy ? 'animate-spin' : ''}`} />
                {batteryBusy ? 'Fetching...' : 'Fetch Status'}
              </button>
            </div>

            {primaryAndroidDevice ? (
              primaryAndroidDevice.battery &&
              primaryAndroidDevice.battery.supported &&
              primaryAndroidDevice.battery.levelPercent !== null ? (
                (() => {
                  const bat = primaryAndroidDevice.battery!;
                  const level = bat.levelPercent!;
                  const healthMeta = getBatteryHealthSummary(bat);
                  const etaSec = bat.charging ? bat.chargingTimeSec : bat.dischargingTimeSec;
                  const etaLabel = formatBatteryDuration(etaSec);
                  const barColor =
                    healthMeta.tone === 'red'
                      ? 'bg-red-500'
                      : healthMeta.tone === 'amber'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500';
                  const healthTextColor =
                    healthMeta.tone === 'red'
                      ? 'text-red-600 dark:text-red-400'
                      : healthMeta.tone === 'amber'
                        ? 'text-amber-600 dark:text-amber-400'
                        : healthMeta.tone === 'sky'
                          ? 'text-sky-600 dark:text-sky-400'
                          : healthMeta.tone === 'emerald'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-600 dark:text-slate-400';

                  return (
                    <div className="mt-3 space-y-2.5 border-t border-slate-200 dark:border-slate-800 pt-3">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Charge Level
                          </div>
                          <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {level}%
                          </div>
                        </div>

                        <div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Battery Health
                          </div>
                          <div className={`mt-0.5 text-xs font-semibold ${healthTextColor}`}>
                            {healthMeta.label}
                          </div>
                        </div>

                        <div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Power State
                          </div>
                          <div className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                            {bat.charging && <Zap className="h-3 w-3 text-amber-500" />}
                            <span>
                              {bat.charging
                                ? level === 100
                                  ? 'Full (Plugged In)'
                                  : 'Charging'
                                : 'Discharging'}
                            </span>
                            {etaLabel && (
                              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                ({etaLabel})
                              </span>
                            )}
                          </div>
                        </div>

                        <div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {bat.temperatureC !== null ? 'Temperature' : 'Bridge Source'}
                          </div>
                          <div className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                            {bat.temperatureC !== null ? (
                              <>
                                <Thermometer className="h-3 w-3 text-slate-400" />
                                <span className="font-mono tabular-nums">{bat.temperatureC}°C</span>
                              </>
                            ) : (
                              <span>
                                {bat.source === 'android-native'
                                  ? 'Android Native'
                                  : 'Web Battery API'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div
                        className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                        role="progressbar"
                        aria-valuenow={level}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label="Connected Android battery level"
                      >
                        <div
                          className={`h-full transition-all duration-300 ${barColor}`}
                          style={{ width: `${level}%` }}
                        />
                      </div>

                      {mobileDevices.length > 1 && (
                        <div className="pt-1 flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                          {mobileDevices.slice(1).map((dev) => (
                            <span key={dev.clientId} className="font-mono">
                              {dev.deviceName}:{' '}
                              {dev.battery?.supported && dev.battery.levelPercent !== null
                                ? `${dev.battery.levelPercent}% (${getBatteryHealthSummary(dev.battery).label})`
                                : 'Telemetry unavailable'}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div className="mt-3 border-t border-slate-200 dark:border-slate-800 pt-2.5 text-xs text-slate-500 dark:text-slate-400">
                  {primaryAndroidDevice.battery && !primaryAndroidDevice.battery.supported
                    ? `Connected browser on ${primaryAndroidDevice.deviceName} does not expose the Battery Status API. Use Chrome on Android or the native Android bridge client for live battery telemetry.`
                    : `Connected to ${primaryAndroidDevice.deviceName}. Click "Fetch Status" to request battery telemetry via the device bridge.`}
                </div>
              )
            ) : (
              <div className="mt-3 border-t border-slate-200 dark:border-slate-800 pt-2.5 text-xs text-slate-500 dark:text-slate-400">
                No Android device connected right now. Open this workspace on your Android phone with the same passcode (or switch a session to Mobile) to read real-time battery health.
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 space-y-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Send Remote Order To:
                </span>
                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
                  <button
                    type="button"
                    onClick={() => setRemoteTarget('pc')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      remoteTarget === 'pc'
                        ? 'bg-slate-900 dark:bg-sky-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Control PC ({bridge.presence.pcOnline} online)
                  </button>
                  <button
                    type="button"
                    onClick={() => setRemoteTarget('mobile')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      remoteTarget === 'mobile'
                        ? 'bg-slate-900 dark:bg-sky-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Control Mobile ({bridge.presence.mobileOnline} online)
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={bridgeBusy}
                  onClick={() =>
                    void dispatchRemoteOrder('open_tab', { tab: 'humanoid' })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-sky-500 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 text-sky-500" />
                  Open 3D Hologram
                </button>
                <button
                  type="button"
                  disabled={bridgeBusy}
                  onClick={() =>
                    void dispatchRemoteOrder('hologram_anim', { preset: 'dance' })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-sky-500 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
                  Hologram Dance
                </button>
                <button
                  type="button"
                  disabled={bridgeBusy}
                  onClick={() =>
                    void dispatchRemoteOrder('alarm', {
                      text:
                        remoteTarget === 'mobile'
                          ? 'Boss, পিসি থেকে মোবাইলে রিং পাঠানো হয়েছে!'
                          : 'Boss, মোবাইল থেকে পিসিতে অ্যালার্ট পাঠানো হয়েছে!',
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-sky-500 cursor-pointer"
                >
                  <BellRing className="h-3.5 w-3.5 text-amber-500" />
                  Ring / Alert {remoteTarget === 'pc' ? 'PC' : 'Mobile'}
                </button>
                <button
                  type="button"
                  disabled={bridgeBusy}
                  onClick={() =>
                    void dispatchRemoteOrder('launch_app', {
                      appId: remoteTarget === 'pc' ? 'calculator' : 'phone.camera',
                      confirmed: 'true',
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-sky-500 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5 text-sky-500" />
                  {remoteTarget === 'pc' ? 'Open Calculator on PC' : 'Open Camera on Mobile'}
                </button>
                <button
                  type="button"
                  disabled={bridgeBusy}
                  onClick={() =>
                    void dispatchRemoteOrder('launch_app', {
                      appId: remoteTarget === 'pc' ? 'vscode' : 'phone.dialer',
                      confirmed: 'true',
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-sky-500 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5 text-sky-500" />
                  {remoteTarget === 'pc' ? 'Open VS Code on PC' : 'Open Dialer on Mobile'}
                </button>
                <button
                  type="button"
                  disabled={bridgeBusy}
                  onClick={() =>
                    void dispatchRemoteOrder('open_url', {
                      url: 'https://www.youtube.com',
                      label: 'YouTube',
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-sky-500 cursor-pointer"
                >
                  Open YouTube on {remoteTarget === 'pc' ? 'PC' : 'Mobile'}
                </button>
                <button
                  type="button"
                  disabled={bridgeBusy}
                  onClick={() =>
                    void dispatchRemoteOrder('led', { command: 'turn on the led' })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-sky-500 cursor-pointer"
                >
                  <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
                  LED On ({remoteTarget === 'pc' ? 'PC' : 'Mobile'})
                </button>
              </div>

              <form onSubmit={handleSendRemoteSpeech} className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={remoteSpeech}
                  onChange={(e) => setRemoteSpeech(e.target.value)}
                  placeholder={
                    remoteTarget === 'pc'
                      ? 'Make PC Neha speak (e.g. Boss, আমি প্রস্তুত)...'
                      : 'Make Mobile Neha speak (e.g. Boss, ফোন চেক করুন)...'
                  }
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={bridgeBusy || !remoteSpeech.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Speak on {remoteTarget === 'pc' ? 'PC' : 'Mobile'}
                </button>
              </form>
            </div>

            <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Recent Cross-Device Orders
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {bridge.commands.length} logged
                </span>
              </div>
              {bridge.commands.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                  No remote orders yet. Use the controls or say &ldquo;পিসিতে ক্যালকুলেটর খোলো&rdquo; / &ldquo;মোবাইলে রিং দাও&rdquo;.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {bridge.commands.slice(0, 6).map((cmd) => (
                    <div
                      key={cmd.id}
                      className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {cmd.fromRole.toUpperCase()} → {cmd.targetRole.toUpperCase()} · {cmd.action}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 truncate">
                          {cmd.detail}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[10px] uppercase ${
                          cmd.status === 'executed'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : cmd.status === 'delivered'
                              ? 'text-sky-600 dark:text-sky-400'
                              : cmd.status === 'rejected'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {cmd.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Header + Segmented Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Allowlisted Device Launcher
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            POST /pc/launch · Two-step confirmation guard (409) and strict allowlist enforcement (403)
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 p-1 self-start">
          {(['all', 'Windows-PC', 'Android'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setPlatformFilter(tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                platformFilter === tab
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab === 'all' ? 'All Targets' : tab}
            </button>
          ))}
        </div>
      </div>

      {/* Confirmation Banner */}
      {pendingConfirm && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Confirm Launch: {pendingConfirm.label}
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Target: {pendingConfirm.platform} · Executable:{' '}
                <code className="font-mono">{pendingConfirm.executable}</code>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setPendingConfirm(null)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busyApp === pendingConfirm.app}
              onClick={() => void requestLaunch(pendingConfirm.app, true)}
              className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              Confirm & Launch
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
            feedback.kind === 'success'
              ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
              : feedback.kind === 'warning'
                ? 'border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                : 'border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Allowlisted Apps Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredApps.map((app) => (
          <div
            key={app.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{app.platform}</span>
                <span className="font-mono">{app.executable}</span>
              </div>
              <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                {app.label}
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {app.description}
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                id: {app.id}
              </span>
              <button
                type="button"
                disabled={busyApp === app.id}
                onClick={() => void requestLaunch(app.id, false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-sky-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                Launch
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Policy Guard Tester + Execution Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-slate-500 dark:text-slate-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Verify Allowlist Policy
            </h3>
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Test any application identifier against <code className="font-mono">/pc/launch</code>.
            Disallowed executables immediately return HTTP 403.
          </p>
          <form onSubmit={handleCustomPolicyTest} className="mt-4 space-y-3">
            <input
              type="text"
              value={customAppName}
              onChange={(e) => setCustomAppName(e.target.value)}
              placeholder="e.g. vscode or powershell"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!customAppName.trim() || busyApp !== null}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              Test Policy Request
            </button>
          </form>
        </div>

        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Launch Audit Log
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {logs.length} events
            </span>
          </div>

          {logs.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No launch requests recorded yet. Trigger any app above to inspect the 409 confirmation flow.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Target</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">Detail</th>
                    <th className="px-4 py-2.5 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {logs.slice(0, 10).map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {entry.app}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {entry.status === 'dispatched' && (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Dispatched
                          </span>
                        )}
                        {entry.status === 'awaiting_confirmation' && (
                          <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                            <Clock className="h-3.5 w-3.5" />
                            Confirmation Required
                          </span>
                        )}
                        {entry.status === 'blocked' && (
                          <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400">
                            <Ban className="h-3.5 w-3.5" />
                            Blocked
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">
                        {entry.detail}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {new Date(entry.timestamp).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
