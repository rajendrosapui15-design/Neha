import type {
  AllowedApp,
  AnswerEngineResponse,
  ArchitectureFile,
  AuthStatus,
  AutomationRule,
  AwarenessChatResponse,
  AwarenessMemoryTurn,
  BackupRecord,
  BridgeCommandAction,
  BridgeCommandRecord,
  BridgeDeviceRole,
  BridgeStateSnapshot,
  CharacterManagerState,
  CharacterProfile,
  ChatTurn,
  CodeDraft,
  ComponentVersion,
  FolderSettings,
  HealthAskResponse,
  HealthMemoryState,
  HealthModuleType,
  HealthReminderItem,
  HealthResponse,
  LaunchRecord,
  LedState,
  MemoryItem,
  NehaCustomConfig,
  NehaStructuredMemory,
  NehaSystemConfig,
  PluginItem,
  SecurityConfig,
  StructuredMemoryCategory,
  SystemAwarenessState,
} from '../types/NEHA';

export class ApiError extends Error {
  status: number;
  payload: Record<string, unknown>;

  constructor(status: number, message: string, payload: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { detail: text };
    }
  }

  if (!res.ok) {
    const message =
      (typeof parsed.detail === 'string' && parsed.detail) ||
      (typeof parsed.error === 'string' && parsed.error) ||
      `Request failed (${res.status})`;
    throw new ApiError(res.status, message, parsed);
  }

  return parsed as unknown as T;
}

export const nehaApi = {
  getHealth: () => requestJson<HealthResponse>('/health'),

  getAuthStatus: () => requestJson<AuthStatus>('/api/auth/status'),

  startDirectSession: () =>
    requestJson<{ token: string; expiresInSeconds: number }>('/api/auth/direct-session', {
      method: 'POST',
    }),

  getSecurityConfig: (token: string) =>
    requestJson<SecurityConfig>('/api/auth/security-config', {}, token),

  updateSecurityConfig: (token: string, updates: Partial<SecurityConfig>) =>
    requestJson<SecurityConfig>(
      '/api/auth/security-config',
      {
        method: 'PATCH',
        body: JSON.stringify(updates),
      },
      token,
    ),

  setupPasscode: (passcode: string) =>
    requestJson<{ token: string; expiresInSeconds: number; recoveryKey: string }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  login: (passcode: string) =>
    requestJson<{ token: string; expiresInSeconds: number }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  changePasscode: (token: string, currentPasscode: string, newPasscode: string) =>
    requestJson<{ token: string; expiresInSeconds: number; recoveryKey: string }>(
      '/api/auth/change-passcode',
      {
        method: 'POST',
        body: JSON.stringify({ currentPasscode, newPasscode }),
      },
      token,
    ),

  requestResetCode: () =>
    requestJson<{ requested: boolean; cooldownSeconds: number; detail: string }>(
      '/api/auth/request-reset-code',
      { method: 'POST' },
    ),

  resetPasscode: (payload: { recoveryKey?: string; resetCode?: string; newPasscode: string }) =>
    requestJson<{ token: string; expiresInSeconds: number; recoveryKey: string }>(
      '/api/auth/reset-passcode',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  getArchitecture: () => requestJson<{ files: ArchitectureFile[] }>('/api/architecture'),

  chat: (
    token: string,
    message: string,
    history: Array<{ role: 'user' | 'assistant'; content: string }>,
    targetLanguage = 'auto',
  ) =>
    requestJson<{
      reply: string;
      detectedLanguage: string;
      detectedLocale: string;
      translation: string | null;
      translationLanguage: string | null;
      translationLocale: string | null;
      suggestedCommand: ChatTurn['suggestedCommand'];
    }>(
      '/api/chat',
      {
        method: 'POST',
        body: JSON.stringify({ message, history, targetLanguage }),
      },
      token,
    ),

  getPcApps: (token: string) =>
    requestJson<{ apps: AllowedApp[]; logs: LaunchRecord[] }>('/pc/apps', {}, token),

  launchApp: (token: string, name: string, confirmed: boolean) =>
    requestJson<Record<string, unknown>>(
      '/pc/launch',
      {
        method: 'POST',
        body: JSON.stringify({ name, confirmed }),
      },
      token,
    ),

  getMemories: (token: string) => requestJson<{ items: MemoryItem[] }>('/memory', {}, token),

  addMemory: (token: string, note: string, category: MemoryItem['category']) =>
    requestJson<{ saved: boolean; item: MemoryItem }>(
      '/memory',
      {
        method: 'POST',
        body: JSON.stringify({ note, category }),
      },
      token,
    ),

  deleteMemory: (token: string, id: string) =>
    requestJson<{ deleted: boolean }>(`/memory/${encodeURIComponent(id)}`, { method: 'DELETE' }, token),

  getPlugins: (token: string) => requestJson<PluginItem[]>('/plugins', {}, token),

  togglePlugin: (token: string, id: string, enabled: boolean) =>
    requestJson<PluginItem>(
      `/plugins/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      },
      token,
    ),

  getDrafts: (token: string) => requestJson<{ drafts: CodeDraft[] }>('/coding/drafts', {}, token),

  saveDraft: (token: string, filename: string, code: string) =>
    requestJson<{ saved: boolean; draft: CodeDraft }>(
      '/coding/draft',
      {
        method: 'POST',
        body: JSON.stringify({ filename, code }),
      },
      token,
    ),

  generateDraft: (token: string, filename: string, prompt: string) =>
    requestJson<{ filename: string; code: string }>(
      '/coding/generate',
      {
        method: 'POST',
        body: JSON.stringify({ filename, prompt }),
      },
      token,
    ),

  deleteDraft: (token: string, filename: string) =>
    requestJson<{ deleted: boolean }>(
      `/coding/drafts/${encodeURIComponent(filename)}`,
      { method: 'DELETE' },
      token,
    ),

  getUpdateStatus: (token: string) =>
    requestJson<{ versions: ComponentVersion[]; backups: BackupRecord[] }>(
      '/api/update/status',
      {},
      token,
    ),

  verifySignature: (token: string, component: string, version: string, sha256: string) =>
    requestJson<{ verified: boolean; expectedSha256: string; hmacFingerprint: string }>(
      '/api/update/verify',
      {
        method: 'POST',
        body: JSON.stringify({ component, version, sha256 }),
      },
      token,
    ),

  createBackup: (token: string) =>
    requestJson<{ created: boolean; backup: BackupRecord }>(
      '/api/update/backup',
      { method: 'POST' },
      token,
    ),

  getLedState: (token: string) => requestJson<LedState>('/api/hardware/led', {}, token),

  sendLedCommand: (
    token: string,
    command: 'turn on the led' | 'turn off the led',
    transport: 'web-serial' | 'relay' = 'relay',
    portLabel?: string,
  ) =>
    requestJson<LedState>(
      '/api/hardware/led',
      {
        method: 'POST',
        body: JSON.stringify({ command, transport, portLabel }),
      },
      token,
    ),

  getWeather: (token: string, city: string = 'Kolkata') =>
    requestJson<{
      city: string;
      country: string;
      temperatureC: number;
      pressureHpa: number;
      humidityPercent: number;
      description: string;
    }>(`/api/tools/weather?city=${encodeURIComponent(city)}`, {}, token),

  getWikipedia: (token: string, query: string) =>
    requestJson<{
      title: string;
      extract: string;
      url: string;
    }>(`/api/tools/wikipedia?q=${encodeURIComponent(query)}`, {}, token),

  getNews: (token: string) =>
    requestJson<{
      articles: Array<{ title: string; link: string; pubDate: string }>;
    }>('/api/tools/news', {}, token),

  getSystemInfo: (token: string) =>
    requestJson<{
      cpuPercent: number;
      memoryPercent: number;
      totalMemoryGb: number;
      freeMemoryGb: number;
      uptimeSeconds: number;
      platform: string;
    }>('/api/tools/system', {}, token),

  getNehaConfig: (token: string) =>
    requestJson<NehaSystemConfig>('/api/neha/config', {}, token),

  updateNehaConfig: (token: string, updates: Partial<NehaSystemConfig>) =>
    requestJson<NehaSystemConfig>(
      '/api/neha/config',
      {
        method: 'PATCH',
        body: JSON.stringify(updates),
      },
      token,
    ),

  getNehaStructuredMemory: (token: string) =>
    requestJson<NehaStructuredMemory>('/api/neha/memory', {}, token),

  setNehaMemoryConsent: (token: string, consent: boolean) =>
    requestJson<NehaStructuredMemory>(
      '/api/neha/memory/consent',
      {
        method: 'POST',
        body: JSON.stringify({ consent }),
      },
      token,
    ),

  saveNehaStructuredMemory: (
    token: string,
    category: StructuredMemoryCategory,
    key: string,
    value: string,
  ) =>
    requestJson<{ saved: boolean; memory: NehaStructuredMemory }>(
      '/api/neha/memory',
      {
        method: 'POST',
        body: JSON.stringify({ category, key, value }),
      },
      token,
    ),

  resetNehaStructuredMemory: (token: string) =>
    requestJson<NehaStructuredMemory>(
      '/api/neha/memory',
      { method: 'DELETE' },
      token,
    ),

  speakNeuralVoice: (
    token: string,
    text: string,
    preset: string = 'neha-kore',
    locale: string = 'en-IN',
  ) =>
    requestJson<{
      audioBase64: string;
      mimeType: string;
      voiceName: string;
      preset: string;
    }>(
      '/api/voice/speak',
      {
        method: 'POST',
        body: JSON.stringify({ text, preset, locale }),
      },
      token,
    ),

  askHealthAi: (
    token: string,
    module: HealthModuleType,
    question: string,
    useCloudAi = false,
  ) =>
    requestJson<HealthAskResponse>(
      '/api/neha/health/ask',
      {
        method: 'POST',
        body: JSON.stringify({ module, question, useCloudAi }),
      },
      token,
    ),

  getHealthMemory: (token: string) =>
    requestJson<HealthMemoryState>('/api/neha/health/memory', {}, token),

  setHealthMemoryConsent: (token: string, consent: boolean) =>
    requestJson<HealthMemoryState>(
      '/api/neha/health/memory/consent',
      {
        method: 'POST',
        body: JSON.stringify({ consent }),
      },
      token,
    ),

  saveHealthNote: (token: string, note: string) =>
    requestJson<{ saved: boolean; state: HealthMemoryState }>(
      '/api/neha/health/memory',
      {
        method: 'POST',
        body: JSON.stringify({ note }),
      },
      token,
    ),

  deleteAllHealthNotes: (token: string) =>
    requestJson<{ deleted: boolean; state: HealthMemoryState }>(
      '/api/neha/health/memory',
      { method: 'DELETE' },
      token,
    ),

  getHealthReminders: (token: string) =>
    requestJson<{ reminders: HealthReminderItem[] }>('/api/neha/health/reminders', {}, token),

  addHealthReminder: (token: string, title: string, date: string, time: string) =>
    requestJson<{ saved: boolean; reminder: HealthReminderItem; reminders: HealthReminderItem[] }>(
      '/api/neha/health/reminders',
      {
        method: 'POST',
        body: JSON.stringify({ title, date, time }),
      },
      token,
    ),

  deleteHealthReminder: (token: string, id: string) =>
    requestJson<{ deleted: boolean; reminders: HealthReminderItem[] }>(
      `/api/neha/health/reminders/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token,
    ),

  askAnswerEngine: (token: string, question: string, language = 'auto') =>
    requestJson<AnswerEngineResponse>(
      '/ask',
      {
        method: 'POST',
        body: JSON.stringify({ question, language }),
      },
      token,
    ),

  getAwarenessState: (token: string) =>
    requestJson<{ awareness: SystemAwarenessState; recentMemory: AwarenessMemoryTurn[] }>(
      '/api/neha/awareness',
      {},
      token,
    ),

  chatAwarenessBrain: (token: string, message: string, language = 'Auto') =>
    requestJson<AwarenessChatResponse>(
      '/api/neha/awareness/chat',
      {
        method: 'POST',
        body: JSON.stringify({ message, language }),
      },
      token,
    ),

  clearAwarenessMemory: (token: string) =>
    requestJson<{ cleared: boolean; awareness: SystemAwarenessState; recentMemory: AwarenessMemoryTurn[] }>(
      '/api/neha/awareness/memory',
      { method: 'DELETE' },
      token,
    ),

  getNehaCustomConfig: (token: string) =>
    requestJson<NehaCustomConfig>('/api/neha/custom', {}, token),

  updateNehaCustomConfig: (token: string, updates: Partial<NehaCustomConfig>) =>
    requestJson<NehaCustomConfig>(
      '/api/neha/custom',
      {
        method: 'PATCH',
        body: JSON.stringify(updates),
      },
      token,
    ),

  getAutomationRules: (token: string) =>
    requestJson<{ masterEnabled: boolean; rules: AutomationRule[] }>(
      '/api/neha/automation',
      {},
      token,
    ),

  addAutomationRule: (
    token: string,
    payload: {
      name: string;
      triggerType: AutomationRule['triggerType'];
      triggerValue: string;
      actionType: AutomationRule['actionType'];
      actionPayload: string;
    },
  ) =>
    requestJson<{ created: boolean; rule: AutomationRule; rules: AutomationRule[] }>(
      '/api/neha/automation',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    ),

  toggleAutomationRule: (token: string, id: string, enabled: boolean) =>
    requestJson<{ rule: AutomationRule; rules: AutomationRule[] }>(
      `/api/neha/automation/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      },
      token,
    ),

  runAutomationRule: (token: string, id: string) =>
    requestJson<{
      executed: boolean;
      rule: AutomationRule;
      outcome: string;
      spokenText: string | null;
      rules: AutomationRule[];
    }>(
      `/api/neha/automation/${encodeURIComponent(id)}/run`,
      { method: 'POST' },
      token,
    ),

  deleteAutomationRule: (token: string, id: string) =>
    requestJson<{ deleted: boolean; rules: AutomationRule[] }>(
      `/api/neha/automation/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token,
    ),

  getFolderSettings: (token: string) =>
    requestJson<FolderSettings>('/api/neha/folders', {}, token),

  updateFolderSettings: (token: string, updates: Partial<FolderSettings>) =>
    requestJson<FolderSettings>(
      '/api/neha/folders',
      {
        method: 'PATCH',
        body: JSON.stringify(updates),
      },
      token,
    ),

  getBridgeState: (token: string) =>
    requestJson<BridgeStateSnapshot>('/api/bridge/state', {}, token),

  sendBridgeCommand: (
    token: string,
    payload: {
      fromRole: BridgeDeviceRole;
      fromDeviceName: string;
      targetRole: BridgeDeviceRole;
      action: BridgeCommandAction;
      payload: Record<string, string>;
      clientMutationId?: string;
    },
  ) =>
    requestJson<{ command: BridgeCommandRecord; snapshot: BridgeStateSnapshot }>(
      '/api/bridge/command',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    ),

  ackBridgeCommand: (
    token: string,
    commandId: string,
    status: 'executed' | 'rejected',
    detail?: string,
    deviceName?: string,
  ) =>
    requestJson<{ command: BridgeCommandRecord; snapshot: BridgeStateSnapshot }>(
      '/api/bridge/ack',
      {
        method: 'POST',
        body: JSON.stringify({ commandId, status, detail, deviceName }),
      },
      token,
    ),

  getPythonBundle: (token: string) =>
    requestJson<{ filename: string; code: string; moduleCount: number; bytes: number }>(
      '/api/export/python-bundle',
      {},
      token,
    ),

  transferAllToPython: (token: string) =>
    requestJson<{ transferred: boolean; draft: CodeDraft; moduleCount: number }>(
      '/api/export/python-transfer',
      { method: 'POST' },
      token,
    ),

  getCharacters: (token: string) =>
    requestJson<CharacterManagerState>('/api/characters', {}, token),

  selectCharacter: (token: string, id: string) =>
    requestJson<CharacterManagerState>(
      '/api/characters/select',
      {
        method: 'POST',
        body: JSON.stringify({ id }),
      },
      token,
    ),

  saveCharacter: (
    token: string,
    payload: {
      id?: string;
      name: string;
      role?: string;
      voicePreset?: CharacterProfile['voicePreset'];
      greeting?: string;
      systemPrompt: string;
    },
  ) =>
    requestJson<{ character: CharacterProfile; state: CharacterManagerState }>(
      '/api/characters',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    ),

  deleteCharacter: (token: string, id: string) =>
    requestJson<CharacterManagerState>(
      `/api/characters/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token,
    ),
};
