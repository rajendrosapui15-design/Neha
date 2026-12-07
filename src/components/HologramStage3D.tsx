import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Hand,
  Mic,
  MicOff,
  RotateCw,
  ScanLine,
  Sparkles,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import type { NehaCustomTheme } from '../types/NEHA';
import {
  buildFemaleHologramRig,
  HOLOGRAM_THEME_PALETTES,
  type FemaleHologramRig,
  type HologramAnimationPreset,
  type HologramStateMode,
} from './hologram/femaleHologramModel';
import {
  ensureMicrophoneAccess,
  isSpeechRecognitionSupported,
  listenOnce,
  primeAudioPlayback,
  speakText,
  stopSpeaking,
  VoiceRecognitionError,
  waitAbortable,
} from '../lib/voiceEngine';
import { nehaApi } from '../lib/api';
import { parseNehaWakeUtterance, pickNehaWakeReply } from '../lib/wakeWord';

type CameraPresetKey = 'full' | 'portrait' | 'low';

interface CameraPreset {
  position: [number, number, number];
  target: [number, number, number];
}

const CAMERA_PRESETS: Record<CameraPresetKey, CameraPreset> = {
  full: { position: [0, 1.32, 2.75], target: [0, 0.98, 0] },
  portrait: { position: [0.18, 1.62, 1.18], target: [0, 1.54, 0] },
  low: { position: [-0.85, 0.68, 2.15], target: [0, 1.08, 0] },
};

const ANIMATION_PRESETS: Array<{
  id: HologramAnimationPreset;
  label: string;
  icon: typeof Wind;
}> = [
  { id: 'float', label: 'Float', icon: Wind },
  { id: 'wave', label: 'Wave', icon: Hand },
  { id: 'scan', label: 'Scan', icon: ScanLine },
  { id: 'dance', label: 'Dance', icon: Sparkles },
];

// Module-scope reusable scratch vectors (zero per-frame GC allocation)
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();

function matchAnimationCommand(text: string): HologramAnimationPreset | null {
  const norm = text.toLowerCase();
  if (/(\bdance\b|নাচ|নাচো|डांस)/.test(norm)) return 'dance';
  if (/(\bscan\b|স্ক্যান|পরীক্ষা|स्कैन)/.test(norm)) return 'scan';
  if (/(\bwave\b|greet|hello|হাত নাড়|নমস্কার|হ্যালো)/.test(norm)) return 'wave';
  if (/(\bfloat\b|idle|calm|ভাস|শান্ত)/.test(norm)) return 'float';
  return null;
}

interface HologramStage3DProps {
  activeTheme: NehaCustomTheme;
  token: string | null;
  alwaysOnMic?: boolean;
  remoteAnimRequest?: { preset: HologramAnimationPreset; nonce: number } | null;
}

export function HologramStage3D({
  activeTheme,
  token,
  alwaysOnMic = false,
  remoteAnimRequest = null,
}: HologramStage3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [holoMode, setHoloMode] = useState<HologramStateMode>('idle');
  const [animPreset, setAnimPreset] = useState<HologramAnimationPreset>('wave');
  const [cameraPreset, setCameraPreset] = useState<CameraPresetKey>('full');
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [controlsOpen, setControlsOpen] = useState(true);
  const [isSpeakingVoice, setIsSpeakingVoice] = useState(false);
  const [isVoiceListening, setIsVoiceListening] = useState(false);
  const [stageCaption, setStageCaption] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const modeRef = useRef<HologramStateMode>('idle');
  const animPresetRef = useRef<HologramAnimationPreset>('wave');
  const userSelectedAnimRef = useRef<boolean>(false);
  const autoOrbitRef = useRef<boolean>(true);
  const speechBoostRef = useRef<number>(0);
  const gazeRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const listenAbortRef = useRef<AbortController | null>(null);
  const voiceLoopRunIdRef = useRef<number>(0);
  const autoArmedStageRef = useRef<boolean>(false);
  const wakeReplyCountRef = useRef<number>(0);
  const camTransitionRef = useRef<{
    active: boolean;
    pos: [number, number, number];
    target: [number, number, number];
  }>({
    active: false,
    pos: CAMERA_PRESETS.full.position,
    target: CAMERA_PRESETS.full.target,
  });

  const sceneRefs = useRef<{
    scene: THREE.Scene;
    rig: FemaleHologramRig;
    keyLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    rimLight: THREE.DirectionalLight;
    emitterLight: THREE.PointLight;
  } | null>(null);

  useEffect(() => {
    modeRef.current = holoMode;
  }, [holoMode]);

  useEffect(() => {
    animPresetRef.current = animPreset;
  }, [animPreset]);

  useEffect(() => {
    autoOrbitRef.current = autoOrbit;
  }, [autoOrbit]);

  // Intro wave greets the user for ~2.8s on open, then smoothly settles to graceful float
  useEffect(() => {
    const introTimer = window.setTimeout(() => {
      if (!userSelectedAnimRef.current) {
        setAnimPreset('float');
      }
    }, 2800);
    return () => window.clearTimeout(introTimer);
  }, []);

  useEffect(() => {
    if (!remoteAnimRequest) return;
    userSelectedAnimRef.current = true;
    setAnimPreset(remoteAnimRequest.preset);
    setStageCaption(`Remote choreography: ${remoteAnimRequest.preset.toUpperCase()}`);
  }, [remoteAnimRequest]);

  // Keyboard H shortcut toggles dock visibility cleanly
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key.toLowerCase() === 'h' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        setControlsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Apply live workspace theme palette to 3D scene without rebuilding WebGL context
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    const palette = HOLOGRAM_THEME_PALETTES[activeTheme] ?? HOLOGRAM_THEME_PALETTES.Holographic;
    refs.scene.background = new THREE.Color(palette.sceneBg);
    if (refs.scene.fog instanceof THREE.FogExp2) {
      refs.scene.fog.color.setHex(palette.fogColor);
    }
    refs.keyLight.color.setHex(palette.keyLight);
    refs.hemiLight.color.setHex(palette.fillSky);
    refs.hemiLight.groundColor.setHex(palette.fillGround);
    refs.rimLight.color.setHex(palette.rimLight);
    refs.emitterLight.color.setHex(palette.holoPrimary);
    refs.rig.applyPalette(palette);
  }, [activeTheme]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    let renderer: THREE.WebGLRenderer;

    try {
      // Probe software renderer once and immediately release temporary WebGL context
      const probeCanvas = document.createElement('canvas');
      const probeGl =
        probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      const debugExt = probeGl?.getExtension('WEBGL_debug_renderer_info');
      const glRendererName = debugExt
        ? String(probeGl?.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '')
        : '';
      const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
        glRendererName,
      );
      probeGl?.getExtension('WEBGL_lose_context')?.loseContext();

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(container.clientWidth || 800, container.clientHeight || 620);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const palette = HOLOGRAM_THEME_PALETTES[activeTheme] ?? HOLOGRAM_THEME_PALETTES.Holographic;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(palette.sceneBg);
      scene.fog = new THREE.FogExp2(palette.fogColor, 0.085);

      const width = container.clientWidth || 800;
      const height = container.clientHeight || 620;
      const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
      camera.position.set(...CAMERA_PRESETS.full.position);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      pmrem.dispose();

      // Three-point studio lighting + pedestal emitter up-light
      const keyLight = new THREE.DirectionalLight(palette.keyLight, 1.35);
      keyLight.position.set(2.8, 3.8, 2.5);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(512, 512);
      scene.add(keyLight);

      const hemiLight = new THREE.HemisphereLight(palette.fillSky, palette.fillGround, 0.72);
      scene.add(hemiLight);

      const rimLight = new THREE.DirectionalLight(palette.rimLight, 1.55);
      rimLight.position.set(-2.5, 2.6, -2.6);
      scene.add(rimLight);

      const emitterLight = new THREE.PointLight(palette.holoPrimary, 2.2, 4.5, 2.0);
      emitterLight.position.set(0, 0.3, 0.25);
      scene.add(emitterLight);

      // Build Female Hologram Character Rig
      const rig = buildFemaleHologramRig(activeTheme);
      scene.add(rig.root);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      sceneRefs.current = {
        scene,
        rig,
        keyLight,
        hemiLight,
        rimLight,
        emitterLight,
      };

      // OrbitControls
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(...CAMERA_PRESETS.full.target);
      controls.enableDamping = true;
      controls.dampingFactor = 0.06;
      controls.enablePan = false;
      controls.minDistance = 0.95;
      controls.maxDistance = 4.6;
      controls.minPolarAngle = Math.PI * 0.18;
      controls.maxPolarAngle = Math.PI * 0.56;
      controls.autoRotate = autoOrbitRef.current;
      controls.autoRotateSpeed = 0.85;

      const cancelCamTransition = () => {
        camTransitionRef.current.active = false;
      };
      controls.addEventListener('start', cancelCamTransition);

      const onContextLost = (e: Event) => {
        e.preventDefault();
        setWebglError('WebGL context paused by browser. Attempting automatic recovery.');
      };
      const onContextRestored = () => {
        setWebglError(null);
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

      // Fence-sync helper for software WebGL fallback using clean timer pacing
      const rawGl = renderer.getContext();
      const isWebGl2 =
        typeof WebGL2RenderingContext !== 'undefined' &&
        rawGl instanceof WebGL2RenderingContext;
      const afterDraw = (cb: () => void) => {
        if (isWebGl2) {
          const gl2 = rawGl as WebGL2RenderingContext;
          const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
          if (sync) {
            gl2.flush();
            const poll = () => {
              if (disposed) {
                gl2.deleteSync(sync);
                return;
              }
              const status = gl2.clientWaitSync(sync, 0, 0);
              if (status === gl2.WAIT_FAILED || status === gl2.TIMEOUT_EXPIRED) {
                timerId = window.setTimeout(poll, 5);
                return;
              }
              gl2.deleteSync(sync);
              timerId = window.setTimeout(cb, 80);
            };
            timerId = window.setTimeout(poll, 5);
            return;
          }
        }
        timerId = window.setTimeout(cb, 80);
      };

      const clock = new THREE.Clock();

      const tick = () => {
        if (disposed) return;

        const delta = Math.min(clock.getDelta(), 0.05);
        const elapsed = clock.getElapsedTime();

        // Smooth camera preset transition
        if (camTransitionRef.current.active) {
          _camGoalPos.set(...camTransitionRef.current.pos);
          _camGoalTarget.set(...camTransitionRef.current.target);
          camera.position.lerp(_camGoalPos, 1 - Math.exp(-6.5 * delta));
          controls.target.lerp(_camGoalTarget, 1 - Math.exp(-6.5 * delta));
          if (
            camera.position.distanceTo(_camGoalPos) < 0.015 &&
            controls.target.distanceTo(_camGoalTarget) < 0.015
          ) {
            camTransitionRef.current.active = false;
          }
        }

        controls.autoRotate = autoOrbitRef.current && !camTransitionRef.current.active;
        controls.update();

        // Animate hologram character + emitter light pulse + pointer gaze
        const activeMode = modeRef.current;
        const boost =
          activeMode === 'speaking'
            ? Math.max(speechBoostRef.current, 0.55 + Math.sin(elapsed * 9.0) * 0.25)
            : 0;
        emitterLight.intensity = 2.0 + boost * 1.4 + Math.sin(elapsed * 2.5) * 0.25;
        rig.updateAnimation(
          elapsed,
          delta,
          activeMode,
          boost,
          animPresetRef.current,
          gazeRef.current.x,
          gazeRef.current.y,
        );

        renderer.render(scene, camera);

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          rafId = window.requestAnimationFrame(tick);
        }
      };

      tick();

      const resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry || disposed) return;
        const nextW = Math.max(320, Math.floor(entry.contentRect.width));
        const nextH = Math.max(320, Math.floor(entry.contentRect.height));
        camera.aspect = nextW / nextH;
        camera.updateProjectionMatrix();
        renderer.setSize(nextW, nextH);
      });
      resizeObserver.observe(container);

      return () => {
        disposed = true;
        listenAbortRef.current?.abort();
        window.cancelAnimationFrame(rafId);
        window.clearTimeout(timerId);
        resizeObserver.disconnect();
        controls.removeEventListener('start', cancelCamTransition);
        controls.dispose();
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
        rig.dispose();
        envRT.dispose();
        renderer.dispose();
        sceneRefs.current = null;
      };
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : 'Unable to initialize 3D WebGL Hologram stage.',
      );
      return undefined;
    }
    // Mount WebGL canvas once per lifecycle; theme updates flow through separate effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectCameraPreset = (presetKey: CameraPresetKey) => {
    setCameraPreset(presetKey);
    const preset = CAMERA_PRESETS[presetKey];
    camTransitionRef.current = {
      active: true,
      pos: preset.position,
      target: preset.target,
    };
  };

  const handleSelectAnimPreset = (preset: HologramAnimationPreset) => {
    userSelectedAnimRef.current = true;
    setAnimPreset(preset);
  };

  const speakHologramLine = async (
    text: string,
    lang: string,
    duringAnim?: HologramAnimationPreset,
  ) => {
    primeAudioPlayback();
    if (duringAnim) {
      userSelectedAnimRef.current = true;
      setAnimPreset(duringAnim);
    }
    setIsSpeakingVoice(true);
    setHoloMode('speaking');
    setStageCaption(text);
    speechBoostRef.current = 0.92;

    try {
      await speakText(text, lang, {
        token: token ?? undefined,
        preset: 'neha-kore',
      });
    } finally {
      setIsSpeakingVoice(false);
      speechBoostRef.current = 0;
      setHoloMode('idle');
      setStageCaption(null);
    }
  };

  const handleToggleSpeakGreeting = async () => {
    if (isSpeakingVoice) {
      stopSpeaking();
      setIsSpeakingVoice(false);
      speechBoostRef.current = 0;
      setHoloMode('idle');
      setStageCaption(null);
      return;
    }

    const greeting =
      'নমস্কার Boss! আমি নেহা এআই। আমার থ্রিডি অ্যানিমেশন হলোগ্রাম এখন আপনার নির্দেশের জন্য প্রস্তুত।';
    await speakHologramLine(greeting, 'bn-IN', 'wave');
  };

  const processSpokenHologramUtterance = async (spoken: string) => {
    const wakeParsed = parseNehaWakeUtterance(spoken);
    if (wakeParsed?.isWakeOnly) {
      const useBn = wakeParsed.isBengaliCall || /[\u0980-\u09FF]/.test(spoken);
      const reply = pickNehaWakeReply(useBn, wakeReplyCountRef.current++);
      await speakHologramLine(reply, useBn ? 'bn-IN' : 'en-IN', 'wave');
      return;
    }

    const effectiveText = wakeParsed?.remainder || spoken;
    const requestedAnim = matchAnimationCommand(effectiveText);
    if (requestedAnim) {
      const confirmByAnim: Record<HologramAnimationPreset, string> = {
        wave: 'হ্যালো Boss! আমি হাত নেড়ে শুভেচ্ছা জানাচ্ছি।',
        scan: 'Boss, থ্রিডি হলোগ্রাফিক স্ক্যান মোড চালু করা হয়েছে।',
        dance: 'Boss, থ্রিডি অরবিট ড্যান্স অ্যানিমেশন চলছে!',
        float: 'Boss, শান্ত হলোগ্রাফিক ফ্লোট মোডে ফিরে এসেছি।',
      };
      await speakHologramLine(confirmByAnim[requestedAnim], 'bn-IN', requestedAnim);
      return;
    }

    if (token) {
      userSelectedAnimRef.current = true;
      setAnimPreset('scan');
      setStageCaption(`"${effectiveText}" — নেহা ভাবছে...`);
      const res = await nehaApi.chat(token, effectiveText, [], 'auto');
      await speakHologramLine(
        res.reply,
        res.detectedLocale || (wakeParsed?.isBengaliCall ? 'bn-IN' : 'en-IN'),
        'wave',
      );
      return;
    }

    await speakHologramLine(
      `আপনি বলেছেন: ${effectiveText}। আরও স্মার্ট উত্তরের জন্য কনসোল আনলক করুন।`,
      'bn-IN',
      'wave',
    );
  };

  const stopStageVoiceLoop = () => {
    voiceLoopRunIdRef.current += 1;
    listenAbortRef.current?.abort();
    listenAbortRef.current = null;
    setIsVoiceListening(false);
    setHoloMode('idle');
    setStageCaption(null);
  };

  const startStageVoiceLoop = async () => {
    if (!isSpeechRecognitionSupported()) {
      setStageCaption('Speech recognition is not supported in this browser.');
      return;
    }

    primeAudioPlayback();
    stopSpeaking();

    voiceLoopRunIdRef.current += 1;
    const runId = voiceLoopRunIdRef.current;
    listenAbortRef.current?.abort();
    const abortCtrl = new AbortController();
    listenAbortRef.current = abortCtrl;
    setIsVoiceListening(true);

    let emptyCount = 0;

    while (!abortCtrl.signal.aborted && voiceLoopRunIdRef.current === runId) {
      setHoloMode('listening');
      setStageCaption('শুনছি Boss... "নিহা" বলে ডাকুন অথবা কমান্ড বলুন');
      let spoken: string | null = null;
      try {
        spoken = await listenOnce('bn-IN', abortCtrl.signal, {
          onInterim: (interim) => {
            if (!abortCtrl.signal.aborted && voiceLoopRunIdRef.current === runId) {
              setStageCaption(`শুনছি Boss: "${interim}"`);
            }
          },
        });
      } catch (err) {
        if (abortCtrl.signal.aborted || voiceLoopRunIdRef.current !== runId) break;
        setIsVoiceListening(false);
        setHoloMode('idle');
        setStageCaption(
          err instanceof VoiceRecognitionError
            ? err.message
            : 'Microphone listener could not start.',
        );
        return;
      }

      if (abortCtrl.signal.aborted || voiceLoopRunIdRef.current !== runId) break;

      if (!spoken) {
        emptyCount += 1;
        const ok = await waitAbortable(Math.min(1200, 260 + emptyCount * 160), abortCtrl.signal);
        if (!ok) break;
        continue;
      }

      emptyCount = 0;

      if (spoken.includes('বন্ধ') || /\b(exit|quit|stop)\b/i.test(spoken)) {
        await speakHologramLine('Boss, মাইক্রোফোন বিরতি দিচ্ছি।', 'bn-IN', 'wave');
        stopStageVoiceLoop();
        return;
      }

      try {
        await processSpokenHologramUtterance(spoken);
      } catch {
        setStageCaption('Unable to process voice command right now.');
      }

      if (abortCtrl.signal.aborted || voiceLoopRunIdRef.current !== runId) break;
      await waitAbortable(220, abortCtrl.signal);
    }

    if (voiceLoopRunIdRef.current === runId) {
      setIsVoiceListening(false);
      setHoloMode('idle');
    }
  };

  // Auto-arm Always-On "নিহা" wake listener on mount if Always-On Mic is enabled
  useEffect(() => {
    if (alwaysOnMic && token && !autoArmedStageRef.current && isSpeechRecognitionSupported()) {
      autoArmedStageRef.current = true;
      void startStageVoiceLoop();
    }
    return () => {
      voiceLoopRunIdRef.current += 1;
      listenAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alwaysOnMic, token]);

  const handleVoiceCommand = async () => {
    if (isVoiceListening) {
      stopStageVoiceLoop();
      return;
    }
    primeAudioPlayback();
    try {
      await ensureMicrophoneAccess();
    } catch (err) {
      setStageCaption(err instanceof Error ? err.message : 'Microphone permission required.');
      return;
    }
    await startStageVoiceLoop();
  };

  return (
    <div className="relative w-full h-[760px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden select-none">
      {/* Three.js Canvas Mount with subtle pointer gaze tracking */}
      <div
        ref={mountRef}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return;
          const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
          gazeRef.current = { x: nx, y: ny };
        }}
        onPointerLeave={() => {
          gazeRef.current = { x: 0, y: 0 };
        }}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        aria-label="Neha AI 3D Animation Hologram Canvas"
      />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 p-6 text-center">
          <div className="max-w-md rounded-xl border border-sky-500/30 bg-slate-900 p-6 text-slate-200 space-y-2">
            <h3 className="text-sm font-semibold text-sky-300">3D WebGL Renderer Unavailable</h3>
            <p className="text-xs text-slate-400">{webglError}</p>
          </div>
        </div>
      )}

      {/* Subtle Corner Identity Badge (zero backdrop-blur, zero pulsing dots) */}
      <div className="pointer-events-none absolute top-4 left-4 rounded-lg border border-sky-500/30 bg-slate-950/85 px-3 py-2">
        <div className="text-xs font-semibold tracking-wide text-sky-300 uppercase">
          Neha AI · 3D Animation Hologram
        </div>
        <div className="text-[11px] text-slate-400">
          Drag to orbit · Move pointer for gaze · Press H to toggle controls
        </div>
      </div>

      {/* Collapsible Bottom Center Control Dock (solid dark surface, zero backdrop-filter) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-2 max-w-[96%]">
        {stageCaption && (
          <div className="rounded-lg border border-sky-500/40 bg-slate-950/95 px-3.5 py-1.5 text-xs text-sky-200 text-center max-w-xl">
            {stageCaption}
          </div>
        )}

        <button
          type="button"
          onClick={() => setControlsOpen((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/95 px-3 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {controlsOpen ? (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Hide Controls</span>
            </>
          ) : (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Show Controls</span>
            </>
          )}
        </button>

        {controlsOpen && (
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/95 px-3 py-2.5 shadow-xl">
            {/* 3D Animation Choreography Presets */}
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1">
              {ANIMATION_PRESETS.map((preset) => {
                const Icon = preset.icon;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectAnimPreset(preset.id)}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      animPreset === preset.id
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Hologram State */}
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1">
              {(['idle', 'listening', 'speaking'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setHoloMode(mode)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    holoMode === mode
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            {/* Camera Angle Presets */}
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1">
              {(
                [
                  { id: 'full', label: 'Full' },
                  { id: 'portrait', label: 'Portrait' },
                  { id: 'low', label: 'Low' },
                ] as const
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => handleSelectCameraPreset(cam.id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    cameraPreset === cam.id
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  <span>{cam.label}</span>
                </button>
              ))}
            </div>

            {/* Auto Orbit */}
            <button
              type="button"
              onClick={() => setAutoOrbit((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                autoOrbit
                  ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                  : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>Orbit</span>
            </button>

            {/* Voice Command Mic */}
            <button
              type="button"
              onClick={() => {
                void handleVoiceCommand();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isVoiceListening
                  ? 'bg-amber-600 text-white hover:bg-amber-700'
                  : 'border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
              }`}
            >
              {isVoiceListening ? (
                <>
                  <MicOff className="h-3.5 w-3.5" />
                  <span>Stop Mic</span>
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" />
                  <span>Voice Cmd</span>
                </>
              )}
            </button>

            {/* Speak Greeting */}
            <button
              type="button"
              onClick={() => {
                void handleToggleSpeakGreeting();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isSpeakingVoice
                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                  : 'bg-sky-600 text-white hover:bg-sky-700'
              }`}
            >
              {isSpeakingVoice ? (
                <>
                  <VolumeX className="h-3.5 w-3.5" />
                  <span>Stop Voice</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Speak</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
