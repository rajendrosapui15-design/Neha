import { useState } from 'react';
import { Copy, Check, FolderTree, Download } from 'lucide-react';
import type { ArchitectureFile, PluginItem } from '../types/NEHA';
import { ApiError, nehaApi } from '../lib/api';

interface PluginsModulesViewProps {
  token: string | null;
  plugins: PluginItem[];
  architectureFiles: ArchitectureFile[];
  onRefreshPlugins: () => Promise<void>;
  onUnauthorized: () => void;
}

export function PluginsModulesView({
  token,
  plugins,
  architectureFiles,
  onRefreshPlugins,
  onUnauthorized,
}: PluginsModulesViewProps) {
  const [subTab, setSubTab] = useState<'plugins' | 'architecture'>(
    token ? 'plugins' : 'architecture',
  );
  const [selectedGroup, setSelectedGroup] = useState<
    'all' | 'Android' | 'Windows-PC' | 'AI-BRAIN' | 'UPDATE-SYSTEM'
  >('all');
  const [selectedFile, setSelectedFile] = useState<ArchitectureFile | null>(
    architectureFiles[0] ?? null,
  );
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [busyPlugin, setBusyPlugin] = useState<string | null>(null);

  const visibleFiles = architectureFiles.filter((f) =>
    selectedGroup === 'all' ? true : f.group === selectedGroup,
  );

  const activeFile =
    selectedFile && visibleFiles.some((f) => f.path === selectedFile.path)
      ? selectedFile
      : visibleFiles[0] ?? null;

  async function handleToggle(plugin: PluginItem) {
    if (!token || busyPlugin) return;
    setBusyPlugin(plugin.id);
    try {
      await nehaApi.togglePlugin(token, plugin.id, !plugin.enabled);
      await onRefreshPlugins();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
      }
    } finally {
      setBusyPlugin(null);
    }
  }

  async function copyCode(file: ArchitectureFile) {
    try {
      await navigator.clipboard.writeText(file.code);
      setCopiedPath(file.path);
      setTimeout(() => setCopiedPath(null), 1800);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  }

  async function handleDownloadPythonBundle() {
    if (!token) return;
    try {
      const bundle = await nehaApi.getPythonBundle(token);
      const blob = new Blob([bundle.code], { type: 'text/x-python;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = bundle.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
      }
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Installed Modules & System Architecture
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            GET /plugins · Manage installed AI modes, voice, health, and cross-platform blueprints ({architectureFiles.length} files)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {token && (
            <button
              type="button"
              onClick={() => void handleDownloadPythonBundle()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Export All → Python (.py)
            </button>
          )}
          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => setSubTab('plugins')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'plugins'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Installed Modules{plugins.length > 0 ? ` (${plugins.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('architecture')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'architecture'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Module Blueprints ({architectureFiles.length})
            </button>
          </div>
        </div>
      </div>

      {subTab === 'plugins' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {!token ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Unlock your operator session to manage active plugins.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-medium">Plugin</th>
                    <th className="px-5 py-3 font-medium">Module Binding</th>
                    <th className="px-5 py-3 font-medium">Version</th>
                    <th className="px-5 py-3 font-medium">State</th>
                    <th className="px-5 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {plugins.map((plugin) => (
                    <tr key={plugin.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {plugin.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {plugin.description}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            const match = architectureFiles.find((f) => f.path === plugin.module);
                            if (match) {
                              setSelectedGroup(match.group);
                              setSelectedFile(match);
                              setSubTab('architecture');
                            }
                          }}
                          className="hover:text-sky-600 dark:hover:text-sky-400 hover:underline cursor-pointer"
                        >
                          {plugin.module}
                        </button>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {plugin.version}
                      </td>
                      <td className="px-5 py-3.5 text-xs whitespace-nowrap">
                        <span
                          className={
                            plugin.enabled
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {plugin.enabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={busyPlugin === plugin.id}
                          onClick={() => void handleToggle(plugin)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                            plugin.enabled
                              ? 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                              : 'bg-sky-600 text-white hover:bg-sky-700'
                          }`}
                        >
                          {plugin.enabled ? 'Disable' : 'Enable'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'architecture' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  NEHA AI GPT MODE Pipeline
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Click a node or runtime branch to inspect its live module source below.
                </p>
              </div>
              <span className="font-mono text-xs text-sky-700 dark:text-sky-400">
                Multilingual Brain · Female Voice Engine
              </span>
            </div>

            <div className="flex flex-col items-center">
              {(
                [
                  {
                    title: 'NEHA AI GPT MODE',
                    subtitle: 'Unified Multilingual Pipeline',
                    group: 'AI-BRAIN' as const,
                    filePath: 'AI-BRAIN/boot.py',
                  },
                  {
                    title: 'Multilingual Brain',
                    subtitle: 'Context + Operator Memory',
                    group: 'AI-BRAIN' as const,
                    filePath: 'AI-BRAIN/ai_brain.py',
                  },
                  {
                    title: 'Automatic Language Detect',
                    subtitle: 'BCP-47 Locale & Script Classifier',
                    group: 'AI-BRAIN' as const,
                    filePath: 'AI-BRAIN/ai_brain.py',
                  },
                  {
                    title: 'GPT AI Engine',
                    subtitle: 'Cloud Reasoning & Tool Dispatch',
                    group: 'AI-BRAIN' as const,
                    filePath: 'AI-BRAIN/cloud_ai.py',
                  },
                  {
                    title: 'Response + Translation',
                    subtitle: 'Primary Reply & Cross-Language Output',
                    group: 'AI-BRAIN' as const,
                    filePath: 'AI-BRAIN/ai_brain.py',
                  },
                  {
                    title: 'Female Voice Engine',
                    subtitle: 'Localized Female TTS Playback',
                    group: 'AI-BRAIN' as const,
                    filePath: 'AI-BRAIN/voice_engine.py',
                  },
                ] as const
              ).map((step, idx) => (
                <div key={step.title} className="flex flex-col items-center w-full max-w-sm">
                  {idx > 0 && (
                    <div
                      aria-hidden="true"
                      className="h-4 w-px bg-slate-300 dark:bg-slate-700"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGroup(step.group);
                      const match = architectureFiles.find((f) => f.path === step.filePath);
                      if (match) setSelectedFile(match);
                    }}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 px-4 py-2 text-center hover:border-sky-500/60 transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {step.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {step.subtitle}
                    </div>
                  </button>
                </div>
              ))}

              <div className="w-full max-w-md flex flex-col items-center">
                <div aria-hidden="true" className="h-4 w-px bg-slate-300 dark:bg-slate-700" />
                <div
                  aria-hidden="true"
                  className="w-1/2 h-px bg-slate-300 dark:bg-slate-700"
                />
                <div className="grid grid-cols-2 gap-4 w-full">
                  <div className="flex flex-col items-center">
                    <div aria-hidden="true" className="h-3 w-px bg-slate-300 dark:bg-slate-700" />
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedGroup('Android');
                        const match = architectureFiles.find(
                          (f) => f.path === 'Android/VoiceEngine.kt',
                        );
                        if (match) setSelectedFile(match);
                      }}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2.5 text-center hover:border-sky-500/60 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        ANDROID
                      </div>
                      <div className="font-mono text-[11px] text-sky-700 dark:text-sky-400">
                        Kotlin
                      </div>
                    </button>
                  </div>

                  <div className="flex flex-col items-center">
                    <div aria-hidden="true" className="h-3 w-px bg-slate-300 dark:bg-slate-700" />
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedGroup('Windows-PC');
                        const match = architectureFiles.find(
                          (f) => f.path === 'Windows-PC/neha_win11_client.py',
                        );
                        if (match) setSelectedFile(match);
                      }}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2.5 text-center hover:border-sky-500/60 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        WINDOWS 11
                      </div>
                      <div className="font-mono text-[11px] text-sky-700 dark:text-sky-400">
                        Python
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="border-b border-slate-200 dark:border-slate-800 p-3 flex items-center gap-1 overflow-x-auto">
              {(['all', 'Android', 'Windows-PC', 'AI-BRAIN', 'UPDATE-SYSTEM'] as const).map(
                (group) => (
                  <button
                    key={group}
                    type="button"
                    onClick={() => setSelectedGroup(group)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedGroup === group
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {group === 'all' ? 'All' : group}
                  </button>
                ),
              )}
            </div>

            <ul className="max-h-[460px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
              {visibleFiles.map((file) => {
                const isSelected = activeFile?.path === file.path;
                return (
                  <li key={file.path}>
                    <button
                      type="button"
                      onClick={() => setSelectedFile(file)}
                      className={`w-full px-4 py-2.5 text-left flex items-center gap-2.5 text-xs transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 font-medium'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <FolderTree className="h-3.5 w-3.5 shrink-0 opacity-70" />
                      <span className="font-mono truncate">{file.path}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {activeFile ? (
              <>
                <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      NEHA-AI/{activeFile.path}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {activeFile.summary}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyCode(activeFile)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedPath === activeFile.path ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Source
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-[460px] overflow-auto bg-slate-950 p-5 font-mono text-xs leading-relaxed text-slate-100">
                  <code>{activeFile.code}</code>
                </pre>
              </>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500">
                Select a module file to inspect its implementation.
              </div>
            )}
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
