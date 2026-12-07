export type AuthMode = 'env' | 'claimed' | 'unclaimed';

export interface SecurityConfig {
  requirePassword: boolean;
  requirePasscode: boolean;
  startupLock: boolean;
}

export interface AuthStatus {
  configured: boolean;
  mode: AuthMode;
  hasRecoveryKey?: boolean;
  securityConfig?: SecurityConfig;
}

export interface HealthResponse {
  assistant: string;
  status: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  gptMeta?: {
    detectedLanguage: string;
    detectedLocale: string;
    translation: string | null;
    translationLanguage: string | null;
    translationLocale: string | null;
  } | null;
  suggestedCommand?: {
    type: 'launch' | 'memory' | 'draft';
    label: string;
    payload: Record<string, string>;
  } | null;
  externalLink?: {
    label: string;
    url: string;
  } | null;
  quickApps?: Array<{
    id: string;
    label: string;
    kind: 'device' | 'web' | 'tab';
    target: string;
  }> | null;
}

export interface MemoryItem {
  id: string;
  note: string;
  category: 'general' | 'preference' | 'task' | 'system';
  createdAt: string;
}

export interface AllowedApp {
  id: string;
  label: string;
  platform: 'Windows-PC' | 'Android';
  executable: string;
  description: string;
}

export interface LaunchRecord {
  id: string;
  app: string;
  label: string;
  platform: 'Windows-PC' | 'Android';
  status: 'dispatched' | 'blocked' | 'awaiting_confirmation';
  detail: string;
  timestamp: string;
}

export interface PluginItem {
  id: string;
  name: string;
  module: string;
  description: string;
  version: string;
  enabled: boolean;
  lastUpdated: string;
}

export interface CodeDraft {
  filename: string;
  code: string;
  bytes: number;
  updatedAt: string;
}

export interface ComponentVersion {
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

export interface ArchitectureFile {
  path: string;
  group: 'Android' | 'Windows-PC' | 'AI-BRAIN' | 'UPDATE-SYSTEM';
  language: 'kotlin' | 'python' | 'json';
  summary: string;
  code: string;
}

export interface SerialLogEntry {
  id: string;
  payload: string;
  ledOn: boolean;
  transport: 'web-serial' | 'relay';
  timestamp: string;
}

export interface LedState {
  ledOn: boolean;
  portLabel: string;
  baudRate: number;
  updatedAt: string;
  logs: SerialLogEntry[];
}

export interface NehaSystemConfig {
  assistant: string;
  voice: 'female' | 'standard';
  language: 'bn' | 'en' | 'hi' | 'auto';
  theme: 'holographic' | 'dark' | 'light';
  brain: 'cloud_local' | 'cloud' | 'local';
}

export type StructuredMemoryCategory = 'settings' | 'commands' | 'project';

export interface NehaStructuredMemory {
  enabled: boolean;
  autoSave: boolean;
  settings: Record<string, string>;
  commands: Record<string, string>;
  project: Record<string, string>;
}

export type HealthModuleType = 'general' | 'hearing';

export interface HealthSafetyResult {
  urgent: boolean;
  message: string;
  matchedTerms: string[];
}

export interface HealthAskResponse {
  module: HealthModuleType;
  question: string;
  answer: string;
  safety: HealthSafetyResult;
  source: 'rule' | 'cloud';
}

export interface HealthNoteItem {
  id: string;
  note: string;
  createdAt: string;
}

export interface HealthMemoryState {
  consentEnabled: boolean;
  notes: HealthNoteItem[];
}

export interface HealthReminderItem {
  id: string;
  title: string;
  date: string;
  time: string;
  createdAt: string;
}

export interface SystemAwarenessState {
  platform: string;
  time: string;
  brain_status: 'Online' | 'Offline';
  memory_status: 'Active' | 'Paused';
}

export interface AwarenessMemoryTurn {
  id: string;
  user_message: string;
  ai_response: string;
  created_at: string;
}

export interface AnswerEngineResponse {
  success: boolean;
  answer: string;
  error: string;
}

export interface AwarenessChatResponse {
  success: boolean;
  answer: string;
  awareness: SystemAwarenessState;
  recentMemory: AwarenessMemoryTurn[];
  error?: string;
}

export type NehaCustomTheme = 'Holographic' | 'Iron Man' | 'Cyberpunk' | 'Aurora' | 'Dark' | 'Light';

export interface NehaCustomConfig {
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

export type AutomationTriggerType = 'voice' | 'schedule' | 'event';

export type AutomationActionType = 'speak' | 'backup' | 'led_on' | 'led_off' | 'sync_memory';

export interface AutomationRule {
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

export interface FolderSettings {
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
