import { GoogleGenAI } from '@google/genai';

export type HealthModuleType = 'general' | 'hearing';

export interface HealthSafetyResult {
  urgent: boolean;
  message: string;
  matchedTerms: string[];
}

export interface HealthAskResult {
  module: HealthModuleType;
  question: string;
  answer: string;
  safety: HealthSafetyResult;
  source: 'rule' | 'cloud';
}

const EMERGENCY_TERMS = [
  'chest pain',
  'breathing difficulty',
  'unconscious',
  'sudden hearing loss',
  'বুকে ব্যথা',
  'শ্বাসকষ্ট',
  'হঠাৎ শ্রবণশক্তি কমে যাওয়া',
];

export function checkHealthSafety(message: string): HealthSafetyResult {
  const text = message.toLowerCase();
  const matchedTerms = EMERGENCY_TERMS.filter((term) => text.includes(term.toLowerCase()));

  if (matchedTerms.length > 0) {
    return {
      urgent: true,
      message:
        'Urgent medical attention may be needed. Contact local emergency services or seek immediate medical assessment.',
      matchedTerms,
    };
  }

  return {
    urgent: false,
    message:
      'No emergency keyword detected. This does not rule out a medical emergency.',
    matchedTerms: [],
  };
}

export function askGeneralHealthRule(question: string): { matched: boolean; answer: string } {
  const q = question.toLowerCase();

  if (['fever', 'জ্বর', 'बुखार'].some((x) => q.includes(x))) {
    return {
      matched: true,
      answer: 'জ্বরের কারণ বিভিন্ন হতে পারে। প্রয়োজন হলে চিকিৎসকের পরামর্শ নিন।',
    };
  }

  if (['headache', 'মাথা ব্যথা', 'মাথাব্যথা'].some((x) => q.includes(x))) {
    return {
      matched: true,
      answer: 'মাথাব্যথা সম্পর্কে সাধারণ তথ্য দিতে পারি। তীব্র বা অস্বাভাবিক হলে চিকিৎসা নিন।',
    };
  }

  if (['health', 'স্বাস্থ্য'].some((x) => q.includes(x))) {
    return {
      matched: true,
      answer: 'আমি Neha Health AI। কী জানতে চান?',
    };
  }

  return {
    matched: false,
    answer: 'আমি সাধারণ স্বাস্থ্য তথ্য দিতে পারি।',
  };
}

export function askHearingCareRule(question: string): { matched: boolean; answer: string } {
  const q = question.toLowerCase();

  if (['hearing', 'শুনতে', 'सुनाई'].some((x) => q.includes(x))) {
    return {
      matched: true,
      answer: 'শ্রবণ সমস্যা হলে Audiologist-এর পরীক্ষা করানো ভালো।',
    };
  }

  if (['tinnitus', 'ringing', 'কানে শব্দ'].some((x) => q.includes(x))) {
    return {
      matched: true,
      answer: 'কানে শব্দ হওয়ার কারণ জানতে ENT চিকিৎসকের পরামর্শ নিন।',
    };
  }

  if (['ear pain', 'কানে ব্যথা'].some((x) => q.includes(x))) {
    return {
      matched: true,
      answer: 'কানে ব্যথা হলে চিকিৎসকের পরামর্শ নিন।',
    };
  }

  if (q.includes('audiometry') || q.includes('hearing test')) {
    return {
      matched: true,
      answer: 'Pure Tone Audiometry পরীক্ষা সম্পর্কে Audiologist-এর সঙ্গে কথা বলুন।',
    };
  }

  return {
    matched: false,
    answer: 'আমি Neha Hearing AI। কানের স্বাস্থ্য সম্পর্কে প্রশ্ন করুন।',
  };
}

async function askCloudHealthGuidance(
  module: HealthModuleType,
  question: string,
): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const specialty =
    module === 'hearing'
      ? 'Neha Hearing AI (general ear care and audiology education, encouraging ENT or Audiologist evaluation)'
      : 'Neha Health AI (general non-diagnostic health education, encouraging consultation with a qualified physician)';

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: question,
    config: {
      systemInstruction: [
        `You are ${specialty}.`,
        'Provide concise, empathetic, general educational information in the same language as the user (Bengali, Hindi, or English).',
        'Do not diagnose conditions or prescribe medications. Always recommend consulting a licensed physician, ENT specialist, or audiologist when appropriate.',
        'Keep the response plain text and voice-friendly (under 4 sentences).',
      ].join(' '),
    },
  });

  const text = (response.text ?? '').trim();
  return text || null;
}

export async function processHealthQuery(params: {
  module: HealthModuleType;
  question: string;
  useCloudAi?: boolean;
}): Promise<HealthAskResult> {
  const question = params.question.trim();
  const safety = checkHealthSafety(question);
  const ruleResult =
    params.module === 'hearing'
      ? askHearingCareRule(question)
      : askGeneralHealthRule(question);

  if (safety.urgent) {
    return {
      module: params.module,
      question,
      answer: safety.message,
      safety,
      source: 'rule',
    };
  }

  if (params.useCloudAi) {
    try {
      const cloudAnswer = await askCloudHealthGuidance(params.module, question);
      if (cloudAnswer) {
        return {
          module: params.module,
          question,
          answer: cloudAnswer,
          safety,
          source: 'cloud',
        };
      }
    } catch {
      // Fall back to deterministic HealthAI / HearingAI rules
    }
  }

  return {
    module: params.module,
    question,
    answer: ruleResult.answer,
    safety,
    source: 'rule',
  };
}
