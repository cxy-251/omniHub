import * as THREE from 'three';

export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
export const GOLDEN_ANGLE_DEGREES = THREE.MathUtils.radToDeg(GOLDEN_ANGLE);

export const PARASTICHY_PAIRS = {
  '13 / 21': [13, 21] as const,
  '21 / 34': [21, 34] as const,
  '34 / 55': [34, 55] as const,
} as const;

export const PARASTICHY_PALETTES = {
  Aurora: { core: '#07161d', primary: '#43e5c1', secondary: '#6978ff', bg: '#05080e' },
  Solar: { core: '#1b1016', primary: '#ffd45c', secondary: '#ff5f91', bg: '#0d070c' },
  Polar: { core: '#08121c', primary: '#d5f5ff', secondary: '#5fa8d8', bg: '#050a11' },
} as const;

export type ParastichyPairKey = keyof typeof PARASTICHY_PAIRS;
export type ParastichyPaletteKey = keyof typeof PARASTICHY_PALETTES;
export type ParastichyLayerMode = 'both' | 'primary' | 'secondary';

const pointVertexShader = /* glsl */ `
  attribute float aProgress;
  varying float vProgress;
  uniform float uPointSize;
  uniform float uTime;

  void main() {
    vProgress = aProgress;
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    float breathing = 0.88 + 0.12 * sin(aProgress * 52.0 - uTime * 1.8);
    gl_PointSize = uPointSize * breathing * (9.5 / max(1.0, -viewPosition.z));
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const pointFragmentShader = /* glsl */ `
  precision highp float;

  varying float vProgress;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform float uTime;

  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float distanceToCenter = length(centered);
    if (distanceToCenter > 0.5) discard;
    float edge = smoothstep(0.5, 0.17, distanceToCenter);
    float colorMix = 0.5 + 0.5 * sin(vProgress * 15.0 + uTime * 0.18);
    vec3 color = mix(uPrimary, uSecondary, colorMix);
    gl_FragColor = vec4(color * (0.72 + edge * 0.52), edge);
  }
`;

const lineVertexShader = /* glsl */ `
  attribute float aProgress;
  varying float vProgress;

  void main() {
    vProgress = aProgress;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const lineFragmentShader = /* glsl */ `
  precision highp float;

  varying float vProgress;
  uniform vec3 uColor;
  uniform float uDirection;
  uniform float uOpacity;
  uniform float uSpeed;
  uniform float uTime;

  void main() {
    float wave = 0.5 + 0.5 * sin(vProgress * 92.0 - uTime * uSpeed * uDirection);
    float pulse = 0.24 + pow(wave, 6.0) * 1.25;
    gl_FragColor = vec4(uColor * pulse, uOpacity * (0.42 + pulse * 0.58));
  }
`;

function buildFibonacciPointGeometry(count: number, radius: number): THREE.BufferGeometry {
  const positions = new Float32Array(count * 3);
  const progress = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const normalized = (i + 0.5) / count;
    const polar = Math.acos(1 - 2 * normalized);
    const azimuth = GOLDEN_ANGLE * i;
    const sinPolar = Math.sin(polar);
    positions[i * 3] = radius * Math.cos(azimuth) * sinPolar;
    positions[i * 3 + 1] = radius * Math.cos(polar);
    positions[i * 3 + 2] = radius * Math.sin(azimuth) * sinPolar;
    progress[i] = i / Math.max(1, count - 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aProgress', new THREE.BufferAttribute(progress, 1));
  return geometry;
}

// 沿着球面连续采样生成真正贴合球壳的测地斜列螺旋线（避免直线弦穿模）
function buildParastichyCurveGeometry(
  armCount: number,
  companionCount: number,
  direction: number,
  radius: number,
): THREE.BufferGeometry {
  const segmentsPerArm = 96;
  const segmentCount = armCount * (segmentsPerArm - 1);
  const positions = new Float32Array(segmentCount * 6);
  const progress = new Float32Array(segmentCount * 2);
  let cursor = 0;

  const pointAt = (arm: number, step: number): [number, number, number] => {
    const normalized = (step + 0.5) / segmentsPerArm;
    const polar = Math.acos(1 - 2 * normalized);
    const windingRatio = companionCount / armCount;
    const azimuth = (arm / armCount) * Math.PI * 2 + direction * normalized * Math.PI * 2 * windingRatio;
    const sinPolar = Math.sin(polar);
    return [
      radius * Math.cos(azimuth) * sinPolar,
      radius * Math.cos(polar),
      radius * Math.sin(azimuth) * sinPolar,
    ];
  };

  for (let arm = 0; arm < armCount; arm++) {
    for (let step = 0; step < segmentsPerArm - 1; step++) {
      const [sx, sy, sz] = pointAt(arm, step);
      const [ex, ey, ez] = pointAt(arm, step + 1);
      positions.set([sx, sy, sz, ex, ey, ez], cursor * 6);
      progress[cursor * 2] = (arm + step / segmentsPerArm) / armCount;
      progress[cursor * 2 + 1] = (arm + (step + 1) / segmentsPerArm) / armCount;
      cursor++;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aProgress', new THREE.BufferAttribute(progress, 1));
  return geometry;
}

export interface ParastichyUpdateOptions {
  fibonacciPair: ParastichyPairKey;
  sampleCount: number;
  radius: number;
  pointSize: number;
  lineOpacity: number;
  flowSpeed: number;
  rotationSpeed: number;
  palette: ParastichyPaletteKey;
  layerMode: ParastichyLayerMode;
  paused?: boolean;
}

export function normalizePairKey(raw: string | undefined): ParastichyPairKey {
  if (raw === '13 / 21' || raw === '13/21') return '13 / 21';
  if (raw === '34 / 55' || raw === '34/55') return '34 / 55';
  return '21 / 34';
}

export function normalizePaletteKey(raw: string | undefined): ParastichyPaletteKey {
  if (raw === 'Solar' || raw === 'Polar') return raw;
  return 'Aurora';
}

export function normalizeLayerMode(raw: string | undefined): ParastichyLayerMode {
  if (raw === 'primary' || raw === 'secondary') return raw;
  return 'both';
}

export function createParastichySphereRig() {
  const group = new THREE.Group();

  const coreMat = new THREE.MeshStandardMaterial({
    color: PARASTICHY_PALETTES.Aurora.core,
    metalness: 0.42,
    roughness: 0.56,
  });
  const coreMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 64), coreMat);

  const pointMat = new THREE.ShaderMaterial({
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fragmentShader: pointFragmentShader,
    transparent: true,
    uniforms: {
      uPointSize: { value: 4.2 },
      uPrimary: { value: new THREE.Color(PARASTICHY_PALETTES.Aurora.primary) },
      uSecondary: { value: new THREE.Color(PARASTICHY_PALETTES.Aurora.secondary) },
      uTime: { value: 0 },
    },
    vertexShader: pointVertexShader,
  });

  const primaryMat = new THREE.ShaderMaterial({
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fragmentShader: lineFragmentShader,
    transparent: true,
    uniforms: {
      uColor: { value: new THREE.Color(PARASTICHY_PALETTES.Aurora.primary) },
      uDirection: { value: 1 },
      uOpacity: { value: 0.28 },
      uSpeed: { value: 1.4 },
      uTime: { value: 0 },
    },
    vertexShader: lineVertexShader,
  });

  const secondaryMat = new THREE.ShaderMaterial({
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fragmentShader: lineFragmentShader,
    transparent: true,
    uniforms: {
      uColor: { value: new THREE.Color(PARASTICHY_PALETTES.Aurora.secondary) },
      uDirection: { value: -1 },
      uOpacity: { value: 0.28 },
      uSpeed: { value: 1.4 },
      uTime: { value: 0 },
    },
    vertexShader: lineVertexShader,
  });

  const pointCloud = new THREE.Points(new THREE.BufferGeometry(), pointMat);
  const primaryLines = new THREE.LineSegments(new THREE.BufferGeometry(), primaryMat);
  const secondaryLines = new THREE.LineSegments(new THREE.BufferGeometry(), secondaryMat);

  group.add(coreMesh, pointCloud, primaryLines, secondaryLines);

  let builtGeomKey = '';
  let elapsed = 0;

  const update = (dt: number, opts: ParastichyUpdateOptions) => {
    const pairKey = normalizePairKey(opts.fibonacciPair);
    const [primaryOffset, secondaryOffset] = PARASTICHY_PAIRS[pairKey];
    const sampleCount = Math.max(400, Math.min(2584, Math.round(opts.sampleCount)));
    const radius = THREE.MathUtils.clamp(opts.radius, 2.0, 4.2);
    const geomKey = `${pairKey}:${sampleCount}:${radius.toFixed(3)}`;

    if (geomKey !== builtGeomKey) {
      builtGeomKey = geomKey;
      coreMesh.scale.setScalar(radius * 0.992);

      pointCloud.geometry.dispose();
      pointCloud.geometry = buildFibonacciPointGeometry(sampleCount, radius);

      primaryLines.geometry.dispose();
      primaryLines.geometry = buildParastichyCurveGeometry(primaryOffset, secondaryOffset, 1, radius * 1.004);

      secondaryLines.geometry.dispose();
      secondaryLines.geometry = buildParastichyCurveGeometry(secondaryOffset, primaryOffset, -1, radius * 1.008);
    }

    if (!opts.paused) {
      elapsed += Math.min(dt, 0.05);
      group.rotation.y = elapsed * opts.rotationSpeed;
      group.rotation.x = Math.sin(elapsed * opts.rotationSpeed * 0.37) * 0.1;
    }

    const palette = PARASTICHY_PALETTES[normalizePaletteKey(opts.palette)];
    coreMat.color.set(palette.core);

    pointMat.uniforms.uPointSize.value = THREE.MathUtils.clamp(opts.pointSize, 1.0, 7.0);
    pointMat.uniforms.uPrimary.value.set(palette.primary);
    pointMat.uniforms.uSecondary.value.set(palette.secondary);
    pointMat.uniforms.uTime.value = elapsed;

    const pulseSpeed = THREE.MathUtils.clamp(opts.flowSpeed, 0, 1.5) * 5.0;
    const opacity = THREE.MathUtils.clamp(opts.lineOpacity, 0.04, 0.65);

    primaryMat.uniforms.uColor.value.set(palette.primary);
    primaryMat.uniforms.uOpacity.value = opacity;
    primaryMat.uniforms.uSpeed.value = pulseSpeed;
    primaryMat.uniforms.uTime.value = elapsed;

    secondaryMat.uniforms.uColor.value.set(palette.secondary);
    secondaryMat.uniforms.uOpacity.value = opacity;
    secondaryMat.uniforms.uSpeed.value = pulseSpeed;
    secondaryMat.uniforms.uTime.value = elapsed;

    const layer = normalizeLayerMode(opts.layerMode);
    primaryLines.visible = layer !== 'secondary';
    secondaryLines.visible = layer !== 'primary';
  };

  const dispose = () => {
    coreMesh.geometry.dispose();
    coreMat.dispose();
    pointCloud.geometry.dispose();
    pointMat.dispose();
    primaryLines.geometry.dispose();
    primaryMat.dispose();
    secondaryLines.geometry.dispose();
    secondaryMat.dispose();
  };

  return { group, update, dispose };
}
