import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import path from 'node:path';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { verifyAccess } from './security.ts';
import { ALLOWED_APPS } from './store.ts';

export type BridgeDeviceRole = 'pc' | 'mobile';

export type BridgeCommandAction =
  | 'speak'
  | 'open_tab'
  | 'launch_app'
  | 'open_url'
  | 'set_theme'
  | 'hologram_anim'
  | 'led'
  | 'alarm'
  | 'notify'
  | 'get_battery';

export type BridgeCommandStatus = 'queued' | 'delivered' | 'executed' | 'rejected';

export type DeviceBatteryHealth =
  | 'good'
  | 'low'
  | 'critical'
  | 'overheat'
  | 'cold'
  | 'over_voltage'
  | 'dead'
  | 'unknown';

export interface DeviceBatteryStatus {
  levelPercent: number | null;
  charging: boolean | null;
  chargingTimeSec: number | null;
  dischargingTimeSec: number | null;
  temperatureC: number | null;
  health: DeviceBatteryHealth;
  supported: boolean;
  source: 'web-battery-api' | 'android-native' | 'unavailable';
  updatedAt: string;
}

export interface BridgeDeviceClient {
  clientId: string;
  role: BridgeDeviceRole;
  deviceName: string;
  connectedAt: string;
  lastSeenAt: string;
  battery?: DeviceBatteryStatus | null;
}

export interface BridgeCommandRecord {
  id: string;
  clientMutationId?: string;
  fromRole: BridgeDeviceRole;
  fromDeviceName: string;
  targetRole: BridgeDeviceRole;
  action: BridgeCommandAction;
  payload: Record<string, string>;
  status: BridgeCommandStatus;
  detail: string;
  createdAt: string;
  updatedAt: string;
  executedByDeviceName?: string;
}

export interface BridgePresenceSummary {
  pcOnline: number;
  mobileOnline: number;
  devices: BridgeDeviceClient[];
}

export interface BridgeStateSnapshot {
  presence: BridgePresenceSummary;
  commands: BridgeCommandRecord[];
}

interface AuthenticatedSocketMeta {
  clientId: string;
  role: BridgeDeviceRole;
  deviceName: string;
  connectedAt: string;
  lastSeenAt: string;
  battery: DeviceBatteryStatus | null;
}

const DATA_DIR = fs.existsSync(path.resolve(process.cwd(), 'jarvis-data'))
  ? path.resolve(process.cwd(), 'jarvis-data')
  : path.resolve(process.cwd(), 'neha-data');
const BRIDGE_FILE = path.join(DATA_DIR, 'device_bridge.json');

const ALLOWED_TABS = new Set([
  'console',
  'automation',
  'humanoid',
  'health',
  'launcher',
  'hardware',
  'memory',
  'coding',
  'plugins',
  'updates',
]);

const ALLOWED_THEMES = new Set([
  'Holographic',
  'Iron Man',
  'Cyberpunk',
  'Aurora',
  'Dark',
  'Light',
]);

const ALLOWED_HOLO_ANIMS = new Set(['float', 'wave', 'scan', 'dance']);

const ALLOWED_ACTIONS = new Set<BridgeCommandAction>([
  'speak',
  'open_tab',
  'launch_app',
  'open_url',
  'set_theme',
  'hologram_anim',
  'led',
  'alarm',
  'notify',
  'get_battery',
]);

const ALLOWED_BATTERY_HEALTH = new Set<DeviceBatteryHealth>([
  'good',
  'low',
  'critical',
  'overheat',
  'cold',
  'over_voltage',
  'dead',
  'unknown',
]);

const MAX_COMMAND_HISTORY = 40;
const QUEUED_TTL_MS = 15 * 60 * 1000;

const socketMetaMap = new Map<WebSocket, AuthenticatedSocketMeta>();
const seenMutationIds = new Map<string, string>();
let activeWss: WebSocketServer | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readStoredCommands(): BridgeCommandRecord[] {
  try {
    if (!fs.existsSync(BRIDGE_FILE)) {
      return [];
    }
    const raw = fs.readFileSync(BRIDGE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as BridgeCommandRecord[]).slice(0, MAX_COMMAND_HISTORY) : [];
  } catch {
    return [];
  }
}

function writeStoredCommands(records: BridgeCommandRecord[]): void {
  ensureDataDir();
  const bounded = records.slice(0, MAX_COMMAND_HISTORY);
  const tmpFile = `${BRIDGE_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(bounded, null, 2), 'utf8');
  fs.renameSync(tmpFile, BRIDGE_FILE);
}

let commandHistory: BridgeCommandRecord[] = readStoredCommands();

function normalizeRole(raw: unknown): BridgeDeviceRole | null {
  if (raw === 'pc' || raw === 'mobile') return raw;
  return null;
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function sanitizeBatteryStatus(raw: unknown): DeviceBatteryStatus | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;

  const rawLevel = obj.levelPercent;
  const levelPercent =
    typeof rawLevel === 'number' && Number.isFinite(rawLevel)
      ? Math.max(0, Math.min(100, Math.round(rawLevel)))
      : null;

  const charging = typeof obj.charging === 'boolean' ? obj.charging : null;

  const rawChargingTime = obj.chargingTimeSec;
  const chargingTimeSec =
    typeof rawChargingTime === 'number' && Number.isFinite(rawChargingTime) && rawChargingTime >= 0
      ? Math.round(rawChargingTime)
      : null;

  const rawDischargingTime = obj.dischargingTimeSec;
  const dischargingTimeSec =
    typeof rawDischargingTime === 'number' &&
    Number.isFinite(rawDischargingTime) &&
    rawDischargingTime >= 0
      ? Math.round(rawDischargingTime)
      : null;

  const rawTemp = obj.temperatureC;
  const temperatureC =
    typeof rawTemp === 'number' && Number.isFinite(rawTemp) && rawTemp >= -40 && rawTemp <= 120
      ? Math.round(rawTemp * 10) / 10
      : null;

  const rawHealth = typeof obj.health === 'string' ? obj.health.trim().toLowerCase() : '';
  let health: DeviceBatteryHealth = ALLOWED_BATTERY_HEALTH.has(rawHealth as DeviceBatteryHealth)
    ? (rawHealth as DeviceBatteryHealth)
    : 'unknown';

  const supported = Boolean(obj.supported) && levelPercent !== null;

  if (health === 'unknown' && supported && levelPercent !== null) {
    if (!charging && levelPercent <= 10) {
      health = 'critical';
    } else if (!charging && levelPercent <= 20) {
      health = 'low';
    } else {
      health = 'good';
    }
  }

  const rawSource = typeof obj.source === 'string' ? obj.source.trim() : '';
  const source: DeviceBatteryStatus['source'] =
    rawSource === 'android-native'
      ? 'android-native'
      : rawSource === 'web-battery-api'
        ? 'web-battery-api'
        : 'unavailable';

  const updatedAt = new Date().toISOString();

  return {
    levelPercent,
    charging,
    chargingTimeSec,
    dischargingTimeSec,
    temperatureC,
    health,
    supported,
    source: supported ? source : 'unavailable',
    updatedAt,
  };
}

function validateAndNormalizeCommandInput(input: {
  fromRole?: unknown;
  fromDeviceName?: unknown;
  targetRole?: unknown;
  action?: unknown;
  payload?: unknown;
  clientMutationId?: unknown;
}): {
  fromRole: BridgeDeviceRole;
  fromDeviceName: string;
  targetRole: BridgeDeviceRole;
  action: BridgeCommandAction;
  payload: Record<string, string>;
  clientMutationId?: string;
} {
  const fromRole = normalizeRole(input.fromRole) ?? 'pc';
  const targetRole = normalizeRole(input.targetRole);
  if (!targetRole) {
    throw new Error('INVALID_TARGET_ROLE');
  }

  const rawAction = typeof input.action === 'string' ? input.action.trim() : '';
  if (!ALLOWED_ACTIONS.has(rawAction as BridgeCommandAction)) {
    throw new Error('INVALID_ACTION');
  }
  const action = rawAction as BridgeCommandAction;

  const rawPayload =
    input.payload && typeof input.payload === 'object' && !Array.isArray(input.payload)
      ? (input.payload as Record<string, unknown>)
      : {};

  const payload: Record<string, string> = {};

  switch (action) {
    case 'speak': {
      const text = sanitizeText(rawPayload.text, 600);
      if (!text) throw new Error('EMPTY_PAYLOAD');
      payload.text = text;
      const locale = sanitizeText(rawPayload.locale, 24);
      if (locale) payload.locale = locale;
      break;
    }
    case 'notify': {
      const text = sanitizeText(rawPayload.text, 300);
      if (!text) throw new Error('EMPTY_PAYLOAD');
      payload.text = text;
      break;
    }
    case 'open_tab': {
      const tab = sanitizeText(rawPayload.tab, 32);
      if (!ALLOWED_TABS.has(tab)) throw new Error('INVALID_TAB');
      payload.tab = tab;
      break;
    }
    case 'launch_app': {
      const appId = sanitizeText(rawPayload.appId || rawPayload.name, 64).toLowerCase();
      const matched = ALLOWED_APPS.find((a) => a.id.toLowerCase() === appId);
      if (!matched) throw new Error('APP_NOT_ALLOWLISTED');
      payload.appId = matched.id;
      payload.label = matched.label;
      if (rawPayload.confirmed === 'true' || rawPayload.confirmed === true) {
        payload.confirmed = 'true';
      }
      break;
    }
    case 'open_url': {
      const rawUrl = sanitizeText(rawPayload.url, 500);
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(rawUrl);
      } catch {
        throw new Error('INVALID_URL');
      }
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        throw new Error('INVALID_URL');
      }
      payload.url = parsedUrl.toString();
      const label = sanitizeText(rawPayload.label, 80);
      if (label) payload.label = label;
      break;
    }
    case 'set_theme': {
      const theme = sanitizeText(rawPayload.theme, 32);
      if (!ALLOWED_THEMES.has(theme)) throw new Error('INVALID_THEME');
      payload.theme = theme;
      break;
    }
    case 'hologram_anim': {
      const preset = sanitizeText(rawPayload.preset, 24);
      if (!ALLOWED_HOLO_ANIMS.has(preset)) throw new Error('INVALID_HOLO_ANIM');
      payload.preset = preset;
      break;
    }
    case 'led': {
      const cmd = sanitizeText(rawPayload.command, 40).toLowerCase();
      if (cmd !== 'turn on the led' && cmd !== 'turn off the led') {
        throw new Error('INVALID_LED_COMMAND');
      }
      payload.command = cmd;
      break;
    }
    case 'alarm': {
      const text = sanitizeText(rawPayload.text || rawPayload.time || 'Remote Attention Ring', 160);
      payload.text = text;
      break;
    }
    case 'get_battery': {
      const clientId = sanitizeText(rawPayload.clientId, 64);
      if (clientId) payload.clientId = clientId;
      break;
    }
  }

  const fromDeviceName =
    sanitizeText(input.fromDeviceName, 64) ||
    (fromRole === 'mobile' ? 'Mobile Controller' : 'PC Controller');
  const clientMutationId = sanitizeText(input.clientMutationId, 64) || undefined;

  return {
    fromRole,
    fromDeviceName,
    targetRole,
    action,
    payload,
    clientMutationId,
  };
}

export function getBridgePresence(): BridgePresenceSummary {
  const devices: BridgeDeviceClient[] = [];
  let pcOnline = 0;
  let mobileOnline = 0;

  for (const [ws, meta] of socketMetaMap.entries()) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (meta.role === 'pc') pcOnline += 1;
    if (meta.role === 'mobile') mobileOnline += 1;
    devices.push({
      clientId: meta.clientId,
      role: meta.role,
      deviceName: meta.deviceName,
      connectedAt: meta.connectedAt,
      lastSeenAt: meta.lastSeenAt,
      battery: meta.battery,
    });
  }

  return { pcOnline, mobileOnline, devices };
}

export function getBridgeSnapshot(): BridgeStateSnapshot {
  return {
    presence: getBridgePresence(),
    commands: commandHistory.slice(0, MAX_COMMAND_HISTORY),
  };
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToAuthenticated(payload: Record<string, unknown>): void {
  const encoded = JSON.stringify(payload);
  for (const ws of socketMetaMap.keys()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(encoded);
    }
  }
}

function dispatchToTargetRole(record: BridgeCommandRecord): boolean {
  let deliveredCount = 0;
  const encoded = JSON.stringify({
    type: 'bridge:command',
    command: record,
  });

  for (const [ws, meta] of socketMetaMap.entries()) {
    if (ws.readyState === WebSocket.OPEN && meta.role === record.targetRole) {
      ws.send(encoded);
      deliveredCount += 1;
    }
  }

  return deliveredCount > 0;
}

function flushQueuedCommandsForRole(targetSocket: WebSocket, role: BridgeDeviceRole): void {
  const now = Date.now();
  let updated = false;
  for (const cmd of commandHistory) {
    if (cmd.targetRole !== role || cmd.status !== 'queued') continue;
    const age = now - new Date(cmd.createdAt).getTime();
    if (!Number.isFinite(age) || age > QUEUED_TTL_MS) continue;
    cmd.status = 'delivered';
    cmd.detail = `Delivered on reconnect to ${role.toUpperCase()}`;
    cmd.updatedAt = new Date().toISOString();
    updated = true;
    sendJson(targetSocket, { type: 'bridge:command', command: cmd });
    broadcastToAuthenticated({ type: 'bridge:command_updated', command: cmd });
  }
  if (updated) {
    writeStoredCommands(commandHistory);
  }
}

export function enqueueBridgeCommand(input: {
  fromRole?: unknown;
  fromDeviceName?: unknown;
  targetRole?: unknown;
  action?: unknown;
  payload?: unknown;
  clientMutationId?: unknown;
}): BridgeCommandRecord {
  const validated = validateAndNormalizeCommandInput(input);

  // Deduplicate rapid retries using clientMutationId
  if (validated.clientMutationId) {
    const existingId = seenMutationIds.get(validated.clientMutationId);
    if (existingId) {
      const existing = commandHistory.find((c) => c.id === existingId);
      if (existing) {
        return existing;
      }
    }
  }

  const nowIso = new Date().toISOString();
  const record: BridgeCommandRecord = {
    id: `cmd_${crypto.randomUUID().slice(0, 12)}`,
    clientMutationId: validated.clientMutationId,
    fromRole: validated.fromRole,
    fromDeviceName: validated.fromDeviceName,
    targetRole: validated.targetRole,
    action: validated.action,
    payload: validated.payload,
    status: 'queued',
    detail: `Queued for ${validated.targetRole.toUpperCase()}`,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const delivered = dispatchToTargetRole(record);
  if (delivered) {
    record.status = 'delivered';
    record.detail = `Delivered live to ${record.targetRole.toUpperCase()}`;
    record.updatedAt = new Date().toISOString();
  }

  commandHistory = [record, ...commandHistory].slice(0, MAX_COMMAND_HISTORY);
  writeStoredCommands(commandHistory);

  if (validated.clientMutationId) {
    seenMutationIds.set(validated.clientMutationId, record.id);
    if (seenMutationIds.size > 200) {
      const oldestKey = seenMutationIds.keys().next().value;
      if (oldestKey) seenMutationIds.delete(oldestKey);
    }
  }

  broadcastToAuthenticated({ type: 'bridge:command_updated', command: record });
  return record;
}

export function ackBridgeCommand(input: {
  commandId: string;
  status: 'executed' | 'rejected';
  detail?: string;
  deviceName?: string;
}): BridgeCommandRecord | null {
  const id = sanitizeText(input.commandId, 64);
  if (!id) return null;
  const idx = commandHistory.findIndex((c) => c.id === id);
  if (idx === -1) return null;

  const existing = commandHistory[idx]!;
  const updated: BridgeCommandRecord = {
    ...existing,
    status: input.status === 'rejected' ? 'rejected' : 'executed',
    detail:
      sanitizeText(input.detail, 240) ||
      (input.status === 'rejected'
        ? `Rejected on ${existing.targetRole.toUpperCase()}`
        : `Executed on ${existing.targetRole.toUpperCase()}`),
    updatedAt: new Date().toISOString(),
    executedByDeviceName: sanitizeText(input.deviceName, 64) || existing.executedByDeviceName,
  };

  commandHistory = [
    ...commandHistory.slice(0, idx),
    updated,
    ...commandHistory.slice(idx + 1),
  ];
  writeStoredCommands(commandHistory);
  broadcastToAuthenticated({ type: 'bridge:command_updated', command: updated });
  return updated;
}

export function initDeviceBridgeWebSocket(httpServer: HttpServer): void {
  if (activeWss) return;

  const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 });
  activeWss = wss;

  httpServer.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    let pathname = '';
    try {
      const parsed = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      pathname = parsed.pathname;
    } catch {
      return;
    }

    // Only claim /ws/bridge; ignore Vite HMR or any unrelated upgrade path
    if (pathname !== '/ws/bridge') {
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws: WebSocket) => {
    let authenticated = false;

    const authTimeout = setTimeout(() => {
      if (!authenticated && ws.readyState === WebSocket.OPEN) {
        sendJson(ws, { type: 'bridge:error', detail: 'Authentication timeout' });
        ws.close(4001, 'Unauthorized');
      }
    }, 5000);

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
        const parsed = JSON.parse(text) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return;
        }
        msg = parsed as Record<string, unknown>;
      } catch {
        sendJson(ws, { type: 'bridge:error', detail: 'Malformed JSON payload' });
        return;
      }

      const msgType = typeof msg.type === 'string' ? msg.type : '';

      if (!authenticated) {
        if (msgType !== 'auth') {
          sendJson(ws, { type: 'bridge:error', detail: 'Authenticate first' });
          ws.close(4001, 'Unauthorized');
          return;
        }

        const rawToken = typeof msg.token === 'string' ? msg.token.trim() : '';
        const authResult = verifyAccess(rawToken ? `Bearer ${rawToken}` : undefined);
        if (!authResult.authorized) {
          sendJson(ws, { type: 'bridge:error', detail: 'Invalid session token' });
          ws.close(4001, 'Unauthorized');
          return;
        }

        authenticated = true;
        clearTimeout(authTimeout);

        const role = normalizeRole(msg.role) ?? 'pc';
        const deviceName =
          sanitizeText(msg.deviceName, 64) ||
          (role === 'mobile' ? 'Mobile Device' : 'PC Workstation');
        const nowIso = new Date().toISOString();

        const meta: AuthenticatedSocketMeta = {
          clientId: `dev_${crypto.randomUUID().slice(0, 8)}`,
          role,
          deviceName,
          connectedAt: nowIso,
          lastSeenAt: nowIso,
          battery: role === 'mobile' ? sanitizeBatteryStatus(msg.battery) : null,
        };
        socketMetaMap.set(ws, meta);

        sendJson(ws, {
          type: 'bridge:init',
          clientId: meta.clientId,
          presence: getBridgePresence(),
          commands: commandHistory.slice(0, MAX_COMMAND_HISTORY),
        });

        broadcastToAuthenticated({
          type: 'bridge:presence',
          presence: getBridgePresence(),
        });

        flushQueuedCommandsForRole(ws, meta.role);
        return;
      }

      const meta = socketMetaMap.get(ws);
      if (!meta) return;
      meta.lastSeenAt = new Date().toISOString();

      if (msgType === 'ping') {
        sendJson(ws, { type: 'pong', timestamp: meta.lastSeenAt });
        return;
      }

      if (msgType === 'bridge:set_role') {
        const nextRole = normalizeRole(msg.role);
        if (!nextRole) {
          sendJson(ws, { type: 'bridge:error', detail: 'Invalid role' });
          return;
        }
        const nextName = sanitizeText(msg.deviceName, 64);
        meta.role = nextRole;
        if (nextName) {
          meta.deviceName = nextName;
        } else {
          meta.deviceName = nextRole === 'mobile' ? 'Mobile Device' : 'PC Workstation';
        }
        meta.battery = nextRole === 'mobile' ? sanitizeBatteryStatus(msg.battery) : null;
        broadcastToAuthenticated({
          type: 'bridge:presence',
          presence: getBridgePresence(),
        });
        flushQueuedCommandsForRole(ws, meta.role);
        return;
      }

      if (msgType === 'bridge:telemetry') {
        meta.battery = sanitizeBatteryStatus(msg.battery);
        broadcastToAuthenticated({
          type: 'bridge:presence',
          presence: getBridgePresence(),
        });
        return;
      }

      if (msgType === 'bridge:command') {
        try {
          const command = enqueueBridgeCommand({
            fromRole: meta.role,
            fromDeviceName: meta.deviceName,
            targetRole: msg.targetRole,
            action: msg.action,
            payload: msg.payload,
            clientMutationId: msg.clientMutationId,
          });
          sendJson(ws, { type: 'bridge:command_accepted', command });
        } catch (err) {
          const code = err instanceof Error ? err.message : 'INVALID_COMMAND';
          sendJson(ws, { type: 'bridge:error', detail: code });
        }
        return;
      }

      if (msgType === 'bridge:ack') {
        const commandId = typeof msg.commandId === 'string' ? msg.commandId : '';
        const status = msg.status === 'rejected' ? 'rejected' : 'executed';
        const detail = typeof msg.detail === 'string' ? msg.detail : undefined;
        ackBridgeCommand({
          commandId,
          status,
          detail,
          deviceName: meta.deviceName,
        });
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (socketMetaMap.has(ws)) {
        socketMetaMap.delete(ws);
        broadcastToAuthenticated({
          type: 'bridge:presence',
          presence: getBridgePresence(),
        });
      }
    });

    ws.on('error', () => {
      clearTimeout(authTimeout);
      if (socketMetaMap.has(ws)) {
        socketMetaMap.delete(ws);
        broadcastToAuthenticated({
          type: 'bridge:presence',
          presence: getBridgePresence(),
        });
      }
    });
  });
}
