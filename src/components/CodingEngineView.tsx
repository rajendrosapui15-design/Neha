import { useState, useEffect, type FormEvent } from 'react';
import { Save, Wand2, Trash2, FileCode2, Download, FileCode } from 'lucide-react';
import type { CodeDraft } from '../types/NEHA';
import { ApiError, nehaApi } from '../lib/api';

interface CodingEngineViewProps {
  token: string;
  drafts: CodeDraft[];
  initialDraft?: { filename: string; code: string } | null;
  onRefresh: () => Promise<void>;
  onUnauthorized: () => void;
}

export function CodingEngineView({
  token,
  drafts,
  initialDraft,
  onRefresh,
  onUnauthorized,
}: CodingEngineViewProps) {
  const [filename, setFilename] = useState('health_monitor.py');
  const [code, setCode] = useState(
    `import urllib.request\nimport json\n\ndef check_health(url: str = "http://localhost:3000/health") -> dict:\n    with urllib.request.urlopen(url, timeout=5) as resp:\n        return json.loads(resp.read().decode("utf-8"))\n`,
  );
  const [aiPrompt, setAiPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [transferringPython, setTransferringPython] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (initialDraft) {
      setFilename(initialDraft.filename);
      if (initialDraft.code) {
        setCode(initialDraft.code);
      }
    }
  }, [initialDraft]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!filename.trim() || saving) return;
    setSaving(true);
    setStatus(null);
    try {
      const res = await nehaApi.saveDraft(token, filename.trim(), code);
      setStatus({
        kind: 'ok',
        text: `Saved ${res.draft.filename} (${res.draft.bytes} bytes) inside confined drafts storage.`,
      });
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to save code draft.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerate() {
    if (!aiPrompt.trim() || !filename.trim() || generating) return;
    setGenerating(true);
    setStatus(null);
    try {
      const res = await nehaApi.generateDraft(token, filename.trim(), aiPrompt.trim());
      setCode(res.code);
      setStatus({
        kind: 'ok',
        text: `Generated code for ${res.filename}. Review and click Save Draft to persist.`,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : 'AI draft generation failed.',
      });
    } finally {
      setGenerating(false);
    }
  }

  async function handleDelete(name: string) {
    try {
      await nehaApi.deleteDraft(token, name);
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to delete draft.',
      });
    }
  }

  async function handleTransferAllToPython() {
    if (transferringPython) return;
    setTransferringPython(true);
    setStatus(null);
    try {
      const res = await nehaApi.transferAllToPython(token);
      setFilename(res.draft.filename);
      setCode(res.draft.code);
      setStatus({
        kind: 'ok',
        text: `Boss, পুরো নেহা এআই (${res.moduleCount}টি মডিউল + WebSocket ব্রিজ + বাংলা ভয়েস) "${res.draft.filename}" ফাইলে পাইথন হিসেবে সেভ ও ট্রান্সফার হয়েছে।`,
      });
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to export Python bundle.',
      });
    } finally {
      setTransferringPython(false);
    }
  }

  async function handleConvertCurrentToPython() {
    if (!code.trim() || generating) return;
    setGenerating(true);
    setStatus(null);
    const targetName = filename.replace(/\.[^.]+$/, '') + '.py';
    try {
      const res = await nehaApi.generateDraft(
        token,
        targetName,
        `Convert the following code cleanly to idiomatic Python 3.11 preserving all logic and endpoints:\n\n${code.slice(0, 3200)}`,
      );
      setFilename(targetName);
      setCode(res.code);
      setStatus({
        kind: 'ok',
        text: `Boss, কোডটি "${targetName}" পাইথন ফাইলে রূপান্তর হয়েছে। Save Draft ক্লিক করে সেভ করতে পারেন।`,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Python conversion failed.',
      });
    } finally {
      setGenerating(false);
    }
  }

  function handleDownloadCurrentFile() {
    const blob = new Blob([code], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.trim() || 'neha_ai_script.py';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Coding Engine & Python Transfer
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            POST /coding/draft · Convert code or transfer entire Neha AI suite to Python (.py)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={transferringPython}
            onClick={() => void handleTransferAllToPython()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <FileCode className="h-3.5 w-3.5" />
            {transferringPython ? 'Transferring...' : 'Transfer All Code → Python (.py)'}
          </button>
          <button
            type="button"
            disabled={generating || !code.trim()}
            onClick={() => void handleConvertCurrentToPython()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Wand2 className="h-3.5 w-3.5" />
            Convert Editor → .py
          </button>
          <button
            type="button"
            disabled={!code.trim()}
            onClick={handleDownloadCurrentFile}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Download .py
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Saved Drafts List */}
        <aside className="xl:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Saved Drafts
            </h3>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {drafts.length}
            </span>
          </div>

          {drafts.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No saved drafts yet. Write or generate code on the right and click Save Draft.
            </div>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {drafts.map((draft) => (
                <li
                  key={draft.filename}
                  className="px-4 py-3 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setFilename(draft.filename);
                      setCode(draft.code);
                    }}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 text-xs font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                      <FileCode2 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                      <span className="truncate">{draft.filename}</span>
                    </div>
                    <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {draft.bytes} B · {new Date(draft.updatedAt).toLocaleTimeString()}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(draft.filename)}
                    aria-label={`Delete ${draft.filename}`}
                    className="rounded-md p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {/* Code Editor & AI Generator */}
        <section className="xl:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="border-b border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Describe code to draft with Cloud AI (e.g., async FastAPI health monitor)..."
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={generating || !aiPrompt.trim() || !filename.trim()}
                onClick={() => void handleGenerate()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Wand2 className="h-3.5 w-3.5" />
                {generating ? 'Drafting...' : 'Generate Code'}
              </button>
            </div>
          </div>

          <form onSubmit={handleSave} className="p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-1">
                <label
                  htmlFor="draft-filename"
                  className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
                >
                  Filename:
                </label>
                <input
                  id="draft-filename"
                  type="text"
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                  className="w-full max-w-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={saving || !filename.trim()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save Draft'}
              </button>
            </div>

            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              rows={15}
              spellCheck={false}
              aria-label="Code draft editor"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 focus:border-sky-500 focus:outline-none"
            />

            {status && (
              <div
                role="status"
                className={`rounded-lg border px-3.5 py-2 text-xs ${
                  status.kind === 'ok'
                    ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                    : 'border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
                }`}
              >
                {status.text}
              </div>
            )}
          </form>
        </section>
      </div>
    </div>
  );
}
