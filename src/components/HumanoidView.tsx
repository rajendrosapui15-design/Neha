import { useState } from 'react';
import { Box, ExternalLink, Layers, RefreshCw, Sparkles } from 'lucide-react';
import type { NehaCustomTheme } from '../types/NEHA';
import { HologramStage3D } from './HologramStage3D';
import type { HologramAnimationPreset } from './hologram/femaleHologramModel';

interface HumanoidViewProps {
  activeTheme: NehaCustomTheme;
  token: string | null;
  alwaysOnMic?: boolean;
  remoteAnimRequest?: { preset: HologramAnimationPreset; nonce: number } | null;
}

export function HumanoidView({
  activeTheme,
  token,
  alwaysOnMic = true,
  remoteAnimRequest = null,
}: HumanoidViewProps) {
  const [viewMode, setViewMode] = useState<'3d' | 'hud'>('3d');
  const [reloadKey, setReloadKey] = useState(0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Neha AI · 3D Animation Hologram
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Interactive 3D Animation Hologram · Wave, Scan &amp; Dance Choreography · Neural Voice
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === '3d'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>3D Animation</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('hud')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'hud'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Classic 2D HUD</span>
            </button>
          </div>

          {viewMode === 'hud' && (
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reload
            </button>
          )}

          <a
            href="/neha-graphics/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Open Standalone HUD</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {viewMode === '3d' ? (
        <HologramStage3D
          activeTheme={activeTheme}
          token={token}
          alwaysOnMic={alwaysOnMic}
          remoteAnimRequest={remoteAnimRequest}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden">
          <iframe
            key={reloadKey}
            src="/neha-graphics/"
            title="Neha AI Humanoid Interface"
            allow="microphone; autoplay"
            className="w-full h-[760px] border-0 block"
          />
        </div>
      )}
    </div>
  );
}
