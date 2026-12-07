import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  Share,
  Smartphone,
  Terminal,
  X,
} from 'lucide-react';
import type { ArchitectureFile } from '../types/NEHA';
import { useOnlineStatus, usePWAInstall } from '../lib/usePWAInstall';

export function PWAInstallButton({
  onOpenInstallCenter,
}: {
  onOpenInstallCenter?: () => void;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="h-3.5 w-3.5" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Share className="h-3.5 w-3.5" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
            <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Install Neha AI on iPhone / iPad
              </h3>
              <ol className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-300 list-decimal list-inside">
                <li>
                  Tap the <strong>Share</strong> button in the Safari toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> to launch Neha AI as a standalone mobile app.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-slate-900 dark:bg-sky-600 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-sky-700 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (onOpenInstallCenter) {
    return (
      <button
        type="button"
        onClick={onOpenInstallCenter}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="h-3.5 w-3.5" />
        Install Mobile &amp; Windows
      </button>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-medium text-white shadow-lg"
    >
      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
      Offline Mode — Cached workspace assets active.
    </div>
  );
}

interface InstallDevicesModalProps {
  architectureFiles: ArchitectureFile[];
  onOpenBlueprints?: () => void;
  onClose: () => void;
}

function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function InstallDevicesModal({
  architectureFiles,
  onOpenBlueprints,
  onClose,
}: InstallDevicesModalProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [copiedItem, setCopiedItem] = useState<string | null>(null);
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);

  const serverOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const winClientFile = architectureFiles.find(
    (f) => f.path === 'Windows-PC/neha_win11_client.py',
  );
  const androidMainFile = architectureFiles.find((f) => f.path === 'Android/MainActivity.kt');
  const androidFiles = architectureFiles.filter((f) => f.group === 'Android');

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedItem(key);
      setTimeout(() => setCopiedItem(null), 1800);
    } catch {
      // Clipboard blocked
    }
  }

  async function handleTriggerPWAInstall() {
    const accepted = await install();
    if (accepted) {
      setInstallFeedback('Neha AI has been installed as a standalone app.');
    }
  }

  function handleDownloadWindowsClient() {
    if (winClientFile) {
      downloadTextFile('neha_win11_client.py', winClientFile.code, 'text/x-python;charset=utf-8');
    }
  }

  function handleDownloadWindowsBatchInstaller() {
    const bat = [
      '@echo off',
      'title Neha AI Windows 11 Client Installer',
      'echo Installing Neha AI Windows dependencies...',
      'python -m pip install --upgrade pip',
      'pip install pyttsx3 requests SpeechRecognition pyaudio',
      `set NEHA_API_URL=${serverOrigin}`,
      'echo.',
      'echo Place neha_win11_client.py in this folder and set NEHA_ACCESS_TOKEN if enabled.',
      'echo Starting Neha AI Windows Client...',
      'python neha_win11_client.py',
      'pause',
    ].join('\r\n');
    downloadTextFile('install_neha_windows.bat', bat);
  }

  function handleDownloadAndroidBundle() {
    const combined = androidFiles
      .map((f) => `// ==========================================\n// ${f.path}\n// ${f.summary}\n// ==========================================\n\n${f.code}`)
      .join('\n\n');
    downloadTextFile(
      'NehaAI_Android_Kotlin_Bundle.kt',
      combined || androidMainFile?.code || '// Android client sources',
    );
  }

  const androidApkProjectUrl = `/api/packages/android-apk-project.zip?origin=${encodeURIComponent(serverOrigin)}`;
  const windowsAppProjectUrl = `/api/packages/windows-app-project.zip?origin=${encodeURIComponent(serverOrigin)}`;
  const bubblewrapCliSnippet = `npm i -g @bubblewrap/cli && bubblewrap init --manifest=${serverOrigin}/manifest.webmanifest && bubblewrap build`;
  const windowsCliSnippet = `pip install pyttsx3 requests SpeechRecognition && set NEHA_API_URL=${serverOrigin} && python neha_win11_client.py`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Install &amp; Build Packages — Android &amp; Windows
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Install directly as an app on Android/iOS/Windows, or download the complete APK &amp; Windows EXE build packages.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install dialog"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {installFeedback && (
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {installFeedback}
            </div>
          )}

          {/* Direct PWA Install Banner */}
          <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isInstalled
                  ? 'Standalone App Active'
                  : 'One-Click App Installation (Android & Windows)'}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {isInstalled
                  ? 'Neha AI is already running in standalone installed mode on this device.'
                  : isInstallable
                    ? 'Your browser supports instant standalone installation for this device.'
                    : isIOS
                      ? 'On iPhone/iPad Safari, tap Share -> Add to Home Screen to install Neha AI.'
                      : 'In Chrome or Edge on Windows/Android, click the Install icon in the address bar — or download the APK/Windows build packages below.'}
              </p>
            </div>
            {!isInstalled && isInstallable ? (
              <button
                type="button"
                onClick={() => void handleTriggerPWAInstall()}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 transition-colors shrink-0 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                Install Now
              </button>
            ) : (
              !isInstalled && (
                <a
                  href={serverOrigin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 transition-colors shrink-0"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open to Install
                </a>
              )
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Android APK & Mobile Card */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                    <Smartphone className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Android APK Package &amp; Mobile
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Gradle APK Project, GitHub APK Builder &amp; TWA Config
                    </p>
                  </div>
                </div>

                <ol className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-decimal list-inside">
                  <li>
                    <strong>APK Build Project (.zip):</strong> Includes <code className="font-mono">AndroidManifest.xml</code>,{' '}
                    <code className="font-mono">build.gradle.kts</code>, icons, all {androidFiles.length} Kotlin files,{' '}
                    <code className="font-mono">twa-manifest.json</code>, and a GitHub Actions APK workflow.
                  </li>
                  <li>
                    Build <code className="font-mono">app-debug.apk</code> in Android Studio, via GitHub Actions, or with Bubblewrap CLI:
                  </li>
                </ol>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Terminal className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <code className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate">
                      {bubblewrapCliSnippet}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText('apk-cli', bubblewrapCliSnippet)}
                    className="rounded px-2 py-1 text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                  >
                    {copiedItem === 'apk-cli' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <a
                  href={androidApkProjectUrl}
                  download="neha-ai-android-apk-project.zip"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-sky-700 transition-colors cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Android APK Project (.zip)
                </a>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void copyText('mobile-url', serverOrigin)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {copiedItem === 'mobile-url' ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Copied URL
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Mobile URL
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadAndroidBundle}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Kotlin (.kt)
                  </button>
                </div>
              </div>
            </div>

            {/* Windows App & EXE Card */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                    <Monitor className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Windows App &amp; .EXE Builder
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Desktop Launcher, Shortcut Script &amp; PyInstaller EXE Builder
                    </p>
                  </div>
                </div>

                <ol className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-decimal list-inside">
                  <li>
                    <strong>Windows Package (.zip):</strong> Includes <code className="font-mono">Launch_Neha_AI_Desktop.bat</code>,{' '}
                    <code className="font-mono">Create_Desktop_Shortcut.ps1</code>, <code className="font-mono">neha-icon.ico</code>, and all Windows Python modules.
                  </li>
                  <li>
                    Run <code className="font-mono">build_windows_exe.bat</code> on Windows (or via GitHub Actions) to output standalone <code className="font-mono">NehaAI.exe</code>.
                  </li>
                </ol>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Terminal className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <code className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate">
                      {windowsCliSnippet}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText('win-cli', windowsCliSnippet)}
                    className="rounded px-2 py-1 text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                  >
                    {copiedItem === 'win-cli' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <a
                  href={windowsAppProjectUrl}
                  download="neha-ai-windows-app-project.zip"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-sky-700 transition-colors cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Windows App &amp; .EXE Builder (.zip)
                </a>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadWindowsClient}
                    disabled={!winClientFile}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Python (.py)
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadWindowsBatchInstaller}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Setup (.bat)
                  </button>
                </div>
              </div>
            </div>
          </div>

          {onOpenBlueprints && (
            <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-4 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                Want to inspect all {architectureFiles.length} Android &amp; Windows source modules?
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBlueprints();
                }}
                className="font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Open Module Blueprints →
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
