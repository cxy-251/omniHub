import * as THREE from 'three';

export const MIN_MORPH_PARTICLES = 12000;
export const MAX_MORPH_PARTICLES = 90000;
export const MORPH_PARTICLE_STEP = 1000;
export const DEFAULT_MORPH_PARTICLE_COUNT = 46000;

/** Cycle order matching web3dlab 011: Sphere -> Spiral Galaxy -> Wave Grid -> Torus */
export const MORPH_SHAPE_SEQUENCE = [0, 2, 3, 1] as const;

export const MORPH_SHAPE_META = [
  { id: 0, key: 'sphere', label: '黄金球体 Sphere' },
  { id: 1, key: 'torus', label: '环面纽结 Torus' },
  { id: 2, key: 'galaxy', label: '四臂星系 Galaxy' },
  { id: 3, key: 'grid', label: '波浪晶格 Wave Grid' },
] as const;

export interface MorphTargetSet {
  count: number;
  sphere: Float32Array;
  torus: Float32Array;
  galaxy: Float32Array;
  grid: Float32Array;
  seed: Float32Array;
}

export interface ParticleMorphOptions {
  particleCount: number;
  particleSize: number;
  morphSpeed: number;
  turbulenceStrength: number;
  autoCycle?: boolean;
  rotationSpeed?: number;
  paused?: boolean;
}

export interface ParticleMorphState {
  fromShape: number;
  toShape: number;
  morphProgress: number;
  particleCount: number;
  clickPulse: number;
}

const TAU = Math.PI * 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function fract(value: number): number {
  return value - Math.floor(value);
}

function hash(seed: number): number {
  return fract(Math.sin(seed * 127.1 + 311.7) * 43758.5453123);
}

function writeVector(array: Float32Array, index: number, x: number, y: number, z: number) {
  const cursor = index * 3;
  array[cursor] = x;
  array[cursor + 1] = y;
  array[cursor + 2] = z;
}

function writeSphere(array: Float32Array, index: number, count: number) {
  const t = (index + 0.5) / count;
  const y = 1 - t * 2;
  const radius = Math.sqrt(Math.max(1 - y * y, 0));
  const theta = index * GOLDEN_ANGLE;
  const shell = 2.45 + (hash(index + 4.2) - 0.5) * 0.18;

  writeVector(array, index, Math.cos(theta) * radius * shell, y * shell, Math.sin(theta) * radius * shell);
}

function writeTorus(array: Float32Array, index: number) {
  const major = 2.15 + (hash(index + 33.1) - 0.5) * 0.08;
  const minor = 0.74 + (hash(index + 91.7) - 0.5) * 0.12;
  const u = fract(index * 0.61803398875) * TAU;
  const v = fract(index * 0.38196601125 + hash(index + 8.4) * 0.12) * TAU;
  const tube = major + Math.cos(v) * minor;

  writeVector(array, index, Math.cos(u) * tube, Math.sin(v) * minor, Math.sin(u) * tube);
}

function writeGalaxy(array: Float32Array, index: number, count: number) {
  const t = (index + 0.5) / count;
  const armCount = 4;
  const arm = Math.floor(hash(index + 17.8) * armCount);
  const radius = Math.pow(t, 0.58) * 3.65;
  const angle =
    (arm / armCount) * TAU +
    radius * 1.85 +
    (hash(index + 22.9) - 0.5) * (0.88 - Math.min(radius * 0.12, 0.62));
  const thickness = (hash(index + 12.4) - 0.5) * (0.26 + radius * 0.04);

  writeVector(
    array,
    index,
    Math.cos(angle) * radius + thickness * Math.cos(angle + Math.PI * 0.5),
    (hash(index + 76.2) - 0.5) * (0.24 + radius * 0.055),
    Math.sin(angle) * radius + thickness * Math.sin(angle + Math.PI * 0.5),
  );
}

function writeWaveGrid(array: Float32Array, index: number, count: number) {
  const columns = Math.ceil(Math.sqrt(count * 1.62));
  const rows = Math.ceil(count / columns);
  const column = index % columns;
  const row = Math.floor(index / columns);
  const u = columns > 1 ? column / (columns - 1) : 0;
  const v = rows > 1 ? row / (rows - 1) : 0;
  const x = (u - 0.5) * 6.4;
  const z = (v - 0.5) * 4.2;
  const jitterX = (hash(index + 41.2) - 0.5) * 0.035;
  const jitterZ = (hash(index + 63.5) - 0.5) * 0.035;
  const y = Math.sin(x * 1.15 + z * 0.65) * 0.28 + Math.cos(z * 1.55) * 0.18;

  writeVector(array, index, x + jitterX, y, z + jitterZ);
}

export function clampMorphParticleCount(value: number): number {
  const clamped = Math.min(MAX_MORPH_PARTICLES, Math.max(MIN_MORPH_PARTICLES, value));
  return Math.round(clamped / MORPH_PARTICLE_STEP) * MORPH_PARTICLE_STEP;
}

export function generateMorphTargets(count: number): MorphTargetSet {
  const sphere = new Float32Array(count * 3);
  const torus = new Float32Array(count * 3);
  const galaxy = new Float32Array(count * 3);
  const grid = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);

  for (let i = 0; i < count; i += 1) {
    writeSphere(sphere, i, count);
    writeTorus(torus, i);
    writeGalaxy(galaxy, i, count);
    writeWaveGrid(grid, i, count);

    const cursor = i * 4;
    seed[cursor] = hash(i + 1.3);
    seed[cursor + 1] = hash(i + 5.8);
    seed[cursor + 2] = hash(i + 9.1);
    seed[cursor + 3] = THREE.MathUtils.lerp(0.68, 1.52, hash(i + 13.6));
  }

  return { count, sphere, torus, galaxy, grid, seed };
}

export function createMorphGeometryFromTargets(targets: MorphTargetSet): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(targets.sphere.slice(), 3));
  geometry.setAttribute('aSphere', new THREE.BufferAttribute(targets.sphere, 3));
  geometry.setAttribute('aTorus', new THREE.BufferAttribute(targets.torus, 3));
  geometry.setAttribute('aGalaxy', new THREE.BufferAttribute(targets.galaxy, 3));
  geometry.setAttribute('aGrid', new THREE.BufferAttribute(targets.grid, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(targets.seed, 4));
  geometry.computeBoundingSphere();
  return geometry;
}

const MORPH_PARTICLES_VERT = /* glsl */ `
uniform float uClickPulse;
uniform float uFromShape;
uniform float uMorph;
uniform float uParticleSize;
uniform float uPixelRatio;
uniform float uTime;
uniform float uToShape;
uniform float uTurbulenceStrength;

attribute vec3 aSphere;
attribute vec3 aTorus;
attribute vec3 aGalaxy;
attribute vec3 aGrid;
attribute vec4 aSeed;

varying float vAlpha;
varying float vColorMix;
varying float vHalo;
varying float vHot;

mat2 rotate2d(float angle) {
  float s = sin(angle);
  float c = cos(angle);
  return mat2(c, -s, s, c);
}

vec3 getShape(float shapeIndex) {
  if (shapeIndex < 0.5) {
    return aSphere;
  }
  if (shapeIndex < 1.5) {
    return aTorus;
  }
  if (shapeIndex < 2.5) {
    return aGalaxy;
  }
  return aGrid;
}

void main() {
  vec3 fromPosition = getShape(uFromShape);
  vec3 toPosition = getShape(uToShape);
  float morph = smoothstep(0.0, 1.0, uMorph);
  vec3 p = mix(fromPosition, toPosition, morph);

  float radius = max(length(p), 0.001);
  float phase = aSeed.x * 6.2831853;
  float time = uTime;
  float morphGlow = sin(morph * 3.14159265);
  float turbulence = uTurbulenceStrength * (0.34 + morphGlow * 0.56 + uClickPulse * 0.22);

  vec3 idleWave = vec3(
    sin(time * 0.92 + p.y * 1.7 + phase),
    cos(time * 0.74 + p.z * 1.3 + phase * 1.7),
    sin(time * 0.66 + p.x * 1.45 + phase * 2.1)
  );
  p += idleWave * turbulence * 0.055;

  float orbit = time * (0.025 + aSeed.y * 0.04);
  p.xz = rotate2d(orbit) * p.xz;

  float clickWave = sin(radius * 4.8 - time * 9.0 + phase) * uClickPulse;
  p += normalize(p + vec3(0.001)) * clickWave * 0.13;

  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  float perspective = 30.0 / max(-mvPosition.z, 0.001);
  float rawSize = aSeed.w * uParticleSize * uPixelRatio * perspective * (0.95 + morphGlow * 0.26 + uClickPulse * 0.12);
  gl_PointSize = clamp(rawSize, 1.2, 6.4);

  vAlpha = clamp(0.34 + morphGlow * 0.14 - radius * 0.012, 0.12, 0.68);
  vColorMix = fract(aSeed.y * 0.79 + aSeed.z * 0.37 + uToShape * 0.19 + radius * 0.047);
  vHot = clamp(morphGlow * 0.56 + uClickPulse * 0.28, 0.0, 1.0);
  vHalo = clamp(0.24 + morphGlow * 0.42, 0.0, 1.0);
}
`;

const MORPH_PARTICLES_FRAG = /* glsl */ `
precision highp float;

varying float vAlpha;
varying float vColorMix;
varying float vHalo;
varying float vHot;

vec3 palette(in float t) {
  vec3 a = vec3(0.5, 0.5, 0.5);
  vec3 b = vec3(0.5, 0.5, 0.5);
  vec3 c = vec3(1.0, 1.0, 1.0);
  vec3 d = vec3(0.0, 0.33, 0.67);
  return a + b * cos(6.2831853 * (c * t + d));
}

void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float distanceToCenter = length(uv);
  float core = smoothstep(0.48, 0.1, distanceToCenter);
  float spark = smoothstep(0.14, 0.0, distanceToCenter);
  float halo = smoothstep(0.5, 0.22, distanceToCenter);

  vec3 color = palette(vColorMix);
  vec3 accent = palette(vColorMix + 0.18);
  color = mix(color, accent, vHot * 0.32);

  float alpha = (core * 0.82 + spark * 0.34) * vAlpha;
  vec3 emission = color * (core * 0.95 + halo * 0.26 * vHalo) + vec3(1.0, 0.92, 0.78) * spark * vHot * 0.28;

  if (alpha < 0.015) {
    discard;
  }

  gl_FragColor = vec4(emission, alpha);
}
`;

export function createParticleMorphRig(initialCount = DEFAULT_MORPH_PARTICLE_COUNT) {
  let builtCount = clampMorphParticleCount(initialCount);
  let fromShape = 0;
  let toShape = 0;
  let morphProgress = 1;
  let clickPulse = 0;
  let elapsed = 0;
  let dwellTime = 0;

  const uniforms = {
    uClickPulse: { value: 0 },
    uFromShape: { value: 0 },
    uMorph: { value: 1 },
    uParticleSize: { value: 1.28 },
    uPixelRatio: { value: 1 },
    uTime: { value: 0 },
    uToShape: { value: 0 },
    uTurbulenceStrength: { value: 0.42 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: MORPH_PARTICLES_VERT,
    fragmentShader: MORPH_PARTICLES_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  const points = new THREE.Points(
    createMorphGeometryFromTargets(generateMorphTargets(builtCount)),
    material,
  );
  points.frustumCulled = false;

  const rebuildGeometry = (nextCount: number) => {
    const prev = points.geometry;
    points.geometry = createMorphGeometryFromTargets(generateMorphTargets(nextCount));
    prev.dispose();
    builtCount = nextCount;
  };

  const morphToShape = (shapeId: number) => {
    const safeId = ((Math.round(shapeId) % 4) + 4) % 4;
    dwellTime = 0;
    if (safeId === toShape) {
      clickPulse = 0.85;
      return;
    }
    fromShape = toShape;
    toShape = safeId;
    morphProgress = 0;
    clickPulse = 1;
  };

  const triggerNextShape = () => {
    const seqIdx = MORPH_SHAPE_SEQUENCE.indexOf(toShape as (typeof MORPH_SHAPE_SEQUENCE)[number]);
    const nextIdx = MORPH_SHAPE_SEQUENCE[(seqIdx + 1) % MORPH_SHAPE_SEQUENCE.length];
    morphToShape(nextIdx);
  };

  const update = (dt: number, pixelRatio: number, opts: Partial<ParticleMorphOptions>) => {
    const targetCount = clampMorphParticleCount(opts.particleCount ?? builtCount);
    if (targetCount !== builtCount) {
      rebuildGeometry(targetCount);
    }

    const morphSpeed = opts.morphSpeed ?? 1.05;
    const particleSize = opts.particleSize ?? 1.28;
    const turbulenceStrength = opts.turbulenceStrength ?? 0.42;
    const rotationSpeed = opts.rotationSpeed ?? 1.0;

    if (!opts.paused) {
      const safeDelta = Math.min(Math.max(dt, 0), 0.045);
      elapsed += safeDelta;
      clickPulse *= Math.exp(-1.7 * safeDelta);
      morphProgress = Math.min(1, morphProgress + safeDelta * morphSpeed);

      if (opts.autoCycle && morphProgress >= 1) {
        dwellTime += safeDelta;
        if (dwellTime >= 2.2) {
          triggerNextShape();
        }
      } else if (!opts.autoCycle) {
        dwellTime = 0;
      }

      points.rotation.y += safeDelta * (0.04 + morphSpeed * 0.035) * rotationSpeed;
    }

    uniforms.uClickPulse.value = clickPulse;
    uniforms.uFromShape.value = fromShape;
    uniforms.uMorph.value = morphProgress;
    uniforms.uParticleSize.value = particleSize;
    uniforms.uPixelRatio.value = pixelRatio;
    uniforms.uTime.value = elapsed;
    uniforms.uToShape.value = toShape;
    uniforms.uTurbulenceStrength.value = turbulenceStrength;
  };

  const getState = (): ParticleMorphState => ({
    fromShape,
    toShape,
    morphProgress,
    particleCount: builtCount,
    clickPulse,
  });

  const dispose = () => {
    points.geometry.dispose();
    material.dispose();
  };

  return {
    points,
    update,
    triggerNextShape,
    morphToShape,
    getState,
    dispose,
  };
}
