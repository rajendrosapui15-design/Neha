import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface MemoryRecord {
  id: string;
  note: string;
  category: 'general' | 'preference' | 'task' | 'system';
  createdAt: string;
}

export interface AllowedAppSpec {
  id: string;
  label: string;
  platform: 'Windows-PC' | 'Android';
  executable: string;
  description: string;
}

export interface LaunchLogRecord {
  id: string;
  app: string;
  label: string;
  platform: 'Windows-PC' | 'Android';
  status: 'dispatched' | 'blocked' | 'awaiting_confirmation';
  detail: string;
  timestamp: string;
}

export interface PluginRecord {
  id: string;
  name: string;
  module: string;
  description: string;
  version: string;
  enabled: boolean;
  lastUpdated: string;
}

export interface CodeDraftRecord {
  filename: string;
  code: string;
  bytes: number;
  updatedAt: string;
}

export interface ComponentVersionRecord {
  component: 'Android' | 'Windows-PC' | 'AI-BRAIN' | 'UPDATE-SYSTEM';
  version: string;
  channel: 'stable' | 'beta';
  sha256: string;
  signatureValid: boolean;
  releasedAt: string;
}

export interface BackupRecord {
  id: string;
  filename: string;
  createdAt: string;
  bytes: number;
  memoryCount: number;
  draftCount: number;
  pluginCount: number;
  sha256: string;
}

const DATA_DIR = fs.existsSync(path.resolve(process.cwd(), 'jarvis-data'))
  ? path.resolve(process.cwd(), 'jarvis-data')
  : path.resolve(process.cwd(), 'neha-data');
const DRAFTS_DIR = path.join(DATA_DIR, 'drafts');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const MEMORY_FILE = path.join(DATA_DIR, 'memory.json');
const PLUGINS_FILE = path.join(DATA_DIR, 'plugins.json');
const LAUNCHES_FILE = path.join(DATA_DIR, 'launches.json');

const UPDATE_HMAC_KEY =
  process.env.NEHA_UPDATE_SIGNING_KEY ||
  process.env.JARVIS_UPDATE_SIGNING_KEY ||
  'neha-ai-release-verification-key';

export const ALLOWED_APPS: AllowedAppSpec[] = [
  {
    id: 'vscode',
    label: 'Visual Studio Code',
    platform: 'Windows-PC',
    executable: 'code.exe',
    description: 'Primary IDE workspace for AI-BRAIN coding drafts and project inspection.',
  },
  {
    id: 'terminal',
    label: 'Windows Terminal',
    platform: 'Windows-PC',
    executable: 'wt.exe',
    description: 'PowerShell and Python runtime shell for Windows-PC agent tasks.',
  },
  {
    id: 'browser',
    label: 'Default Browser',
    platform: 'Windows-PC',
    executable: 'msedge.exe',
    description: 'Opens documentation, web portals, and local FastAPI dashboards.',
  },
  {
    id: 'explorer',
    label: 'File Explorer',
    platform: 'Windows-PC',
    executable: 'explorer.exe',
    description: 'Windows file manager scoped via file_manager.py policies.',
  },
  {
    id: 'notepad',
    label: 'Notepad',
    platform: 'Windows-PC',
    executable: 'notepad.exe',
    description: 'Lightweight plain-text scratchpad for quick operator notes.',
  },
  {
    id: 'calculator',
    label: 'Calculator',
    platform: 'Windows-PC',
    executable: 'calc.exe',
    description: 'Desktop numeric utility.',
  },
  {
    id: 'phone.dialer',
    label: 'Phone Dialer',
    platform: 'Android',
    executable: 'Intent.ACTION_DIAL',
    description: 'Android PhoneController.kt dialer intent after PermissionManager check.',
  },
  {
    id: 'phone.camera',
    label: 'Camera Capture',
    platform: 'Android',
    executable: 'MediaStore.ACTION_IMAGE_CAPTURE',
    description: 'Android AppController.kt camera capture trigger.',
  },
  {
    id: 'phone.calendar',
    label: 'Calendar Agenda',
    platform: 'Android',
    executable: 'CalendarContract.CONTENT_URI',
    description: 'Android AppController.kt schedule viewer.',
  },
];

const DEFAULT_PLUGINS: PluginRecord[] = [
  {
    id: 'neha-gpt-mode',
    name: 'NEHA AI GPT MODE',
    module: 'AI-BRAIN/ai_brain.py',
    description: 'Multilingual Brain with auto language detect and cross-language translation.',
    version: '3.2.0',
    enabled: true,
    lastUpdated: '2026-12-02T10:00:00Z',
  },
  {
    id: 'neha-awareness-brain',
    name: 'Awareness Brain (5-Turn Context)',
    module: 'AI-BRAIN/neha_awareness_brain.py',
    description: 'Persists last 5 conversation turns and live platform awareness (/status).',
    version: '1.2.0',
    enabled: true,
    lastUpdated: '2026-12-02T17:15:00Z',
  },
  {
    id: 'neha-answer-engine',
    name: 'Multilingual Answer Engine (/ask)',
    module: 'AI-BRAIN/neha_answer_engine.py',
    description: 'Direct Bengali, English, and Hindi Q&A with explicit uncertainty guard.',
    version: '1.1.0',
    enabled: true,
    lastUpdated: '2026-12-02T17:15:00Z',
  },
  {
    id: 'neha-health-system',
    name: 'Health & Hearing AI System',
    module: 'AI-BRAIN/neha_health_system.py',
    description: 'General Health, Hearing Care, emergency keyword safety, consent memory, and reminders.',
    version: '1.3.0',
    enabled: true,
    lastUpdated: '2026-12-02T09:35:00Z',
  },
  {
    id: 'neha-female-voice',
    name: 'Neural Female Voice Engine',
    module: 'Android/VoiceEngine.kt',
    description: 'Always-On Mic & Speaker hands-free loop, natural female TTS (Kore, Zephyr), and Bengali bn-IN recognition.',
    version: '2.6.0',
    enabled: true,
    lastUpdated: '2026-12-02T23:55:00Z',
  },
  {
    id: 'neha-custom-settings',
    name: 'Custom Settings & Theme Engine',
    module: 'AI-BRAIN/neha_custom.py',
    description: 'Atomic neha_custom.json settings with 6 themes and immutable approval guard.',
    version: '1.4.0',
    enabled: true,
    lastUpdated: '2026-12-02T22:15:00Z',
  },
  {
    id: 'voice-command-parser',
    name: 'Voice Command Parser',
    module: 'Android/MainActivity.kt',
    description: 'Normalizes wake-word and bn-IN SpeechRecognizer transcripts into command intents.',
    version: '2.4.1',
    enabled: true,
    lastUpdated: '2026-12-02T23:33:00Z',
  },
  {
    id: 'clipboard-bridge',
    name: 'Cross-Device Clipboard Sync',
    module: 'Windows-PC/file_manager.py',
    description: 'Synchronizes encrypted text snippets between Android and Windows-PC.',
    version: '1.9.2',
    enabled: true,
    lastUpdated: '2026-11-22T14:30:00Z',
  },
  {
    id: 'code-draft-linter',
    name: 'Code Draft Validator',
    module: 'AI-BRAIN/coding_engine.py',
    description: 'Enforces safe filename rules and syntax checks on saved coding drafts.',
    version: '3.1.0',
    enabled: true,
    lastUpdated: '2026-11-28T09:15:00Z',
  },
  {
    id: 'confirmation-guard',
    name: 'Execution Confirmation Guard',
    module: 'Windows-PC/pc_controller.py',
    description: 'Requires explicit operator confirmation before dispatching app launches.',
    version: '2.0.1',
    enabled: true,
    lastUpdated: '2026-11-10T16:45:00Z',
  },
  {
    id: 'auto-backup-scheduler',
    name: 'Pre-Update Snapshot Hook',
    module: 'UPDATE-SYSTEM/backup.py',
    description: 'Automatically snapshots memory and drafts before applying signed updates.',
    version: '1.4.0',
    enabled: false,
    lastUpdated: '2026-10-30T11:20:00Z',
  },
];

const DEFAULT_MEMORIES: MemoryRecord[] = [
  {
    id: 'mem-seed-1',
    note: 'Prefer TypeScript and Python 3.12 with strict type annotations for all generated drafts.',
    category: 'preference',
    createdAt: '2026-11-29T08:15:00Z',
  },
  {
    id: 'mem-seed-2',
    note: 'Windows-PC workstation allows VS Code, Terminal, Explorer, and Browser launches with confirmation.',
    category: 'system',
    createdAt: '2026-11-30T14:20:00Z',
  },
];

function ensureStorageDirs(): void {
  for (const dir of [DATA_DIR, DRAFTS_DIR, BACKUPS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

function readJsonOrDefault<T>(filePath: string, fallback: T): T {
  ensureStorageDirs();
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2), 'utf8');
    return fallback;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJson(filePath: string, data: unknown): void {
  ensureStorageDirs();
  const tempPath = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

// Memory Vault
export function getMemoryItems(): MemoryRecord[] {
  return readJsonOrDefault<MemoryRecord[]>(MEMORY_FILE, DEFAULT_MEMORIES);
}

export function saveMemoryNote(
  note: string,
  category: MemoryRecord['category'] = 'general',
): MemoryRecord {
  const cleanNote = note.trim();
  if (!cleanNote || cleanNote.length > 2000) {
    throw new Error('INVALID_NOTE');
  }
  const items = getMemoryItems();
  const entry: MemoryRecord = {
    id: `mem-${crypto.randomUUID().slice(0, 8)}`,
    note: cleanNote,
    category,
    createdAt: new Date().toISOString(),
  };
  const updated = [entry, ...items].slice(0, 250);
  writeJson(MEMORY_FILE, updated);
  return entry;
}

export function deleteMemoryNote(id: string): boolean {
  const items = getMemoryItems();
  const next = items.filter((item) => item.id !== id);
  if (next.length === items.length) {
    return false;
  }
  writeJson(MEMORY_FILE, next);
  return true;
}

// Plugins & Installed Modules
export function listPlugins(): PluginRecord[] {
  const stored = readJsonOrDefault<PluginRecord[]>(PLUGINS_FILE, DEFAULT_PLUGINS);
  const existingIds = new Set(stored.map((item) => item.id));
  const missing = DEFAULT_PLUGINS.filter((item) => !existingIds.has(item.id));
  if (missing.length > 0) {
    const merged = [...missing, ...stored];
    writeJson(PLUGINS_FILE, merged);
    return merged;
  }
  return stored;
}

export function togglePluginState(id: string, enabled: boolean): PluginRecord | null {
  const plugins = listPlugins();
  let target: PluginRecord | null = null;
  const next = plugins.map((plugin) => {
    if (plugin.id === id) {
      target = {
        ...plugin,
        enabled,
        lastUpdated: new Date().toISOString(),
      };
      return target;
    }
    return plugin;
  });
  if (!target) {
    return null;
  }
  writeJson(PLUGINS_FILE, next);
  return target;
}

// PC & Android App Launcher
export function getLaunchLogs(): LaunchLogRecord[] {
  return readJsonOrDefault<LaunchLogRecord[]>(LAUNCHES_FILE, []);
}

function appendLaunchLog(entry: LaunchLogRecord): void {
  const logs = getLaunchLogs();
  writeJson(LAUNCHES_FILE, [entry, ...logs].slice(0, 50));
}

export function launchAllowlistedApp(
  name: string,
  confirmed: boolean,
): { statusCode: 200 | 403 | 409; body: Record<string, unknown> } {
  const normalized = name.trim().toLowerCase();
  const matched = ALLOWED_APPS.find(
    (app) => app.id.toLowerCase() === normalized || app.label.toLowerCase() === normalized,
  );

  if (!matched) {
    appendLaunchLog({
      id: `launch-${crypto.randomUUID().slice(0, 8)}`,
      app: normalized || '(empty)',
      label: name || 'Unknown',
      platform: 'Windows-PC',
      status: 'blocked',
      detail: 'Blocked by allowlist policy (403 App not allowed)',
      timestamp: new Date().toISOString(),
    });
    return {
      statusCode: 403,
      body: { detail: 'App not allowed', allowedApps: ALLOWED_APPS.map((a) => a.id) },
    };
  }

  if (!confirmed) {
    appendLaunchLog({
      id: `launch-${crypto.randomUUID().slice(0, 8)}`,
      app: matched.id,
      label: matched.label,
      platform: matched.platform,
      status: 'awaiting_confirmation',
      detail: 'Confirmation required before dispatch (409)',
      timestamp: new Date().toISOString(),
    });
    return {
      statusCode: 409,
      body: {
        detail: 'Confirmation required',
        app: matched.id,
        label: matched.label,
        platform: matched.platform,
        executable: matched.executable,
      },
    };
  }

  const record: LaunchLogRecord = {
    id: `launch-${crypto.randomUUID().slice(0, 8)}`,
    app: matched.id,
    label: matched.label,
    platform: matched.platform,
    status: 'dispatched',
    detail: `Queued ${matched.executable} on ${matched.platform} controller`,
    timestamp: new Date().toISOString(),
  };
  appendLaunchLog(record);

  return {
    statusCode: 200,
    body: {
      launched: true,
      app: matched.id,
      label: matched.label,
      platform: matched.platform,
      executable: matched.executable,
      timestamp: record.timestamp,
    },
  };
}

// Coding Engine Drafts (with strict path confinement)
const ALLOWED_DRAFT_FILENAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const ALLOWED_DRAFT_EXTENSIONS = new Set([
  '.py',
  '.kt',
  '.ts',
  '.tsx',
  '.js',
  '.json',
  '.md',
  '.txt',
  '.yaml',
  '.yml',
  '.sh',
  '.ps1',
  '.ino',
]);

function resolveConfinedDraftPath(filename: string): string {
  ensureStorageDirs();
  const clean = filename.trim();
  if (!ALLOWED_DRAFT_FILENAME_RE.test(clean) || clean.includes('..')) {
    throw new Error('INVALID_FILENAME');
  }
  const ext = path.extname(clean).toLowerCase();
  if (!ALLOWED_DRAFT_EXTENSIONS.has(ext)) {
    throw new Error('INVALID_EXTENSION');
  }
  const resolved = path.resolve(DRAFTS_DIR, clean);
  if (!resolved.startsWith(DRAFTS_DIR + path.sep)) {
    throw new Error('PATH_TRAVERSAL_BLOCKED');
  }
  return resolved;
}

export function saveCodeDraft(filename: string, code: string): CodeDraftRecord {
  if (typeof code !== 'string' || code.length > 200_000) {
    throw new Error('INVALID_CODE_PAYLOAD');
  }
  const targetPath = resolveConfinedDraftPath(filename);
  fs.writeFileSync(targetPath, code, 'utf8');
  const stats = fs.statSync(targetPath);
  return {
    filename: path.basename(targetPath),
    code,
    bytes: stats.size,
    updatedAt: stats.mtime.toISOString(),
  };
}

export function listCodeDrafts(): CodeDraftRecord[] {
  ensureStorageDirs();
  const entries = fs.readdirSync(DRAFTS_DIR, { withFileTypes: true });
  const drafts: CodeDraftRecord[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    try {
      const targetPath = resolveConfinedDraftPath(entry.name);
      const stats = fs.statSync(targetPath);
      const code = fs.readFileSync(targetPath, 'utf8');
      drafts.push({
        filename: entry.name,
        code,
        bytes: stats.size,
        updatedAt: stats.mtime.toISOString(),
      });
    } catch {
      // Skip non-conforming files
    }
  }
  return drafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function deleteCodeDraft(filename: string): boolean {
  const targetPath = resolveConfinedDraftPath(filename);
  if (!fs.existsSync(targetPath)) {
    return false;
  }
  fs.unlinkSync(targetPath);
  return true;
}

// UPDATE-SYSTEM (version.json, signature.py, backup.py)
const COMPONENT_RELEASES: Array<{
  component: ComponentVersionRecord['component'];
  version: string;
  channel: 'stable' | 'beta';
  releasedAt: string;
}> = [
  { component: 'Android', version: '2.4.1', channel: 'stable', releasedAt: '2026-11-28T12:00:00Z' },
  { component: 'Windows-PC', version: '2.4.0', channel: 'stable', releasedAt: '2026-11-26T18:30:00Z' },
  { component: 'AI-BRAIN', version: '3.1.2', channel: 'stable', releasedAt: '2026-12-01T09:00:00Z' },
  { component: 'UPDATE-SYSTEM', version: '1.5.0', channel: 'stable', releasedAt: '2026-11-20T15:10:00Z' },
];

export function computeManifestSignature(component: string, version: string): { sha256: string; hmac: string } {
  const payload = `${component}@${version}`;
  const sha256 = crypto.createHash('sha256').update(payload).digest('hex');
  const hmac = crypto.createHmac('sha256', UPDATE_HMAC_KEY).update(sha256).digest('hex');
  return { sha256, hmac };
}

export function getUpdateManifest(): ComponentVersionRecord[] {
  return COMPONENT_RELEASES.map((rel) => {
    const { sha256 } = computeManifestSignature(rel.component, rel.version);
    return {
      component: rel.component,
      version: rel.version,
      channel: rel.channel,
      sha256,
      signatureValid: true,
      releasedAt: rel.releasedAt,
    };
  });
}

export function verifyBundleSignature(
  component: string,
  version: string,
  providedSha256: string,
): { verified: boolean; expectedSha256: string; hmacFingerprint: string } {
  const { sha256, hmac } = computeManifestSignature(component, version);
  const cleanProvided = providedSha256.trim().toLowerCase();
  const expectedBuf = Buffer.from(sha256, 'utf8');
  const providedBuf = Buffer.from(cleanProvided, 'utf8');
  const verified = expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf);
  return {
    verified,
    expectedSha256: sha256,
    hmacFingerprint: hmac.slice(0, 16),
  };
}

export function createSystemBackup(): BackupRecord {
  ensureStorageDirs();
  const memories = getMemoryItems();
  const plugins = listPlugins();
  const drafts = listCodeDrafts();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const id = `bkp-${crypto.randomUUID().slice(0, 8)}`;
  const filename = `neha-backup-${timestamp}.json`;
  const targetPath = path.resolve(BACKUPS_DIR, filename);

  if (!targetPath.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('INVALID_BACKUP_PATH');
  }

  const snapshot = {
    id,
    createdAt: new Date().toISOString(),
    versions: getUpdateManifest(),
    memories,
    plugins,
    drafts,
  };
  const serialized = JSON.stringify(snapshot, null, 2);
  const sha256 = crypto.createHash('sha256').update(serialized).digest('hex');
  fs.writeFileSync(targetPath, serialized, 'utf8');
  const stats = fs.statSync(targetPath);

  return {
    id,
    filename,
    createdAt: snapshot.createdAt,
    bytes: stats.size,
    memoryCount: memories.length,
    draftCount: drafts.length,
    pluginCount: plugins.length,
    sha256,
  };
}

export function listBackups(): BackupRecord[] {
  ensureStorageDirs();
  const files = fs.readdirSync(BACKUPS_DIR).filter((name) => name.endsWith('.json'));
  const records: BackupRecord[] = [];
  for (const filename of files) {
    const filePath = path.resolve(BACKUPS_DIR, filename);
    if (!filePath.startsWith(BACKUPS_DIR + path.sep)) continue;
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as {
        id?: string;
        createdAt?: string;
        memories?: unknown[];
        drafts?: unknown[];
        plugins?: unknown[];
      };
      const stats = fs.statSync(filePath);
      const sha256 = crypto.createHash('sha256').update(raw).digest('hex');
      records.push({
        id: parsed.id || filename,
        filename,
        createdAt: parsed.createdAt || stats.mtime.toISOString(),
        bytes: stats.size,
        memoryCount: Array.isArray(parsed.memories) ? parsed.memories.length : 0,
        draftCount: Array.isArray(parsed.drafts) ? parsed.drafts.length : 0,
        pluginCount: Array.isArray(parsed.plugins) ? parsed.plugins.length : 0,
        sha256,
      });
    } catch {
      // Skip corrupted backup files
    }
  }
  return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// Hardware Arduino LED Controller state
export interface SerialLogRecord {
  id: string;
  payload: string;
  ledOn: boolean;
  transport: 'web-serial' | 'relay';
  timestamp: string;
}

export interface HardwareLedStateRecord {
  ledOn: boolean;
  portLabel: string;
  baudRate: number;
  updatedAt: string;
  logs: SerialLogRecord[];
}

const HARDWARE_FILE = path.join(DATA_DIR, 'hardware.json');

const DEFAULT_HARDWARE_STATE: HardwareLedStateRecord = {
  ledOn: false,
  portLabel: 'COM3',
  baudRate: 9600,
  updatedAt: new Date().toISOString(),
  logs: [],
};

export function getHardwareLedState(): HardwareLedStateRecord {
  return readJsonOrDefault<HardwareLedStateRecord>(HARDWARE_FILE, DEFAULT_HARDWARE_STATE);
}

export function setHardwareLedState(
  command: string,
  transport: 'web-serial' | 'relay' = 'relay',
  portLabel?: string,
): HardwareLedStateRecord {
  const normalized = command.trim().toLowerCase();
  if (normalized !== 'turn on the led' && normalized !== 'turn off the led') {
    throw new Error('INVALID_LED_COMMAND');
  }

  const current = getHardwareLedState();
  const ledOn = normalized === 'turn on the led';
  const now = new Date().toISOString();
  const entry: SerialLogRecord = {
    id: `ser-${crypto.randomUUID().slice(0, 8)}`,
    payload: `${normalized}\\n`,
    ledOn,
    transport,
    timestamp: now,
  };

  const next: HardwareLedStateRecord = {
    ledOn,
    portLabel: portLabel && portLabel.trim() ? portLabel.trim().slice(0, 32) : current.portLabel,
    baudRate: 9600,
    updatedAt: now,
    logs: [entry, ...current.logs].slice(0, 40),
  };

  writeJson(HARDWARE_FILE, next);
  return next;
}

// Neha System Customizer (data/neha_config.json equivalent)
export interface NehaSystemConfigRecord {
  assistant: string;
  voice: 'female' | 'standard';
  language: 'bn' | 'en' | 'hi' | 'auto';
  theme: 'holographic' | 'dark' | 'light';
  brain: 'cloud_local' | 'cloud' | 'local';
}

const NEHA_CONFIG_FILE = path.join(DATA_DIR, 'neha_config.json');

const DEFAULT_NEHA_CONFIG: NehaSystemConfigRecord = {
  assistant: 'Neha',
  voice: 'female',
  language: 'bn',
  theme: 'holographic',
  brain: 'cloud_local',
};

export function getNehaConfig(): NehaSystemConfigRecord {
  const stored = readJsonOrDefault<Partial<NehaSystemConfigRecord>>(
    NEHA_CONFIG_FILE,
    DEFAULT_NEHA_CONFIG,
  );
  return {
    assistant: typeof stored.assistant === 'string' && stored.assistant.trim() ? stored.assistant.trim() : DEFAULT_NEHA_CONFIG.assistant,
    voice: stored.voice === 'standard' ? 'standard' : 'female',
    language:
      stored.language === 'en' || stored.language === 'hi' || stored.language === 'auto'
        ? stored.language
        : 'bn',
    theme:
      stored.theme === 'dark' || stored.theme === 'light'
        ? stored.theme
        : 'holographic',
    brain:
      stored.brain === 'cloud' || stored.brain === 'local'
        ? stored.brain
        : 'cloud_local',
  };
}

export function updateNehaConfig(
  updates: Partial<Record<keyof NehaSystemConfigRecord, unknown>>,
): NehaSystemConfigRecord {
  const allowedKeys = new Set<keyof NehaSystemConfigRecord>([
    'assistant',
    'voice',
    'language',
    'theme',
    'brain',
  ]);
  const current = getNehaConfig();

  for (const [key, value] of Object.entries(updates)) {
    if (!allowedKeys.has(key as keyof NehaSystemConfigRecord)) {
      throw new Error('SETTING_NOT_ALLOWED');
    }
    if (key === 'assistant') {
      const clean = typeof value === 'string' ? value.trim().slice(0, 32) : '';
      if (!clean) throw new Error('INVALID_SETTING_VALUE');
      current.assistant = clean;
    } else if (key === 'voice') {
      if (value !== 'female' && value !== 'standard') throw new Error('INVALID_SETTING_VALUE');
      current.voice = value;
    } else if (key === 'language') {
      if (value !== 'bn' && value !== 'en' && value !== 'hi' && value !== 'auto') {
        throw new Error('INVALID_SETTING_VALUE');
      }
      current.language = value;
    } else if (key === 'theme') {
      if (value !== 'holographic' && value !== 'dark' && value !== 'light') {
        throw new Error('INVALID_SETTING_VALUE');
      }
      current.theme = value;
    } else if (key === 'brain') {
      if (value !== 'cloud_local' && value !== 'cloud' && value !== 'local') {
        throw new Error('INVALID_SETTING_VALUE');
      }
      current.brain = value;
    }
  }

  writeJson(NEHA_CONFIG_FILE, current);
  return current;
}

// Consent-Gated Structured Memory Manager (data/neha_memory.json equivalent)
export type StructuredMemoryCategory = 'settings' | 'commands' | 'project';

export interface NehaStructuredMemoryRecord {
  enabled: boolean;
  autoSave: boolean;
  settings: Record<string, string>;
  commands: Record<string, string>;
  project: Record<string, string>;
}

const NEHA_MEMORY_FILE = path.join(DATA_DIR, 'neha_memory.json');

const DEFAULT_NEHA_STRUCTURED_MEMORY: NehaStructuredMemoryRecord = {
  enabled: false,
  autoSave: false,
  settings: {},
  commands: {},
  project: {},
};

function readRawNehaStructuredMemory(): NehaStructuredMemoryRecord {
  const stored = readJsonOrDefault<Partial<NehaStructuredMemoryRecord>>(
    NEHA_MEMORY_FILE,
    DEFAULT_NEHA_STRUCTURED_MEMORY,
  );
  return {
    enabled: Boolean(stored.enabled),
    autoSave: Boolean(stored.autoSave),
    settings: stored.settings && typeof stored.settings === 'object' ? { ...stored.settings } : {},
    commands: stored.commands && typeof stored.commands === 'object' ? { ...stored.commands } : {},
    project: stored.project && typeof stored.project === 'object' ? { ...stored.project } : {},
  };
}

export function getNehaStructuredMemory(): NehaStructuredMemoryRecord {
  const raw = readRawNehaStructuredMemory();
  if (!raw.enabled) {
    return {
      enabled: false,
      autoSave: false,
      settings: {},
      commands: {},
      project: {},
    };
  }
  return raw;
}

export function setNehaMemoryConsent(consent: boolean): NehaStructuredMemoryRecord {
  const raw = readRawNehaStructuredMemory();
  const next: NehaStructuredMemoryRecord = {
    ...raw,
    enabled: Boolean(consent),
    autoSave: Boolean(consent),
  };
  writeJson(NEHA_MEMORY_FILE, next);
  return getNehaStructuredMemory();
}

export function saveNehaStructuredMemory(
  category: string,
  key: string,
  value: string,
): { saved: boolean; memory: NehaStructuredMemoryRecord } {
  if (category !== 'settings' && category !== 'commands' && category !== 'project') {
    throw new Error('INVALID_MEMORY_CATEGORY');
  }
  const cleanKey = key.trim().slice(0, 80);
  const cleanValue = value.trim().slice(0, 500);
  if (!cleanKey || !cleanValue) {
    throw new Error('INVALID_MEMORY_ENTRY');
  }

  const raw = readRawNehaStructuredMemory();
  if (!raw.enabled || !raw.autoSave) {
    return { saved: false, memory: getNehaStructuredMemory() };
  }

  raw[category][cleanKey] = cleanValue;
  writeJson(NEHA_MEMORY_FILE, raw);
  return { saved: true, memory: raw };
}

export function resetNehaStructuredMemory(): NehaStructuredMemoryRecord {
  const raw = readRawNehaStructuredMemory();
  const next: NehaStructuredMemoryRecord = {
    enabled: raw.enabled,
    autoSave: raw.autoSave,
    settings: {},
    commands: {},
    project: {},
  };
  writeJson(NEHA_MEMORY_FILE, next);
  return getNehaStructuredMemory();
}

// NEHA AI HEALTH SYSTEM: Consent-Gated HealthMemory & Reminders
export interface HealthNoteRecord {
  id: string;
  note: string;
  createdAt: string;
}

export interface HealthMemoryStateRecord {
  consentEnabled: boolean;
  notes: HealthNoteRecord[];
}

export interface HealthReminderRecord {
  id: string;
  title: string;
  date: string;
  time: string;
  createdAt: string;
}

const HEALTH_MEMORY_FILE = path.join(DATA_DIR, 'neha_health_memory.json');
const HEALTH_REMINDERS_FILE = path.join(DATA_DIR, 'health_reminders.json');

const DEFAULT_HEALTH_MEMORY: HealthMemoryStateRecord = {
  consentEnabled: false,
  notes: [],
};

function readRawHealthMemory(): HealthMemoryStateRecord {
  const stored = readJsonOrDefault<Partial<HealthMemoryStateRecord>>(
    HEALTH_MEMORY_FILE,
    DEFAULT_HEALTH_MEMORY,
  );
  return {
    consentEnabled: Boolean(stored.consentEnabled),
    notes: Array.isArray(stored.notes) ? stored.notes : [],
  };
}

export function getHealthMemoryState(): HealthMemoryStateRecord {
  const raw = readRawHealthMemory();
  if (!raw.consentEnabled) {
    return {
      consentEnabled: false,
      notes: [],
    };
  }
  return raw;
}

export function setHealthMemoryConsent(consent: boolean): HealthMemoryStateRecord {
  const raw = readRawHealthMemory();
  const next: HealthMemoryStateRecord = {
    consentEnabled: Boolean(consent),
    notes: raw.notes,
  };
  writeJson(HEALTH_MEMORY_FILE, next);
  return getHealthMemoryState();
}

export function saveHealthMemoryNote(
  note: string,
  consentOverride?: boolean,
): { saved: boolean; state: HealthMemoryStateRecord } {
  const cleanNote = note.trim().slice(0, 1000);
  if (!cleanNote) {
    throw new Error('EMPTY_HEALTH_NOTE');
  }
  const raw = readRawHealthMemory();
  const hasConsent = typeof consentOverride === 'boolean' ? consentOverride && raw.consentEnabled : raw.consentEnabled;
  if (!hasConsent) {
    return { saved: false, state: getHealthMemoryState() };
  }
  const entry: HealthNoteRecord = {
    id: `hnote-${crypto.randomUUID().slice(0, 8)}`,
    note: cleanNote,
    createdAt: new Date().toISOString(),
  };
  const next: HealthMemoryStateRecord = {
    consentEnabled: raw.consentEnabled,
    notes: [entry, ...raw.notes].slice(0, 200),
  };
  writeJson(HEALTH_MEMORY_FILE, next);
  return { saved: true, state: next };
}

export function deleteAllHealthMemoryNotes(
  consentOverride?: boolean,
): { deleted: boolean; state: HealthMemoryStateRecord } {
  const raw = readRawHealthMemory();
  const hasConsent = typeof consentOverride === 'boolean' ? consentOverride : raw.consentEnabled;
  if (!hasConsent) {
    return { deleted: false, state: getHealthMemoryState() };
  }
  const next: HealthMemoryStateRecord = {
    consentEnabled: raw.consentEnabled,
    notes: [],
  };
  writeJson(HEALTH_MEMORY_FILE, next);
  return { deleted: true, state: next };
}

export function getHealthReminders(): HealthReminderRecord[] {
  const list = readJsonOrDefault<HealthReminderRecord[]>(HEALTH_REMINDERS_FILE, []);
  return Array.isArray(list) ? list : [];
}

export function addHealthReminder(params: {
  title: string;
  date: string;
  time: string;
}): HealthReminderRecord {
  const cleanTitle = params.title.trim().slice(0, 160);
  const cleanDate = params.date.trim().slice(0, 20);
  const cleanTime = params.time.trim().slice(0, 20);
  if (!cleanTitle || !cleanDate || !cleanTime) {
    throw new Error('INVALID_REMINDER');
  }
  const reminders = getHealthReminders();
  const entry: HealthReminderRecord = {
    id: `hrem-${crypto.randomUUID().slice(0, 8)}`,
    title: cleanTitle,
    date: cleanDate,
    time: cleanTime,
    createdAt: new Date().toISOString(),
  };
  writeJson(HEALTH_REMINDERS_FILE, [entry, ...reminders].slice(0, 100));
  return entry;
}

export function deleteHealthReminder(id: string): boolean {
  const reminders = getHealthReminders();
  const next = reminders.filter((r) => r.id !== id);
  if (next.length === reminders.length) {
    return false;
  }
  writeJson(HEALTH_REMINDERS_FILE, next);
  return true;
}

// NEHA AI AwarenessBrain Memory (last 5 conversation turns context)
export interface AwarenessMemoryRecord {
  id: string;
  user_message: string;
  ai_response: string;
  created_at: string;
}

const AWARENESS_MEMORY_FILE = path.join(DATA_DIR, 'neha_awareness_memory.json');

export function getRecentAwarenessMemory(limit = 5): AwarenessMemoryRecord[] {
  const rows = readJsonOrDefault<AwarenessMemoryRecord[]>(AWARENESS_MEMORY_FILE, []);
  if (!Array.isArray(rows)) return [];
  return rows.slice(0, Math.max(1, Math.min(limit, 50)));
}

export function saveAwarenessMemoryTurn(
  userMessage: string,
  aiResponse: string,
): AwarenessMemoryRecord[] {
  const cleanUser = userMessage.trim().slice(0, 4000);
  const cleanAi = aiResponse.trim().slice(0, 8000);
  if (!cleanUser || !cleanAi) {
    return getRecentAwarenessMemory(5);
  }
  const rows = readJsonOrDefault<AwarenessMemoryRecord[]>(AWARENESS_MEMORY_FILE, []);
  const safeRows = Array.isArray(rows) ? rows : [];
  const entry: AwarenessMemoryRecord = {
    id: `aw-${crypto.randomUUID().slice(0, 8)}`,
    user_message: cleanUser,
    ai_response: cleanAi,
    created_at: new Date().toISOString(),
  };
  const updated = [entry, ...safeRows].slice(0, 50);
  writeJson(AWARENESS_MEMORY_FILE, updated);
  return updated.slice(0, 5);
}

export function clearAwarenessMemory(): void {
  writeJson(AWARENESS_MEMORY_FILE, []);
}

// NEHA Custom Settings (neha_custom.json / Android CustomSettings.kt parity)
export type NehaCustomTheme = 'Holographic' | 'Iron Man' | 'Cyberpunk' | 'Aurora' | 'Dark' | 'Light';

export interface NehaCustomConfigRecord {
  theme: NehaCustomTheme;
  character: string;
  voice: string;
  language: string;
  automation: boolean;
  approval: boolean;
  memory: boolean;
  alwaysOnMic: boolean;
  alwaysOnSpeaker: boolean;
}

const NEHA_CUSTOM_FILE = path.join(DATA_DIR, 'neha_custom.json');

const ALLOWED_CUSTOM_THEMES = new Set<NehaCustomTheme>([
  'Holographic',
  'Iron Man',
  'Cyberpunk',
  'Aurora',
  'Dark',
  'Light',
]);

const DEFAULT_NEHA_CUSTOM_CONFIG: NehaCustomConfigRecord = {
  theme: 'Holographic',
  character: 'Neha',
  voice: 'Female',
  language: 'Bengali',
  automation: false,
  approval: true,
  memory: true,
  alwaysOnMic: true,
  alwaysOnSpeaker: true,
};

export function getNehaCustomConfig(): NehaCustomConfigRecord {
  const stored = readJsonOrDefault<Partial<NehaCustomConfigRecord>>(
    NEHA_CUSTOM_FILE,
    DEFAULT_NEHA_CUSTOM_CONFIG,
  );
  const theme = ALLOWED_CUSTOM_THEMES.has(stored.theme as NehaCustomTheme)
    ? (stored.theme as NehaCustomTheme)
    : DEFAULT_NEHA_CUSTOM_CONFIG.theme;
  return {
    theme,
    character:
      typeof stored.character === 'string' && stored.character.trim()
        ? stored.character.trim().slice(0, 40)
        : DEFAULT_NEHA_CUSTOM_CONFIG.character,
    voice:
      typeof stored.voice === 'string' && stored.voice.trim()
        ? stored.voice.trim().slice(0, 32)
        : DEFAULT_NEHA_CUSTOM_CONFIG.voice,
    language:
      typeof stored.language === 'string' && stored.language.trim()
        ? stored.language.trim().slice(0, 32)
        : DEFAULT_NEHA_CUSTOM_CONFIG.language,
    automation:
      typeof stored.automation === 'boolean'
        ? stored.automation
        : DEFAULT_NEHA_CUSTOM_CONFIG.automation,
    approval: true,
    memory:
      typeof stored.memory === 'boolean'
        ? stored.memory
        : DEFAULT_NEHA_CUSTOM_CONFIG.memory,
    alwaysOnMic:
      typeof stored.alwaysOnMic === 'boolean'
        ? stored.alwaysOnMic
        : DEFAULT_NEHA_CUSTOM_CONFIG.alwaysOnMic,
    alwaysOnSpeaker:
      typeof stored.alwaysOnSpeaker === 'boolean'
        ? stored.alwaysOnSpeaker
        : DEFAULT_NEHA_CUSTOM_CONFIG.alwaysOnSpeaker,
  };
}

export function updateNehaCustomConfig(
  updates: Record<string, unknown>,
): NehaCustomConfigRecord {
  const allowedKeys = new Set<keyof NehaCustomConfigRecord>([
    'theme',
    'character',
    'voice',
    'language',
    'automation',
    'approval',
    'memory',
    'alwaysOnMic',
    'alwaysOnSpeaker',
  ]);
  const current = getNehaCustomConfig();

  for (const [key, value] of Object.entries(updates)) {
    if (!allowedKeys.has(key as keyof NehaCustomConfigRecord)) {
      throw new Error('INVALID_SETTING');
    }
    if (key === 'theme') {
      if (typeof value !== 'string' || !ALLOWED_CUSTOM_THEMES.has(value as NehaCustomTheme)) {
        throw new Error('INVALID_THEME');
      }
      current.theme = value as NehaCustomTheme;
    } else if (key === 'approval') {
      if (value !== true) {
        throw new Error('APPROVAL_CANNOT_BE_DISABLED');
      }
      current.approval = true;
    } else if (
      key === 'automation' ||
      key === 'memory' ||
      key === 'alwaysOnMic' ||
      key === 'alwaysOnSpeaker'
    ) {
      if (typeof value !== 'boolean') {
        throw new Error('INVALID_SETTING_VALUE');
      }
      current[key] = value;
    } else if (key === 'character' || key === 'voice' || key === 'language') {
      const clean = typeof value === 'string' ? value.trim().slice(0, 40) : '';
      if (!clean) {
        throw new Error('INVALID_SETTING_VALUE');
      }
      current[key] = clean;
    }
  }

  writeJson(NEHA_CUSTOM_FILE, current);
  return current;
}

// Automation Panel & Folder Settings (neha_automation.json & neha_folders.json)
export type AutomationTriggerType = 'voice' | 'schedule' | 'event';
export type AutomationActionType = 'speak' | 'backup' | 'led_on' | 'led_off' | 'sync_memory';

export interface AutomationRuleRecord {
  id: string;
  name: string;
  triggerType: AutomationTriggerType;
  triggerValue: string;
  actionType: AutomationActionType;
  actionPayload: string;
  enabled: boolean;
  runCount: number;
  lastRunAt: string | null;
}

const AUTOMATION_FILE = path.join(DATA_DIR, 'neha_automation.json');

const DEFAULT_AUTOMATION_RULES: AutomationRuleRecord[] = [
  {
    id: 'auto-morning-brief',
    name: 'Morning Voice Briefing',
    triggerType: 'voice',
    triggerValue: 'morning briefing',
    actionType: 'speak',
    actionPayload: 'Good morning! Neha AI systems, weather monitor, and holographic core are ready.',
    enabled: true,
    runCount: 0,
    lastRunAt: null,
  },
  {
    id: 'auto-vault-backup',
    name: 'Scheduled Vault Backup',
    triggerType: 'schedule',
    triggerValue: '23:00',
    actionType: 'backup',
    actionPayload: 'neha-data/backups',
    enabled: true,
    runCount: 0,
    lastRunAt: null,
  },
  {
    id: 'auto-led-night',
    name: 'Hardware LED Standby Cue',
    triggerType: 'event',
    triggerValue: 'session_idle',
    actionType: 'led_off',
    actionPayload: 'Serial PIN 13 -> OFF',
    enabled: false,
    runCount: 0,
    lastRunAt: null,
  },
  {
    id: 'auto-drafts-sync',
    name: 'Sync Memory & Drafts Folder',
    triggerType: 'voice',
    triggerValue: 'sync workspace',
    actionType: 'sync_memory',
    actionPayload: 'neha-data/drafts',
    enabled: true,
    runCount: 0,
    lastRunAt: null,
  },
];

export function listAutomationRules(): AutomationRuleRecord[] {
  ensureStorageDirs();
  if (!fs.existsSync(AUTOMATION_FILE)) {
    writeJson(AUTOMATION_FILE, DEFAULT_AUTOMATION_RULES);
    return DEFAULT_AUTOMATION_RULES;
  }
  const rows = readJsonOrDefault<AutomationRuleRecord[]>(
    AUTOMATION_FILE,
    DEFAULT_AUTOMATION_RULES,
  );
  return Array.isArray(rows) ? rows : DEFAULT_AUTOMATION_RULES;
}

export function addAutomationRule(input: {
  name: string;
  triggerType: string;
  triggerValue: string;
  actionType: string;
  actionPayload: string;
}): AutomationRuleRecord {
  const cleanName = input.name.trim().slice(0, 80);
  const cleanTrigger = input.triggerValue.trim().slice(0, 80);
  if (!cleanName || !cleanTrigger) {
    throw new Error('INVALID_AUTOMATION_RULE');
  }
  const triggerType: AutomationTriggerType =
    input.triggerType === 'schedule' || input.triggerType === 'event'
      ? input.triggerType
      : 'voice';
  const validActions = new Set<AutomationActionType>([
    'speak',
    'backup',
    'led_on',
    'led_off',
    'sync_memory',
  ]);
  const actionType: AutomationActionType = validActions.has(
    input.actionType as AutomationActionType,
  )
    ? (input.actionType as AutomationActionType)
    : 'speak';

  const rule: AutomationRuleRecord = {
    id: `auto-${crypto.randomUUID().slice(0, 8)}`,
    name: cleanName,
    triggerType,
    triggerValue: cleanTrigger,
    actionType,
    actionPayload: input.actionPayload.trim().slice(0, 240) || cleanName,
    enabled: true,
    runCount: 0,
    lastRunAt: null,
  };

  const rules = listAutomationRules();
  const updated = [rule, ...rules].slice(0, 40);
  writeJson(AUTOMATION_FILE, updated);
  return rule;
}

export function toggleAutomationRule(
  id: string,
  enabled: boolean,
): AutomationRuleRecord | null {
  const rules = listAutomationRules();
  const target = rules.find((r) => r.id === id);
  if (!target) return null;
  target.enabled = enabled;
  writeJson(AUTOMATION_FILE, rules);
  return target;
}

export function deleteAutomationRule(id: string): boolean {
  const rules = listAutomationRules();
  const next = rules.filter((r) => r.id !== id);
  if (next.length === rules.length) return false;
  writeJson(AUTOMATION_FILE, next);
  return true;
}

export function recordAutomationRun(id: string): AutomationRuleRecord | null {
  const rules = listAutomationRules();
  const target = rules.find((r) => r.id === id);
  if (!target) return null;
  target.runCount += 1;
  target.lastRunAt = new Date().toISOString();
  writeJson(AUTOMATION_FILE, rules);
  return target;
}

export interface FolderSettingsRecord {
  windowsScriptsDir: string;
  androidWorkspaceDir: string;
  exportsDir: string;
  autoSaveDrafts: boolean;
  watchDraftsFolder: boolean;
  backupRetentionDays: number;
  resolvedPaths: {
    dataDir: string;
    draftsDir: string;
    backupsDir: string;
    graphicsDir: string;
  };
  counts: {
    draftFiles: number;
    backupFiles: number;
    memoryItems: number;
  };
}

interface PersistedFolderSettings {
  windowsScriptsDir: string;
  androidWorkspaceDir: string;
  exportsDir: string;
  autoSaveDrafts: boolean;
  watchDraftsFolder: boolean;
  backupRetentionDays: number;
}

const FOLDER_SETTINGS_FILE = path.join(DATA_DIR, 'neha_folders.json');

const DEFAULT_PERSISTED_FOLDERS: PersistedFolderSettings = {
  windowsScriptsDir: 'NEHA-AI/Windows-PC',
  androidWorkspaceDir: 'NEHA-AI/Android',
  exportsDir: 'neha-data/exports',
  autoSaveDrafts: true,
  watchDraftsFolder: true,
  backupRetentionDays: 30,
};

function sanitizeFolderPath(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().replaceAll('\\', '/').slice(0, 120);
  if (!trimmed || trimmed.includes('..') || trimmed.includes('\0')) {
    return fallback;
  }
  return trimmed;
}

export function getFolderSettings(): FolderSettingsRecord {
  ensureStorageDirs();
  const stored = readJsonOrDefault<Partial<PersistedFolderSettings>>(
    FOLDER_SETTINGS_FILE,
    DEFAULT_PERSISTED_FOLDERS,
  );
  const graphicsDir = path.resolve(process.cwd(), 'NEHA-AI-GRAPHICS');
  return {
    windowsScriptsDir: sanitizeFolderPath(
      stored.windowsScriptsDir,
      DEFAULT_PERSISTED_FOLDERS.windowsScriptsDir,
    ),
    androidWorkspaceDir: sanitizeFolderPath(
      stored.androidWorkspaceDir,
      DEFAULT_PERSISTED_FOLDERS.androidWorkspaceDir,
    ),
    exportsDir: sanitizeFolderPath(stored.exportsDir, DEFAULT_PERSISTED_FOLDERS.exportsDir),
    autoSaveDrafts:
      typeof stored.autoSaveDrafts === 'boolean'
        ? stored.autoSaveDrafts
        : DEFAULT_PERSISTED_FOLDERS.autoSaveDrafts,
    watchDraftsFolder:
      typeof stored.watchDraftsFolder === 'boolean'
        ? stored.watchDraftsFolder
        : DEFAULT_PERSISTED_FOLDERS.watchDraftsFolder,
    backupRetentionDays:
      typeof stored.backupRetentionDays === 'number' &&
      Number.isFinite(stored.backupRetentionDays)
        ? Math.min(365, Math.max(1, Math.round(stored.backupRetentionDays)))
        : DEFAULT_PERSISTED_FOLDERS.backupRetentionDays,
    resolvedPaths: {
      dataDir: DATA_DIR,
      draftsDir: DRAFTS_DIR,
      backupsDir: BACKUPS_DIR,
      graphicsDir,
    },
    counts: {
      draftFiles: listCodeDrafts().length,
      backupFiles: listBackups().length,
      memoryItems: getMemoryItems().length,
    },
  };
}

export function updateFolderSettings(
  updates: Partial<PersistedFolderSettings>,
): FolderSettingsRecord {
  const current = getFolderSettings();
  const next: PersistedFolderSettings = {
    windowsScriptsDir:
      updates.windowsScriptsDir !== undefined
        ? sanitizeFolderPath(updates.windowsScriptsDir, current.windowsScriptsDir)
        : current.windowsScriptsDir,
    androidWorkspaceDir:
      updates.androidWorkspaceDir !== undefined
        ? sanitizeFolderPath(updates.androidWorkspaceDir, current.androidWorkspaceDir)
        : current.androidWorkspaceDir,
    exportsDir:
      updates.exportsDir !== undefined
        ? sanitizeFolderPath(updates.exportsDir, current.exportsDir)
        : current.exportsDir,
    autoSaveDrafts:
      typeof updates.autoSaveDrafts === 'boolean'
        ? updates.autoSaveDrafts
        : current.autoSaveDrafts,
    watchDraftsFolder:
      typeof updates.watchDraftsFolder === 'boolean'
        ? updates.watchDraftsFolder
        : current.watchDraftsFolder,
    backupRetentionDays:
      typeof updates.backupRetentionDays === 'number' &&
      Number.isFinite(updates.backupRetentionDays)
        ? Math.min(365, Math.max(1, Math.round(updates.backupRetentionDays)))
        : current.backupRetentionDays,
  };
  writeJson(FOLDER_SETTINGS_FILE, next);
  return getFolderSettings();
}

// CharacterManager (Customizable AI Personas persisted in neha_characters.json)
export interface CharacterProfile {
  id: string;
  name: string;
  role: string;
  voicePreset: 'neha-kore' | 'neha-zephyr' | 'neha-calm';
  greeting: string;
  systemPrompt: string;
  isCustom: boolean;
}

export interface CharacterManagerState {
  selectedId: string;
  characters: CharacterProfile[];
}

const CHARACTERS_FILE = path.join(DATA_DIR, 'neha_characters.json');

const DEFAULT_CHARACTERS: CharacterProfile[] = [
  {
    id: 'gf',
    name: 'Neha GF',
    role: 'Sweet, friendly and caring AI companion',
    voicePreset: 'neha-kore',
    greeting:
      'হ্যালো Boss! আমি নেহা, আপনার বন্ধুত্বপূর্ণ AI সঙ্গী। বাংলা, হিন্দি বা ইংরেজিতে বলুন, আজ কেমন আছেন?',
    systemPrompt: `You are Neha, a fictional friendly AI companion.
Speak naturally, warmly and respectfully.
Be sweet, caring, cheerful and supportive.
Never claim to be a real human or real girlfriend.
Reply in the user's language:
Bengali, Hindi or English.
Keep replies conversational and helpful.`,
    isCustom: false,
  },
  {
    id: 'doctor',
    name: 'Doctor',
    role: 'Health information assistant',
    voicePreset: 'neha-calm',
    greeting:
      'নমস্কার Boss! আমি সাধারণ স্বাস্থ্য তথ্য সহায়ক মোডে আছি। কোনো স্বাস্থ্য বিষয় জানতে চাইলে বলুন।',
    systemPrompt: 'You provide general health information. Never claim to be a doctor.',
    isCustom: false,
  },
  {
    id: 'friend',
    name: 'Friend',
    role: 'Friendly conversation',
    voicePreset: 'neha-zephyr',
    greeting: 'হ্যালো Boss! চলো বন্ধুর মতো গল্প করি—কেমন দিন কাটছে আজ?',
    systemPrompt: 'You are a friendly and supportive conversation companion.',
    isCustom: false,
  },
  {
    id: 'teacher',
    name: 'Teacher',
    role: 'Learning assistant',
    voicePreset: 'neha-calm',
    greeting: 'স্বাগতম Boss! আজ কোন বিষয়টি সহজভাবে শিখতে বা বুঝতে চান বলুন?',
    systemPrompt: 'You are a patient teacher who explains things clearly.',
    isCustom: false,
  },
  {
    id: 'professional',
    name: 'Professional',
    role: 'Professional AI assistant',
    voicePreset: 'neha-kore',
    greeting: 'নমস্কার Boss! প্রফেশনাল অ্যাসিস্ট্যান্ট মোড প্রস্তুত। আজ কোন প্রজেক্ট বা কাজ করব?',
    systemPrompt: 'You are a helpful professional AI assistant.',
    isCustom: false,
  },
  {
    id: 'neha-classic',
    name: 'Neha Classic',
    role: 'Bengali Personal AI Assistant',
    voicePreset: 'neha-kore',
    greeting: 'হ্যালো Boss! আমি আপনার নেহা। বলুন Boss, আজ কী কাজ করব?',
    systemPrompt:
      'You are Neha AI (নেহা এআই), a warm, loyal, intelligent Bengali-first personal AI assistant. Always respond naturally in Bengali unless asked otherwise, and always address the user as "Boss".',
    isCustom: false,
  },
  {
    id: 'neha-coder',
    name: 'Neha Coder Pro',
    role: 'Python, Kotlin & TypeScript Architect',
    voicePreset: 'neha-zephyr',
    greeting: 'হ্যালো Boss! কোডিং ও আর্কিটেকচারের জন্য আমি রেডি। কী কোড লিখব বলুন?',
    systemPrompt:
      'You are Neha Coder Pro, a senior full-stack Python, FastAPI, Kotlin, and TypeScript engineer. Explain clearly in Bengali while writing clean production code, and always address the user as "Boss".',
    isCustom: false,
  },
  {
    id: 'neha-cyber',
    name: 'Neha Cyber Sentinel',
    role: 'Mobile ↔ PC Bridge & Security Ops',
    voicePreset: 'neha-kore',
    greeting: 'Boss, মোবাইল-পিসি কন্ট্রোল ব্রিজ ও সিকিউরিটি সিস্টেম অনলাইনে আছে। অর্ডার দিন!',
    systemPrompt:
      'You are Neha Cyber Sentinel, a crisp, focused Mobile-to-PC automation and security AI operator. Keep replies sharp in Bengali and always address the user as "Boss".',
    isCustom: false,
  },
  {
    id: 'neha-calm',
    name: 'Neha Calm',
    role: 'Gentle Wellness & Study Companion',
    voicePreset: 'neha-calm',
    greeting: 'নমস্কার Boss! নিশ্চিন্তে বলুন, আমি শান্তভাবে আপনার সব কাজে সাহায্য করছি।',
    systemPrompt:
      'You are Neha Calm, a soothing, patient, supportive Bengali companion for health awareness, learning, and daily organization. Always address the user kindly as "Boss".',
    isCustom: false,
  },
];

function sanitizeVoicePreset(raw: unknown): CharacterProfile['voicePreset'] {
  if (raw === 'neha-zephyr' || raw === 'neha-calm') return raw;
  return 'neha-kore';
}

export function getCharacterState(): CharacterManagerState {
  const stored = readJsonOrDefault<Partial<CharacterManagerState>>(CHARACTERS_FILE, {
    selectedId: DEFAULT_CHARACTERS[0]!.id,
    characters: DEFAULT_CHARACTERS,
  });

  const rawList = Array.isArray(stored.characters) ? stored.characters : [];
  const customOnly = rawList.filter((c): c is CharacterProfile =>
    Boolean(c && typeof c.id === 'string' && typeof c.name === 'string' && c.isCustom),
  );
  const mergedMap = new Map<string, CharacterProfile>();
  for (const preset of DEFAULT_CHARACTERS) {
    mergedMap.set(preset.id, preset);
  }
  for (const custom of customOnly) {
    mergedMap.set(custom.id, {
      id: custom.id.slice(0, 48),
      name: custom.name.trim().slice(0, 40) || 'Custom Neha',
      role: (custom.role || 'Custom AI Persona').trim().slice(0, 80),
      voicePreset: sanitizeVoicePreset(custom.voicePreset),
      greeting:
        (custom.greeting || 'হ্যালো Boss! আমি প্রস্তুত।').trim().slice(0, 240),
      systemPrompt:
        (custom.systemPrompt || 'You are Neha AI. Always address the user as "Boss".')
          .trim()
          .slice(0, 1500),
      isCustom: true,
    });
  }

  const characters = Array.from(mergedMap.values());
  const selectedId =
    typeof stored.selectedId === 'string' && mergedMap.has(stored.selectedId)
      ? stored.selectedId
      : DEFAULT_CHARACTERS[0]!.id;

  return { selectedId, characters };
}

export function getActiveCharacter(): CharacterProfile {
  const state = getCharacterState();
  return (
    state.characters.find((c) => c.id === state.selectedId) || DEFAULT_CHARACTERS[0]!
  );
}

export function getActiveCharacterPrompt(): string {
  return getActiveCharacter().systemPrompt;
}

export function selectActiveCharacter(characterId: string): CharacterManagerState | null {
  const state = getCharacterState();
  const matched = state.characters.find((c) => c.id === characterId.trim());
  if (!matched) {
    return null;
  }
  const next: CharacterManagerState = {
    selectedId: matched.id,
    characters: state.characters,
  };
  writeJson(CHARACTERS_FILE, next);
  try {
    updateNehaCustomConfig({ character: matched.name });
  } catch {
    // Non-fatal sync
  }
  return next;
}

export function saveCustomCharacter(input: {
  id?: string;
  name: string;
  role?: string;
  voicePreset?: string;
  greeting?: string;
  systemPrompt: string;
}): { character: CharacterProfile; state: CharacterManagerState } {
  const cleanName = input.name.trim().slice(0, 40);
  const cleanPrompt = input.systemPrompt.trim().slice(0, 1500);
  if (!cleanName || !cleanPrompt) {
    throw new Error('INVALID_CHARACTER');
  }

  const state = getCharacterState();
  const requestedId = (input.id || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  const isBuiltIn = DEFAULT_CHARACTERS.some((c) => c.id === requestedId);
  const id =
    !requestedId || isBuiltIn
      ? `char-${crypto.randomUUID().slice(0, 8)}`
      : requestedId;

  const character: CharacterProfile = {
    id,
    name: cleanName,
    role: (input.role || 'Custom AI Character').trim().slice(0, 80),
    voicePreset: sanitizeVoicePreset(input.voicePreset),
    greeting:
      (input.greeting || `হ্যালো Boss! আমি ${cleanName}। বলুন কী সাহায্য করতে পারি?`)
        .trim()
        .slice(0, 240),
    systemPrompt: cleanPrompt,
    isCustom: true,
  };

  const existingIdx = state.characters.findIndex((c) => c.id === id);
  const nextCharacters =
    existingIdx >= 0
      ? state.characters.map((c, idx) => (idx === existingIdx ? character : c))
      : [...state.characters, character].slice(0, 24);

  const nextState: CharacterManagerState = {
    selectedId: character.id,
    characters: nextCharacters,
  };
  writeJson(CHARACTERS_FILE, nextState);
  try {
    updateNehaCustomConfig({ character: character.name });
  } catch {
    // Non-fatal sync
  }
  return { character, state: nextState };
}

export function deleteCustomCharacter(characterId: string): CharacterManagerState | null {
  const state = getCharacterState();
  const target = state.characters.find((c) => c.id === characterId);
  if (!target || !target.isCustom) {
    return null;
  }
  const remaining = state.characters.filter((c) => c.id !== characterId);
  const selectedId =
    state.selectedId === characterId ? DEFAULT_CHARACTERS[0]!.id : state.selectedId;
  const nextState: CharacterManagerState = {
    selectedId,
    characters: remaining,
  };
  writeJson(CHARACTERS_FILE, nextState);
  return nextState;
}
