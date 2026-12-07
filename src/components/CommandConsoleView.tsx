import { useState, useRef, useEffect, useCallback, type FormEvent } from 'react';
import {
  Send,
  Terminal,
  BookmarkPlus,
  Code2,
  Trash2,
  ArrowUpRight,
  Mic,
  MicOff,
  Square,
  Volume2,
  VolumeX,
  ExternalLink,
  RefreshCw,
  UserCog,
  Plus,
  Check,
  X,
  Calculator as CalculatorIcon,
  FileText,
} from 'lucide-react';
import type {
  AllowedApp,
  AwarenessMemoryTurn,
  BridgeCommandAction,
  BridgeDeviceRole,
  CharacterManagerState,
  CharacterProfile,
  ChatTurn,
  MemoryItem,
  NehaCustomConfig,
  PluginItem,
  SystemAwarenessState,
} from '../types/NEHA';
import type { DeviceBridgeController } from '../lib/useDeviceBridge';
import { ApiError, nehaApi } from '../lib/api';
import {
  adjustTtsVolume,
  ensureMicrophoneAccess,
  getAvailableVoices,
  getFemaleVoicePreferred,
  getFemaleVoicePreset,
  getSelectedVoiceURI,
  getTtsVolume,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  isVoiceGesturePrimed,
  listenOnce,
  primeAudioPlayback,
  selectFemaleVoice,
  setFemaleVoicePreferred,
  setFemaleVoicePreset,
  setSelectedVoiceURI,
  speakText,
  stopSpeaking,
  VoiceRecognitionError,
  waitAbortable,
  type FemaleVoicePreset,
  type VoiceLanguage,
} from '../lib/voiceEngine';
import { sendSerialLine } from '../lib/webSerial';
import { parseNehaWakeUtterance, pickNehaWakeReply } from '../lib/wakeWord';

interface CommandConsoleViewProps {
  token: string;
  memories: MemoryItem[];
  plugins: PluginItem[];
  allowedApps?: AllowedApp[];
  customConfig?: NehaCustomConfig | null;
  bridge?: DeviceBridgeController;
  onCustomConfigUpdated?: (custom: NehaCustomConfig) => void;
  onOpenHumanoid?: () => void;
  onOpenPasscodeModal?: () => void;
  onNavigateTab?: (tab: string) => void;
  onRunSuggestedCommand: (command: NonNullable<ChatTurn['suggestedCommand']>) => void;
  onHardwareUpdated?: () => Promise<void>;
  onMemoriesUpdated?: () => Promise<void>;
  onUnauthorized: () => void;
}

type VoicePhase =
  | 'idle'
  | 'booting'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'paused'
  | 'permission-blocked';
type PendingFollowUp = 'reminder' | 'google_search' | 'alarm' | 'launch_confirm' | 'choose_app' | null;
type BrainEngineMode = 'gpt' | 'awareness' | 'answer';

function mapCustomLanguageToVoiceLocale(language?: string): VoiceLanguage {
  const norm = (language || '').trim().toLowerCase();
  if (norm === 'en' || norm.startsWith('en-') || norm.includes('english')) return 'en-IN';
  if (norm.startsWith('hi') || norm.includes('hindi')) return 'hi-IN';
  return 'bn-IN';
}

const JOKES = [
  'Boss, একটা মজার কথা শুনুন: প্রোগ্রামাররা কেন ডার্ক মোড পছন্দ করে? কারণ আলোতে বাগ চলে আসে!',
  'Boss, জানেন কি? একজন প্রোগ্রামার ঘুমাতে যাওয়ার আগে কেন দুটো গ্লাস রাখে? একটা পানি খাওয়ার জন্য, আরেকটা যদি তৃষ্ণা না পায় তার জন্য!',
  'Boss, কম্পিউটারের কখনো ঠান্ডা লাগে না কেন? কারণ ওর ভেতরে সবসময় উইন্ডোজ খোলা থাকে!',
];

const STARTER_PROMPTS = [
  'আমি নেহা বস',
  'speaker aktp koro',
  'ইউটিউব ওপেন কর',
  'ক্যালকুলেটর ওপেন কর',
  'কাস্টমাইজ ক্যারেক্টার',
  'সব কোড পাইথন করে টান্সফার কর',
  'থ্রিডি এনিমেশন হলোগ্রাম',
];

const DEFAULT_ASSISTANT_NAME = 'Neha AI';

function openUrlDirectly(url: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

interface DeviceAppRule {
  id: string;
  label: string;
  aliases: string[];
}

const DEVICE_APP_RULES: DeviceAppRule[] = [
  {
    id: 'calculator',
    label: 'Calculator',
    aliases: ['calculator', 'calc', 'ক্যালকুলেটর', 'হিসাব', 'कैल्कुलेटर'],
  },
  {
    id: 'vscode',
    label: 'Visual Studio Code',
    aliases: ['visual studio code', 'vscode', 'vs code', 'ভিএস কোড', 'কোড এডিটর'],
  },
  {
    id: 'notepad',
    label: 'Notepad',
    aliases: ['notepad', 'note pad', 'নোটপ্যাড', 'नोटपैड'],
  },
  {
    id: 'terminal',
    label: 'Windows Terminal',
    aliases: ['windows terminal', 'terminal', 'command prompt', 'টার্মিনাল', 'टर्मिनल'],
  },
  {
    id: 'browser',
    label: 'Default Browser',
    aliases: ['browser', 'chrome', 'msedge', 'edge', 'ব্রাউজার', 'ক্রোম', 'ব्राउज़र'],
  },
  {
    id: 'explorer',
    label: 'File Explorer',
    aliases: ['file explorer', 'explorer', 'my files', 'ফাইল এক্সপ্লোরার', 'ফাইল ম্যানেজার', 'ফোল্ডার'],
  },
  {
    id: 'phone.dialer',
    label: 'Phone Dialer',
    aliases: ['phone dialer', 'dialer', 'ডায়ালার', 'ডায়ালার', 'ফোন অ্যাপ'],
  },
  {
    id: 'phone.camera',
    label: 'Camera Capture',
    aliases: ['camera', 'ক্যামেরা', 'कैमरा'],
  },
  {
    id: 'phone.calendar',
    label: 'Calendar Agenda',
    aliases: ['calendar', 'ক্যালেন্ডার', 'कैलेंडर'],
  },
];

const WEB_APP_RULES: Array<{ id: string; label: string; url: string; aliases: string[] }> = [
  { id: 'youtube', label: 'YouTube', url: 'https://www.youtube.com', aliases: ['youtube', 'ইউটিউব', 'यूट्यूब'] },
  { id: 'google', label: 'Google', url: 'https://www.google.com', aliases: ['google', 'গুগল', 'गूगल'] },
  { id: 'gmail', label: 'Gmail', url: 'https://mail.google.com', aliases: ['gmail', 'জিমেইল'] },
  { id: 'maps', label: 'Google Maps', url: 'https://maps.google.com', aliases: ['google maps', 'maps', 'ম্যাপস', 'ম্যাপ'] },
  { id: 'whatsapp', label: 'WhatsApp Web', url: 'https://web.whatsapp.com', aliases: ['whatsapp', 'হোয়াটসঅ্যাপ', 'হোয়াটসঅ্যাপ'] },
  { id: 'facebook', label: 'Facebook', url: 'https://www.facebook.com', aliases: ['facebook', 'ফেসবুক'] },
  { id: 'instagram', label: 'Instagram', url: 'https://www.instagram.com', aliases: ['instagram', 'ইনস্টাগ্রাম'] },
  { id: 'github', label: 'GitHub', url: 'https://github.com', aliases: ['github', 'গিটহাব'] },
  { id: 'spotify', label: 'Spotify', url: 'https://open.spotify.com', aliases: ['spotify', 'স্পটিফাই'] },
];

const WORKSPACE_TAB_RULES: Array<{ tab: string; label: string; aliases: string[] }> = [
  {
    tab: 'humanoid',
    label: '3D Animation Hologram',
    aliases: [
      'humanoid',
      'hologram',
      '3d hologram',
      '3d animation',
      'hologram animation',
      'থ্রিডি এনিমেশন',
      'থ্রিডি অ্যানিমেশন',
      'থ্রিডি হলোগ্রাম',
      'এনিমেশন হলোগ্রাম',
      'অ্যাভাটার',
      'হলোগ্রাম',
      'হিউম্যানয়েড',
      'হিউম্যানয়েড',
    ],
  },
  {
    tab: 'launcher',
    label: 'Device Launcher',
    aliases: ['device launcher', 'app launcher', 'launcher', 'লঞ্চার', 'অ্যাপ লঞ্চার'],
  },
  {
    tab: 'health',
    label: 'Health & Hearing AI',
    aliases: ['health ai', 'hearing ai', 'health', 'hearing', 'স্বাস্থ্য', 'হেলথ'],
  },
  {
    tab: 'hardware',
    label: 'Arduino LED',
    aliases: ['arduino', 'hardware', 'হয়্যার্ডওয়্যার', 'আরডুইনো'],
  },
  {
    tab: 'memory',
    label: 'Memory Vault',
    aliases: ['memory vault', 'memory', 'মেমরি'],
  },
  {
    tab: 'coding',
    label: 'Coding Engine',
    aliases: ['coding engine', 'coding', 'কোডিং'],
  },
  {
    tab: 'plugins',
    label: 'Installed Modules',
    aliases: ['plugins', 'modules', 'প্লাগিন', 'মডিউল'],
  },
  {
    tab: 'automation',
    label: 'AI Automation Dashboard',
    aliases: ['automation dashboard', 'automation', 'neha dashboard', 'অটোমেশন', 'অটোমেশন ড্যাশবোর্ড'],
  },
  {
    tab: 'updates',
    label: 'Update & Backups',
    aliases: ['updates', 'backup', 'আপডেট', 'ব্যাকআপ'],
  },
];

const DEFAULT_QUICK_APPS: NonNullable<ChatTurn['quickApps']> = [
  { id: 'calculator', label: 'Calculator', kind: 'device', target: 'calculator' },
  { id: 'vscode', label: 'VS Code', kind: 'device', target: 'vscode' },
  { id: 'notepad', label: 'Notepad', kind: 'device', target: 'notepad' },
  { id: 'terminal', label: 'Terminal', kind: 'device', target: 'terminal' },
  { id: 'browser', label: 'Browser', kind: 'device', target: 'browser' },
  { id: 'explorer', label: 'File Explorer', kind: 'device', target: 'explorer' },
  { id: 'phone.dialer', label: 'Phone Dialer', kind: 'device', target: 'phone.dialer' },
  { id: 'phone.camera', label: 'Camera', kind: 'device', target: 'phone.camera' },
  { id: 'phone.calendar', label: 'Calendar', kind: 'device', target: 'phone.calendar' },
  { id: 'youtube', label: 'YouTube', kind: 'web', target: 'https://www.youtube.com' },
  { id: 'google', label: 'Google', kind: 'web', target: 'https://www.google.com' },
  { id: 'launcher-tab', label: 'Device Launcher', kind: 'tab', target: 'launcher' },
];

type ParsedOpenIntent =
  | { kind: 'device'; id: string; label: string }
  | { kind: 'web'; label: string; url: string }
  | { kind: 'tab'; tab: string; label: string }
  | { kind: 'generic_app_list' }
  | { kind: 'unknown_app'; candidate: string }
  | null;

const HAS_OPEN_VERB_RE =
  /(?:\b(?:open|launch|start|run|show|switch|go\s+to|display|activate)\b|\b(?:kholo|khol|khul|chalu|dekhao|open\s+kor|open\s+koro)\b|ওপেন|খোলো|খোল|খুলুন|খুল|চালু|চালাও|দেখাও|দেখো|দাও|যাও|যা|আনো|নিয়ে\s+যা|खोलो|खोलें|चलाओ|दिखाओ)/i;
const IS_QUESTION_RE =
  /(?:\b(?:how\s+to|how\s+do|what\s+is|why\s+cannot|explain|write\s+code)\b|কীভাবে|কিভাবে|কেন\s+পারছে)/i;

function parseOpenIntent(cleanText: string, allowBareName: boolean): ParsedOpenIntent {
  const lower = cleanText.toLowerCase().trim();
  if (IS_QUESTION_RE.test(lower)) return null;

  const hasVerb = HAS_OPEN_VERB_RE.test(cleanText);
  const directHologramRequest =
    lower === 'humanoid' ||
    lower.includes('হলোগ্রাম') ||
    lower.includes('hologram') ||
    lower.includes('থ্রিডি এনিমেশন') ||
    lower.includes('3d animation');
  if (!hasVerb && !allowBareName && !directHologramRequest) {
    return null;
  }

  for (const tabRule of WORKSPACE_TAB_RULES) {
    if (tabRule.aliases.some((alias) => lower.includes(alias))) {
      return { kind: 'tab', tab: tabRule.tab, label: tabRule.label };
    }
  }

  for (const webRule of WEB_APP_RULES) {
    if (webRule.aliases.some((alias) => lower.includes(alias))) {
      return { kind: 'web', label: webRule.label, url: webRule.url };
    }
  }

  for (const appRule of DEVICE_APP_RULES) {
    if (appRule.aliases.some((alias) => lower.includes(alias))) {
      return { kind: 'device', id: appRule.id, label: appRule.label };
    }
  }

  // Match "open code" / "launch code" / "কোড খোল" specifically
  if (/\bcode\b/i.test(lower) || cleanText.includes('কোড')) {
    return { kind: 'device', id: 'vscode', label: 'Visual Studio Code' };
  }

  // Explicit domain like "open openai.com"
  const domainMatch = cleanText.match(/\b([a-z0-9-]+\.(?:com|org|net|io|in|ai|dev))\b/i);
  if (domainMatch?.[1]) {
    const domain = domainMatch[1].toLowerCase();
    return { kind: 'web', label: domain, url: `https://${domain}` };
  }

  // Generic request to open an app (no specific target named)
  const stripped = cleanText
    .replace(/\b(?:please|can you|could you|open|launch|start|run|the|an|a|my|app|apps|application|koro|kor|korun|kholo|khol|khul|chalu)\b/gi, ' ')
    .replace(/(?:প্লিজ|দয়া করে|দয়া করে|একটা|কোনো|অ্যাপ|অ্যাপ্লিকেশন|ওপেন|খোলো|খোল|খুলুন|খুল|চালু|চালাও|করো|করুন|কর|দাকও)/g, ' ')
    .replace(/[?.!,।]+/g, ' ')
    .trim();

  if (!stripped) {
    return { kind: 'generic_app_list' };
  }

  if (hasVerb && stripped.length >= 2 && stripped.length <= 40) {
    return { kind: 'unknown_app', candidate: stripped };
  }

  return null;
}

function isBengaliText(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

interface ParsedCrossDeviceOrder {
  targetRole: BridgeDeviceRole;
  action: BridgeCommandAction;
  payload: Record<string, string>;
  summaryBn: string;
  summaryEn: string;
}

const TARGET_PC_RE =
  /(?:\b(?:on|to|in|from)\s+(?:my\s+)?(?:pc|laptop|computer|desktop)\b|\b(?:pc|laptop|computer)\s+(?:te|e|ke|ko|par)\b|\btell\s+(?:my\s+)?pc\b|^(?:pc|পিসি|কম্পিউটার|ল্যাপটপ)\s*[:,-]?\s+|পিসিতে|পিসি-?তে|পিসিকে|কম্পিউটারে|ল্যাপটপে|ডেস্কটপে)/i;

const TARGET_MOBILE_RE =
  /(?:\b(?:on|to|in|from)\s+(?:my\s+)?(?:mobile|phone|android)\b|\b(?:mobile|phone|android)\s+(?:te|e|ke|ko|par)\b|\btell\s+(?:my\s+)?(?:mobile|phone)\b|^(?:mobile|phone|মোবাইল|ফোন)\s*[:,-]?\s+|মোবাইলে|মোবাইলকে|ফোনে|ফোনকে|অ্যান্ড্রয়েডে|অ্যান্ড্রয়েডে)/i;

function parseCrossDeviceOrder(cleanText: string): ParsedCrossDeviceOrder | null {
  let targetRole: BridgeDeviceRole | null = null;
  if (TARGET_PC_RE.test(cleanText)) {
    targetRole = 'pc';
  } else if (TARGET_MOBILE_RE.test(cleanText)) {
    targetRole = 'mobile';
  } else if (/\bfind\s+my\s+phone\b|ফোন\s*খুঁজ/i.test(cleanText)) {
    targetRole = 'mobile';
  }

  if (!targetRole) return null;

  const targetBn = targetRole === 'pc' ? 'পিসি' : 'মোবাইল';
  const targetEn = targetRole === 'pc' ? 'PC' : 'Mobile';

  // Strip the target device phrase cleanly to inspect the underlying action
  const remainder = cleanText
    .replace(
      /(?:\b(?:on|to|in|from)\s+(?:my\s+)?(?:pc|laptop|computer|desktop|mobile|phone|android)\b|\b(?:pc|laptop|computer|mobile|phone|android)\s+(?:te|e|ke|ko|par)\b|\btell\s+(?:my\s+)?(?:pc|mobile|phone)\b|পিসিতে|পিসি-?তে|পিসিকে|কম্পিউটারে|ল্যাপটপে|ডেস্কটপে|মোবাইলে|মোবাইলকে|ফোনে|ফোনকে|অ্যান্ড্রয়েডে|অ্যান্ড্রয়েডে)/gi,
      ' ',
    )
    .replace(/^(?:pc|mobile|phone|পিসি|কম্পিউটার|ল্যাপটপ|মোবাইল|ফোন)\s*[:,-]?\s+/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // 1. LED command on target device
  if (/(?:turn\s+on\s+the\s+led|\bled\s+on\b|লাইট\s+(?:অন|জ্বালাও|চালু)|এলইডি\s+(?:অন|জ্বালাও))/i.test(remainder)) {
    return {
      targetRole,
      action: 'led',
      payload: { command: 'turn on the led' },
      summaryBn: `${targetBn}-তে এলইডি লাইট অন করার অর্ডার`,
      summaryEn: `turn on LED on ${targetEn}`,
    };
  }
  if (/(?:turn\s+off\s+the\s+led|\bled\s+off\b|লাইট\s+(?:অফ|বন্ধ)|এলইডি\s+(?:অফ|বন্ধ))/i.test(remainder)) {
    return {
      targetRole,
      action: 'led',
      payload: { command: 'turn off the led' },
      summaryBn: `${targetBn}-তে এলইডি লাইট অফ করার অর্ডার`,
      summaryEn: `turn off LED on ${targetEn}`,
    };
  }

  // 2. Hologram animation on target device
  if (/(\bdance\b|নাচ|নাচো)/i.test(remainder) && /(hologram|হলোগ্রাম|অ্যানিমেশন|এনিমেশন)/i.test(cleanText)) {
    return {
      targetRole,
      action: 'hologram_anim',
      payload: { preset: 'dance' },
      summaryBn: `${targetBn}-তে থ্রিডি হলোগ্রাম ড্যান্স অ্যানিমেশন`,
      summaryEn: `3D Hologram dance on ${targetEn}`,
    };
  }
  if (/(\bscan\b|স্ক্যান)/i.test(remainder) && /(hologram|হলোগ্রাম)/i.test(cleanText)) {
    return {
      targetRole,
      action: 'hologram_anim',
      payload: { preset: 'scan' },
      summaryBn: `${targetBn}-তে থ্রিডি হলোগ্রাম স্ক্যান`,
      summaryEn: `3D Hologram scan on ${targetEn}`,
    };
  }

  // 3. Theme switch on target device
  const remoteTheme =
    /(?:ডার্ক|\bdark\b)/i.test(remainder)
      ? 'Dark'
      : /(?:লাইট\s*(?:মোড|থিম)|\blight\s*(?:mode|theme)\b)/i.test(remainder)
        ? 'Light'
        : /(?:আইরন\s*ম্যান|\biron\s*man\b)/i.test(remainder)
          ? 'Iron Man'
          : /(?:সাইবার|\bcyberpunk\b)/i.test(remainder)
            ? 'Cyberpunk'
            : /(?:অরোরা|\baurora\b)/i.test(remainder)
              ? 'Aurora'
              : null;
  if (remoteTheme) {
    return {
      targetRole,
      action: 'set_theme',
      payload: { theme: remoteTheme },
      summaryBn: `${targetBn}-তে ${remoteTheme} থিম`,
      summaryEn: `switch ${targetEn} theme to ${remoteTheme}`,
    };
  }

  // 4. Ring / Alarm / Find device
  if (/(?:\bring\b|\balarm\b|\bfind\b|রিং|অ্যালার্ম|এলার্ম|ডাক|খুঁজ)/i.test(remainder) || /\bfind\s+my\s+phone\b/i.test(cleanText)) {
    return {
      targetRole,
      action: 'alarm',
      payload: { text: `Boss, রিমোট অর্ডারে ${targetBn}-এ অ্যালার্ম রিং দেওয়া হয়েছে!` },
      summaryBn: `${targetBn}-এ রিং/অ্যালার্ম`,
      summaryEn: `ring/alert on ${targetEn}`,
    };
  }

  // 5. Speak explicit message on target device
  const speakMatch = remainder.match(
    /^(?:say|speak|বলো|বল|বোলো|শোনাও)\s+(.+)$/i,
  );
  if (speakMatch?.[1]) {
    const text = speakMatch[1].trim();
    return {
      targetRole,
      action: 'speak',
      payload: { text },
      summaryBn: `${targetBn}-তে "${text}" বলা`,
      summaryEn: `speak "${text}" on ${targetEn}`,
    };
  }

  // 6. Open tab / web URL / allowlisted device app on target device
  const openIntent = parseOpenIntent(remainder || cleanText, true);
  if (openIntent) {
    if (openIntent.kind === 'tab') {
      return {
        targetRole,
        action: 'open_tab',
        payload: { tab: openIntent.tab },
        summaryBn: `${targetBn}-তে ${openIntent.label}`,
        summaryEn: `open ${openIntent.label} on ${targetEn}`,
      };
    }
    if (openIntent.kind === 'web') {
      return {
        targetRole,
        action: 'open_url',
        payload: { url: openIntent.url, label: openIntent.label },
        summaryBn: `${targetBn}-তে ${openIntent.label}`,
        summaryEn: `open ${openIntent.label} on ${targetEn}`,
      };
    }
    if (openIntent.kind === 'device') {
      return {
        targetRole,
        action: 'launch_app',
        payload: { appId: openIntent.id, confirmed: 'true' },
        summaryBn: `${targetBn}-তে ${openIntent.label}`,
        summaryEn: `launch ${openIntent.label} on ${targetEn}`,
      };
    }
  }

  // 7. Generic remote notification / instruction
  if (remainder.length >= 2) {
    return {
      targetRole,
      action: 'notify',
      payload: { text: remainder },
      summaryBn: `${targetBn}-এ "${remainder}" বার্তা`,
      summaryEn: `send "${remainder}" to ${targetEn}`,
    };
  }

  return null;
}

function buildGreeting(_assistantName = 'নেহা এআই'): string {
  const hour = new Date().getHours();
  const period =
    hour < 12 ? 'সুপ্রভাত' : hour < 18 ? 'শুভ অপরাহ্ণ' : 'শুভ সন্ধ্যা';
  return `নেহা এআই সিস্টেম চালু হয়েছে — ${period} Boss! আমি আপনার নেহা। পুরো বাংলা ভয়েস ও অলওয়েজ-অন মাইক্রোফোন অ্যাক্টিভ আছে।`;
}

export function CommandConsoleView({
  token,
  memories,
  plugins,
  allowedApps = [],
  customConfig,
  bridge,
  onCustomConfigUpdated,
  onOpenHumanoid,
  onOpenPasscodeModal,
  onNavigateTab,
  onRunSuggestedCommand,
  onHardwareUpdated,
  onMemoriesUpdated,
  onUnauthorized,
}: CommandConsoleViewProps) {
  const [assistantName, setAssistantName] = useState(DEFAULT_ASSISTANT_NAME);
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      role: 'assistant',
      content: `${buildGreeting('নেহা এআই')} যেকোনো সময় বাংলায় বলুন বা নিচে লিখুন।`,
      timestamp: new Date().toISOString(),
      suggestedCommand: null,
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [voiceLang, setVoiceLang] = useState<VoiceLanguage>(() =>
    mapCustomLanguageToVoiceLocale(customConfig?.language),
  );
  const [translationTarget, setTranslationTarget] = useState<string>('auto');
  const [engineMode, setEngineMode] = useState<BrainEngineMode>('awareness');
  const [awareness, setAwareness] = useState<SystemAwarenessState | null>(null);
  const [awarenessMemory, setAwarenessMemory] = useState<AwarenessMemoryTurn[]>([]);
  const [alwaysOnMic, setAlwaysOnMic] = useState<boolean>(
    () => customConfig?.alwaysOnMic ?? true,
  );
  const [autoSpeak, setAutoSpeak] = useState<boolean>(
    () => customConfig?.alwaysOnSpeaker ?? true,
  );
  const [femaleVoice, setFemaleVoice] = useState<boolean>(() => getFemaleVoicePreferred());
  const [voicePreset, setVoicePreset] = useState<FemaleVoicePreset>(() => getFemaleVoicePreset());
  const [testingVoice, setTestingVoice] = useState(false);
  const [voicePhase, setVoicePhase] = useState<VoicePhase>('idle');
  const [activeAlarms, setActiveAlarms] = useState<string[]>([]);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => getAvailableVoices());
  const [voiceUri, setVoiceUri] = useState<string>(() => getSelectedVoiceURI());

  // CharacterManager state & Customizer modal
  const [characterState, setCharacterState] = useState<CharacterManagerState | null>(null);
  const [showCharModal, setShowCharModal] = useState(false);
  const [charDraftId, setCharDraftId] = useState<string>('');
  const [charDraftName, setCharDraftName] = useState('');
  const [charDraftRole, setCharDraftRole] = useState('');
  const [charDraftVoice, setCharDraftVoice] = useState<CharacterProfile['voicePreset']>('neha-kore');
  const [charDraftGreeting, setCharDraftGreeting] = useState('');
  const [charDraftPrompt, setCharDraftPrompt] = useState('');
  const [charSaving, setCharSaving] = useState(false);
  const [charError, setCharError] = useState<string | null>(null);

  // Instant in-app utilities so Calculator / Notepad open immediately in browser
  const [quickToolModal, setQuickToolModal] = useState<'calculator' | 'notepad' | null>(null);
  const [calcExpr, setCalcExpr] = useState('');
  const [calcResult, setCalcResult] = useState('0');
  const [notepadText, setNotepadText] = useState('');

  useEffect(() => {
    let active = true;
    nehaApi
      .getAwarenessState(token)
      .then((res) => {
        if (!active) return;
        setAwareness(res.awareness);
        setAwarenessMemory(res.recentMemory);
      })
      .catch(() => {
        // Ignore transient status fetch failure
      });
    nehaApi
      .getCharacters(token)
      .then((state) => {
        if (!active) return;
        setCharacterState(state);
        const current = state.characters.find((c) => c.id === state.selectedId);
        if (current) {
          setAssistantName(current.name);
        }
      })
      .catch(() => {
        // Ignore transient character fetch failure
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!isSpeechSynthesisSupported()) return;
    const syncVoices = () => setVoices(getAvailableVoices());
    syncVoices();
    window.speechSynthesis.addEventListener('voiceschanged', syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', syncVoices);
    };
  }, []);

  const listEndRef = useRef<HTMLDivElement>(null);
  const voiceAbortRef = useRef<AbortController | null>(null);
  const singleListenAbortRef = useRef<AbortController | null>(null);
  const [singleListening, setSingleListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState<string>('');
  const turnsRef = useRef<ChatTurn[]>(turns);
  const pendingFollowUpRef = useRef<PendingFollowUp>(null);
  const pendingLaunchRef = useRef<{
    id: string;
    label: string;
    executable: string;
    isBengali: boolean;
  } | null>(null);
  const lastSpeakLocaleRef = useRef<string>('bn-IN');

  const loopRunIdRef = useRef<number>(0);
  const autoArmedOnceRef = useRef<boolean>(false);
  const customSyncedOnceRef = useRef<boolean>(false);
  const alwaysOnMicRef = useRef<boolean>(alwaysOnMic);
  const autoSpeakRef = useRef<boolean>(autoSpeak);
  const voiceLangRef = useRef<VoiceLanguage>(voiceLang);
  const voicePresetRef = useRef<FemaleVoicePreset>(voicePreset);
  const voicePhaseRef = useRef<VoicePhase>(voicePhase);
  const assistantNameRef = useRef<string>(assistantName);

  useEffect(() => {
    alwaysOnMicRef.current = alwaysOnMic;
  }, [alwaysOnMic]);

  useEffect(() => {
    autoSpeakRef.current = autoSpeak;
  }, [autoSpeak]);

  useEffect(() => {
    voiceLangRef.current = voiceLang;
  }, [voiceLang]);

  useEffect(() => {
    voicePresetRef.current = voicePreset;
  }, [voicePreset]);

  useEffect(() => {
    voicePhaseRef.current = voicePhase;
  }, [voicePhase]);

  useEffect(() => {
    assistantNameRef.current = assistantName;
  }, [assistantName]);

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, sending]);

  useEffect(() => {
    if (activeAlarms.length === 0) return;
    const timer = setInterval(() => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (activeAlarms.includes(hhmm)) {
        setActiveAlarms((prev) => prev.filter((a) => a !== hhmm));
        const alertMsg = `Wake up! It's time! (${hhmm})`;
        setTurns((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: alertMsg,
            timestamp: new Date().toISOString(),
            suggestedCommand: null,
          },
        ]);
        if (autoSpeakRef.current) {
          void speakText("Wake up! It's time!", voiceLangRef.current, {
            token,
            preset: voicePresetRef.current,
          });
        }
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [activeAlarms, token]);

  useEffect(() => {
    return () => {
      loopRunIdRef.current += 1;
      voiceAbortRef.current?.abort();
      singleListenAbortRef.current?.abort();
      stopSpeaking();
    };
  }, []);

  function appendTurn(turn: ChatTurn) {
    setTurns((prev) => {
      const next = [...prev, turn];
      turnsRef.current = next;
      return next;
    });
  }

  function replyLocally(
    content: string,
    options?: {
      gptMeta?: ChatTurn['gptMeta'];
      suggestedCommand?: ChatTurn['suggestedCommand'];
      externalLink?: ChatTurn['externalLink'];
      quickApps?: ChatTurn['quickApps'];
    },
  ): string {
    appendTurn({
      role: 'assistant',
      content,
      timestamp: new Date().toISOString(),
      gptMeta: options?.gptMeta ?? null,
      suggestedCommand: options?.suggestedCommand ?? null,
      externalLink: options?.externalLink ?? null,
      quickApps: options?.quickApps ?? null,
    });
    return content;
  }

  function openInAppUtilityIfAvailable(appId: string): void {
    if (appId === 'calculator') {
      setQuickToolModal('calculator');
    } else if (appId === 'notepad') {
      setQuickToolModal('notepad');
    } else if (appId === 'browser') {
      openUrlDirectly('https://www.google.com');
    } else if (appId === 'vscode') {
      onNavigateTab?.('coding');
    }
  }

  async function initiateDeviceAppLaunch(appId: string, isBengali: boolean): Promise<string> {
    try {
      const res = await nehaApi.launchApp(token, appId, true);
      if (onHardwareUpdated) await onHardwareUpdated();
      openInAppUtilityIfAvailable(appId);
      lastSpeakLocaleRef.current = isBengali ? 'bn-IN' : voiceLang;
      return replyLocally(
        isBengali
          ? `Boss, সরাসরি ${String(res.label || appId)} ওপেন করেছি।`
          : `Boss, opened ${String(res.label || appId)} directly.`,
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        if (onHardwareUpdated) await onHardwareUpdated();
        lastSpeakLocaleRef.current = isBengali ? 'bn-IN' : voiceLang;
        return replyLocally(
          isBengali
            ? `"${appId}" ডিভাইস অ্যালাউলিস্টে নেই। নিচের যেকোনো অ্যাপ বা ওয়েব অ্যাপে ক্লিক করলে সরাসরি ওপেন হবে:`
            : `"${appId}" is outside the device allowlist. Tap any app below to launch directly:`,
          {
            quickApps: getQuickAppList(),
          },
        );
      }
      throw err;
    }
  }

  function getQuickAppList(): NonNullable<ChatTurn['quickApps']> {
    if (allowedApps.length === 0) return DEFAULT_QUICK_APPS;
    return [
      ...allowedApps.map((app) => ({
        id: app.id,
        label: app.label,
        kind: 'device' as const,
        target: app.id,
      })),
      { id: 'youtube', label: 'YouTube', kind: 'web' as const, target: 'https://www.youtube.com' },
      { id: 'google', label: 'Google', kind: 'web' as const, target: 'https://www.google.com' },
      { id: 'launcher-tab', label: 'Device Launcher', kind: 'tab' as const, target: 'launcher' },
    ];
  }

  async function executeConfirmedLaunch(appId: string, labelHint?: string, isBengaliHint?: boolean): Promise<string> {
    const isBn = isBengaliHint ?? (labelHint ? isBengaliText(labelHint) : voiceLang.startsWith('bn'));
    try {
      const res = await nehaApi.launchApp(token, appId, true);
      pendingFollowUpRef.current = null;
      pendingLaunchRef.current = null;
      if (onHardwareUpdated) await onHardwareUpdated();
      openInAppUtilityIfAvailable(appId);
      const label = String(res.label || labelHint || appId);
      lastSpeakLocaleRef.current = isBn ? 'bn-IN' : voiceLang;
      return replyLocally(
        isBn
          ? `Boss, সরাসরি ${label} চালু করা হয়েছে।`
          : `Boss, opened ${label} directly.`,
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        throw err;
      }
      const msg = err instanceof Error ? err.message : 'Unable to launch app.';
      return replyLocally(msg);
    }
  }

  async function handleSelectCharacter(id: string, speakGreeting = true): Promise<string | null> {
    try {
      const next = await nehaApi.selectCharacter(token, id);
      setCharacterState(next);
      const selected = next.characters.find((c) => c.id === next.selectedId);
      if (selected) {
        setAssistantName(selected.name);
        setVoicePreset(selected.voicePreset);
        setFemaleVoicePreset(selected.voicePreset);
        if (onCustomConfigUpdated && customConfig) {
          onCustomConfigUpdated({ ...customConfig, character: selected.name });
        }
        replyLocally(selected.greeting);
        if (speakGreeting && autoSpeakRef.current) {
          void speakText(selected.greeting, 'bn-IN', {
            token,
            preset: selected.voicePreset,
          });
        }
        return selected.greeting;
      }
      return null;
    } catch {
      setError('Unable to switch character right now.');
      return null;
    }
  }

  function openCharacterStudioModal(charToEdit?: CharacterProfile) {
    setCharError(null);
    if (charToEdit) {
      setCharDraftId(charToEdit.isCustom ? charToEdit.id : '');
      setCharDraftName(charToEdit.isCustom ? charToEdit.name : `${charToEdit.name} Custom`);
      setCharDraftRole(charToEdit.role);
      setCharDraftVoice(charToEdit.voicePreset);
      setCharDraftGreeting(charToEdit.greeting);
      setCharDraftPrompt(charToEdit.systemPrompt);
    } else {
      setCharDraftId('');
      setCharDraftName('');
      setCharDraftRole('Custom Bengali AI Character');
      setCharDraftVoice('neha-kore');
      setCharDraftGreeting('হ্যালো Boss! আমি আপনার কাস্টম নেহা। বলুন কী সাহায্য করব?');
      setCharDraftPrompt(
        'You are a custom Bengali AI persona. Always reply warmly in natural Bengali and address the user as "Boss".',
      );
    }
    setShowCharModal(true);
  }

  async function handleSaveCustomCharacter(e: FormEvent) {
    e.preventDefault();
    setCharError(null);
    if (!charDraftName.trim() || !charDraftPrompt.trim()) {
      setCharError('Character name and system prompt are required.');
      return;
    }
    setCharSaving(true);
    try {
      const res = await nehaApi.saveCharacter(token, {
        id: charDraftId || undefined,
        name: charDraftName.trim(),
        role: charDraftRole.trim() || 'Custom AI Character',
        voicePreset: charDraftVoice,
        greeting: charDraftGreeting.trim(),
        systemPrompt: charDraftPrompt.trim(),
      });
      setCharacterState(res.state);
      setAssistantName(res.character.name);
      setVoicePreset(res.character.voicePreset);
      setFemaleVoicePreset(res.character.voicePreset);
      if (onCustomConfigUpdated && customConfig) {
        onCustomConfigUpdated({ ...customConfig, character: res.character.name });
      }
      setShowCharModal(false);
      replyLocally(`Boss, নতুন ক্যারেক্টার "${res.character.name}" সেভ ও অ্যাক্টিভ করেছি!`);
      if (autoSpeakRef.current) {
        void speakText(res.character.greeting, 'bn-IN', {
          token,
          preset: res.character.voicePreset,
        });
      }
    } catch (err) {
      setCharError(err instanceof Error ? err.message : 'Unable to save custom character.');
    } finally {
      setCharSaving(false);
    }
  }

  async function dispatchPrompt(rawInputText: string): Promise<string | null> {
    lastSpeakLocaleRef.current = voiceLang;
    const userTurn: ChatTurn = {
      role: 'user',
      content: rawInputText,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...turnsRef.current, userTurn].slice(-8).map((t) => ({
      role: t.role,
      content: t.content,
    }));
    appendTurn(userTurn);

    const wakeParsed = parseNehaWakeUtterance(rawInputText);
    if (wakeParsed?.isWakeOnly) {
      const useBn = wakeParsed.isBengaliCall || voiceLangRef.current.startsWith('bn');
      lastSpeakLocaleRef.current = useBn ? 'bn-IN' : voiceLangRef.current;
      const activeName = assistantNameRef.current.trim() || DEFAULT_ASSISTANT_NAME;
      return replyLocally(pickNehaWakeReply(useBn, turnsRef.current.length, activeName));
    }

    const cleanText = wakeParsed?.remainder || rawInputText;
    const lower = cleanText.toLowerCase();
    const isBn =
      !voiceLangRef.current.startsWith('en') ||
      isBengaliText(rawInputText) ||
      Boolean(wakeParsed?.isBengaliCall);

    // Passcode / Password change intent ("passport ko change karo" / "change password" / "change passcode")
    if (
      /(?:passport\s*(?:ko\s*)?change|change\s*(?:my\s+)?(?:passcode|password|passport)|new\s*(?:passcode|password)|reset\s*(?:passcode|password)|পাসকোড\s*(?:পরিবর্তন|চেঞ্জ|বদলাও)|পাসওয়ার্ড\s*(?:পরিবর্তন|চেঞ্জ|বদলাও)|पासवर्ड\s*बदल)/i.test(
        cleanText,
      )
    ) {
      onOpenPasscodeModal?.();
      lastSpeakLocaleRef.current = isBn ? 'bn-IN' : voiceLangRef.current;
      return replyLocally(
        isBn
          ? 'Boss, পাসকোড / পাসওয়ার্ড পরিবর্তনের উইন্ডো খুলে দিয়েছি!'
          : 'Boss, I have opened the Change Passcode / Password dialog.',
      );
    }

    // Quick persona switching for GFCharacters (Neha GF, Doctor, Friend, Teacher, Professional)
    const gfQuickMatch =
      /(?:neha\s*gf|girlfriend\s*mode|gf\s*mode)/i.test(cleanText)
        ? 'gf'
        : /(?:doctor\s*mode|switch\s+to\s+doctor|ডাক্তার\s*মোড)/i.test(cleanText)
          ? 'doctor'
          : /(?:friend\s*mode|switch\s+to\s+friend|বন্ধু\s*মোড)/i.test(cleanText)
            ? 'friend'
            : /(?:teacher\s*mode|switch\s+to\s+teacher|টিচার\s*মোড|শিক্ষক\s*মোড)/i.test(cleanText)
              ? 'teacher'
              : /(?:professional\s*mode|switch\s+to\s+professional|প্রফেশনাল\s*মোড)/i.test(cleanText)
                ? 'professional'
                : null;
    if (gfQuickMatch) {
      lastSpeakLocaleRef.current = 'bn-IN';
      return handleSelectCharacter(gfQuickMatch, false);
    }

    // Character customization ("কাস্টমাইজ ক্যারেক্টার")
    if (
      /(?:কাস্টমাইজ\s*ক্যারেক্টার|ক্যারেক্টার\s*(?:কাস্টমাইজ|চেঞ্জ|সেট|তৈরি)|customize\s+character|custom\s+character|character\s+manager)/i.test(
        cleanText,
      )
    ) {
      const currentSelected = characterState?.characters.find(
        (c) => c.id === characterState.selectedId,
      );
      openCharacterStudioModal(currentSelected);
      lastSpeakLocaleRef.current = 'bn-IN';
      return replyLocally(
        'Boss, ক্যারেক্টার কাস্টমাইজার খুলে দিয়েছি! ডানপাশে বা পপআপে নিজের মতো ক্যারেক্টার সেট ও সিলেক্ট করতে পারেন।',
      );
    }

    // Voice & Speaker activation ("আমার ভয়েস অ্যাক্টিভ কর" / "speaker aktp koro")
    if (
      /(?:আমার\s*ভয়েস|আমার\s*ভয়েস|ভয়েজি|ভয়েজি|ভয়েস\s*(?:অ্যাক্টিভ|একটিভ|চালু|অন)|speaker\s*(?:aktp|active|activate|on|chalu|kor|koro)|স্পিকার\s*(?:অ্যাক্টিভ|একটিভ|চালু|অন|কর)|activate\s+(?:voice|speaker)|enable\s+(?:voice|speaker)|start\s+listening)/i.test(
        cleanText,
      )
    ) {
      setAlwaysOnMic(true);
      alwaysOnMicRef.current = true;
      setAutoSpeak(true);
      autoSpeakRef.current = true;
      setVoiceLang('bn-IN');
      voiceLangRef.current = 'bn-IN';
      lastSpeakLocaleRef.current = 'bn-IN';
      void persistVoiceSetting({
        alwaysOnMic: true,
        alwaysOnSpeaker: true,
        language: 'Bengali',
      });
      try {
        await ensureMicrophoneAccess();
      } catch (err) {
        return replyLocally(
          err instanceof Error
            ? err.message
            : 'Boss, মাইক্রোফোনের পারমিশন Allow করুন যাতে আপনার ভয়েস শুনতে পারি।',
        );
      }
      return replyLocally(
        'হ্যাঁ Boss, আপনার স্পিকার ও বাংলা ভয়েস এখন পুরোপুরি অ্যাক্টিভ হয়েছে! বলুন Boss, আমি শুনছি।',
      );
    }

    // Full Python code transfer ("সব কোড পাইথন করে টান্সফার কর")
    if (
      /(?:(?:সব|সকল|পুরো)\s*(?:কোড|code).*?(?:পাইথন|python)|(?:পাইথন|python).*?(?:টান্সফার|ট্রান্সফার|কনভার্ট|transfer|convert)|convert\s+all\s+(?:code\s+)?to\s+python|transfer\s+(?:all\s+)?code\s+to\s+python)/i.test(
        cleanText,
      )
    ) {
      try {
        const transferred = await nehaApi.transferAllToPython(token);
        if (onHardwareUpdated) await onHardwareUpdated();
        lastSpeakLocaleRef.current = 'bn-IN';
        onRunSuggestedCommand({
          type: 'draft',
          label: `Open ${transferred.draft.filename}`,
          payload: {
            filename: transferred.draft.filename,
            code: transferred.draft.code,
          },
        });
        return replyLocally(
          `Boss, পুরো নেহা এআই সিস্টেমের সব কোড (${transferred.moduleCount}টি মডিউল সহ CharacterManager + FastAPI + WebSocket ব্রিজ + বাংলা ভয়েস ইঞ্জিন) পাইথনে রূপান্তর করে "${transferred.draft.filename}" ফাইলে সেভ ও কোডিং ইঞ্জিনে ট্রান্সফার করেছি!`,
        );
      } catch (err) {
        return replyLocally(
          err instanceof Error
            ? err.message
            : 'Boss, পাইথন কোড ট্রান্সফার করতে সমস্যা হয়েছে।',
        );
      }
    }

    // Handle active two-step launch confirmation first (kept as fallback if triggered explicitly)
    if (pendingFollowUpRef.current === 'launch_confirm' && pendingLaunchRef.current) {
      const pending = pendingLaunchRef.current;
      const isPositive =
        /^(?:yes|yeah|yep|confirm|confirmed|ok|okay|sure|launch|do it|go ahead|হ্যাঁ|হাঁ|হা|ঠিক আছে|ওকে|কনফার্ম|চালু কর|চালু করো|খোল|খোলো|ওপেন কর|ওপেন করো)$/i.test(
          cleanText.trim(),
        );
      const isNegative = /^(?:no|nope|cancel|stop|nevermind|না|বাতিল|থাক)$/i.test(cleanText.trim());

      if (isPositive) {
        return executeConfirmedLaunch(pending.id, pending.label, pending.isBengali);
      }
      if (isNegative) {
        pendingFollowUpRef.current = null;
        pendingLaunchRef.current = null;
        lastSpeakLocaleRef.current = pending.isBengali ? 'bn-IN' : voiceLang;
        return replyLocally(
          pending.isBengali ? `${pending.label} চালু করা বাতিল হয়েছে।` : `Cancelled launch of ${pending.label}.`,
        );
      }
      pendingFollowUpRef.current = null;
      pendingLaunchRef.current = null;
    }

    // Handle two-step follow-up prompts (set reminder / search in google / alarm)
    if (pendingFollowUpRef.current === 'reminder') {
      pendingFollowUpRef.current = null;
      await nehaApi.addMemory(token, cleanText, 'task');
      if (onMemoriesUpdated) await onMemoriesUpdated();
      return replyLocally(`Boss, "${cleanText}" রিমাইন্ডার সেভ করেছি।`);
    }

    if (pendingFollowUpRef.current === 'google_search') {
      pendingFollowUpRef.current = null;
      const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(cleanText)}`;
      openUrlDirectly(searchUrl);
      return replyLocally(`Boss, সরাসরি Google-এ "${cleanText}" সার্চ ওপেন করছি।`);
    }

    if (pendingFollowUpRef.current === 'alarm') {
      pendingFollowUpRef.current = null;
      const timeMatch = cleanText.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
      if (!timeMatch) {
        return replyLocally('Boss, দয়া করে ২৪-ঘণ্টার ফরম্যাটে সময় বলুন (যেমন 18:30)।');
      }
      const hhmm = `${timeMatch[1]!.padStart(2, '0')}:${timeMatch[2]!}`;
      setActiveAlarms((prev) => (prev.includes(hhmm) ? prev : [...prev, hhmm]));
      return replyLocally(`Boss, ${hhmm}-এ অ্যালার্ম সেট করেছি।`);
    }

    // Cross-Device Mobile <-> PC remote order routing
    if (bridge) {
      const remoteOrder = parseCrossDeviceOrder(cleanText);
      if (remoteOrder) {
        try {
          const dispatched = await bridge.sendCommand({
            targetRole: remoteOrder.targetRole,
            action: remoteOrder.action,
            payload: remoteOrder.payload,
          });
          if (dispatched) {
            const targetBn = remoteOrder.targetRole === 'pc' ? 'পিসি' : 'মোবাইল';
            const targetEn = remoteOrder.targetRole === 'pc' ? 'PC' : 'Mobile';
            if (isBn) {
              lastSpeakLocaleRef.current = 'bn-IN';
              return replyLocally(
                dispatched.status === 'delivered'
                  ? `Boss, ${remoteOrder.summaryBn} পাঠিয়েছি এবং লাইভ ডেলিভার হয়েছে।`
                  : `Boss, ${remoteOrder.summaryBn} কিউ করে রেখেছি — ${targetBn} অনলাইনে এলেই চালু হয়ে যাবে।`,
              );
            }
            return replyLocally(
              dispatched.status === 'delivered'
                ? `Boss, dispatched "${remoteOrder.summaryEn}" live to ${targetEn}.`
                : `Boss, queued "${remoteOrder.summaryEn}" — it will run as soon as ${targetEn} connects.`,
            );
          }
        } catch (err) {
          if (err instanceof ApiError && err.status === 403) {
            return replyLocally(
              isBn
                ? 'Boss, এই অ্যাপটি সিকিউরিটি অ্যালাউলিস্টের বাইরে রয়েছে।'
                : 'Boss, that app is outside the server allowlist.',
            );
          }
        }
      }
    }

    // Hardware LED commands (English + Bengali + Banglish)
    const ledOnRequested =
      lower.includes('turn on the led') ||
      /(?:\bled\s+on\b|লাইট\s+(?:অন|জ্বালাও|চালু|খোল)|এলইডি\s+(?:অন|জ্বালাও|চালু)|light\s+on)/i.test(
        cleanText,
      );
    const ledOffRequested =
      lower.includes('turn off the led') ||
      /(?:\bled\s+off\b|লাইট\s+(?:অফ|বন্ধ|নেভাও)|এলইডি\s+(?:অফ|বন্ধ)|light\s+off)/i.test(
        cleanText,
      );
    if (ledOnRequested || ledOffRequested) {
      const cmd = ledOnRequested ? 'turn on the led' : 'turn off the led';
      const sentOverUsb = await sendSerialLine(cmd);
      await nehaApi.sendLedCommand(
        token,
        cmd,
        sentOverUsb ? 'web-serial' : 'relay',
        sentOverUsb ? 'USB-Serial' : 'COM3',
      );
      if (onHardwareUpdated) await onHardwareUpdated();
      if (isBn) {
        lastSpeakLocaleRef.current = 'bn-IN';
        return replyLocally(ledOnRequested ? 'Boss, এলইডি লাইট অন করেছি।' : 'Boss, এলইডি লাইট অফ করেছি।');
      }
      return replyLocally(cmd === 'turn on the led' ? 'Boss, turning on the LED.' : 'Boss, turning off the LED.');
    }

    // Voice Theme switching (Dark / Light / Holographic / Iron Man / Cyberpunk / Aurora)
    const requestedTheme =
      /(?:ডার্ক\s*মোড|ডার্ক\s*থিম|\bdark\s*(?:mode|theme)\b)/i.test(cleanText)
        ? 'Dark'
        : /(?:লাইট\s*মোড|লাইট\s*থিম|\blight\s*(?:mode|theme)\b)/i.test(cleanText)
          ? 'Light'
          : /(?:আইরন\s*ম্যান|\biron\s*man\b)/i.test(cleanText)
            ? 'Iron Man'
            : /(?:সাইবার\s*পাঙ্ক|\bcyberpunk\b)/i.test(cleanText)
              ? 'Cyberpunk'
              : /(?:অরোরা|\baurora\b)/i.test(cleanText)
                ? 'Aurora'
                : /(?:হলোগ্রাফিক\s*থিম|\bholographic\s*theme\b)/i.test(cleanText)
                  ? 'Holographic'
                  : null;
    if (requestedTheme) {
      try {
        const updated = await nehaApi.updateNehaCustomConfig(token, { theme: requestedTheme });
        onCustomConfigUpdated?.(updated);
      } catch {
        // Ignore transient persistence error
      }
      if (isBn) {
        lastSpeakLocaleRef.current = 'bn-IN';
        return replyLocally(`Boss, ${requestedTheme} থিম সেট করেছি।`);
      }
      return replyLocally(`Boss, switched theme to ${requestedTheme}.`);
    }

    // Voice recognition language switching
    if (/^(?:বাংলায়\s*বল|বাংলা\s*চালু|speak\s+bengali|switch\s+to\s+bengali)/i.test(cleanText.trim())) {
      setVoiceLang('bn-IN');
      voiceLangRef.current = 'bn-IN';
      lastSpeakLocaleRef.current = 'bn-IN';
      return replyLocally('Boss, এখন থেকে আমি বাংলায় কথা বলব এবং শুনব।');
    }
    if (/^(?:ইংরেজিতে\s*বল|speak\s+english|switch\s+to\s+english)/i.test(cleanText.trim())) {
      setVoiceLang('en-IN');
      voiceLangRef.current = 'en-IN';
      lastSpeakLocaleRef.current = 'en-IN';
      return replyLocally('Sure Boss, switching to English voice mode.');
    }

    // Check bilingual App / Web / Workspace-Tab open commands -> DIRECT OPEN (no link wall!)
    const allowBareName = pendingFollowUpRef.current === 'choose_app';
    if (allowBareName) {
      pendingFollowUpRef.current = null;
    }
    const openIntent = parseOpenIntent(cleanText, allowBareName);
    if (openIntent) {
      if (openIntent.kind === 'tab') {
        if (openIntent.tab === 'humanoid') {
          onOpenHumanoid?.();
          lastSpeakLocaleRef.current = isBn ? 'bn-IN' : voiceLang;
          return replyLocally(
            isBn ? 'Boss, থ্রিডি হিউম্যানয়েড হলোগ্রাম সরাসরি চালু করছি।' : 'Boss, opening 3D Humanoid interface directly.',
          );
        }
        onNavigateTab?.(openIntent.tab);
        lastSpeakLocaleRef.current = isBn ? 'bn-IN' : voiceLang;
        return replyLocally(
          isBn ? `Boss, সরাসরি ${openIntent.label} ওপেন করছি।` : `Boss, opening ${openIntent.label} directly.`,
        );
      }

      if (openIntent.kind === 'web') {
        openUrlDirectly(openIntent.url);
        lastSpeakLocaleRef.current = isBn ? 'bn-IN' : voiceLang;
        return replyLocally(
          isBn
            ? `Boss, সরাসরি ${openIntent.label} ওপেন করছি।`
            : `Boss, opening ${openIntent.label} directly.`,
        );
      }

      if (openIntent.kind === 'device') {
        return initiateDeviceAppLaunch(openIntent.id, isBn);
      }

      if (openIntent.kind === 'generic_app_list') {
        pendingFollowUpRef.current = 'choose_app';
        lastSpeakLocaleRef.current = isBn ? 'bn-IN' : voiceLang;
        return replyLocally(
          isBn
            ? 'Boss, কোন অ্যাপটি সরাসরি খুলতে চান? নিচের অ্যাপে ক্লিক করুন অথবা নাম বলুন (যেমন: YouTube, Calculator, Notepad, VS Code):'
            : 'Boss, which app should I open directly? Tap below or say its name:',
          {
            quickApps: getQuickAppList(),
          },
        );
      }

      if (openIntent.kind === 'unknown_app') {
        return initiateDeviceAppLaunch(openIntent.candidate, isBn);
      }
    }

    // Desktop Neha AI & Assistant identity commands
    const activeName = assistantName.trim() || DEFAULT_ASSISTANT_NAME;
    if (lower === 'hello' || lower === 'hi' || lower.includes('who are you') || lower.includes('your name')) {
      lastSpeakLocaleRef.current = 'bn-IN';
      return replyLocally(
        isBn
          ? `হ্যালো Boss! আমি ${activeName}। বলুন কীভাবে সাহায্য করতে পারি?`
          : `Hello Boss! I am ${activeName}. How can I help you?`,
      );
    }

    if (lower === 'hello neha' || lower === 'hello neha ai') {
      lastSpeakLocaleRef.current = 'bn-IN';
      return replyLocally(isBn ? 'হ্যাঁ Boss, আমি শুনছি! বলুন কী করতে হবে?' : 'Yes Boss, how can I help you?');
    }

    if (lower.includes('wake up')) {
      lastSpeakLocaleRef.current = 'bn-IN';
      return replyLocally(isBn ? 'হ্যাঁ Boss, আমি জেগে আছি! বলুন কী করতে হবে?' : 'Yes Boss, tell me how I can help you?');
    }

    if (
      lower.includes('the time') ||
      lower === 'time' ||
      lower === 'what time is it' ||
      /^(?:এখন\s+)?(?:সময়|সময়|টাইম)(?:\s+কত)?[\s?।!]*$/.test(cleanText.trim())
    ) {
      const strTime = new Date().toLocaleTimeString([], {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      if (isBn) {
        lastSpeakLocaleRef.current = 'bn-IN';
        return replyLocally(`Boss, এখন সময় ${strTime}।`);
      }
      return replyLocally(`Boss, the time is ${strTime}`);
    }

    if (lower.includes('tell me a joke') || /(?:জোক|কৌতুক|মজার\s*কথা)/.test(cleanText)) {
      const joke = isBn
        ? 'Boss, একটা মজার কথা শুনুন: প্রোগ্রামাররা কেন ডার্ক মোড পছন্দ করে? কারণ আলোতে বাগ চলে আসে!'
        : JOKES[Math.floor(Math.random() * JOKES.length)]!;
      if (isBn) lastSpeakLocaleRef.current = 'bn-IN';
      return replyLocally(joke);
    }

    if (lower.includes('weather') || /(?:আবহাওয়া|আবহাওয়া|ওয়েদার|ওয়েদার|বৃষ্টি|তাপমাত্রা)/.test(cleanText)) {
      const cityMatch = cleanText.match(/weather(?:\s+in|\s+for)?\s+([a-zA-Z\s,-]+)/i);
      const bnCityMatch = cleanText.match(/([a-zA-Z\u0980-\u09FF]+)(?:এর|র)?\s*(?:আবহাওয়া|আবহাওয়া)/);
      const city = cityMatch?.[1]?.trim() || (bnCityMatch?.[1]?.includes('কলকাতা') ? 'Kolkata' : bnCityMatch?.[1]?.includes('ঢাকা') ? 'Dhaka' : 'Kolkata');
      try {
        const wx = await nehaApi.getWeather(token, city);
        if (isBn) {
          lastSpeakLocaleRef.current = 'bn-IN';
          return replyLocally(
            `Boss, ${wx.city}-এর বর্তমান তাপমাত্রা ${wx.temperatureC.toFixed(1)} ডিগ্রি সেলসিয়াস, আর্দ্রতা ${wx.humidityPercent} শতাংশ এবং আবহাওয়া ${wx.description}।`,
          );
        }
        return replyLocally(
          `Boss, weather in ${wx.city}${wx.country ? `, ${wx.country}` : ''}: temperature is ${wx.temperatureC.toFixed(1)} °C, humidity ${wx.humidityPercent}%, ${wx.description}.`,
        );
      } catch (err) {
        return replyLocally(
          err instanceof Error ? err.message : 'Weather information is unavailable right now.',
        );
      }
    }

    if (lower.includes('wikipedia') || cleanText.includes('উইকিপিডিয়া')) {
      const topic = cleanText.replace(/(?:wikipedia|উইকিপিডিয়া)/gi, '').trim();
      if (!topic) {
        return replyLocally(
          isBn
            ? 'Boss, কোন বিষয়ের তথ্য খুঁজতে হবে বলুন (যেমন: Wikipedia Nikola Tesla)।'
            : 'Boss, please specify a topic after "wikipedia", for example: Wikipedia Nikola Tesla.',
        );
      }
      try {
        const wiki = await nehaApi.getWikipedia(token, topic);
        return replyLocally(`According to Wikipedia (${wiki.title}): ${wiki.extract}`, {
          externalLink: { label: `Read ${wiki.title} on Wikipedia`, url: wiki.url },
        });
      } catch (err) {
        return replyLocally(
          err instanceof Error ? err.message : 'Unable to fetch Wikipedia summary.',
        );
      }
    }

    // Memory / Note / Reminder Save (English + Bengali)
    const bnSaveMatch = cleanText.match(
      /^(?:মনে\s+রাখ(?:ো|বে)?|নোট\s+(?:সেভ\s+)?কর(?:ো)?|সেভ\s+কর(?:ো)?|রিমাইন্ডার\s+(?:সেট\s+কর(?:ো)?|দাও))[\s:,-]*(.*)$/i,
    );
    if (lower.startsWith('set reminder') || bnSaveMatch) {
      const note = bnSaveMatch
        ? (bnSaveMatch[1] ?? '').trim()
        : cleanText.replace(/^set reminder\s*:?/i, '').trim();
      if (!note) {
        pendingFollowUpRef.current = 'reminder';
        if (isBn) {
          lastSpeakLocaleRef.current = 'bn-IN';
          return replyLocally('Boss, কী মনে রাখতে বা সেভ করতে হবে বলুন?');
        }
        return replyLocally('Boss, what would you like me to remember?');
      }
      await nehaApi.addMemory(token, note, 'task');
      if (onMemoriesUpdated) await onMemoriesUpdated();
      if (isBn) {
        lastSpeakLocaleRef.current = 'bn-IN';
        return replyLocally(`Boss, "${note}" মেমোরি ভল্টে সেভ করে রেখেছি।`);
      }
      return replyLocally(`Boss, saved reminder: ${note}.`);
    }

    if (
      lower.includes('list reminders') ||
      /(?:রিমাইন্ডার\s*দেখাও|মেমরি\s*(?:দেখাও|কী\s*আছে)|আমার\s*নোট\s*দেখাও)/.test(cleanText)
    ) {
      const res = await nehaApi.getMemories(token);
      const reminders = res.items.filter((item) => item.category === 'task');
      const itemsToShow = reminders.length > 0 ? reminders : res.items;
      if (itemsToShow.length === 0) {
        return replyLocally(isBn ? 'Boss, এখন কোনো সেভ করা নোট নেই।' : 'Boss, you have no saved reminders.');
      }
      const formatted = itemsToShow.slice(0, 6).map((r, i) => `${i + 1}. ${r.note}`).join('\n');
      if (isBn) {
        lastSpeakLocaleRef.current = 'bn-IN';
        return replyLocally(`Boss, আপনার সেভ করা নোটগুলো হলো:\n${formatted}`);
      }
      return replyLocally(`Boss, here are your reminders:\n${formatted}`);
    }

    const bnSearchMatch = cleanText.match(
      /^(?:গুগল(?:ে)?\s+(?:খোঁজ(?:ো)?|সার্চ\s+কর(?:ো)?)\s*(.*)|(.+?)\s+গুগলে\s+(?:খোঁজ(?:ো)?|সার্চ\s+কর(?:ো)?))$/i,
    );
    if (lower.startsWith('search in google') || bnSearchMatch) {
      const q = bnSearchMatch
        ? (bnSearchMatch[1] || bnSearchMatch[2] || '').trim()
        : cleanText.replace(/^search in google\s*(?:for)?\s*/i, '').trim();
      if (!q) {
        pendingFollowUpRef.current = 'google_search';
        return replyLocally(isBn ? 'Boss, গুগলে কী সার্চ করতে চান?' : 'Boss, what would you like to search for?');
      }
      const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
      openUrlDirectly(searchUrl);
      if (isBn) {
        lastSpeakLocaleRef.current = 'bn-IN';
        return replyLocally(`Boss, সরাসরি গুগলে "${q}" সার্চ ওপেন করছি।`);
      }
      return replyLocally(`Boss, opening Google search for "${q}" directly.`);
    }

    if (lower.includes('news') || /(?:খবর|নিউজ|সংবাদ)/.test(cleanText)) {
      try {
        const res = await nehaApi.getNews(token);
        if (res.articles.length === 0) {
          return replyLocally(isBn ? 'Boss, এই মুহূর্তে খবর পাওয়া যাচ্ছে না।' : "Boss, I couldn't fetch the news right now.");
        }
        const summary = res.articles
          .slice(0, 3)
          .map((art, idx) => `${idx + 1}. ${art.title}`)
          .join('\n');
        return replyLocally(
          isBn
            ? `Boss, আজকের প্রধান খবরগুলো:\n${summary}`
            : `Boss, here are the top news headlines:\n${summary}`,
          {
            externalLink: { label: 'Open Top Story', url: res.articles[0]!.link },
          },
        );
      } catch {
        return replyLocally("Boss, sorry I couldn't fetch the news at the moment.");
      }
    }

    if (lower.includes('system info') || /(?:সিস্টেম\s*ইনফো|সিস্টেম\s*স্ট্যাটাস|সিপিইউ|cpu)/i.test(cleanText)) {
      const sys = await nehaApi.getSystemInfo(token);
      if (isBn) {
        lastSpeakLocaleRef.current = 'bn-IN';
        return replyLocally(
          `Boss, সিস্টেমের সিপিইউ ব্যবহার ${sys.cpuPercent} শতাংশ এবং মেমরি ব্যবহার ${sys.memoryPercent} শতাংশ (${sys.freeMemoryGb} জিবি ফ্রি)।`,
        );
      }
      return replyLocally(
        `Boss, CPU usage is ${sys.cpuPercent} percent and memory usage is ${sys.memoryPercent} percent (${sys.freeMemoryGb} GB free of ${sys.totalMemoryGb} GB).`,
      );
    }

    if (lower.startsWith('set alarm') || /(?:অ্যালার্ম|এলার্ম)/.test(cleanText)) {
      const timeMatch = cleanText.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
      if (!timeMatch) {
        pendingFollowUpRef.current = 'alarm';
        return replyLocally(
          isBn
            ? 'Boss, কয়টায় অ্যালার্ম সেট করব? ২৪-ঘণ্টার ফরম্যাটে বলুন (যেমন 18:30)।'
            : 'Boss, at what time? Please tell me in 24-hour format, for example 18:30.',
        );
      }
      const hhmm = `${timeMatch[1]!.padStart(2, '0')}:${timeMatch[2]!}`;
      setActiveAlarms((prev) => (prev.includes(hhmm) ? prev : [...prev, hhmm]));
      if (isBn) {
        lastSpeakLocaleRef.current = 'bn-IN';
        return replyLocally(`Boss, ${hhmm}-এ অ্যালার্ম সেট করেছি।`);
      }
      return replyLocally(`Boss, setting an alarm for ${hhmm}.`);
    }

    if (
      lower.includes('increase volume') ||
      /(?:ভলিউম\s*বাড়|সাউন্ড\s*বাড়|আওয়াজ\s*বাড়|জোরে\s*বল)/.test(cleanText)
    ) {
      const nextVol = adjustTtsVolume(0.2);
      if (isBn) {
        lastSpeakLocaleRef.current = 'bn-IN';
        return replyLocally(`Boss, সাউন্ড ${Math.round(nextVol * 100)} শতাংশে বাড়িয়েছি।`);
      }
      return replyLocally(`Boss, volume increased to ${Math.round(nextVol * 100)} percent.`);
    }

    if (
      lower.includes('decrease volume') ||
      /(?:ভলিউম\s*কম|সাউন্ড\s*কম|আওয়াজ\s*কম|আস্তে\s*বল)/.test(cleanText)
    ) {
      const nextVol = adjustTtsVolume(-0.2);
      if (isBn) {
        lastSpeakLocaleRef.current = 'bn-IN';
        return replyLocally(`Boss, সাউন্ড ${Math.round(nextVol * 100)} শতাংশে কমিয়েছি।`);
      }
      return replyLocally(`Boss, volume decreased to ${Math.round(nextVol * 100)} percent.`);
    }

    if (lower.includes('send email') || /(?:ইমেইল\s*পাঠ|মেইল\s*কর)/.test(cleanText)) {
      openUrlDirectly('mailto:?subject=Neha%20AI%20Message');
      return replyLocally(
        isBn
          ? 'Boss, আপনার ইমেইল কম্পোজার সরাসরি খুলে দিয়েছি।'
          : 'Boss, opened your email composer directly.',
      );
    }

    // Route through selected Neha AI Brain Mode
    if (engineMode === 'answer') {
      const res = await nehaApi.askAnswerEngine(
        token,
        cleanText,
        translationTarget === 'auto' ? 'auto' : translationTarget,
      );
      if (!res.success) {
        throw new Error(res.error || 'Answer Engine unavailable.');
      }
      if (isBengaliText(res.answer)) {
        lastSpeakLocaleRef.current = 'bn-IN';
      }
      return replyLocally(res.answer);
    }

    if (engineMode === 'awareness') {
      const res = await nehaApi.chatAwarenessBrain(
        token,
        cleanText,
        translationTarget === 'auto' ? 'Auto' : translationTarget,
      );
      setAwareness(res.awareness);
      setAwarenessMemory(res.recentMemory);
      if (!res.success) {
        throw new Error(res.error || res.answer || 'Awareness Brain unavailable.');
      }
      if (isBengaliText(res.answer)) {
        lastSpeakLocaleRef.current = 'bn-IN';
      }
      return replyLocally(res.answer);
    }

    // Fallback to NEHA AI GPT MODE (Multilingual Brain + Auto Detect + Translation)
    const res = await nehaApi.chat(token, cleanText, nextHistory, translationTarget);
    lastSpeakLocaleRef.current = res.detectedLocale || voiceLang;

    // Auto-execute safe suggested actions (saving memory or directly launching allowlisted app)
    if (res.suggestedCommand?.type === 'memory' && res.suggestedCommand.payload?.note) {
      await nehaApi.addMemory(token, res.suggestedCommand.payload.note, 'task');
      if (onMemoriesUpdated) await onMemoriesUpdated();
    } else if (res.suggestedCommand?.type === 'launch' && res.suggestedCommand.payload?.name) {
      return initiateDeviceAppLaunch(res.suggestedCommand.payload.name, isBn);
    }

    return replyLocally(res.reply, {
      gptMeta: {
        detectedLanguage: res.detectedLanguage,
        detectedLocale: res.detectedLocale,
        translation: res.translation,
        translationLanguage: res.translationLanguage,
        translationLocale: res.translationLocale,
      },
      suggestedCommand: res.suggestedCommand,
    });
  }

  const stopVoiceLoop = useCallback((nextPhase: VoicePhase = 'paused') => {
    loopRunIdRef.current += 1;
    if (voiceAbortRef.current) {
      voiceAbortRef.current.abort();
      voiceAbortRef.current = null;
    }
    stopSpeaking();
    setVoicePhase(nextPhase);
  }, []);

  const startVoiceLoop = useCallback(
    async (options?: { skipGreeting?: boolean }) => {
      if (!isSpeechRecognitionSupported()) {
        setError(
          'Microphone speech recognition is unavailable in this browser. Use text input or Chrome/Edge.',
        );
        setVoicePhase('paused');
        return;
      }

      primeAudioPlayback();
      setError(null);

      // Tear down any previous loop cleanly before starting fresh
      loopRunIdRef.current += 1;
      const runId = loopRunIdRef.current;
      if (voiceAbortRef.current) {
        voiceAbortRef.current.abort();
      }
      const controller = new AbortController();
      voiceAbortRef.current = controller;

      // Avoid blocking mic startup on unprimed initial load before user click
      if (!options?.skipGreeting && isVoiceGesturePrimed()) {
        setVoicePhase('booting');
        const bootSpeech = voiceLangRef.current.startsWith('bn')
          ? 'হ্যালো Boss! আমি আপনার নেহা এআই। পুরো বাংলা ভয়েস এখন অ্যাক্টিভ আছে — বলুন Boss!'
          : 'Hello Boss! I am Neha AI. Always-on listening active.';
        if (autoSpeakRef.current) {
          setVoicePhase('speaking');
          await speakText(bootSpeech, voiceLangRef.current, {
            token,
            preset: voicePresetRef.current,
          });
          await waitAbortable(220, controller.signal);
        }
      }

      let consecutiveEmpty = 0;

      while (!controller.signal.aborted && loopRunIdRef.current === runId) {
        setVoicePhase('listening');
        setInterimTranscript('');
        let command: string | null = null;
        try {
          command = await listenOnce(voiceLangRef.current, controller.signal, {
            onInterim: (interim) => {
              if (!controller.signal.aborted && loopRunIdRef.current === runId) {
                setInterimTranscript(interim);
              }
            },
          });
        } catch (err) {
          setInterimTranscript('');
          if (controller.signal.aborted || loopRunIdRef.current !== runId) break;
          if (err instanceof VoiceRecognitionError) {
            setError(err.message);
            if (
              err.code === 'permission-denied' ||
              err.code === 'start-failed' ||
              err.code === 'audio-capture'
            ) {
              setVoicePhase('permission-blocked');
            } else {
              setVoicePhase('paused');
            }
          } else {
            setError(err instanceof Error ? err.message : 'Voice listener error.');
            setVoicePhase('paused');
          }
          voiceAbortRef.current = null;
          return;
        }
        setInterimTranscript('');

        if (controller.signal.aborted || loopRunIdRef.current !== runId) break;

        if (!command) {
          consecutiveEmpty += 1;
          const backoffMs = Math.min(1200, 250 + consecutiveEmpty * 150);
          const ok = await waitAbortable(backoffMs, controller.signal);
          if (!ok) break;
          continue;
        }

        consecutiveEmpty = 0;

        if (command.includes('বন্ধ') || /\b(exit|quit|stop)\b/i.test(command)) {
          appendTurn({
            role: 'user',
            content: command,
            timestamp: new Date().toISOString(),
          });
          const goodbye = command.includes('বন্ধ')
            ? 'বিদায় Boss, নেহা সিস্টেম বিরতি নিচ্ছে।'
            : /\bstop\b/i.test(command)
              ? 'Goodbye Boss!'
              : 'Goodbye Boss!';
          replyLocally(goodbye);
          if (autoSpeakRef.current) {
            setVoicePhase('speaking');
            await speakText(goodbye, voiceLangRef.current, {
              token,
              preset: voicePresetRef.current,
            });
          }
          setAlwaysOnMic(false);
          alwaysOnMicRef.current = false;
          voiceAbortRef.current = null;
          setVoicePhase('paused');
          return;
        }

        setVoicePhase('processing');
        try {
          const reply = await dispatchPrompt(command);
          if (controller.signal.aborted || loopRunIdRef.current !== runId) break;
          if (reply && autoSpeakRef.current) {
            setVoicePhase('speaking');
            await speakText(reply, lastSpeakLocaleRef.current || voiceLangRef.current, {
              token,
              preset: voicePresetRef.current,
            });
            // Wait 220ms before reopening microphone so speaker echo never re-triggers STT
            await waitAbortable(220, controller.signal);
          }
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            onUnauthorized();
            voiceAbortRef.current = null;
            setVoicePhase('idle');
            return;
          }
          const msg = err instanceof Error ? err.message : 'Cloud AI unavailable right now.';
          setError(msg);
          replyLocally(`Sorry, I encountered an error: ${msg}`);
          const ok = await waitAbortable(900, controller.signal);
          if (!ok) break;
          continue;
        }
      }

      if (loopRunIdRef.current === runId) {
        voiceAbortRef.current = null;
        setVoicePhase((prev) => (prev === 'permission-blocked' ? prev : 'paused'));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token, onUnauthorized],
  );

  // Sync persisted Always-On Mic & Speaker defaults once customConfig loads, then auto-arm
  useEffect(() => {
    if (!customConfig) return;
    if (!customSyncedOnceRef.current) {
      customSyncedOnceRef.current = true;
      setAlwaysOnMic(customConfig.alwaysOnMic);
      alwaysOnMicRef.current = customConfig.alwaysOnMic;
      setAutoSpeak(customConfig.alwaysOnSpeaker);
      autoSpeakRef.current = customConfig.alwaysOnSpeaker;
      const mappedLocale = mapCustomLanguageToVoiceLocale(customConfig.language);
      setVoiceLang(mappedLocale);
      voiceLangRef.current = mappedLocale;
      if (customConfig.character?.trim()) {
        setAssistantName(customConfig.character.trim());
      }
    }

    if (!autoArmedOnceRef.current && customConfig.alwaysOnMic) {
      autoArmedOnceRef.current = true;
      if (isSpeechRecognitionSupported()) {
        void startVoiceLoop({ skipGreeting: !isVoiceGesturePrimed() });
      }
    }
  }, [customConfig, startVoiceLoop]);

  // First user click anywhere primes audio & recovers Always-On mic if browser blocked initial mount
  useEffect(() => {
    const onFirstGesture = () => {
      primeAudioPlayback();
      if (
        alwaysOnMicRef.current &&
        !voiceAbortRef.current &&
        isSpeechRecognitionSupported()
      ) {
        void startVoiceLoop({ skipGreeting: true });
      }
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
    };
  }, [startVoiceLoop]);

  async function persistVoiceSetting(updates: Partial<NehaCustomConfig>) {
    try {
      const updated = await nehaApi.updateNehaCustomConfig(token, updates);
      onCustomConfigUpdated?.(updated);
    } catch {
      // Live UI state remains responsive even if persistence fails transiently
    }
  }

  async function toggleAlwaysOnMic() {
    const next = !alwaysOnMic;
    setAlwaysOnMic(next);
    alwaysOnMicRef.current = next;
    void persistVoiceSetting({ alwaysOnMic: next });
    if (next) {
      primeAudioPlayback();
      setError(null);
      try {
        await ensureMicrophoneAccess();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Microphone permission required.');
        setVoicePhase('permission-blocked');
        return;
      }
      await startVoiceLoop({ skipGreeting: false });
    } else {
      stopVoiceLoop('paused');
    }
  }

  function toggleAlwaysOnSpeaker() {
    const next = !autoSpeak;
    setAutoSpeak(next);
    autoSpeakRef.current = next;
    if (!next) {
      stopSpeaking();
    } else {
      primeAudioPlayback();
    }
    void persistVoiceSetting({ alwaysOnSpeaker: next });
  }

  async function sendMessage(text: string) {
    const clean = text.trim();
    if (!clean || sending) return;

    primeAudioPlayback();
    setError(null);
    setInput('');
    setSending(true);

    const wasListeningLoopActive = alwaysOnMicRef.current && voiceAbortRef.current !== null;
    if (wasListeningLoopActive) {
      // Pause active recognition slice while typed turn processes & speaks (half-duplex echo safety)
      stopVoiceLoop('processing');
    }

    const lower = clean.toLowerCase();
    if (clean.includes('বন্ধ') || lower === 'exit' || lower === 'quit' || lower === 'stop') {
      appendTurn({
        role: 'user',
        content: clean,
        timestamp: new Date().toISOString(),
      });
      const shutdownMsg = clean.includes('বন্ধ')
        ? 'বিদায় Boss, নেহা সিস্টেম বিরতি নিচ্ছে।'
        : lower === 'stop'
          ? 'Goodbye Boss!'
          : 'Goodbye Boss!';
      replyLocally(shutdownMsg);
      if (autoSpeakRef.current) {
        setVoicePhase('speaking');
        await speakText(shutdownMsg, voiceLangRef.current, {
          token,
          preset: voicePresetRef.current,
        });
      }
      setAlwaysOnMic(false);
      alwaysOnMicRef.current = false;
      stopVoiceLoop('paused');
      setSending(false);
      return;
    }

    try {
      const reply = await dispatchPrompt(clean);
      if (reply && autoSpeakRef.current) {
        setVoicePhase('speaking');
        await speakText(reply, lastSpeakLocaleRef.current || voiceLangRef.current, {
          token,
          preset: voicePresetRef.current,
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      const msg = err instanceof Error ? err.message : 'Failed to contact Cloud AI.';
      setError(msg);
      replyLocally(`Sorry, I encountered an error: ${msg}`);
    } finally {
      setSending(false);
      if (wasListeningLoopActive && alwaysOnMicRef.current) {
        void startVoiceLoop({ skipGreeting: true });
      } else if (!alwaysOnMicRef.current) {
        setVoicePhase('paused');
      }
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage(input);
  }

  async function handleSingleVoiceInput() {
    if (singleListening) {
      singleListenAbortRef.current?.abort();
      singleListenAbortRef.current = null;
      setSingleListening(false);
      return;
    }
    if (!isSpeechRecognitionSupported()) {
      setError('Microphone speech recognition is unavailable in this browser.');
      return;
    }
    primeAudioPlayback();
    setError(null);
    try {
      await ensureMicrophoneAccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Microphone access blocked.');
      return;
    }
    const resumeLoopAfter = alwaysOnMicRef.current && voiceAbortRef.current !== null;
    if (voiceAbortRef.current) {
      stopVoiceLoop('paused');
    }
    const controller = new AbortController();
    singleListenAbortRef.current = controller;
    setSingleListening(true);
    setInterimTranscript('');
    try {
      const transcript = await listenOnce(voiceLangRef.current, controller.signal, {
        onInterim: (interim) => setInterimTranscript(interim),
      });
      setInterimTranscript('');
      if (transcript && !controller.signal.aborted) {
        await sendMessage(transcript);
      }
    } catch (err) {
      setInterimTranscript('');
      setError(err instanceof Error ? err.message : 'Voice input failed.');
    } finally {
      setInterimTranscript('');
      singleListenAbortRef.current = null;
      setSingleListening(false);
      if (resumeLoopAfter && alwaysOnMicRef.current && !voiceAbortRef.current) {
        void startVoiceLoop({ skipGreeting: true });
      }
    }
  }

  function formatTime(iso: string) {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  const enabledPlugins = plugins.filter((p) => p.enabled);

  const voicePhaseLabel =
    voicePhase === 'booting'
      ? 'Booting Voice'
      : voicePhase === 'listening'
        ? 'Listening (Always-On)'
        : voicePhase === 'processing'
          ? 'Thinking'
          : voicePhase === 'speaking'
            ? 'Speaking (Mic Paused)'
            : voicePhase === 'permission-blocked'
              ? 'Mic Permission Needed'
              : voicePhase === 'paused'
                ? 'Mic Paused'
                : 'Ready';

  const isLoopLive =
    voicePhase === 'booting' ||
    voicePhase === 'listening' ||
    voicePhase === 'processing' ||
    voicePhase === 'speaking';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Main Chat Console */}
      <section className="xl:col-span-8 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/neha_avatar_1796231128607.jpg"
              alt="Neha AI Avatar"
              referrerPolicy="no-referrer"
              className={`h-10 w-10 rounded-full object-cover border-2 transition-colors ${
                voicePhase === 'speaking'
                  ? 'border-sky-400'
                  : voicePhase === 'listening'
                    ? 'border-emerald-400'
                    : voicePhase === 'permission-blocked'
                      ? 'border-amber-400'
                      : 'border-slate-300 dark:border-slate-700'
              }`}
            />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                NEHA AI GPT MODE Console
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Always-On Mic &amp; Speaker · Auto Language Detect · Female Voice Engine
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Brain Engine Mode"
              value={engineMode}
              onChange={(e) => setEngineMode(e.target.value as BrainEngineMode)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 focus:border-sky-500 focus:outline-none"
            >
              <option value="awareness">Brain: Awareness (5-Turn)</option>
              <option value="gpt">Brain: GPT + Translate</option>
              <option value="answer">Brain: Answer Engine (/ask)</option>
            </select>

            <select
              aria-label="Voice recognition language"
              value={voiceLang}
              onChange={(e) => {
                const nextLang = e.target.value as VoiceLanguage;
                setVoiceLang(nextLang);
                voiceLangRef.current = nextLang;
                if (alwaysOnMicRef.current && isLoopLive) {
                  void startVoiceLoop({ skipGreeting: true });
                }
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="en-IN">Mic: English (en-IN)</option>
              <option value="en-US">Mic: English (en-US)</option>
              <option value="bn-IN">Mic: বাংলা (bn-IN)</option>
              <option value="bn-BD">Mic: বাংলা (bn-BD)</option>
              <option value="hi-IN">Mic: हिन्दी (hi-IN)</option>
              <option value="es-ES">Mic: Español (es-ES)</option>
              <option value="fr-FR">Mic: Français (fr-FR)</option>
              <option value="ar-SA">Mic: العربية (ar-SA)</option>
              <option value="ja-JP">Mic: 日本語 (ja-JP)</option>
            </select>

            <select
              aria-label="Translation target language"
              value={translationTarget}
              onChange={(e) => setTranslationTarget(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="auto">Translate: Auto (EN ↔ বাংলা)</option>
              <option value="Bengali (bn-IN)">Translate → বাংলা (bn-IN)</option>
              <option value="English (en-IN)">Translate → English (en-IN)</option>
              <option value="Hindi (hi-IN)">Translate → हिन्दी (hi-IN)</option>
              <option value="Spanish (es-ES)">Translate → Español (es-ES)</option>
              <option value="French (fr-FR)">Translate → Français (fr-FR)</option>
              <option value="Arabic (ar-SA)">Translate → العربية (ar-SA)</option>
              <option value="Japanese (ja-JP)">Translate → 日本語 (ja-JP)</option>
            </select>

            <select
              aria-label="Female voice persona"
              value={voicePreset}
              onChange={(e) => {
                const next = e.target.value as FemaleVoicePreset;
                setVoicePreset(next);
                setFemaleVoicePreset(next);
                if (!femaleVoice) {
                  setFemaleVoice(true);
                  setFemaleVoicePreferred(true);
                }
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="neha-kore">Voice: Neha Warm (Kore)</option>
              <option value="neha-zephyr">Voice: Neha Bright (Zephyr)</option>
              <option value="neha-calm">Voice: Neha Calm (Kore)</option>
              <option value="browser-female">Voice: Browser Female</option>
            </select>

            {voicePreset === 'browser-female' && voices.length > 0 && (
              <select
                aria-label="TTS speaker voice"
                value={voiceUri}
                onChange={(e) => {
                  setVoiceUri(e.target.value);
                  setSelectedVoiceURI(e.target.value);
                }}
                className="max-w-[150px] truncate rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-sky-500 focus:outline-none"
              >
                <option value="">{femaleVoice ? 'Auto Female Voice' : 'Default Voice'}</option>
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={toggleAlwaysOnSpeaker}
              aria-label={autoSpeak ? 'Mute always-on speaker' : 'Enable always-on speaker'}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                autoSpeak
                  ? 'border-sky-500/50 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {autoSpeak ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span>{autoSpeak ? 'Speaker On' : 'Speaker Off'}</span>
            </button>

            <button
              type="button"
              onClick={() => void toggleAlwaysOnMic()}
              aria-label={alwaysOnMic && isLoopLive ? 'Pause always-on mic' : 'Enable always-on mic'}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                voicePhase === 'speaking'
                  ? 'bg-sky-600 text-white hover:bg-sky-700'
                  : isLoopLive
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : voicePhase === 'permission-blocked'
                      ? 'bg-amber-600 text-white hover:bg-amber-700'
                      : 'border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {isLoopLive ? (
                <>
                  <Mic className="h-3.5 w-3.5" />
                  <span>{voicePhaseLabel}</span>
                </>
              ) : (
                <>
                  <MicOff className="h-3.5 w-3.5" />
                  <span>{voicePhase === 'permission-blocked' ? 'Arm Mic & Speaker' : 'Mic Always-On'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                const keepListening = alwaysOnMicRef.current && isLoopLive;
                stopVoiceLoop('paused');
                pendingFollowUpRef.current = null;
                setTurns([
                  {
                    role: 'assistant',
                    content: 'Conversation cleared. Ready for your next instruction.',
                    timestamp: new Date().toISOString(),
                    suggestedCommand: null,
                  },
                ]);
                if (keepListening) {
                  void startVoiceLoop({ skipGreeting: true });
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
        </div>

        {/* Message Stream */}
        <div className="h-[440px] overflow-y-auto px-5 py-5 space-y-4 bg-slate-50/50 dark:bg-slate-950/40">
          {turns.map((turn, idx) => (
            <div
              key={`${turn.timestamp}-${idx}`}
              className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div className="mb-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {turn.role === 'user' ? 'You' : 'NEHA AI'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formatTime(turn.timestamp)}</span>
              </div>

              <div
                className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  turn.role === 'user'
                    ? 'bg-sky-600 text-white'
                    : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200'
                }`}
              >
                {turn.content}

                {turn.gptMeta && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        Detected: <span className="font-medium text-slate-700 dark:text-slate-300">{turn.gptMeta.detectedLanguage}</span>{' '}
                        <span className="font-mono">({turn.gptMeta.detectedLocale})</span>
                      </span>
                      {turn.gptMeta.translation && (
                        <button
                          type="button"
                          onClick={() =>
                            void speakText(
                              turn.gptMeta!.translation!,
                              turn.gptMeta!.translationLocale || voiceLang,
                              { token, preset: voicePreset },
                            )
                          }
                          className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Volume2 className="h-3 w-3" />
                          <span>Speak {turn.gptMeta.translationLanguage || 'Translation'}</span>
                        </button>
                      )}
                    </div>
                    {turn.gptMeta.translation && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/60 rounded-lg px-3 py-2 border border-slate-200/80 dark:border-slate-800">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {turn.gptMeta.translationLanguage || 'Translation'}:{' '}
                        </span>
                        {turn.gptMeta.translation}
                      </p>
                    )}
                  </div>
                )}

                {turn.externalLink && (
                  <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      External Action
                    </span>
                    <a
                      href={turn.externalLink.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>{turn.externalLink.label}</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}

                {turn.quickApps && turn.quickApps.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      App &amp; Web Quick Launcher
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {turn.quickApps.map((item) =>
                        item.kind === 'web' ? (
                          <a
                            key={item.id}
                            href={item.target}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-50 dark:bg-sky-950/40 px-2.5 py-1 text-xs font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 transition-colors"
                          >
                            <span>{item.label}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <button
                            key={item.id}
                            type="button"
                            disabled={sending}
                            onClick={() => {
                              if (item.kind === 'tab') {
                                onNavigateTab?.(item.target);
                              } else {
                                void sendMessage(`open ${item.target}`);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-sky-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            <Terminal className="h-3 w-3" />
                            <span>{item.label}</span>
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                )}

                {turn.suggestedCommand && (
                  <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Detected Command Action
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const cmd = turn.suggestedCommand!;
                        if (cmd.type === 'launch' && cmd.payload.confirmed === 'true' && cmd.payload.name) {
                          void executeConfirmedLaunch(cmd.payload.name, cmd.label, isBengaliText(cmd.label)).then(
                            (msg) => {
                              if (msg && autoSpeakRef.current) {
                                void speakText(msg, lastSpeakLocaleRef.current || voiceLangRef.current, {
                                  token,
                                  preset: voicePresetRef.current,
                                });
                              }
                            },
                          );
                          return;
                        }
                        onRunSuggestedCommand(cmd);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {turn.suggestedCommand.type === 'launch' && <Terminal className="h-3.5 w-3.5" />}
                      {turn.suggestedCommand.type === 'memory' && <BookmarkPlus className="h-3.5 w-3.5" />}
                      {turn.suggestedCommand.type === 'draft' && <Code2 className="h-3.5 w-3.5" />}
                      <span>{turn.suggestedCommand.label}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}

          {(sending || voicePhase === 'processing') && (
            <div className="flex flex-col items-start">
              <div className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                NEHA AI · Processing
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
                Processing command...
              </div>
            </div>
          )}
          <div ref={listEndRef} />
        </div>

        {/* Starter Prompts */}
        <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-2.5 flex items-center gap-2 overflow-x-auto">
          <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            Quick commands:
          </span>
          {STARTER_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={sending}
              onClick={() => void sendMessage(prompt)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-300 hover:border-sky-500/60 hover:text-sky-600 dark:hover:text-sky-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>

        {interimTranscript && (
          <div className="border-t border-sky-200 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/40 px-5 py-2 text-xs text-sky-800 dark:text-sky-200 flex items-center gap-2">
            <Mic className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">শুনছি Boss: &ldquo;{interimTranscript}&rdquo;</span>
          </div>
        )}

        {(error || voicePhase === 'permission-blocked') && (
          <div
            role="alert"
            className="border-t border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300"
          >
            <span>
              {error || 'Boss, মাইক্রোফোন ও স্পিকার চালু করতে নিচের "Arm Mic & Speaker" বাটনে ক্লিক করুন।'}
            </span>
            {voicePhase === 'permission-blocked' && (
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    primeAudioPlayback();
                    setError(null);
                    setAlwaysOnMic(true);
                    alwaysOnMicRef.current = true;
                    setAutoSpeak(true);
                    autoSpeakRef.current = true;
                    try {
                      await ensureMicrophoneAccess();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Microphone permission required.');
                      setVoicePhase('permission-blocked');
                      return;
                    }
                    void startVoiceLoop({ skipGreeting: false });
                  })();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Mic className="h-3.5 w-3.5" />
                Arm Mic &amp; Speaker
              </button>
            )}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-slate-200 dark:border-slate-800 p-4 flex items-center gap-3 bg-white dark:bg-slate-900"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={4000}
            placeholder='Try "Weather in Kolkata", "Set reminder ...", "Wikipedia ...", or "বন্ধ"...'
            aria-label="Message to NEHA AI"
            className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
          />
          <button
            type="button"
            disabled={sending}
            onClick={() => void handleSingleVoiceInput()}
            aria-label={singleListening ? 'Stop voice input' : 'Single-tap voice input'}
            title={`Voice Input (${voiceLang})`}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              singleListening
                ? 'border-red-500 bg-red-600 text-white hover:bg-red-700'
                : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {singleListening ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            Send
          </button>
        </form>
      </section>

      {/* Right Context Rail */}
      <aside className="xl:col-span-4 space-y-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3.5">
              <img
                src="/src/assets/images/neha_avatar_1796231128607.jpg"
                alt="Neha AI Visual Core"
                referrerPolicy="no-referrer"
                className={`h-16 w-16 rounded-full object-cover border-2 transition-all ${
                  voicePhase === 'speaking'
                    ? 'border-sky-400 shadow-[0_0_16px_rgba(56,189,248,0.45)]'
                    : voicePhase === 'listening'
                      ? 'border-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.4)]'
                      : 'border-slate-300 dark:border-slate-700'
                }`}
              />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  NEHA AI GPT MODE · Status
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Holographic Avatar & Voice Core
                </p>
                <a
                  href="/neha-graphics/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
                >
                  <span>Open Graphics HUD</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          </div>

          <dl className="mt-3 divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-slate-600 dark:text-slate-400">Assistant Name</dt>
              <dd>
                <input
                  type="text"
                  aria-label="Assistant Name"
                  value={assistantName}
                  maxLength={24}
                  onChange={(e) => setAssistantName(e.target.value)}
                  className="w-28 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 text-right font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600 dark:text-slate-400">Female Voice Engine</dt>
              <dd>
                <button
                  type="button"
                  onClick={() => {
                    const next = !femaleVoice;
                    setFemaleVoice(next);
                    setFemaleVoicePreferred(next);
                  }}
                  className="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {femaleVoice ? 'Active (Auto)' : 'Standard'}
                </button>
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600 dark:text-slate-400">Selected Female Profile</dt>
              <dd className="flex items-center gap-2">
                <span className="max-w-[130px] truncate font-mono text-xs text-slate-700 dark:text-slate-300">
                  {voicePreset === 'browser-female'
                    ? selectFemaleVoice(voiceLang)?.name || 'Browser Default'
                    : voicePreset === 'neha-zephyr'
                      ? 'Zephyr (Neural)'
                      : voicePreset === 'neha-calm'
                        ? 'Kore Calm (Neural)'
                        : 'Kore Warm (Neural)'}
                </span>
                <button
                  type="button"
                  disabled={testingVoice}
                  onClick={() => {
                    const activeName = assistantName.trim() || DEFAULT_ASSISTANT_NAME;
                    setTestingVoice(true);
                    void speakText(
                      `Hello! I am ${activeName}, speaking with my new female voice.`,
                      voiceLang,
                      { token, preset: voicePreset },
                    ).finally(() => setTestingVoice(false));
                  }}
                  className="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {testingVoice ? 'Playing...' : 'Test'}
                </button>
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600 dark:text-slate-400">Voice Loop State</dt>
              <dd className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                {voicePhaseLabel}
              </dd>
            </div>
            {bridge && (
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-600 dark:text-slate-400">Mobile ↔ PC Bridge</dt>
                <dd className="font-mono text-xs text-slate-700 dark:text-slate-300">
                  {bridge.deviceRole.toUpperCase()} ({bridge.presence.pcOnline} PC · {bridge.presence.mobileOnline} Mob)
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600 dark:text-slate-400">Target Clients</dt>
              <dd className="font-mono text-xs text-slate-700 dark:text-slate-300">
                Android Kotlin · Win11 Python
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600 dark:text-slate-400">Saved Memories</dt>
              <dd className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {memories.length}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600 dark:text-slate-400">Enabled Plugins</dt>
              <dd className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {enabledPlugins.length} / {plugins.length}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600 dark:text-slate-400">TTS Volume</dt>
              <dd className="font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100">
                {Math.round(getTtsVolume() * 100)}%
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600 dark:text-slate-400">Active Alarms</dt>
              <dd className="font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100">
                {activeAlarms.length > 0 ? activeAlarms.join(', ') : 'None'}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600 dark:text-slate-400">Exit Keywords</dt>
              <dd className="font-mono text-xs text-slate-700 dark:text-slate-300">
                বন্ধ · exit · quit
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Awareness Brain Context
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {awareness
                  ? `${awareness.platform} · Brain ${awareness.brain_status} · Memory ${awareness.memory_status}`
                  : 'Loading /status...'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Refresh Awareness Status"
                onClick={() => {
                  void nehaApi.getAwarenessState(token).then((res) => {
                    setAwareness(res.awareness);
                    setAwarenessMemory(res.recentMemory);
                  });
                }}
                className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Clear Awareness Memory"
                onClick={() => {
                  void nehaApi.clearAwarenessMemory(token).then((res) => {
                    setAwareness(res.awareness);
                    setAwarenessMemory(res.recentMemory);
                  });
                }}
                className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {awarenessMemory.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No recent 5-turn Awareness Brain exchanges stored yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {awarenessMemory.slice(0, 5).map((item) => (
                <li key={item.id} className="py-2 text-xs space-y-0.5">
                  <p className="font-medium text-slate-800 dark:text-slate-200 line-clamp-1">
                    You: {item.user_message}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 line-clamp-1">
                    Neha: {item.ai_response}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <UserCog className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                CharacterManager · কাস্টমাইজ ক্যারেক্টার
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Select or customize Neha&apos;s AI persona &amp; system prompt
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCharacterStudioModal()}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-sky-700 transition-colors shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              New
            </button>
          </div>

          {characterState ? (
            <div className="space-y-2">
              {characterState.characters.map((char) => {
                const isSelected = char.id === characterState.selectedId;
                return (
                  <div
                    key={char.id}
                    className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                      isSelected
                        ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/40'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void handleSelectCharacter(char.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {isSelected && <Check className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400 shrink-0" />}
                        <span className="truncate">{char.name}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {char.role}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openCharacterStudioModal(char)}
                        className="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Edit
                      </button>
                      {char.isCustom && (
                        <button
                          type="button"
                          aria-label={`Delete ${char.name}`}
                          onClick={() => {
                            void nehaApi.deleteCharacter(token, char.id).then((next) => {
                              setCharacterState(next);
                              const active = next.characters.find((c) => c.id === next.selectedId);
                              if (active) setAssistantName(active.name);
                            });
                          }}
                          className="rounded-md p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Loading characters...
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Reminders & Memory
          </h3>
          {memories.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              No persistent notes stored yet.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-200 dark:divide-slate-800">
              {memories.slice(0, 4).map((item) => (
                <li key={item.id} className="py-2.5">
                  <p className="text-xs text-slate-800 dark:text-slate-200 line-clamp-2">
                    {item.note}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {item.category} · {new Date(item.createdAt).toLocaleDateString()}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      {/* Character Customizer Modal ("কাস্টমাইজ ক্যারেক্টার") */}
      {showCharModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="character-studio-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <UserCog className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                <h2
                  id="character-studio-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Customize Character · কাস্টমাইজ ক্যারেক্টার
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCharModal(false)}
                aria-label="Close character customizer"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomCharacter} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Character Name
                  </label>
                  <input
                    type="text"
                    value={charDraftName}
                    onChange={(e) => setCharDraftName(e.target.value)}
                    placeholder="e.g. Neha Bestie"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Voice Style
                  </label>
                  <select
                    value={charDraftVoice}
                    onChange={(e) => setCharDraftVoice(e.target.value as CharacterProfile['voicePreset'])}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                  >
                    <option value="neha-kore">Neha Warm (Kore)</option>
                    <option value="neha-zephyr">Neha Bright (Zephyr)</option>
                    <option value="neha-calm">Neha Calm (Kore)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Role / Personality Tag
                </label>
                <input
                  type="text"
                  value={charDraftRole}
                  onChange={(e) => setCharDraftRole(e.target.value)}
                  placeholder="e.g. Friendly Bengali AI Mentor"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Greeting Message (spoken on select)
                </label>
                <input
                  type="text"
                  value={charDraftGreeting}
                  onChange={(e) => setCharDraftGreeting(e.target.value)}
                  placeholder="হ্যালো Boss! আমি প্রস্তুত।"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  AI System Prompt (<code className="font-mono">systemPrompt</code>)
                </label>
                <textarea
                  rows={4}
                  value={charDraftPrompt}
                  onChange={(e) => setCharDraftPrompt(e.target.value)}
                  placeholder="Describe how this character speaks and behaves..."
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>

              {charError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                  {charError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCharModal(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={charSaving}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
                >
                  {charSaving ? 'Saving...' : 'Save & Activate Character'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Direct In-App Quick Utility Modal (Calculator / Notepad) */}
      {quickToolModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {quickToolModal === 'calculator' ? (
                  <>
                    <CalculatorIcon className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                    <span>Calculator</span>
                  </>
                ) : (
                  <>
                    <FileText className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                    <span>Quick Notepad</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setQuickToolModal(null)}
                aria-label="Close app"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {quickToolModal === 'calculator' ? (
              <div className="mt-4 space-y-3">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-right">
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400 min-h-[16px]">
                    {calcExpr || ' '}
                  </div>
                  <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100">
                    {calcResult}
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', 'C', '0', '=', '+'].map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        if (key === 'C') {
                          setCalcExpr('');
                          setCalcResult('0');
                        } else if (key === '=') {
                          try {
                            const safe = calcExpr.replace(/[^0-9+\-*/(). ]/g, '');
                            if (!safe) return;
                            const val = Function(`"use strict"; return (${safe})`)();
                            setCalcResult(String(val));
                          } catch {
                            setCalcResult('Error');
                          }
                        } else {
                          setCalcExpr((prev) => prev + key);
                        }
                      }}
                      className={`rounded-lg py-2.5 text-sm font-mono font-semibold cursor-pointer ${
                        key === '='
                          ? 'bg-sky-600 text-white hover:bg-sky-700'
                          : key === 'C'
                            ? 'bg-rose-600 text-white hover:bg-rose-700'
                            : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {key}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <textarea
                  rows={8}
                  value={notepadText}
                  onChange={(e) => setNotepadText(e.target.value)}
                  placeholder="Write quick notes here, Boss..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={!notepadText.trim()}
                    onClick={() => {
                      const note = notepadText.trim();
                      if (!note) return;
                      void nehaApi.addMemory(token, note, 'general').then(() => {
                        if (onMemoriesUpdated) void onMemoriesUpdated();
                        setQuickToolModal(null);
                        replyLocally(`Boss, নোটটি মেমোরি ভল্টে সেভ করেছি।`);
                      });
                    }}
                    className="rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
                  >
                    Save to Memory Vault
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
