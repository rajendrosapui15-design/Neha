export interface ParsedWakeUtterance {
  /** True when the user only called Neha's name / attention phrase without a follow-up command */
  isWakeOnly: boolean;
  /** True when Bengali script or Bengali/Niha romanization was used */
  isBengaliCall: boolean;
  /** Remaining command/question after stripping leading wake name */
  remainder: string;
}

const LEADING_GREETING = '(?:hey|hi|hello|ok|okay|yo|i\\s+am|ami|আমি|এই|ওই|ও|হ্যালো|হাই)';
const NAME_TOKEN = '(?:neha(?:\\s+ai)?|niha(?:\\s+ai)?|niya(?:\\s+ai)?|নেহা(?:\\s+এআই)?|নিহা(?:\\s+এআই)?|নিয়া(?:\\s+এআই)?)';
const ATTENTION_SUFFIX =
  '(?:boss|boos|বস|বলে|বল|বলো|কই|ডাকলে|শুনছো?|শুনছ|শুনতে\\s+পাচ্ছো?|আছো?|কথা\\s+বলো|উত্তর\\s+দাও|suncho|shuncho|bolo|acho|are\\s+you\\s+there|you\\s+there|listen|please)';

const PURE_WAKE_RE = new RegExp(
  `^(?:${LEADING_GREETING}\\s+)?${NAME_TOKEN}(?:\\s+${ATTENTION_SUFFIX})*[\\s,।:!?~-]*$`,
  'i',
);

const LEADING_WAKE_PREFIX_RE = new RegExp(
  `^(?:${LEADING_GREETING}\\s+)?${NAME_TOKEN}(?:\\s+(?:boss|boos|বস|বলে))?[\\s,।:!?-]+(.+)$`,
  'i',
);

const BENGALI_CALL_HINT_RE =
  /([\u0980-\u09FF]|\bami\b|\bboss\b|\bboos\b|\bniha\b|\bniya\b|\bsuncho\b|\bshuncho\b|\bbolo\b|\bacho\b)/i;

const BENGALI_WAKE_REPLIES = [
  'হ্যাঁ Boss, আমি আপনার নেহা! বলুন এখন কী কাজ করতে হবে?',
  'জি Boss, আমি নিহা শুনছি। পুরো বাংলা ভয়েস অ্যাক্টিভ আছে — বলুন Boss!',
  'হ্যাঁ Boss, আমি প্রস্তুত আছি। কী করতে হবে বলুন?',
];

const ENGLISH_WAKE_REPLIES = [
  'হ্যাঁ Boss, আমি আপনার নেহা! বলুন কীভাবে সাহায্য করতে পারি?',
  'জি Boss, আমি শুনছি! বলুন কী করতে হবে?',
];

export function parseNehaWakeUtterance(rawText: string): ParsedWakeUtterance | null {
  const clean = rawText.trim();
  if (!clean) return null;

  const isBengaliCall = BENGALI_CALL_HINT_RE.test(clean);

  if (PURE_WAKE_RE.test(clean)) {
    return {
      isWakeOnly: true,
      isBengaliCall: true,
      remainder: '',
    };
  }

  const prefixMatch = clean.match(LEADING_WAKE_PREFIX_RE);
  if (prefixMatch?.[1]) {
    const remainder = prefixMatch[1].trim();
    if (!remainder) {
      return {
        isWakeOnly: true,
        isBengaliCall: true,
        remainder: '',
      };
    }
    return {
      isWakeOnly: false,
      isBengaliCall,
      remainder,
    };
  }

  return null;
}

export function pickNehaWakeReply(
  useBengali = true,
  turnIndex = 0,
  _assistantName = 'নেহা',
): string {
  if (useBengali) {
    return BENGALI_WAKE_REPLIES[Math.abs(turnIndex) % BENGALI_WAKE_REPLIES.length]!;
  }
  const idx = Math.abs(turnIndex) % ENGLISH_WAKE_REPLIES.length;
  return ENGLISH_WAKE_REPLIES[idx]!;
}
