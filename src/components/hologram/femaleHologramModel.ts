import * as THREE from 'three';
import type { NehaCustomTheme } from '../../types/NEHA';

export type HologramStateMode = 'idle' | 'listening' | 'speaking';
export type HologramAnimationPreset = 'float' | 'wave' | 'scan' | 'dance';

export interface HologramPalette {
  holoPrimary: number;
  holoAccent: number;
  eyeColor: number;
  pedestalMetal: number;
  sceneBg: number;
  fogColor: number;
  keyLight: number;
  fillSky: number;
  fillGround: number;
  rimLight: number;
}

export const HOLOGRAM_THEME_PALETTES: Record<NehaCustomTheme, HologramPalette> = {
  Holographic: {
    holoPrimary: 0x38bdf8,
    holoAccent: 0x2dd4bf,
    eyeColor: 0xe0f2fe,
    pedestalMetal: 0x162238,
    sceneBg: 0x050b16,
    fogColor: 0x050b16,
    keyLight: 0xfff3e0,
    fillSky: 0x67e8f9,
    fillGround: 0x0b162a,
    rimLight: 0x22d3ee,
  },
  'Iron Man': {
    holoPrimary: 0xf59e0b,
    holoAccent: 0xef4444,
    eyeColor: 0xfef3c7,
    pedestalMetal: 0x2a1414,
    sceneBg: 0x0e0708,
    fogColor: 0x0e0708,
    keyLight: 0xffedd5,
    fillSky: 0xfbbf24,
    fillGround: 0x240c0c,
    rimLight: 0xf97316,
  },
  Cyberpunk: {
    holoPrimary: 0xe879f9,
    holoAccent: 0x22d3ee,
    eyeColor: 0xfdf4ff,
    pedestalMetal: 0x1f1433,
    sceneBg: 0x090514,
    fogColor: 0x090514,
    keyLight: 0xf5d0fe,
    fillSky: 0x38bdf8,
    fillGround: 0x1e0b2e,
    rimLight: 0xf43f5e,
  },
  Aurora: {
    holoPrimary: 0x34d399,
    holoAccent: 0x818cf8,
    eyeColor: 0xecfdf5,
    pedestalMetal: 0x112628,
    sceneBg: 0x041013,
    fogColor: 0x041013,
    keyLight: 0xe0f2fe,
    fillSky: 0x6ee7b7,
    fillGround: 0x0a1c24,
    rimLight: 0xa78bfa,
  },
  Dark: {
    holoPrimary: 0x60a5fa,
    holoAccent: 0x94a3b8,
    eyeColor: 0xf8fafc,
    pedestalMetal: 0x181c24,
    sceneBg: 0x090b10,
    fogColor: 0x090b10,
    keyLight: 0xf1f5f9,
    fillSky: 0x93c5fd,
    fillGround: 0x111827,
    rimLight: 0x38bdf8,
  },
  Light: {
    holoPrimary: 0x0284c7,
    holoAccent: 0x0d9488,
    eyeColor: 0xe0f2fe,
    pedestalMetal: 0x334155,
    sceneBg: 0x0f1c2e,
    fogColor: 0x0f1c2e,
    keyLight: 0xfff8eb,
    fillSky: 0xbae6fd,
    fillGround: 0x1e293b,
    rimLight: 0x38bdf8,
  },
};

export interface HoloUniforms {
  uTime: { value: number };
  uSpeakEnergy: { value: number };
  uListenEnergy: { value: number };
  uScanY: { value: number };
  uScanIntensity: { value: number };
  uAnimEnergy: { value: number };
  uHoloColor: { value: THREE.Color };
  uAccentColor: { value: THREE.Color };
}

export interface FemaleHologramRig {
  root: THREE.Group;
  avatarGroup: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  hairLocksGroup: THREE.Group;
  leftEye: THREE.Mesh;
  rightEye: THREE.Mesh;
  mouthMesh: THREE.Mesh;
  chestCore: THREE.Mesh;
  scanRingGroup: THREE.Group;
  holoArcsGroup: THREE.Group;
  rings: THREE.Mesh[];
  particles: THREE.Points;
  particleBaseY: Float32Array;
  particleSpeeds: Float32Array;
  particleRadii: Float32Array;
  particleAngles: Float32Array;
  uniforms: HoloUniforms;
  materials: {
    pedestal: THREE.MeshStandardMaterial;
    eye: THREE.MeshStandardMaterial;
    core: THREE.MeshStandardMaterial;
    ring: THREE.MeshStandardMaterial;
    scanRing: THREE.MeshStandardMaterial;
    beam: THREE.ShaderMaterial;
    particle: THREE.PointsMaterial;
    holoMaterials: THREE.MeshPhysicalMaterial[];
  };
  applyPalette: (palette: HologramPalette) => void;
  updateAnimation: (
    elapsed: number,
    delta: number,
    mode: HologramStateMode,
    speechBoost: number,
    animPreset?: HologramAnimationPreset,
    gazeX?: number,
    gazeY?: number,
  ) => void;
  dispose: () => void;
}

function createProjectionDiscTexture(primaryHex: number, accentHex: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const primary = new THREE.Color(primaryHex).getStyle();
    const accent = new THREE.Color(accentHex).getStyle();

    ctx.clearRect(0, 0, size, size);

    const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, cx);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.42)');
    grad.addColorStop(0.45, 'rgba(45, 212, 191, 0.14)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = primary;
    ctx.lineWidth = 2;
    [90, 145, 200, 238].forEach((radius, idx) => {
      ctx.globalAlpha = 0.45 - idx * 0.08;
      ctx.beginPath();
      if (idx % 2 === 1) {
        ctx.setLineDash([12, 10]);
      } else {
        ctx.setLineDash([]);
      }
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
    });

    ctx.setLineDash([]);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.25;
    ctx.globalAlpha = 0.3;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 65, cy + Math.sin(a) * 65);
      ctx.lineTo(cx + Math.cos(a) * 238, cy + Math.sin(a) * 238);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function attachHologramShader(
  material: THREE.MeshPhysicalMaterial,
  uniforms: HoloUniforms,
  scanDensity = 78.0,
  fresnelPower = 2.2,
  opacityFloor = 0.24,
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSpeakEnergy = uniforms.uSpeakEnergy;
    shader.uniforms.uListenEnergy = uniforms.uListenEnergy;
    shader.uniforms.uScanY = uniforms.uScanY;
    shader.uniforms.uScanIntensity = uniforms.uScanIntensity;
    shader.uniforms.uAnimEnergy = uniforms.uAnimEnergy;
    shader.uniforms.uHoloColor = uniforms.uHoloColor;
    shader.uniforms.uAccentColor = uniforms.uAccentColor;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         uniform float uSpeakEnergy;
         uniform float uAnimEnergy;
         varying vec3 vHoloWorldPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float rippleAmp = 0.0014 * (uSpeakEnergy + uAnimEnergy * 0.65);
         transformed.x += sin(transformed.y * 26.0 - uTime * 7.5) * rippleAmp;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vHoloWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         uniform float uSpeakEnergy;
         uniform float uListenEnergy;
         uniform float uScanY;
         uniform float uScanIntensity;
         uniform float uAnimEnergy;
         uniform vec3 uHoloColor;
         uniform vec3 uAccentColor;
         varying vec3 vHoloWorldPos;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         vec3 holoViewDir = normalize(vViewPosition);
         float holoFresnel = pow(clamp(1.0 - abs(dot(normalize(normal), holoViewDir)), 0.0, 1.0), ${fresnelPower.toFixed(2)});
         float scanWave = 0.5 + 0.5 * sin(vHoloWorldPos.y * ${scanDensity.toFixed(1)} - uTime * (3.2 + uSpeakEnergy * 4.0 + uAnimEnergy * 2.2));
         float sweepBand = smoothstep(0.65, 1.0, sin(vHoloWorldPos.y * 4.5 - uTime * 1.4));
         float laserDist = abs(vHoloWorldPos.y - uScanY);
         float laserBeam = exp(-laserDist * laserDist * 190.0) * uScanIntensity;
         float shimmer = 0.74 + 0.26 * scanWave + sweepBand * (0.28 + uSpeakEnergy * 0.45);
         vec3 holoRim = mix(uHoloColor, uAccentColor, clamp(sweepBand * 0.55 + uListenEnergy * 0.35 + laserBeam * 0.85, 0.0, 1.0));
         totalEmissiveRadiance += holoRim * (holoFresnel * (1.28 + uSpeakEnergy * 0.9 + uAnimEnergy * 0.35) + sweepBand * 0.35 + laserBeam * 2.4) * shimmer;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
         float alphaFresnel = pow(clamp(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 1.65);
         float alphaScan = 0.85 + 0.15 * sin(vHoloWorldPos.y * ${scanDensity.toFixed(1)} - uTime * 3.2);
         gl_FragColor.a = clamp((${opacityFloor.toFixed(2)} + alphaFresnel * 0.72) * alphaScan * diffuseColor.a, 0.14, 0.96);`,
      );
  };
  material.customProgramCacheKey = () => `neha-holo-v2-${scanDensity}-${fresnelPower}-${opacityFloor}`;
}

function buildSculptedHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.118, 36, 28);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Elongate vertically into graceful oval cranium
    y *= 1.18;
    // Slightly narrower temples and soft jaw taper
    if (y < 0) {
      const jawT = Math.min(1, Math.abs(y) / 0.14);
      const taper = 1.0 - jawT * 0.34;
      x *= taper;
      if (z > 0) {
        // Gentle chin forward contour
        z *= 0.92 - jawT * 0.12;
      } else {
        z *= 0.86 - jawT * 0.28;
      }
    } else {
      x *= 0.94;
      z *= 0.98;
    }

    // Subtle cheekbone contour on upper front face
    if (z > 0.02 && y > -0.05 && y < 0.04) {
      const cheekFactor = Math.exp(-Math.pow((y + 0.01) / 0.04, 2)) * (z / 0.12);
      x *= 1.0 + cheekFactor * 0.05;
    }

    // Subtle nose bridge ridge
    if (z > 0.075 && Math.abs(x) < 0.022 && y > -0.035 && y < 0.032) {
      const ridge = (1.0 - Math.abs(x) / 0.022) * Math.sin(((y + 0.035) / 0.067) * Math.PI);
      z += ridge * 0.016;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildFemaleHologramRig(initialTheme: NehaCustomTheme): FemaleHologramRig {
  const palette = HOLOGRAM_THEME_PALETTES[initialTheme] ?? HOLOGRAM_THEME_PALETTES.Holographic;

  const uniforms: HoloUniforms = {
    uTime: { value: 0 },
    uSpeakEnergy: { value: 0 },
    uListenEnergy: { value: 0 },
    uScanY: { value: 0.9 },
    uScanIntensity: { value: 0.25 },
    uAnimEnergy: { value: 0 },
    uHoloColor: { value: new THREE.Color(palette.holoPrimary) },
    uAccentColor: { value: new THREE.Color(palette.holoAccent) },
  };

  const geometries: THREE.BufferGeometry[] = [];
  const textures: THREE.Texture[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const root = new THREE.Group();
  root.name = 'NehaFemaleHologramRoot';

  // ---- Materials ----
  const pedestalMat = new THREE.MeshStandardMaterial({
    color: palette.pedestalMetal,
    metalness: 0.82,
    roughness: 0.34,
  });

  const holoBodyMat = new THREE.MeshPhysicalMaterial({
    color: palette.holoPrimary,
    emissive: palette.holoPrimary,
    emissiveIntensity: 0.25,
    roughness: 0.28,
    metalness: 0.1,
    clearcoat: 0.6,
    clearcoatRoughness: 0.25,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  attachHologramShader(holoBodyMat, uniforms, 86.0, 2.1, 0.34);

  const holoDrapeMat = new THREE.MeshPhysicalMaterial({
    color: palette.holoAccent,
    emissive: palette.holoAccent,
    emissiveIntensity: 0.2,
    roughness: 0.32,
    metalness: 0.05,
    clearcoat: 0.4,
    transparent: true,
    opacity: 0.66,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  attachHologramShader(holoDrapeMat, uniforms, 56.0, 2.6, 0.16);

  const holoHairMat = new THREE.MeshPhysicalMaterial({
    color: palette.holoAccent,
    emissive: palette.holoPrimary,
    emissiveIntensity: 0.28,
    roughness: 0.3,
    metalness: 0.15,
    clearcoat: 0.7,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  attachHologramShader(holoHairMat, uniforms, 96.0, 1.9, 0.3);

  const eyeMat = new THREE.MeshStandardMaterial({
    color: palette.eyeColor,
    emissive: palette.eyeColor,
    emissiveIntensity: 2.2,
    roughness: 0.25,
    metalness: 0.0,
  });

  const coreMat = new THREE.MeshStandardMaterial({
    color: palette.holoAccent,
    emissive: palette.holoPrimary,
    emissiveIntensity: 1.9,
    roughness: 0.25,
    metalness: 0.2,
  });

  const ringMat = new THREE.MeshStandardMaterial({
    color: palette.holoPrimary,
    emissive: palette.holoAccent,
    emissiveIntensity: 1.4,
    roughness: 0.3,
    metalness: 0.4,
    transparent: true,
    opacity: 0.82,
  });

  const scanRingMat = new THREE.MeshStandardMaterial({
    color: palette.holoAccent,
    emissive: palette.holoAccent,
    emissiveIntensity: 2.3,
    roughness: 0.2,
    metalness: 0.2,
    transparent: true,
    opacity: 0.72,
  });

  const beamMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uColor: uniforms.uHoloColor,
      uSpeakEnergy: uniforms.uSpeakEnergy,
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uSpeakEnergy;
      varying vec2 vUv;
      void main() {
        float fadeY = pow(1.0 - vUv.y, 1.85);
        float streak = 0.72 + 0.28 * sin(vUv.x * 40.0 + uTime * 1.8);
        float alpha = fadeY * streak * (0.14 + uSpeakEnergy * 0.12);
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  // ---- 1. Ground Projection Disc & Pedestal (grounded at y = 0) ----
  const discTexture = createProjectionDiscTexture(palette.holoPrimary, palette.holoAccent);
  textures.push(discTexture);
  const groundDiscMat = new THREE.MeshBasicMaterial({
    map: discTexture,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const groundDisc = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(1.15, 64)), groundDiscMat);
  groundDisc.rotation.x = -Math.PI / 2;
  groundDisc.position.y = 0.002;
  root.add(groundDisc);

  const plinthPoints = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.54, 0.0),
    new THREE.Vector2(0.52, 0.04),
    new THREE.Vector2(0.45, 0.055),
    new THREE.Vector2(0.42, 0.11),
    new THREE.Vector2(0.35, 0.135),
    new THREE.Vector2(0.0, 0.135),
  ];
  const pedestalMesh = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(plinthPoints, 48)), pedestalMat);
  pedestalMesh.receiveShadow = true;
  pedestalMesh.castShadow = true;
  root.add(pedestalMesh);

  const emitterRingMesh = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.36, 0.012, 16, 64)),
    ringMat,
  );
  emitterRingMesh.rotation.x = Math.PI / 2;
  emitterRingMesh.position.y = 0.138;
  root.add(emitterRingMesh);

  const beamCone = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.62, 0.34, 1.45, 48, 1, true)),
    beamMat,
  );
  beamCone.position.y = 0.86;
  root.add(beamCone);

  // ---- 2. Avatar Group (Floating subtly above pedestal) ----
  const avatarGroup = new THREE.Group();
  avatarGroup.position.y = 0.18;
  root.add(avatarGroup);

  const torsoGroup = new THREE.Group();
  avatarGroup.add(torsoGroup);

  // Sculpted feminine silhouette from flared holographic skirt up through waist, bust, to collarbone
  const silhouetteProfile = [
    new THREE.Vector2(0.32, 0.02),
    new THREE.Vector2(0.28, 0.18),
    new THREE.Vector2(0.22, 0.38),
    new THREE.Vector2(0.185, 0.56), // hips
    new THREE.Vector2(0.145, 0.72),
    new THREE.Vector2(0.105, 0.84), // slender waist
    new THREE.Vector2(0.125, 0.96),
    new THREE.Vector2(0.152, 1.07), // bust contour
    new THREE.Vector2(0.138, 1.15),
    new THREE.Vector2(0.162, 1.21), // shoulder line
    new THREE.Vector2(0.068, 1.25), // collar base
    new THREE.Vector2(0.044, 1.28),
  ];
  const bodyMesh = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(silhouetteProfile, 44)), holoBodyMat);
  // Subtle feminine chest/shoulder oval compression
  bodyMesh.scale.set(1.06, 1.0, 0.78);
  torsoGroup.add(bodyMesh);

  // Outer translucent holographic silk/mantle shell around lower dress & waist
  const mantleProfile = [
    new THREE.Vector2(0.41, 0.0),
    new THREE.Vector2(0.33, 0.24),
    new THREE.Vector2(0.23, 0.52),
    new THREE.Vector2(0.125, 0.84),
    new THREE.Vector2(0.175, 1.12),
    new THREE.Vector2(0.205, 1.21),
    new THREE.Vector2(0.175, 1.23),
  ];
  const mantleMesh = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(mantleProfile, 40)), holoDrapeMat);
  mantleMesh.scale.set(1.08, 1.0, 0.84);
  torsoGroup.add(mantleMesh);

  // Shoulder mantle / collar halo
  const collarRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.168, 0.008, 12, 48)),
    ringMat,
  );
  collarRing.rotation.x = Math.PI / 2 - 0.14;
  collarRing.scale.set(1.12, 0.82, 1);
  collarRing.position.set(0, 1.205, 0.005);
  torsoGroup.add(collarRing);

  // Chest AI Core Emblem
  const chestCore = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.036, 0)), coreMat);
  chestCore.position.set(0, 1.08, 0.122);
  chestCore.scale.set(0.85, 1.25, 0.55);
  torsoGroup.add(chestCore);

  const chestCoreHalo = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.056, 0.0045, 12, 36)),
    ringMat,
  );
  chestCoreHalo.position.set(0, 1.08, 0.122);
  torsoGroup.add(chestCoreHalo);

  // ---- 3. Neck, Sculpted Head, Hair, Eyes & Speech Lip ----
  const neckMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.041, 0.052, 0.12, 24)),
    holoBodyMat,
  );
  neckMesh.position.set(0, 1.29, 0.005);
  torsoGroup.add(neckMesh);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.435, 0.01);
  torsoGroup.add(headGroup);

  const headMesh = new THREE.Mesh(trackGeo(buildSculptedHeadGeometry()), holoBodyMat);
  headGroup.add(headMesh);

  // Eyes (left & right almond luminous accents)
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.014, 16, 12));
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.039, 0.016, 0.104);
  leftEye.scale.set(1.25, 0.62, 0.55);
  leftEye.rotation.z = 0.08;
  headGroup.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.039, 0.016, 0.104);
  rightEye.scale.set(1.25, 0.62, 0.55);
  rightEye.rotation.z = -0.08;
  headGroup.add(rightEye);

  // Speech-reactive lip/mouth visor curve
  const mouthGeo = trackGeo(new THREE.CapsuleGeometry(0.0055, 0.026, 6, 12));
  const mouthMesh = new THREE.Mesh(mouthGeo, eyeMat);
  mouthMesh.rotation.z = Math.PI / 2;
  mouthMesh.position.set(0, -0.052, 0.098);
  headGroup.add(mouthMesh);

  // Hair crown + swept side locks (curved CatmullRom TubeGeometry)
  const hairCrown = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.129, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.64)),
    holoHairMat,
  );
  hairCrown.position.set(0, 0.022, -0.012);
  hairCrown.scale.set(1.03, 1.15, 1.08);
  hairCrown.rotation.x = -0.22;
  headGroup.add(hairCrown);

  const hairLocksGroup = new THREE.Group();
  headGroup.add(hairLocksGroup);

  const makeHairLock = (side: -1 | 1, spread: number, drop: number, backOffset: number, radius: number) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.05, 0.1, 0.03),
      new THREE.Vector3(side * (0.115 * spread), 0.02, 0.01),
      new THREE.Vector3(side * (0.132 * spread), -0.11, -0.045 - backOffset),
      new THREE.Vector3(side * (0.11 * spread), -drop, -0.085 - backOffset),
    ]);
    const lockGeo = trackGeo(new THREE.TubeGeometry(curve, 24, radius, 10, false));
    return new THREE.Mesh(lockGeo, holoHairMat);
  };

  hairLocksGroup.add(makeHairLock(-1, 1.0, 0.28, 0.0, 0.024));
  hairLocksGroup.add(makeHairLock(1, 1.0, 0.28, 0.0, 0.024));
  hairLocksGroup.add(makeHairLock(-1, 0.72, 0.34, 0.035, 0.028));
  hairLocksGroup.add(makeHairLock(1, 0.72, 0.34, 0.035, 0.028));

  // Center back hair cascade
  const backHairCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.11, -0.05),
    new THREE.Vector3(0, -0.02, -0.125),
    new THREE.Vector3(0, -0.19, -0.145),
    new THREE.Vector3(0, -0.35, -0.12),
  ]);
  hairLocksGroup.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(backHairCurve, 24, 0.052, 12, false)), holoHairMat));

  // Subtle holographic crown diadem arc
  const tiara = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.122, 0.004, 10, 40, Math.PI * 0.75)),
    ringMat,
  );
  tiara.rotation.x = Math.PI / 2 - 0.35;
  tiara.rotation.z = Math.PI * 0.125;
  tiara.position.set(0, 0.095, 0.015);
  headGroup.add(tiara);

  // ---- 4. Articulated Arms & Hands ----
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.175, 1.185, 0);

    const jointRing = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.032, 16, 14)), holoBodyMat);
    shoulder.add(jointRing);

    const upperArm = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.028, 0.023, 0.26, 16)),
      holoBodyMat,
    );
    upperArm.position.y = -0.135;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.y = -0.27;
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.022, 0.017, 0.24, 16)),
      holoBodyMat,
    );
    forearm.position.y = -0.12;
    elbow.add(forearm);

    const wristRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.021, 0.003, 10, 24)), ringMat);
    wristRing.rotation.x = Math.PI / 2;
    wristRing.position.y = -0.23;
    elbow.add(wristRing);

    const hand = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.022, 14, 12)), holoBodyMat);
    hand.position.y = -0.265;
    hand.scale.set(0.7, 1.65, 0.48);
    elbow.add(hand);

    torsoGroup.add(shoulder);
    return { shoulder, elbow };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // ---- 5. Orbital Projection Rings ----
  const rings: THREE.Mesh[] = [];
  const ringConfigs = [
    { radius: 0.56, tube: 0.006, y: 0.34, tiltX: 0.18, tiltZ: 0.1 },
    { radius: 0.44, tube: 0.005, y: 0.88, tiltX: -0.22, tiltZ: -0.14 },
    { radius: 0.68, tube: 0.0045, y: 0.08, tiltX: 0.06, tiltZ: -0.08 },
  ];
  ringConfigs.forEach((cfg) => {
    const rMesh = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(cfg.radius, cfg.tube, 12, 72)),
      ringMat,
    );
    rMesh.position.y = cfg.y;
    rMesh.rotation.set(Math.PI / 2 + cfg.tiltX, 0, cfg.tiltZ);
    avatarGroup.add(rMesh);
    rings.push(rMesh);
  });

  // ---- 5b. Vertical 3D Laser Scanner Ring & Floating HUD Orbital Arcs ----
  const scanRingGroup = new THREE.Group();
  scanRingGroup.position.y = 0.9;
  root.add(scanRingGroup);

  const scanOuterRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.46, 0.0055, 12, 64)),
    scanRingMat,
  );
  scanOuterRing.rotation.x = Math.PI / 2;
  scanRingGroup.add(scanOuterRing);

  const scanInnerRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.39, 0.0025, 8, 48)),
    ringMat,
  );
  scanInnerRing.rotation.x = Math.PI / 2;
  scanRingGroup.add(scanInnerRing);

  const holoArcsGroup = new THREE.Group();
  holoArcsGroup.position.y = 0.98;
  avatarGroup.add(holoArcsGroup);

  const arcLeft = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.52, 0.006, 10, 48, Math.PI * 0.46)),
    ringMat,
  );
  arcLeft.rotation.z = Math.PI * 0.77;
  holoArcsGroup.add(arcLeft);

  const arcRight = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.52, 0.006, 10, 48, Math.PI * 0.46)),
    ringMat,
  );
  arcRight.rotation.z = -Math.PI * 0.23;
  holoArcsGroup.add(arcRight);

  const arcTopHalo = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.24, 0.004, 10, 40, Math.PI * 0.65)),
    scanRingMat,
  );
  arcTopHalo.position.y = 0.62;
  arcTopHalo.rotation.x = Math.PI / 2 - 0.18;
  holoArcsGroup.add(arcTopHalo);

  // ---- 6. Floating Holographic Photon Vortex Particles ----
  const particleCount = 140;
  const particlePositions = new Float32Array(particleCount * 3);
  const particleBaseY = new Float32Array(particleCount);
  const particleSpeeds = new Float32Array(particleCount);
  const particleRadii = new Float32Array(particleCount);
  const particleAngles = new Float32Array(particleCount);

  for (let i = 0; i < particleCount; i++) {
    const angle = (i / particleCount) * Math.PI * 2 + (i % 7) * 0.4;
    const radial = 0.26 + ((i * 19) % 48) / 100;
    const py = 0.16 + ((i * 37) % 168) / 100;
    particlePositions[i * 3] = Math.cos(angle) * radial;
    particlePositions[i * 3 + 1] = py;
    particlePositions[i * 3 + 2] = Math.sin(angle) * radial;
    particleBaseY[i] = py;
    particleSpeeds[i] = 0.18 + ((i * 13) % 28) / 100;
    particleRadii[i] = radial;
    particleAngles[i] = angle;
  }

  const particleGeo = trackGeo(new THREE.BufferGeometry());
  particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
  const particleMat = new THREE.PointsMaterial({
    color: palette.holoAccent,
    size: 0.022,
    transparent: true,
    opacity: 0.76,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const particles = new THREE.Points(particleGeo, particleMat);
  root.add(particles);

  let currentSpeakEnergy = 0;
  let currentListenEnergy = 0;
  let wWave = 0;
  let wScan = 0;
  let wDance = 0;
  let smoothGazeX = 0;
  let smoothGazeY = 0;

  const applyPalette = (next: HologramPalette) => {
    uniforms.uHoloColor.value.setHex(next.holoPrimary);
    uniforms.uAccentColor.value.setHex(next.holoAccent);
    pedestalMat.color.setHex(next.pedestalMetal);

    holoBodyMat.color.setHex(next.holoPrimary);
    holoBodyMat.emissive.setHex(next.holoPrimary);

    holoDrapeMat.color.setHex(next.holoAccent);
    holoDrapeMat.emissive.setHex(next.holoAccent);

    holoHairMat.color.setHex(next.holoAccent);
    holoHairMat.emissive.setHex(next.holoPrimary);

    eyeMat.color.setHex(next.eyeColor);
    eyeMat.emissive.setHex(next.eyeColor);

    coreMat.color.setHex(next.holoAccent);
    coreMat.emissive.setHex(next.holoPrimary);

    ringMat.color.setHex(next.holoPrimary);
    ringMat.emissive.setHex(next.holoAccent);

    scanRingMat.color.setHex(next.holoAccent);
    scanRingMat.emissive.setHex(next.holoAccent);

    particleMat.color.setHex(next.holoAccent);
  };

  const updateAnimation = (
    elapsed: number,
    delta: number,
    mode: HologramStateMode,
    speechBoost: number,
    animPreset: HologramAnimationPreset = 'float',
    gazeX = 0,
    gazeY = 0,
  ) => {
    const dt = Math.min(delta, 0.05);
    const targetSpeak = mode === 'speaking' ? Math.max(0.45, speechBoost) : 0.0;
    const targetListen = mode === 'listening' ? 1.0 : 0.0;

    currentSpeakEnergy = THREE.MathUtils.damp(currentSpeakEnergy, targetSpeak, 8, dt);
    currentListenEnergy = THREE.MathUtils.damp(currentListenEnergy, targetListen, 7, dt);

    wWave = THREE.MathUtils.damp(wWave, animPreset === 'wave' ? 1 : 0, 5.5, dt);
    wScan = THREE.MathUtils.damp(wScan, animPreset === 'scan' ? 1 : 0, 5.5, dt);
    wDance = THREE.MathUtils.damp(wDance, animPreset === 'dance' ? 1 : 0, 5.0, dt);

    smoothGazeX = THREE.MathUtils.damp(smoothGazeX, THREE.MathUtils.clamp(gazeX, -1, 1), 6.0, dt);
    smoothGazeY = THREE.MathUtils.damp(smoothGazeY, THREE.MathUtils.clamp(gazeY, -1, 1), 6.0, dt);

    const animEnergy = Math.min(1, wWave * 0.75 + wScan * 0.85 + wDance);
    uniforms.uTime.value = elapsed;
    uniforms.uSpeakEnergy.value = currentSpeakEnergy;
    uniforms.uListenEnergy.value = currentListenEnergy;
    uniforms.uAnimEnergy.value = animEnergy;

    // Vertical holographic scanner sweep (subtle low hum normally, full height sweep in Scan mode)
    const scanSweep = 0.92 + Math.sin(elapsed * 1.9) * 0.72;
    const idleSweep = 0.86 + Math.sin(elapsed * 0.9) * 0.65;
    const scanY = THREE.MathUtils.lerp(idleSweep, scanSweep, wScan);
    uniforms.uScanY.value = scanY;
    uniforms.uScanIntensity.value = 0.22 + wScan * 0.95 + currentListenEnergy * 0.35;

    scanRingGroup.position.y = scanY;
    scanRingGroup.rotation.y = elapsed * (0.9 + wScan * 2.1);
    const scanScale = 0.92 + Math.sin(elapsed * 3.0) * 0.04 + wScan * 0.14;
    scanRingGroup.scale.set(scanScale, 1, scanScale);
    scanRingMat.opacity = 0.16 + wScan * 0.72 + currentListenEnergy * 0.2;

    // Gentle levitation, breathing & choreographed dance sway
    const breath = Math.sin(elapsed * 1.9);
    const danceBounce = Math.abs(Math.sin(elapsed * 3.4)) * 0.036 * wDance;
    avatarGroup.position.y = 0.18 + breath * 0.022 + danceBounce;

    const torsoSwayY =
      Math.sin(elapsed * 0.55) * 0.06 +
      Math.sin(elapsed * 1.7) * 0.24 * wDance +
      wWave * 0.12;
    const torsoTiltZ = Math.sin(elapsed * 1.7) * 0.055 * wDance - wWave * 0.035;
    const torsoTiltX = Math.sin(elapsed * 3.4) * 0.035 * wDance + wScan * 0.025;
    torsoGroup.rotation.set(torsoTiltX, torsoSwayY, torsoTiltZ);

    // Head natural gaze + pointer tracking + attentive tilt + wave nod + dance groove
    const headPitch =
      -0.02 +
      smoothGazeY * 0.14 +
      currentListenEnergy * 0.055 +
      Math.sin(elapsed * 5.2) * 0.028 * currentSpeakEnergy +
      Math.sin(elapsed * 1.3) * 0.02 -
      Math.sin(elapsed * 3.4) * 0.04 * wDance +
      Math.sin(elapsed * 2.8) * 0.05 * wWave;
    const headRoll =
      currentListenEnergy * 0.095 +
      Math.sin(elapsed * 0.9) * 0.025 +
      wWave * 0.08 +
      wScan * -0.075 +
      Math.sin(elapsed * 1.7) * 0.07 * wDance;
    const headYaw =
      smoothGazeX * 0.24 +
      Math.sin(elapsed * 0.7) * 0.08 +
      Math.sin(elapsed * 3.1) * 0.04 * currentSpeakEnergy +
      Math.sin(elapsed * 1.7) * 0.14 * wDance;
    headGroup.rotation.set(headPitch, headYaw, headRoll);

    // Natural eye blinking (periodic blink every ~3.8s)
    const blinkCycle = elapsed % 3.9;
    const blinkAmount =
      blinkCycle < 0.14 ? Math.sin((blinkCycle / 0.14) * Math.PI) : 0;
    const eyeScaleY = 0.62 * (1 - blinkAmount * 0.9);
    leftEye.scale.set(1.25, eyeScaleY, 0.55);
    rightEye.scale.set(1.25, eyeScaleY, 0.55);

    // Flowing hair locks motion
    hairLocksGroup.rotation.z =
      Math.sin(elapsed * 1.6) * 0.03 + Math.sin(elapsed * 1.7) * 0.065 * wDance;
    hairLocksGroup.rotation.x =
      Math.cos(elapsed * 1.3) * 0.025 + Math.abs(Math.sin(elapsed * 3.4)) * 0.045 * wDance;

    // Expressive lip/mouth animation during speaking or wave smile
    const mouthPulse =
      mode === 'speaking'
        ? 0.85 + Math.abs(Math.sin(elapsed * 14.0)) * (1.45 * Math.max(0.45, currentSpeakEnergy))
        : 0.72 + wWave * 0.28 + wDance * 0.18;
    mouthMesh.scale.set(mouthPulse, 1.0 + wWave * 0.12, 1.0);
    eyeMat.emissiveIntensity =
      2.1 + currentSpeakEnergy * 0.9 + currentListenEnergy * 0.65 + animEnergy * 0.45;

    // Chest AI Core spin & glow
    chestCore.rotation.y = elapsed * (0.9 + currentSpeakEnergy * 2.2 + animEnergy * 1.4);
    chestCoreHalo.rotation.z = -elapsed * (0.65 + animEnergy * 0.95);
    coreMat.emissiveIntensity =
      1.7 + Math.sin(elapsed * 3.5) * 0.35 + currentSpeakEnergy * 1.2 + animEnergy * 0.6;

    // Articulated arms: weighted blend across Idle / Listen / Speak / Wave / Scan / Dance
    const speakWaveL = Math.sin(elapsed * 3.2) * currentSpeakEnergy;
    const speakWaveR = Math.cos(elapsed * 2.9) * currentSpeakEnergy;

    // Base + Speak + Listen
    let lShoulderZ = -0.16 - breath * 0.025 - currentListenEnergy * 0.14 - speakWaveL * 0.16;
    let lShoulderX = -0.08 - currentListenEnergy * 0.18 - Math.max(0, speakWaveL) * 0.25;
    let lElbowX = -0.28 - currentListenEnergy * 0.42 - (0.2 + speakWaveL * 0.25) * currentSpeakEnergy;
    let lElbowZ = 0.08 + currentListenEnergy * 0.16;

    let rShoulderZ = 0.16 + breath * 0.025 + currentListenEnergy * 0.14 + speakWaveR * 0.18;
    let rShoulderX = -0.08 - currentListenEnergy * 0.2 - Math.max(0, -speakWaveR) * 0.28;
    let rElbowX = -0.28 - currentListenEnergy * 0.45 - (0.22 - speakWaveR * 0.25) * currentSpeakEnergy;
    let rElbowZ = -0.08 - currentListenEnergy * 0.16;

    // Wave choreography (graceful raised right hand greeting wave)
    if (wWave > 0.001) {
      const waveSwing = Math.sin(elapsed * 5.2) * 0.26;
      rShoulderZ = THREE.MathUtils.lerp(rShoulderZ, 1.18, wWave);
      rShoulderX = THREE.MathUtils.lerp(rShoulderX, -0.32, wWave);
      rElbowX = THREE.MathUtils.lerp(rElbowX, -0.48, wWave);
      rElbowZ = THREE.MathUtils.lerp(rElbowZ, 0.36 + waveSwing, wWave);

      lShoulderZ = THREE.MathUtils.lerp(lShoulderZ, -0.22, wWave);
      lElbowX = THREE.MathUtils.lerp(lElbowX, -0.34, wWave);
    }

    // Scan choreography (thoughtful diagnostic pose with forearm raised slightly)
    if (wScan > 0.001) {
      lShoulderZ = THREE.MathUtils.lerp(lShoulderZ, -0.28, wScan);
      lShoulderX = THREE.MathUtils.lerp(lShoulderX, -0.38, wScan);
      lElbowX = THREE.MathUtils.lerp(lElbowX, -1.18, wScan);
      lElbowZ = THREE.MathUtils.lerp(lElbowZ, -0.32, wScan);

      rShoulderZ = THREE.MathUtils.lerp(rShoulderZ, 0.28, wScan);
      rShoulderX = THREE.MathUtils.lerp(rShoulderX, -0.14, wScan);
      rElbowX = THREE.MathUtils.lerp(rElbowX, -0.58 + Math.sin(elapsed * 2.1) * 0.08, wScan);
    }

    // Dance choreography (rhythmic graceful figure-8 arm arcs)
    if (wDance > 0.001) {
      const dPhase = elapsed * 3.4;
      lShoulderZ = THREE.MathUtils.lerp(lShoulderZ, -0.56 - Math.sin(dPhase) * 0.38, wDance);
      lShoulderX = THREE.MathUtils.lerp(lShoulderX, -0.25 - Math.cos(dPhase) * 0.28, wDance);
      lElbowX = THREE.MathUtils.lerp(lElbowX, -0.68 - Math.sin(dPhase + 0.8) * 0.28, wDance);
      lElbowZ = THREE.MathUtils.lerp(lElbowZ, 0.22 * Math.cos(dPhase), wDance);

      rShoulderZ = THREE.MathUtils.lerp(rShoulderZ, 0.56 + Math.sin(dPhase + Math.PI * 0.8) * 0.38, wDance);
      rShoulderX = THREE.MathUtils.lerp(rShoulderX, -0.25 - Math.cos(dPhase + 0.6) * 0.28, wDance);
      rElbowX = THREE.MathUtils.lerp(rElbowX, -0.68 - Math.cos(dPhase) * 0.28, wDance);
      rElbowZ = THREE.MathUtils.lerp(rElbowZ, -0.22 * Math.sin(dPhase), wDance);
    }

    leftArm.shoulder.rotation.z = lShoulderZ;
    leftArm.shoulder.rotation.x = lShoulderX;
    leftArm.elbow.rotation.x = lElbowX;
    leftArm.elbow.rotation.z = lElbowZ;

    rightArm.shoulder.rotation.z = rShoulderZ;
    rightArm.shoulder.rotation.x = rShoulderX;
    rightArm.elbow.rotation.x = rElbowX;
    rightArm.elbow.rotation.z = rElbowZ;

    // Orbital rings & Holo HUD wing arcs rotation
    const ringBoost = 1 + currentSpeakEnergy * 1.6 + currentListenEnergy * 0.8 + animEnergy * 1.5;
    rings[0].rotation.z += dt * 0.45 * ringBoost;
    rings[1].rotation.z -= dt * 0.62 * ringBoost;
    rings[2].rotation.z += dt * 0.32 * ringBoost;

    holoArcsGroup.rotation.y = elapsed * (0.45 + wScan * 1.45 + wDance * 1.15);
    holoArcsGroup.rotation.z = Math.sin(elapsed * 1.2) * (0.06 + wDance * 0.14);
    const arcScale = 1.0 + wScan * 0.12 + currentSpeakEnergy * 0.06 + Math.sin(elapsed * 2.4) * 0.03;
    holoArcsGroup.scale.set(arcScale, 1, arcScale);

    // Rising helical hologram photon vortex particles (zero allocations)
    const posAttr = particleGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const vortexSpin = elapsed * (0.22 + wDance * 0.85 + wScan * 0.55);
    const riseBoost = 1 + currentSpeakEnergy * 1.2 + animEnergy * 0.85;
    for (let i = 0; i < particleCount; i++) {
      let y = arr[i * 3 + 1] + dt * particleSpeeds[i] * riseBoost;
      if (y > 1.88) {
        y = 0.16;
      }
      const theta = particleAngles[i] + vortexSpin * (i % 2 === 0 ? 1 : -0.7);
      const radialBreath = particleRadii[i] * (1 + Math.sin(elapsed * 2.0 + i) * 0.06 + wDance * 0.1);
      arr[i * 3] = Math.cos(theta) * radialBreath;
      arr[i * 3 + 1] = y;
      arr[i * 3 + 2] = Math.sin(theta) * radialBreath;
    }
    posAttr.needsUpdate = true;
    particles.rotation.y = elapsed * 0.1;
  };

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    textures.forEach((t) => t.dispose());
    pedestalMat.dispose();
    holoBodyMat.dispose();
    holoDrapeMat.dispose();
    holoHairMat.dispose();
    eyeMat.dispose();
    coreMat.dispose();
    ringMat.dispose();
    scanRingMat.dispose();
    beamMat.dispose();
    groundDiscMat.dispose();
    particleMat.dispose();
  };

  return {
    root,
    avatarGroup,
    torsoGroup,
    headGroup,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    hairLocksGroup,
    leftEye,
    rightEye,
    mouthMesh,
    chestCore,
    scanRingGroup,
    holoArcsGroup,
    rings,
    particles,
    particleBaseY,
    particleSpeeds,
    particleRadii,
    particleAngles,
    uniforms,
    materials: {
      pedestal: pedestalMat,
      eye: eyeMat,
      core: coreMat,
      ring: ringMat,
      scanRing: scanRingMat,
      beam: beamMat,
      particle: particleMat,
      holoMaterials: [holoBodyMat, holoDrapeMat, holoHairMat],
    },
    applyPalette,
    updateAnimation,
    dispose,
  };
}
