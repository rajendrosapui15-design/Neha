import { GoogleGenAI, Type } from '@google/genai';
import { getActiveCharacter } from './store.ts';

let cachedApiKey = '';
let cachedClient: GoogleGenAI | null = null;
let cachedTtsClient: GoogleGenAI | null = null;

function resolveApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return apiKey;
}

function ensureKeyFresh(): string {
  const apiKey = resolveApiKey();
  if (cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedClient = null;
    cachedTtsClient = null;
  }
  return apiKey;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = ensureKeyFresh();
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

// speechMetadata and speechConfig require v1beta (@google/genai >= 3.0.0 defaults to v1).
function getGeminiTtsClient(): GoogleGenAI {
  const apiKey = ensureKeyFresh();
  if (!cachedTtsClient) {
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsClient;
}

export interface NehaChatRequest {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  memories: Array<{ note: string; category: string }>;
  enabledPlugins: string[];
  allowedApps: string[];
  targetLanguage?: string;
}

export interface NehaChatResult {
  reply: string;
  detectedLanguage: string;
  detectedLocale: string;
  translation: string | null;
  translationLanguage: string | null;
  translationLocale: string | null;
  suggestedCommand: {
    type: 'launch' | 'memory' | 'draft';
    label: string;
    payload: Record<string, string>;
  } | null;
}

export async function askNeha(input: NehaChatRequest): Promise<NehaChatResult> {
  const ai = getGeminiClient();

  const memoryBlock = input.memories.length > 0
    ? input.memories.slice(0, 15).map((m) => `- [${m.category}] ${m.note}`).join('\n')
    : 'No persistent memories saved yet.';

  const targetLang = (input.targetLanguage || 'bn').trim();
  const translationRule =
    targetLang === 'auto' || targetLang === 'bn' || !targetLang
      ? 'Translation Rule: Provide a concise natural English (en-IN) translation of your Bengali reply in the translation, translationLanguage ("English"), and translationLocale ("en-IN") fields.'
      : `Explicit Translation Rule: Provide a natural translation of your reply in "${targetLang}" in the translation, translationLanguage, and translationLocale fields.`;

  const activeChar = getActiveCharacter();
  const isGfPersona = ['gf', 'doctor', 'friend', 'teacher', 'professional'].includes(activeChar.id);

  const languageDirective = isGfPersona
    ? '1. Reply naturally in the user\'s language (Bengali bn-IN, Hindi hi-IN, or English en-IN) matching their message, and address the user warmly as Latin "Boss" (never write "বস" or "বৎস" in Bengali script).'
    : '1. Always respond primarily in crisp, natural Bengali (বাংলা, detectedLanguage: "Bengali", detectedLocale: "bn-IN") and address the user warmly as Latin "Boss" (NEVER write "বস" or "বৎস" in Bengali script) — even if the user writes in Banglish or English, UNLESS the user explicitly asks to reply only in English or Hindi.';

  const systemInstruction = [
    `Active Character Persona (${activeChar.name} — ${activeChar.role}):\n${activeChar.systemPrompt}`,
    'You are NEHA AI (নেহা এআই) in GPT MODE — a loyal, intelligent Multilingual AI Assistant with natural Female Voice across Android (Kotlin) and Windows 11 (Python).',
    languageDirective,
    '2. Keep replies natural, clear, friendly, and directly ready for female text-to-speech playback without markdown asterisks, bullet symbols, or code blocks.',
    `3. ${translationRule}`,
    `Active plugins: ${input.enabledPlugins.length > 0 ? input.enabledPlugins.join(', ') : 'none'}.`,
    `Allowlisted launcher apps: ${input.allowedApps.join(', ')}.`,
    'Persistent Operator Memory:\n' + memoryBlock,
    'If the user explicitly asks to launch an allowlisted app, save a note to memory, or draft/convert code, populate suggestedCommand; otherwise set hasSuggestedCommand to false.',
  ].join('\n\n');

  const conversationContents = [
    ...input.history.slice(-8).map((turn) => ({
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: turn.content }],
    })),
    {
      role: 'user',
      parts: [{ text: input.message }],
    },
  ];

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: conversationContents,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedLanguage: {
            type: Type.STRING,
            description: 'Human-readable detected input language name, e.g. English, Bengali, Hindi.',
          },
          detectedLocale: {
            type: Type.STRING,
            description: 'BCP-47 locale tag for the detected language, e.g. en-IN, bn-IN, hi-IN, es-ES.',
          },
          reply: {
            type: Type.STRING,
            description: 'The direct assistant reply in the user language, ready for voice playback.',
          },
          translation: {
            type: Type.STRING,
            description: 'Translated version of reply according to the translation rule.',
          },
          translationLanguage: {
            type: Type.STRING,
            description: 'Human-readable language name of translation, e.g. Bengali or English.',
          },
          translationLocale: {
            type: Type.STRING,
            description: 'BCP-47 locale tag for translation, e.g. bn-IN or en-IN.',
          },
          hasSuggestedCommand: {
            type: Type.BOOLEAN,
            description: 'True only if the user requested launching an app, saving a memory note, or drafting code.',
          },
          commandType: {
            type: Type.STRING,
            description: 'One of: launch, memory, draft, or none.',
          },
          commandLabel: {
            type: Type.STRING,
            description: 'Short button label like "Launch VS Code" or "Save Note".',
          },
          commandArgA: {
            type: Type.STRING,
            description: 'For launch: app id. For memory: note text. For draft: filename.',
          },
          commandArgB: {
            type: Type.STRING,
            description: 'For draft: starter code or prompt summary. Otherwise empty string.',
          },
        },
        required: [
          'detectedLanguage',
          'detectedLocale',
          'reply',
          'translation',
          'translationLanguage',
          'translationLocale',
          'hasSuggestedCommand',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('EMPTY_MODEL_RESPONSE');
  }

  try {
    const cleanedJson = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(cleanedJson) as {
      detectedLanguage?: string;
      detectedLocale?: string;
      reply?: string;
      translation?: string;
      translationLanguage?: string;
      translationLocale?: string;
      hasSuggestedCommand?: boolean;
      commandType?: string;
      commandLabel?: string;
      commandArgA?: string;
      commandArgB?: string;
    };

    let suggestedCommand: NehaChatResult['suggestedCommand'] = null;
    if (parsed.hasSuggestedCommand && parsed.commandType && parsed.commandArgA) {
      if (parsed.commandType === 'launch') {
        suggestedCommand = {
          type: 'launch',
          label: parsed.commandLabel || `Launch ${parsed.commandArgA}`,
          payload: { name: parsed.commandArgA },
        };
      } else if (parsed.commandType === 'memory') {
        suggestedCommand = {
          type: 'memory',
          label: parsed.commandLabel || 'Save to Memory',
          payload: { note: parsed.commandArgA },
        };
      } else if (parsed.commandType === 'draft') {
        suggestedCommand = {
          type: 'draft',
          label: parsed.commandLabel || `Draft ${parsed.commandArgA}`,
          payload: {
            filename: parsed.commandArgA,
            code: parsed.commandArgB || '',
          },
        };
      }
    }

    return {
      reply: parsed.reply ?? rawText,
      detectedLanguage: parsed.detectedLanguage || 'Bengali',
      detectedLocale: parsed.detectedLocale || 'bn-IN',
      translation: parsed.translation?.trim() ? parsed.translation.trim() : null,
      translationLanguage: parsed.translationLanguage?.trim() || null,
      translationLocale: parsed.translationLocale?.trim() || null,
      suggestedCommand,
    };
  } catch {
    return {
      reply: rawText,
      detectedLanguage: 'Bengali',
      detectedLocale: 'bn-IN',
      translation: null,
      translationLanguage: null,
      translationLocale: null,
      suggestedCommand: null,
    };
  }
}

export async function generateCodeDraftWithAI(params: {
  prompt: string;
  filename: string;
}): Promise<string> {
  const ai = getGeminiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Target file: ${params.filename}\nTask: ${params.prompt}`,
    config: {
      systemInstruction:
        'You are the Neha AI Coding Engine. Output only clean, production-quality source code for the requested filename without markdown code fences or surrounding prose.',
    },
  });

  const text = (response.text ?? '').trim();
  // Strip accidental markdown fences if present
  return text.replace(/^```[a-zA-Z0-9_-]*\n/, '').replace(/\n```$/, '');
}

export type FemaleVoicePresetId = 'neha-kore' | 'neha-zephyr' | 'neha-calm';

const FEMALE_VOICE_PRESETS: Record<
  FemaleVoicePresetId,
  { voiceName: 'Kore' | 'Zephyr'; style: string; label: string }
> = {
  'neha-kore': {
    voiceName: 'Kore',
    style: 'Warm, clear, expressive female AI assistant',
    label: 'Neha Warm (Kore)',
  },
  'neha-zephyr': {
    voiceName: 'Zephyr',
    style: 'Bright, friendly, articulate female AI assistant',
    label: 'Neha Bright (Zephyr)',
  },
  'neha-calm': {
    voiceName: 'Kore',
    style: 'Calm, gentle, composed female AI assistant',
    label: 'Neha Calm (Kore)',
  },
};

export async function synthesizeFemaleVoice(params: {
  text: string;
  preset?: string;
  locale?: string;
}): Promise<{
  audioBase64: string;
  mimeType: 'audio/wav';
  voiceName: string;
  preset: FemaleVoicePresetId;
}> {
  const ttsAi = getGeminiTtsClient();
  const cleanText = params.text.trim().slice(0, 1500);
  if (!cleanText) {
    throw new Error('EMPTY_TTS_TEXT');
  }

  const presetId: FemaleVoicePresetId =
    params.preset === 'neha-zephyr' || params.preset === 'neha-calm'
      ? params.preset
      : 'neha-kore';
  const spec = FEMALE_VOICE_PRESETS[presetId];

  const hasBengali = /[\u0980-\u09FF]/.test(cleanText);
  const effectiveLocale = hasBengali ? 'bn-IN' : (params.locale || 'bn-IN');
  const styleDesc = effectiveLocale.toLowerCase().startsWith('bn')
    ? `${spec.style}, fluent natural Bengali (Bangla bn-IN) female pronunciation`
    : `${spec.style}, natural ${effectiveLocale} pronunciation`;

  const response = await ttsAi.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: cleanText,
            speechMetadata: {
              style: styleDesc,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: spec.voiceName,
          },
        },
      },
    },
  });

  const audioBase64 = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!audioBase64) {
    throw new Error('EMPTY_AUDIO_RESPONSE');
  }

  return {
    audioBase64,
    mimeType: 'audio/wav',
    voiceName: spec.voiceName,
    preset: presetId,
  };
}

export async function askNehaAnswerEngine(params: {
  question: string;
  language?: string;
}): Promise<string> {
  const ai = getGeminiClient();
  const question = params.question.trim();
  const languagePref = (params.language || 'auto').trim() || 'auto';

  const activeChar = getActiveCharacter();
  const isGfPersona = ['gf', 'doctor', 'friend', 'teacher', 'professional'].includes(activeChar.id);

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: question,
    config: {
      maxOutputTokens: 1500,
      systemInstruction: [
        `Active Character Persona (${activeChar.name} — ${activeChar.role}):\n${activeChar.systemPrompt}`,
        'You are Neha AI (নেহা এআই), a helpful multilingual AI assistant.',
        isGfPersona
          ? 'Reply in the user\'s language (Bengali, Hindi, or English) in voice-ready plain text without markdown formatting, and address the user as Latin "Boss".'
          : 'Always respond in clear, natural Bengali (বাংলা) and address the user warmly as Latin "Boss" (NEVER write Bengali "বস" or "বৎস") in voice-ready plain text without markdown formatting, unless the user explicitly requests English or Hindi.',
        `Language preference: ${languagePref}. Understand Bengali, Banglish, English, and Hindi seamlessly.`,
        'Give clear, accurate, concise voice-ready answers.',
        'If uncertain, clearly explain the uncertainty.',
        'Never invent facts.',
      ].join('\n'),
    },
  });

  const answer = (response.text ?? '').trim();
  if (!answer) {
    throw new Error('EMPTY_MODEL_RESPONSE');
  }
  return answer;
}

export async function thinkWithAwarenessBrain(params: {
  message: string;
  language?: string;
  recentMemory: Array<{ user_message: string; ai_response: string }>;
}): Promise<string> {
  const ai = getGeminiClient();
  const languagePref = (params.language || 'Bengali').trim() || 'Bengali';
  const historyBlock =
    params.recentMemory.length > 0
      ? params.recentMemory
          .slice(0, 5)
          .reverse()
          .map((turn, idx) => `${idx + 1}. User: ${turn.user_message}\n   Neha AI: ${turn.ai_response}`)
          .join('\n')
      : 'No prior conversation turns saved yet.';

  const prompt = [
    `Language preference: ${languagePref}`,
    '',
    'Recent conversation memory (last 5 turns):',
    historyBlock,
    '',
    'Current user question:',
    params.message.trim(),
  ].join('\n');

  const activeChar = getActiveCharacter();
  const isGfPersona = ['gf', 'doctor', 'friend', 'teacher', 'professional'].includes(activeChar.id);

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      maxOutputTokens: 1500,
      systemInstruction: [
        `Active Character Persona (${activeChar.name} — ${activeChar.role}):\n${activeChar.systemPrompt}`,
        'You are Neha AI (নেহা এআই), a helpful multilingual AI assistant.',
        isGfPersona
          ? 'Reply naturally in the user\'s language (Bengali, Hindi, or English) for voice playback without markdown bullets or asterisks, and address the user warmly as Latin "Boss".'
          : 'Always respond in crisp, natural Bengali (বাংলা) and address the user warmly as Latin "Boss" (NEVER write Bengali "বস" or "বৎস") for voice playback (without markdown bullets or asterisks), unless the user explicitly requests English or Hindi.',
        'Understand Bengali, Banglish, English, and Hindi effortlessly.',
        'Reason carefully, admit uncertainty when unsure, and never claim to be a conscious human.',
        'Never invent facts. Answer clearly and helpfully.',
      ].join('\n'),
    },
  });

  const answer = (response.text ?? '').trim();
  if (!answer) {
    throw new Error('EMPTY_MODEL_RESPONSE');
  }
  return answer;
}


