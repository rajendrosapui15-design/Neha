import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  ackBridgeCommand,
  enqueueBridgeCommand,
  getBridgeSnapshot,
  initDeviceBridgeWebSocket,
} from './server/deviceBridge.ts';
import { buildFullPythonBundle } from './server/pythonExporter.ts';
import {
  buildAndroidApkProjectZip,
  buildWindowsAppProjectZip,
  sanitizeOriginUrl,
} from './server/packageBuilder.ts';
import {
  changeOperatorPasscode,
  claimOperatorPasscode,
  createDirectSession,
  getAuthStatus,
  getSecurityConfig,
  loginOperator,
  requestServerResetCode,
  resetOperatorPasscode,
  updateSecurityConfig,
  verifyAccess,
} from './server/security.ts';
import {
  askNeha,
  askNehaAnswerEngine,
  generateCodeDraftWithAI,
  synthesizeFemaleVoice,
  thinkWithAwarenessBrain,
} from './server/aiBrain.ts';
import { processHealthQuery } from './server/healthSystem.ts';
import {
  ALLOWED_APPS,
  addHealthReminder,
  clearAwarenessMemory,
  createSystemBackup,
  deleteAllHealthMemoryNotes,
  deleteCodeDraft,
  deleteCustomCharacter,
  deleteHealthReminder,
  deleteMemoryNote,
  getCharacterState,
  getHardwareLedState,
  getHealthMemoryState,
  getHealthReminders,
  getLaunchLogs,
  getMemoryItems,
  getNehaConfig,
  getNehaCustomConfig,
  getNehaStructuredMemory,
  getRecentAwarenessMemory,
  getUpdateManifest,
  launchAllowlistedApp,
  listBackups,
  listCodeDrafts,
  listPlugins,
  resetNehaStructuredMemory,
  saveAwarenessMemoryTurn,
  saveCodeDraft,
  saveCustomCharacter,
  saveHealthMemoryNote,
  saveMemoryNote,
  saveNehaStructuredMemory,
  selectActiveCharacter,
  setHardwareLedState,
  setHealthMemoryConsent,
  setNehaMemoryConsent,
  togglePluginState,
  updateNehaConfig,
  updateNehaCustomConfig,
  verifyBundleSignature,
} from './server/store.ts';
import { ARCHITECTURE_FILES } from './server/blueprints.ts';
import {
  fetchTopNews,
  fetchWeatherForCity,
  fetchWikipediaSummary,
  getServerSystemInfo,
} from './server/tools.ts';

const PORT = Number(process.env.PORT) || 3000;
const START_TIME = Date.now();

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const result = verifyAccess(req.header('authorization'));
  if (!result.authorized) {
    res.status(401).json({ detail: 'Unauthorized: valid Bearer token required' });
    return;
  }
  next();
}

function mapGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw === 'GEMINI_API_KEY_MISSING') {
    return {
      status: 503,
      message: 'Gemini API key is not configured. Check Settings > Secrets.',
    };
  }
  console.error('[Neha AI / Gemini error]', raw);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Gemini API key rejected. Verify your key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Gemini quota limit reached. Try again shortly or verify billing in Settings > Secrets.',
    };
  }
  if (raw.includes('INVALID_ARGUMENT') || raw.includes('400')) {
    return {
      status: 400,
      message: 'AI request parameter rejected by Gemini API.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 502,
      message: 'Requested Gemini model is temporarily unavailable.',
    };
  }
  if (/timeout|ETIMEDOUT|ECONNRESET|ENOTFOUND|fetch failed/i.test(raw)) {
    return {
      status: 504,
      message: 'Network timeout contacting Gemini Cloud AI. Please retry.',
    };
  }
  return {
    status: 502,
    message: 'Cloud AI unavailable right now. Please try again.',
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // Public health & system awareness status endpoints
  app.get('/health', (_req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY;
    const aiReady = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
    res.json({
      assistant: 'Neha AI',
      status: 'online',
      ai_ready: aiReady,
      uptimeSeconds: Math.floor((Date.now() - START_TIME) / 1000),
      timestamp: new Date().toISOString(),
    });
  });

  function buildSystemAwareness() {
    const apiKey = process.env.GEMINI_API_KEY;
    const aiReady = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
    return {
      platform: process.platform,
      time: new Date().toISOString(),
      brain_status: aiReady ? ('Online' as const) : ('Offline' as const),
      memory_status: 'Active' as const,
    };
  }

  app.get('/status', (_req: Request, res: Response) => {
    res.json(buildSystemAwareness());
  });

  // Public auth status & bootstrap endpoints
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    res.json(getAuthStatus());
  });

  app.post('/api/auth/direct-session', (_req: Request, res: Response) => {
    try {
      const session = createDirectSession();
      res.json(session);
    } catch {
      res.status(403).json({ detail: 'Password or startup lock is enabled.' });
    }
  });

  app.get('/api/auth/security-config', requireAuth, (_req: Request, res: Response) => {
    res.json(getSecurityConfig());
  });

  app.patch('/api/auth/security-config', requireAuth, (req: Request, res: Response) => {
    const updated = updateSecurityConfig({
      requirePassword:
        typeof req.body?.requirePassword === 'boolean' ? req.body.requirePassword : undefined,
      requirePasscode:
        typeof req.body?.requirePasscode === 'boolean' ? req.body.requirePasscode : undefined,
      startupLock:
        typeof req.body?.startupLock === 'boolean' ? req.body.startupLock : undefined,
    });
    res.json(updated);
  });

  app.post('/api/auth/setup', (req: Request, res: Response) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    try {
      const session = claimOperatorPasscode(passcode);
      res.status(201).json(session);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'SETUP_FAILED';
      if (code === 'ALREADY_CONFIGURED' || code === 'ALREADY_CLAIMED') {
        res.status(409).json({ detail: 'Operator passcode already configured' });
        return;
      }
      if (code === 'INVALID_PASSCODE_LENGTH') {
        res.status(400).json({ detail: 'Passcode must be between 6 and 128 characters' });
        return;
      }
      res.status(500).json({ detail: 'Unable to claim operator passcode' });
    }
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const session = loginOperator(passcode);
    if (!session) {
      res.status(401).json({ detail: 'Invalid operator passcode' });
      return;
    }
    res.json(session);
  });

  app.post('/api/auth/change-passcode', requireAuth, (req: Request, res: Response) => {
    const currentPasscode =
      typeof req.body?.currentPasscode === 'string' ? req.body.currentPasscode : '';
    const newPasscode =
      typeof req.body?.newPasscode === 'string' ? req.body.newPasscode : '';
    try {
      const session = changeOperatorPasscode(currentPasscode, newPasscode);
      res.json(session);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'CHANGE_FAILED';
      if (code === 'ENV_MANAGED') {
        res.status(409).json({
          detail: 'Passcode is managed by NEHA_ACCESS_TOKEN in Settings > Secrets.',
        });
        return;
      }
      if (code === 'NOT_CLAIMED') {
        res.status(409).json({ detail: 'No claimed operator passcode found yet.' });
        return;
      }
      if (code === 'INVALID_CURRENT_PASSCODE') {
        res.status(401).json({ detail: 'Current passcode is incorrect.' });
        return;
      }
      if (code === 'INVALID_PASSCODE_LENGTH') {
        res.status(400).json({ detail: 'New passcode must be between 6 and 128 characters.' });
        return;
      }
      res.status(500).json({ detail: 'Unable to update operator passcode.' });
    }
  });

  app.post('/api/auth/request-reset-code', (_req: Request, res: Response) => {
    try {
      const result = requestServerResetCode();
      res.json({
        requested: true,
        cooldownSeconds: result.cooldownSeconds ?? 0,
        detail:
          'A one-time reset code has been printed to the server console logs (valid for 10 minutes).',
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : 'RESET_REQUEST_FAILED';
      if (code === 'ENV_MANAGED') {
        res.status(409).json({
          detail: 'Passcode is managed by NEHA_ACCESS_TOKEN in Settings > Secrets.',
        });
        return;
      }
      if (code === 'NOT_CLAIMED') {
        res.status(409).json({ detail: 'No claimed operator passcode found yet.' });
        return;
      }
      res.status(500).json({ detail: 'Unable to generate reset code.' });
    }
  });

  app.post('/api/auth/reset-passcode', (req: Request, res: Response) => {
    const recoveryKey =
      typeof req.body?.recoveryKey === 'string' ? req.body.recoveryKey : '';
    const resetCode =
      typeof req.body?.resetCode === 'string' ? req.body.resetCode : '';
    const newPasscode =
      typeof req.body?.newPasscode === 'string' ? req.body.newPasscode : '';
    try {
      const session = resetOperatorPasscode({ recoveryKey, resetCode, newPasscode });
      res.json(session);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'RESET_FAILED';
      if (code === 'ENV_MANAGED') {
        res.status(409).json({
          detail: 'Passcode is managed by NEHA_ACCESS_TOKEN in Settings > Secrets.',
        });
        return;
      }
      if (code === 'NOT_CLAIMED') {
        res.status(409).json({ detail: 'No claimed operator passcode found yet.' });
        return;
      }
      if (code === 'INVALID_PASSCODE_LENGTH') {
        res.status(400).json({ detail: 'New passcode must be between 6 and 128 characters.' });
        return;
      }
      if (code === 'INVALID_RECOVERY_CREDENTIAL') {
        res.status(401).json({ detail: 'Invalid or expired recovery key / reset code.' });
        return;
      }
      res.status(500).json({ detail: 'Unable to reset operator passcode.' });
    }
  });

  // Architecture blueprints (read-only metadata & client templates)
  app.get('/api/architecture', (_req: Request, res: Response) => {
    res.json({ files: ARCHITECTURE_FILES });
  });

  // Downloadable Android APK build project & Windows App/.EXE builder packages
  app.get('/api/packages/android-apk-project.zip', (req: Request, res: Response) => {
    const origin = sanitizeOriginUrl(
      typeof req.query?.origin === 'string' ? req.query.origin : undefined,
      req.header('host'),
    );
    const zipBuffer = buildAndroidApkProjectZip(origin);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="neha-ai-android-apk-project.zip"');
    res.send(zipBuffer);
  });

  app.get('/api/packages/windows-app-project.zip', (req: Request, res: Response) => {
    const origin = sanitizeOriginUrl(
      typeof req.query?.origin === 'string' ? req.query.origin : undefined,
      req.header('host'),
    );
    const zipBuffer = buildWindowsAppProjectZip(origin);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="neha-ai-windows-app-project.zip"');
    res.send(zipBuffer);
  });

  // Cloud AI Chat endpoint matching FastAPI POST /api/chat
  app.post('/api/chat', requireAuth, async (req: Request, res: Response) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (message.length < 1 || message.length > 4000) {
      res.status(400).json({ detail: 'Message must be between 1 and 4000 characters' });
      return;
    }

    const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
    const history = rawHistory
      .filter(
        (turn: unknown): turn is { role: 'user' | 'assistant'; content: string } =>
          Boolean(
            turn &&
              typeof turn === 'object' &&
              'role' in turn &&
              'content' in turn &&
              ((turn as { role: unknown }).role === 'user' || (turn as { role: unknown }).role === 'assistant') &&
              typeof (turn as { content: unknown }).content === 'string',
          ),
      )
      .slice(-10);

    const targetLanguage =
      typeof req.body?.targetLanguage === 'string'
        ? req.body.targetLanguage.trim().slice(0, 32)
        : 'auto';

    try {
      const memories: Array<{ note: string; category: string }> = getMemoryItems().map((m) => ({
        note: m.note,
        category: m.category,
      }));
      const structured = getNehaStructuredMemory();
      if (structured.enabled) {
        for (const cat of ['settings', 'commands', 'project'] as const) {
          for (const [k, v] of Object.entries(structured[cat])) {
            memories.push({ category: cat, note: `${k}: ${v}` });
          }
        }
      }
      const enabledPlugins = listPlugins()
        .filter((p) => p.enabled)
        .map((p) => p.name);
      const result = await askNeha({
        message,
        history,
        memories,
        enabledPlugins,
        allowedApps: ALLOWED_APPS.map((a) => `${a.id} (${a.label})`),
        targetLanguage,
      });
      res.json(result);
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ detail: mapped.message });
    }
  });

  // Neha AI Answer Engine endpoint (POST /ask)
  app.post('/ask', requireAuth, async (req: Request, res: Response) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const language = typeof req.body?.language === 'string' ? req.body.language.trim().slice(0, 32) : 'auto';
    if (!question || question.length > 4000) {
      res.status(400).json({ success: false, answer: '', error: 'Please enter a question.' });
      return;
    }
    try {
      const answer = await askNehaAnswerEngine({ question, language });
      res.json({ success: true, answer, error: '' });
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ success: false, answer: '', error: mapped.message });
    }
  });

  // Neha AI AwarenessBrain endpoints (last 5 turns context + live system awareness)
  app.get('/api/neha/awareness', requireAuth, (_req: Request, res: Response) => {
    res.json({
      awareness: buildSystemAwareness(),
      recentMemory: getRecentAwarenessMemory(5),
    });
  });

  app.post('/api/neha/awareness/chat', requireAuth, async (req: Request, res: Response) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const language = typeof req.body?.language === 'string' ? req.body.language.trim().slice(0, 32) : 'Auto';
    if (!message || message.length > 4000) {
      res.status(400).json({
        success: false,
        answer: '',
        awareness: buildSystemAwareness(),
        recentMemory: getRecentAwarenessMemory(5),
        error: 'Please enter a message.',
      });
      return;
    }
    try {
      const recentMemory = getRecentAwarenessMemory(5);
      const answer = await thinkWithAwarenessBrain({ message, language, recentMemory });
      const updatedMemory = saveAwarenessMemoryTurn(message, answer);
      res.json({
        success: true,
        answer,
        awareness: buildSystemAwareness(),
        recentMemory: updatedMemory,
      });
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({
        success: false,
        answer: 'AI connection error. Please check settings.',
        awareness: buildSystemAwareness(),
        recentMemory: getRecentAwarenessMemory(5),
        error: mapped.message,
      });
    }
  });

  app.delete('/api/neha/awareness/memory', requireAuth, (_req: Request, res: Response) => {
    clearAwarenessMemory();
    res.json({
      cleared: true,
      awareness: buildSystemAwareness(),
      recentMemory: [],
    });
  });

  // Neural Female Voice Engine TTS endpoint (gemini-3.8-flash-lite-tts)
  app.post('/api/voice/speak', requireAuth, async (req: Request, res: Response) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const preset = typeof req.body?.preset === 'string' ? req.body.preset.trim() : 'neha-kore';
    const locale = typeof req.body?.locale === 'string' ? req.body.locale.trim().slice(0, 24) : '';
    if (!text || text.length > 1500) {
      res.status(400).json({ detail: 'Text must be between 1 and 1500 characters' });
      return;
    }
    try {
      const audio = await synthesizeFemaleVoice({ text, preset, locale });
      res.json(audio);
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ detail: mapped.message });
    }
  });

  // PC / Device Launcher endpoints matching FastAPI POST /pc/launch
  app.get('/pc/apps', requireAuth, (_req: Request, res: Response) => {
    res.json({
      apps: ALLOWED_APPS,
      logs: getLaunchLogs(),
    });
  });

  app.post('/pc/launch', requireAuth, (req: Request, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    const confirmed = Boolean(req.body?.confirmed);
    const result = launchAllowlistedApp(name, confirmed);
    res.status(result.statusCode).json(result.body);
  });

  // Memory Vault endpoints matching FastAPI POST /memory & GET /memory
  app.get('/memory', requireAuth, (_req: Request, res: Response) => {
    res.json({ items: getMemoryItems() });
  });

  app.post('/memory', requireAuth, (req: Request, res: Response) => {
    const note = typeof req.body?.note === 'string' ? req.body.note : '';
    const rawCat = req.body?.category;
    const category =
      rawCat === 'preference' || rawCat === 'task' || rawCat === 'system' ? rawCat : 'general';
    try {
      const item = saveMemoryNote(note, category);
      res.json({ saved: true, item });
    } catch {
      res.status(400).json({ detail: 'Invalid memory note (1..2000 characters required)' });
    }
  });

  app.delete('/memory/:id', requireAuth, (req: Request, res: Response) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const deleted = deleteMemoryNote(id);
    if (!deleted) {
      res.status(404).json({ detail: 'Memory item not found' });
      return;
    }
    res.json({ deleted: true });
  });

  // Neha System Customizer (neha_config.json) & Consent-Gated MemoryManager (neha_memory.json)
  app.get('/api/neha/config', requireAuth, (_req: Request, res: Response) => {
    res.json(getNehaConfig());
  });

  app.patch('/api/neha/config', requireAuth, (req: Request, res: Response) => {
    try {
      const payload =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};
      const updated = updateNehaConfig(payload);
      res.json(updated);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'SETTING_NOT_ALLOWED') {
        res.status(400).json({ detail: 'Setting not allowed.' });
        return;
      }
      res.status(400).json({
        detail:
          msg === 'SETTING_NOT_ALLOWED'
            ? 'Setting not allowed.'
            : 'Invalid configuration value.',
      });
    }
  });

  // Neha Custom Settings (neha_custom.json / Android CustomSettings.kt)
  app.get('/api/neha/custom', requireAuth, (_req: Request, res: Response) => {
    res.json(getNehaCustomConfig());
  });

  app.patch('/api/neha/custom', requireAuth, (req: Request, res: Response) => {
    try {
      const body = req.body;
      let updates: Record<string, unknown> = {};
      if (body && typeof body === 'object' && !Array.isArray(body)) {
        if (typeof (body as { key?: unknown }).key === 'string' && 'value' in body) {
          updates[(body as { key: string }).key] = (body as { value: unknown }).value;
        } else {
          updates = body as Record<string, unknown>;
        }
      }
      res.json(updateNehaCustomConfig(updates));
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const detail =
        msg === 'APPROVAL_CANNOT_BE_DISABLED'
          ? 'Approval cannot be disabled.'
          : msg === 'INVALID_THEME'
            ? 'Invalid theme. Allowed: Holographic, Iron Man, Cyberpunk, Aurora, Dark, Light.'
            : msg === 'INVALID_SETTING'
              ? 'Invalid setting key.'
              : 'Invalid custom setting value.';
      res.status(400).json({ detail });
    }
  });

  app.get('/api/neha/memory', requireAuth, (_req: Request, res: Response) => {
    res.json(getNehaStructuredMemory());
  });

  app.post('/api/neha/memory/consent', requireAuth, (req: Request, res: Response) => {
    const consent = Boolean(req.body?.consent);
    res.json(setNehaMemoryConsent(consent));
  });

  app.post('/api/neha/memory', requireAuth, (req: Request, res: Response) => {
    const category = typeof req.body?.category === 'string' ? req.body.category : '';
    const key = typeof req.body?.key === 'string' ? req.body.key : '';
    const value = typeof req.body?.value === 'string' ? req.body.value : '';
    try {
      const result = saveNehaStructuredMemory(category, key, value);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      res.status(400).json({
        detail:
          msg === 'INVALID_MEMORY_CATEGORY'
            ? 'Invalid memory category (must be settings, commands, or project).'
            : 'Key and value are required.',
      });
    }
  });

  app.delete('/api/neha/memory', requireAuth, (_req: Request, res: Response) => {
    res.json(resetNehaStructuredMemory());
  });

  // NEHA AI HEALTH SYSTEM endpoints (HealthAI, HearingAI, HealthSafety, HealthMemory, Reminders)
  app.post('/api/neha/health/ask', requireAuth, async (req: Request, res: Response) => {
    const rawModule = req.body?.module;
    const module = rawModule === 'hearing' ? 'hearing' : 'general';
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const useCloudAi = Boolean(req.body?.useCloudAi);
    if (!question || question.length > 2000) {
      res.status(400).json({ detail: 'Question must be between 1 and 2000 characters' });
      return;
    }
    try {
      const result = await processHealthQuery({ module, question, useCloudAi });
      res.json(result);
    } catch {
      res.status(502).json({ detail: 'Unable to process health query' });
    }
  });

  app.get('/api/neha/health/memory', requireAuth, (_req: Request, res: Response) => {
    res.json(getHealthMemoryState());
  });

  app.post('/api/neha/health/memory/consent', requireAuth, (req: Request, res: Response) => {
    const consent = Boolean(req.body?.consent);
    res.json(setHealthMemoryConsent(consent));
  });

  app.post('/api/neha/health/memory', requireAuth, (req: Request, res: Response) => {
    const note = typeof req.body?.note === 'string' ? req.body.note : '';
    const consentOverride =
      typeof req.body?.consent === 'boolean' ? req.body.consent : undefined;
    try {
      res.json(saveHealthMemoryNote(note, consentOverride));
    } catch {
      res.status(400).json({ detail: 'Health note must be between 1 and 1000 characters' });
    }
  });

  app.delete('/api/neha/health/memory', requireAuth, (req: Request, res: Response) => {
    const consentOverride =
      typeof req.body?.consent === 'boolean' ? req.body.consent : undefined;
    res.json(deleteAllHealthMemoryNotes(consentOverride));
  });

  app.get('/api/neha/health/reminders', requireAuth, (_req: Request, res: Response) => {
    res.json({ reminders: getHealthReminders() });
  });

  app.post('/api/neha/health/reminders', requireAuth, (req: Request, res: Response) => {
    const title = typeof req.body?.title === 'string' ? req.body.title : '';
    const date = typeof req.body?.date === 'string' ? req.body.date : '';
    const time = typeof req.body?.time === 'string' ? req.body.time : '';
    try {
      const reminder = addHealthReminder({ title, date, time });
      res.status(201).json({ saved: true, reminder, reminders: getHealthReminders() });
    } catch {
      res.status(400).json({ detail: 'Reminder title, date, and time are required' });
    }
  });

  app.delete('/api/neha/health/reminders/:id', requireAuth, (req: Request, res: Response) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const deleted = deleteHealthReminder(id);
    if (!deleted) {
      res.status(404).json({ detail: 'Health reminder not found' });
      return;
    }
    res.json({ deleted: true, reminders: getHealthReminders() });
  });

  // Plugins endpoints matching FastAPI GET /plugins
  app.get('/plugins', requireAuth, (_req: Request, res: Response) => {
    res.json(listPlugins());
  });

  app.patch('/plugins/:id', requireAuth, (req: Request, res: Response) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const enabled = Boolean(req.body?.enabled);
    const updated = togglePluginState(id, enabled);
    if (!updated) {
      res.status(404).json({ detail: 'Plugin not found' });
      return;
    }
    res.json(updated);
  });

  // Coding Engine endpoints matching FastAPI POST /coding/draft
  app.get('/coding/drafts', requireAuth, (_req: Request, res: Response) => {
    res.json({ drafts: listCodeDrafts() });
  });

  app.post('/coding/draft', requireAuth, (req: Request, res: Response) => {
    const filename = typeof req.body?.filename === 'string' ? req.body.filename : '';
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    try {
      const saved = saveCodeDraft(filename, code);
      res.json({ saved: true, draft: saved });
    } catch {
      res.status(400).json({
        detail:
          'Invalid code draft. Use a safe filename (e.g. script.py, agent.ts) with an allowed extension (.py, .kt, .ts, .tsx, .js, .json, .md, .txt, .yaml, .sh, .ps1).',
      });
    }
  });

  app.post('/coding/generate', requireAuth, async (req: Request, res: Response) => {
    const filename = typeof req.body?.filename === 'string' ? req.body.filename.trim() : '';
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!filename || !prompt || prompt.length > 2000) {
      res.status(400).json({ detail: 'Filename and prompt (1..2000 chars) are required' });
      return;
    }
    try {
      const code = await generateCodeDraftWithAI({ filename, prompt });
      res.json({ filename, code });
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ detail: mapped.message });
    }
  });

  app.delete('/coding/drafts/:filename', requireAuth, (req: Request, res: Response) => {
    const filename = typeof req.params.filename === 'string' ? req.params.filename : '';
    try {
      const deleted = deleteCodeDraft(filename);
      if (!deleted) {
        res.status(404).json({ detail: 'Draft not found' });
        return;
      }
      res.json({ deleted: true });
    } catch {
      res.status(400).json({ detail: 'Invalid draft filename' });
    }
  });

  // Hardware Arduino LED Serial endpoints
  app.get('/api/hardware/led', requireAuth, (_req: Request, res: Response) => {
    res.json(getHardwareLedState());
  });

  app.post('/api/hardware/led', requireAuth, (req: Request, res: Response) => {
    const command = typeof req.body?.command === 'string' ? req.body.command : '';
    const transport = req.body?.transport === 'web-serial' ? 'web-serial' : 'relay';
    const portLabel = typeof req.body?.portLabel === 'string' ? req.body.portLabel : undefined;
    try {
      const updated = setHardwareLedState(command, transport, portLabel);
      res.json(updated);
    } catch {
      res.status(400).json({
        detail: 'Invalid LED command. Allowed commands: "turn on the led" or "turn off the led".',
      });
    }
  });

  // Live Weather & Wikipedia tool endpoints
  app.get('/api/tools/weather', requireAuth, async (req: Request, res: Response) => {
    const city = typeof req.query?.city === 'string' ? req.query.city : 'Kolkata';
    try {
      const weather = await fetchWeatherForCity(city);
      res.json(weather);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'WEATHER_FAILED';
      if (code === 'CITY_NOT_FOUND') {
        res.status(404).json({ detail: 'City Not Found' });
        return;
      }
      res.status(502).json({ detail: 'Weather information is unavailable right now.' });
    }
  });

  app.get('/api/tools/wikipedia', requireAuth, async (req: Request, res: Response) => {
    const q = typeof req.query?.q === 'string' ? req.query.q : '';
    try {
      const summary = await fetchWikipediaSummary(q);
      res.json(summary);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'WIKI_FAILED';
      if (code === 'EMPTY_TOPIC') {
        res.status(400).json({ detail: 'Search topic is required' });
        return;
      }
      if (code === 'WIKIPEDIA_DISAMBIGUATION') {
        res.status(409).json({ detail: 'There are multiple results. Please be more specific.' });
        return;
      }
      if (code === 'WIKIPEDIA_NOT_FOUND') {
        res.status(404).json({ detail: 'No Wikipedia article found for that topic.' });
        return;
      }
      res.status(502).json({ detail: 'Wikipedia service is unavailable right now.' });
    }
  });

  app.get('/api/tools/news', requireAuth, async (_req: Request, res: Response) => {
    try {
      const headlines = await fetchTopNews();
      res.json({ articles: headlines });
    } catch {
      res.status(502).json({ detail: "Sorry, I couldn't fetch the news at the moment." });
    }
  });

  app.get('/api/tools/system', requireAuth, (_req: Request, res: Response) => {
    res.json(getServerSystemInfo());
  });

  // Update System endpoints (version.json, signature.py, backup.py)
  app.get('/api/update/status', requireAuth, (_req: Request, res: Response) => {
    res.json({
      versions: getUpdateManifest(),
      backups: listBackups(),
    });
  });

  app.post('/api/update/verify', requireAuth, (req: Request, res: Response) => {
    const component = typeof req.body?.component === 'string' ? req.body.component : '';
    const version = typeof req.body?.version === 'string' ? req.body.version : '';
    const sha256 = typeof req.body?.sha256 === 'string' ? req.body.sha256 : '';
    if (!component || !version || !sha256) {
      res.status(400).json({ detail: 'component, version, and sha256 are required' });
      return;
    }
    res.json(verifyBundleSignature(component, version, sha256));
  });

  app.post('/api/update/backup', requireAuth, (_req: Request, res: Response) => {
    const backup = createSystemBackup();
    res.status(201).json({ created: true, backup });
  });

  // Cross-Device Mobile <-> PC Bridge endpoints
  app.get('/api/bridge/state', requireAuth, (_req: Request, res: Response) => {
    res.json(getBridgeSnapshot());
  });

  app.post('/api/bridge/command', requireAuth, (req: Request, res: Response) => {
    try {
      const command = enqueueBridgeCommand({
        fromRole: req.body?.fromRole,
        fromDeviceName: req.body?.fromDeviceName,
        targetRole: req.body?.targetRole,
        action: req.body?.action,
        payload: req.body?.payload,
        clientMutationId: req.body?.clientMutationId,
      });
      res.status(201).json({ command, snapshot: getBridgeSnapshot() });
    } catch (err) {
      const code = err instanceof Error ? err.message : 'INVALID_COMMAND';
      const status = code === 'APP_NOT_ALLOWLISTED' ? 403 : 400;
      res.status(status).json({ detail: code });
    }
  });

  app.post('/api/bridge/ack', requireAuth, (req: Request, res: Response) => {
    const commandId = typeof req.body?.commandId === 'string' ? req.body.commandId : '';
    const status = req.body?.status === 'rejected' ? 'rejected' : 'executed';
    const detail = typeof req.body?.detail === 'string' ? req.body.detail : undefined;
    const deviceName = typeof req.body?.deviceName === 'string' ? req.body.deviceName : undefined;
    const updated = ackBridgeCommand({ commandId, status, detail, deviceName });
    if (!updated) {
      res.status(404).json({ detail: 'Bridge command not found' });
      return;
    }
    res.json({ command: updated, snapshot: getBridgeSnapshot() });
  });

  // Full Python Code Transfer / Export endpoints
  app.get('/api/export/python-bundle', requireAuth, (_req: Request, res: Response) => {
    res.json(buildFullPythonBundle());
  });

  app.post('/api/export/python-transfer', requireAuth, (_req: Request, res: Response) => {
    const bundle = buildFullPythonBundle();
    const draft = saveCodeDraft(bundle.filename, bundle.code);
    res.status(201).json({
      transferred: true,
      draft,
      moduleCount: bundle.moduleCount,
    });
  });

  // CharacterManager endpoints ("কাস্টমাইজ ক্যারেক্টার")
  app.get('/api/characters', requireAuth, (_req: Request, res: Response) => {
    res.json(getCharacterState());
  });

  app.post('/api/characters/select', requireAuth, (req: Request, res: Response) => {
    const id = typeof req.body?.id === 'string' ? req.body.id : '';
    const state = selectActiveCharacter(id);
    if (!state) {
      res.status(404).json({ detail: 'Character not found' });
      return;
    }
    res.json(state);
  });

  app.post('/api/characters', requireAuth, (req: Request, res: Response) => {
    const id = typeof req.body?.id === 'string' ? req.body.id : undefined;
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    const role = typeof req.body?.role === 'string' ? req.body.role : undefined;
    const voicePreset = typeof req.body?.voicePreset === 'string' ? req.body.voicePreset : undefined;
    const greeting = typeof req.body?.greeting === 'string' ? req.body.greeting : undefined;
    const systemPrompt = typeof req.body?.systemPrompt === 'string' ? req.body.systemPrompt : '';
    try {
      const result = saveCustomCharacter({ id, name, role, voicePreset, greeting, systemPrompt });
      res.status(201).json(result);
    } catch {
      res.status(400).json({ detail: 'Character name and system prompt are required.' });
    }
  });

  app.delete('/api/characters/:id', requireAuth, (req: Request, res: Response) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const nextState = deleteCustomCharacter(id);
    if (!nextState) {
      res.status(404).json({ detail: 'Custom character not found (built-in presets cannot be deleted).' });
      return;
    }
    res.json(nextState);
  });

  // Serve standard /humans.txt colophon
  const humansFile = path.resolve(process.cwd(), 'public', 'humans.txt');
  app.get('/humans.txt', (_req: Request, res: Response) => {
    if (fs.existsSync(humansFile)) {
      res.type('text/plain; charset=utf-8').sendFile(humansFile);
      return;
    }
    res.status(404).send('Not found');
  });

  // Serve standalone NEHA-AI-GRAPHICS holographic HUD
  const graphicsDir = path.resolve(process.cwd(), 'NEHA-AI-GRAPHICS');
  if (fs.existsSync(graphicsDir)) {
    app.use('/neha-graphics', express.static(graphicsDir));
  }

  // Mount Vite dev middleware or serve static build
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build artifacts not found.');
      }
    });
  }

  const httpServer = http.createServer(app);
  initDeviceBridgeWebSocket(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Neha AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Neha AI server:', err);
  process.exit(1);
});
