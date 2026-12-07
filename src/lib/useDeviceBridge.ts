import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BridgeCommandAction,
  BridgeCommandRecord,
  BridgeDeviceRole,
  BridgePresenceSummary,
  DeviceBatteryHealth,
  DeviceBatteryStatus,
} from '../types/NEHA';
import { nehaApi } from './api';

interface BatteryManagerLike extends EventTarget {
  level: number;
  charging: boolean;
  chargingTime: number;
  dischargingTime: number;
}

type NavigatorWithBattery = Navigator & {
  getBattery?: () => Promise<BatteryManagerLike>;
};

export async function readBrowserBatteryStatus(): Promise<DeviceBatteryStatus> {
  const nowIso = new Date().toISOString();
  if (typeof navigator === 'undefined') {
    return {
      levelPercent: null,
      charging: null,
      chargingTimeSec: null,
      dischargingTimeSec: null,
      temperatureC: null,
      health: 'unknown',
      supported: false,
      source: 'unavailable',
      updatedAt: nowIso,
    };
  }

  const nav = navigator as NavigatorWithBattery;
  if (typeof nav.getBattery !== 'function') {
    return {
      levelPercent: null,
      charging: null,
      chargingTimeSec: null,
      dischargingTimeSec: null,
      temperatureC: null,
      health: 'unknown',
      supported: false,
      source: 'unavailable',
      updatedAt: nowIso,
    };
  }

  try {
    const manager = await nav.getBattery();
    const levelPercent = Math.max(0, Math.min(100, Math.round(manager.level * 100)));
    const charging = Boolean(manager.charging);
    const chargingTimeSec =
      Number.isFinite(manager.chargingTime) && manager.chargingTime >= 0
        ? Math.round(manager.chargingTime)
        : null;
    const dischargingTimeSec =
      Number.isFinite(manager.dischargingTime) && manager.dischargingTime >= 0
        ? Math.round(manager.dischargingTime)
        : null;

    let health: DeviceBatteryHealth = 'good';
    if (!charging && levelPercent <= 10) {
      health = 'critical';
    } else if (!charging && levelPercent <= 20) {
      health = 'low';
    }

    return {
      levelPercent,
      charging,
      chargingTimeSec,
      dischargingTimeSec,
      temperatureC: null,
      health,
      supported: true,
      source: 'web-battery-api',
      updatedAt: nowIso,
    };
  } catch {
    return {
      levelPercent: null,
      charging: null,
      chargingTimeSec: null,
      dischargingTimeSec: null,
      temperatureC: null,
      health: 'unknown',
      supported: false,
      source: 'unavailable',
      updatedAt: nowIso,
    };
  }
}

export function detectInitialDeviceRole(): BridgeDeviceRole {
  if (typeof navigator === 'undefined') return 'pc';
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
    return 'mobile';
  }
  return 'pc';
}

export function defaultDeviceLabel(role: BridgeDeviceRole): string {
  if (typeof navigator === 'undefined') {
    return role === 'mobile' ? 'Mobile Browser' : 'PC Browser';
  }
  const ua = navigator.userAgent || '';
  if (role === 'mobile') {
    if (/Android/i.test(ua)) return 'Android Mobile';
    if (/iPhone|iPad/i.test(ua)) return 'iOS Mobile';
    return 'Mobile Browser';
  }
  if (/Windows/i.test(ua)) return 'Windows PC';
  if (/Mac/i.test(ua)) return 'Mac Workstation';
  if (/Linux/i.test(ua)) return 'Linux PC';
  return 'PC Browser';
}

export interface DeviceBridgeController {
  deviceRole: BridgeDeviceRole;
  deviceName: string;
  connected: boolean;
  presence: BridgePresenceSummary;
  commands: BridgeCommandRecord[];
  setDeviceRole: (role: BridgeDeviceRole) => void;
  sendCommand: (input: {
    targetRole: BridgeDeviceRole;
    action: BridgeCommandAction;
    payload: Record<string, string>;
  }) => Promise<BridgeCommandRecord | null>;
  refreshBridge: () => Promise<void>;
  refreshAndroidBattery: () => Promise<BridgeCommandRecord | null>;
}

const MAX_CLIENT_COMMANDS = 40;

export function useDeviceBridge(
  token: string | null,
  onIncomingCommand: (
    command: BridgeCommandRecord,
  ) => Promise<{ ok: boolean; detail?: string } | void> | { ok: boolean; detail?: string } | void,
): DeviceBridgeController {
  const [deviceRole, setDeviceRoleState] = useState<BridgeDeviceRole>(() =>
    detectInitialDeviceRole(),
  );
  const [deviceName, setDeviceName] = useState<string>(() =>
    defaultDeviceLabel(detectInitialDeviceRole()),
  );
  const [connected, setConnected] = useState(false);
  const [presence, setPresence] = useState<BridgePresenceSummary>({
    pcOnline: 0,
    mobileOnline: 0,
    devices: [],
  });
  const [commands, setCommands] = useState<BridgeCommandRecord[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const roleRef = useRef<BridgeDeviceRole>(deviceRole);
  const deviceNameRef = useRef<string>(deviceName);
  const presenceRef = useRef<BridgePresenceSummary>(presence);
  const onIncomingRef = useRef(onIncomingCommand);
  const handledCommandIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    onIncomingRef.current = onIncomingCommand;
  }, [onIncomingCommand]);

  useEffect(() => {
    roleRef.current = deviceRole;
  }, [deviceRole]);

  useEffect(() => {
    deviceNameRef.current = deviceName;
  }, [deviceName]);

  useEffect(() => {
    presenceRef.current = presence;
  }, [presence]);

  const upsertCommand = useCallback((record: BridgeCommandRecord) => {
    setCommands((prev) => {
      const idx = prev.findIndex((c) => c.id === record.id);
      if (idx === -1) {
        return [record, ...prev].slice(0, MAX_CLIENT_COMMANDS);
      }
      return [...prev.slice(0, idx), record, ...prev.slice(idx + 1)];
    });
  }, []);

  const pushLocalBatteryTelemetry = useCallback(async (): Promise<DeviceBatteryStatus | null> => {
    if (roleRef.current !== 'mobile') return null;
    const battery = await readBrowserBatteryStatus();
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'bridge:telemetry',
          battery,
        }),
      );
    }
    return battery;
  }, []);

  const dispatchAck = useCallback(
    (commandId: string, status: 'executed' | 'rejected', detail?: string) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'bridge:ack',
            commandId,
            status,
            detail,
          }),
        );
        return;
      }
      if (token) {
        void nehaApi
          .ackBridgeCommand(token, commandId, status, detail, deviceNameRef.current)
          .catch(() => {});
      }
    },
    [token],
  );

  const handleReceivedCommand = useCallback(
    async (command: BridgeCommandRecord) => {
      upsertCommand(command);
      if (command.targetRole !== roleRef.current) return;
      if (handledCommandIdsRef.current.has(command.id)) return;
      handledCommandIdsRef.current.add(command.id);
      if (handledCommandIdsRef.current.size > 200) {
        const oldest = handledCommandIdsRef.current.values().next().value;
        if (oldest) handledCommandIdsRef.current.delete(oldest);
      }

      if (command.action === 'get_battery') {
        const battery = await pushLocalBatteryTelemetry();
        const detail =
          battery && battery.supported && battery.levelPercent !== null
            ? `Battery ${battery.levelPercent}% · ${battery.health.toUpperCase()} · ${
                battery.charging ? 'Charging' : 'Discharging'
              }`
            : 'Battery API unavailable on connected mobile browser';
        dispatchAck(command.id, 'executed', detail);
        return;
      }

      try {
        const result = await onIncomingRef.current(command);
        const ok = result ? result.ok : true;
        dispatchAck(
          command.id,
          ok ? 'executed' : 'rejected',
          result?.detail || `Executed on ${deviceNameRef.current}`,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Execution failed';
        dispatchAck(command.id, 'rejected', msg);
      }
    },
    [dispatchAck, pushLocalBatteryTelemetry, upsertCommand],
  );

  const refreshBridge = useCallback(async () => {
    if (!token) return;
    try {
      const snap = await nehaApi.getBridgeState(token);
      setPresence(snap.presence);
      setCommands(snap.commands);
    } catch {
      // Ignore transient refresh failures
    }
  }, [token]);

  useEffect(() => {
    if (!token) {
      setConnected(false);
      setPresence({ pcOnline: 0, mobileOnline: 0, devices: [] });
      setCommands([]);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;
    let backoffMs = 1000;

    const connect = () => {
      if (cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws/bridge`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        backoffMs = 1000;
        setConnected(true);
        void (async () => {
          const battery =
            roleRef.current === 'mobile' ? await readBrowserBatteryStatus() : undefined;
          if (ws.readyState !== WebSocket.OPEN || cancelled) return;
          ws.send(
            JSON.stringify({
              type: 'auth',
              token,
              role: roleRef.current,
              deviceName: deviceNameRef.current,
              ...(battery ? { battery } : {}),
            }),
          );
        })();
        heartbeatTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
          const type = typeof msg.type === 'string' ? msg.type : '';
          if (type === 'bridge:init') {
            if (msg.presence) {
              setPresence(msg.presence as BridgePresenceSummary);
            }
            if (Array.isArray(msg.commands)) {
              setCommands(msg.commands as BridgeCommandRecord[]);
            }
            return;
          }
          if (type === 'bridge:presence' && msg.presence) {
            setPresence(msg.presence as BridgePresenceSummary);
            return;
          }
          if (type === 'bridge:command' && msg.command) {
            void handleReceivedCommand(msg.command as BridgeCommandRecord);
            return;
          }
          if (
            (type === 'bridge:command_updated' || type === 'bridge:command_accepted') &&
            msg.command
          ) {
            upsertCommand(msg.command as BridgeCommandRecord);
          }
        } catch {
          // Ignore malformed server frame
        }
      };

      ws.onclose = () => {
        if (heartbeatTimer !== null) {
          window.clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        setConnected(false);
        if (!cancelled) {
          reconnectTimer = window.setTimeout(() => {
            backoffMs = Math.min(8000, backoffMs * 2);
            connect();
          }, backoffMs);
        }
      };

      ws.onerror = () => {
        // Closed handler triggers reconnect
      };
    };

    void refreshBridge();
    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [handleReceivedCommand, refreshBridge, token, upsertCommand]);

  // Listen to real browser BatteryManager changes while connected as mobile
  useEffect(() => {
    if (!token || !connected || deviceRole !== 'mobile') return;
    if (typeof navigator === 'undefined') return;
    const nav = navigator as NavigatorWithBattery;
    if (typeof nav.getBattery !== 'function') return;

    let cancelled = false;
    let batteryManager: BatteryManagerLike | null = null;
    const onBatteryChange = () => {
      if (!cancelled) {
        void pushLocalBatteryTelemetry();
      }
    };

    void nav
      .getBattery()
      .then((mgr) => {
        if (cancelled) return;
        batteryManager = mgr;
        mgr.addEventListener('levelchange', onBatteryChange);
        mgr.addEventListener('chargingchange', onBatteryChange);
        mgr.addEventListener('chargingtimechange', onBatteryChange);
        mgr.addEventListener('dischargingtimechange', onBatteryChange);
        void pushLocalBatteryTelemetry();
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (batteryManager) {
        batteryManager.removeEventListener('levelchange', onBatteryChange);
        batteryManager.removeEventListener('chargingchange', onBatteryChange);
        batteryManager.removeEventListener('chargingtimechange', onBatteryChange);
        batteryManager.removeEventListener('dischargingtimechange', onBatteryChange);
      }
    };
  }, [connected, deviceRole, pushLocalBatteryTelemetry, token]);

  const setDeviceRole = useCallback((nextRole: BridgeDeviceRole) => {
    const nextLabel = defaultDeviceLabel(nextRole);
    setDeviceRoleState(nextRole);
    setDeviceName(nextLabel);
    roleRef.current = nextRole;
    deviceNameRef.current = nextLabel;

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      void (async () => {
        const battery = nextRole === 'mobile' ? await readBrowserBatteryStatus() : undefined;
        if (ws.readyState !== WebSocket.OPEN) return;
        ws.send(
          JSON.stringify({
            type: 'bridge:set_role',
            role: nextRole,
            deviceName: nextLabel,
            ...(battery ? { battery } : {}),
          }),
        );
      })();
    }
  }, []);

  const sendCommand = useCallback(
    async (input: {
      targetRole: BridgeDeviceRole;
      action: BridgeCommandAction;
      payload: Record<string, string>;
    }): Promise<BridgeCommandRecord | null> => {
      if (!token) return null;
      const clientMutationId = `mut_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      // Use authoritative REST POST so caller synchronously receives the exact created command record + delivery status
      const res = await nehaApi.sendBridgeCommand(token, {
        fromRole: roleRef.current,
        fromDeviceName: deviceNameRef.current,
        targetRole: input.targetRole,
        action: input.action,
        payload: input.payload,
        clientMutationId,
      });
      upsertCommand(res.command);
      setPresence(res.snapshot.presence);
      return res.command;
    },
    [token, upsertCommand],
  );

  const refreshAndroidBattery = useCallback(async (): Promise<BridgeCommandRecord | null> => {
    if (!token) return null;
    if (roleRef.current === 'mobile') {
      await pushLocalBatteryTelemetry();
    }
    const snap = await nehaApi.getBridgeState(token);
    setPresence(snap.presence);
    setCommands(snap.commands);
    if (snap.presence.mobileOnline > 0) {
      return await sendCommand({
        targetRole: 'mobile',
        action: 'get_battery',
        payload: {},
      });
    }
    return null;
  }, [pushLocalBatteryTelemetry, sendCommand, token]);

  return {
    deviceRole,
    deviceName,
    connected,
    presence,
    commands,
    setDeviceRole,
    sendCommand,
    refreshBridge,
    refreshAndroidBattery,
  };
}
