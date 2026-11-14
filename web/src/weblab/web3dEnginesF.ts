import * as THREE from 'three';
import { GOLDEN_ANGLE } from './fibonacciSphereEngine';
import {
  attachOrbitCamera,
  createThreeStage,
  type ActiveSceneHandle,
  type SceneRunContext,
} from './web3dEnginesA';

const SIMPLEX_3D_GLSL = `
vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x, 289.0);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}
float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + 2.0 * C.xxx;
  vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 1.0 / 7.0;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
`;

// ============================================================================
// 003 - Liquid Metal Morph
// ============================================================================
export function mountLiquidMetalScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 44);
  scene.background = new THREE.Color('#04060b');
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.4,
    pitch: 0.18,
    distance: 5.4,
    minDistance: 2.8,
    maxDistance: 12,
  });

  const geo = new THREE.IcosahedronGeometry(1.55, 64);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFlowSpeed: { value: 0.65 },
      uDistortion: { value: 0.34 },
      uFrequency: { value: 0.85 },
      uRoughness: { value: 0.06 },
      uReflectionStrength: { value: 1.08 },
      uScatter: { value: 0.08 },
      uMetalColor: { value: new THREE.Color('#9ecbff') },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uFlowSpeed;
      uniform float uDistortion;
      uniform float uFrequency;
      varying vec3 vWorldPosition;
      varying vec3 vViewPosition;
      varying vec3 vWorldNormal;
      varying float vBoil;
      ${SIMPLEX_3D_GLSL}
      void main() {
        vec3 p = position;
        vec3 sphereNormal = normalize(normal);
        float t = uTime * uFlowSpeed;
        float low = snoise(sphereNormal * (uFrequency * 1.15) + vec3(t * 0.58, t * 0.2, -t * 0.36));
        float mid = snoise(sphereNormal * (uFrequency * 2.35) + vec3(-t * 0.32, t * 0.52, t * 0.25)) * 0.46;
        float skin = snoise(sphereNormal * (uFrequency * 4.2) + vec3(t * 0.18, -t * 0.34, t * 0.44)) * 0.16;
        float breathing = snoise(sphereNormal * 0.58 + vec3(0.0, t * 0.12, t * 0.08)) * 0.24;
        float boil = low * 0.72 + mid + skin + breathing;
        p += sphereNormal * clamp(boil * uDistortion * 0.72, -0.44, 0.44);
        vec4 worldPosition = modelMatrix * vec4(p, 1.0);
        vWorldPosition = worldPosition.xyz;
        vViewPosition = cameraPosition - worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normalize(mix(sphereNormal, normalize(p), 0.72)));
        vBoil = boil;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform float uRoughness;
      uniform float uReflectionStrength;
      uniform float uScatter;
      uniform float uDistortion;
      uniform vec3 uMetalColor;
      varying vec3 vWorldPosition;
      varying vec3 vViewPosition;
      varying vec3 vWorldNormal;
      varying float vBoil;
      vec3 chromeRig(vec3 reflection, vec3 viewNormal, float roughness) {
        float vertical = smoothstep(-0.82, 0.92, viewNormal.y);
        float lowerDark = 1.0 - smoothstep(-0.78, -0.08, viewNormal.y);
        float sideDark = 1.0 - smoothstep(-0.7, 0.42, viewNormal.x);
        float centerLift = 1.0 - smoothstep(0.14, 1.08, length(viewNormal.xy));
        float horizonBand = exp(-pow((viewNormal.y + viewNormal.x * 0.26 + vBoil * 0.05) / 0.16, 2.0));
        float upperBand = exp(-pow((viewNormal.y - 0.46 - viewNormal.x * 0.12) / 0.18, 2.0));
        float coldSide = pow(max(dot(reflection, normalize(vec3(-0.7, 0.16, 0.7))), 0.0), mix(8.0, 4.0, roughness));
        float hotSpec = pow(max(dot(reflection, normalize(vec3(0.2, 0.46, 0.86))), 0.0), mix(96.0, 36.0, roughness));
        vec3 env = vec3(0.018, 0.022, 0.03);
        env += vec3(0.1, 0.12, 0.15) * centerLift;
        env += vec3(0.22, 0.28, 0.35) * vertical * 0.62;
        env += vec3(0.58, 0.72, 0.9) * horizonBand * 1.18;
        env += vec3(0.45, 0.58, 0.72) * upperBand * 0.46;
        env += vec3(0.2, 0.48, 0.86) * coldSide * 0.72;
        env += vec3(1.0, 0.96, 0.86) * hotSpec * 1.22;
        env = mix(env, vec3(0.01, 0.012, 0.018), lowerDark * 0.2 + sideDark * 0.12);
        return env;
      }
      void main() {
        vec3 viewDir = normalize(vViewPosition);
        vec3 smoothNormal = normalize(vWorldNormal);
        vec3 faceNormal = normalize(cross(dFdx(vWorldPosition), dFdy(vWorldPosition)));
        vec3 normal = normalize(mix(smoothNormal, faceNormal, clamp(0.06 + uDistortion * 0.18, 0.06, 0.16)));
        normal = faceforward(normal, -viewDir, smoothNormal);
        vec3 reflection = reflect(-viewDir, normal);
        vec3 viewNormal = normalize(mat3(viewMatrix) * normal);
        float fresnel = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 2.25);
        vec3 metalTint = mix(vec3(0.68, 0.74, 0.8), min(uMetalColor, vec3(0.86, 0.95, 1.0)), 0.45);
        vec3 env = chromeRig(reflection, viewNormal, clamp(uRoughness, 0.0, 0.24));
        float grain = sin(dot(vWorldPosition, vec3(7.0, 9.0, 5.0)) + vBoil * 3.0) * 0.5 + 0.5;
        vec3 color = env * metalTint * uReflectionStrength * mix(1.0, 0.96 + grain * 0.06, uScatter);
        color += metalTint * fresnel * (0.42 + uDistortion * 0.36);
        color = pow(color / (color + vec3(0.58)), vec3(0.78));
        gl_FragColor = vec4(min(color, vec3(0.98)), 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);

  let raf = 0;
  let elapsed = 0;
  let lastT = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastT) * 0.001, 0.05);
    lastT = now;
    elapsed += dt;

    const p = ctx.getParams();
    const audio = ctx.getAudioPulse();
    mat.uniforms.uTime.value = elapsed;
    mat.uniforms.uFlowSpeed.value = Number(p.flowSpeed ?? 0.65);
    mat.uniforms.uDistortion.value = Number(p.distortion ?? 0.34) + audio.bass * 0.12;
    mat.uniforms.uFrequency.value = Number(p.frequency ?? 0.85);
    mat.uniforms.uRoughness.value = Number(p.roughness ?? 0.06);
    mat.uniforms.uReflectionStrength.value = Number(p.reflectionStrength ?? 1.08);
    mat.uniforms.uMetalColor.value.set(String(p.metalColor ?? '#9ecbff'));

    orbit.step(dt, 0.08);
    renderer.render(scene, camera);

    if (now - hudTick > 350) {
      hudTick = now;
      ctx.onHudUpdate(`003 液态金属沸腾球 · 3D Simplex 位移 + Chrome HDR 镜面反射`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      orbit.dispose();
      geo.dispose();
      mat.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 004 - Cyber City Scanner
// ============================================================================
export function mountCyberCityScannerScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 50);
  scene.background = new THREE.Color('#02040a');
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.72,
    pitch: 0.36,
    distance: 76,
    minDistance: 24,
    maxDistance: 130,
  });

  const PARTICLE_COUNT = 120000;
  const CITY_SIZE = 110;
  const pos = new Float32Array(PARTICLE_COUNT * 3);
  const rnd = new Float32Array(PARTICLE_COUNT);
  let seed = 12345;
  const rand = () => {
    seed = Math.sin(seed) * 10000;
    return seed - Math.floor(seed);
  };

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const x = (rand() - 0.5) * CITY_SIZE;
    const z = (rand() - 0.5) * CITY_SIZE;
    const gx = Math.floor(x * 1.5);
    const gz = Math.floor(z * 1.5);
    const bRand = Math.abs((Math.sin(gx * 12.9898 + gz * 78.233) * 43758.5453) % 1.0);
    const maxH = Math.pow(bRand, 4.0) * 44.0 + 1.0;
    pos[i * 3] = x;
    pos[i * 3 + 1] = rand() * maxH - 8.0;
    pos[i * 3 + 2] = z;
    rnd[i] = rand();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRandom', new THREE.BufferAttribute(rnd, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uScanSpeed: { value: 22 },
      uScanWidth: { value: 14 },
      uScanColor: { value: new THREE.Color('#38bdf8') },
      uTransmission: { value: 0.72 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uScanSpeed;
      uniform float uScanWidth;
      uniform vec3 uScanColor;
      uniform float uTransmission;
      attribute float aRandom;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.5 + aRandom * 10.0) * 0.16;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float dist = length(mvPosition.xyz);
        float depthFade = exp(-pow(dist * 0.011, 2.0));
        float maxZ = 65.0;
        float scanPos = mod(uTime * uScanSpeed, maxZ * 2.0) - maxZ;
        float diff = scanPos - p.z;
        float scanCore = (diff > 0.0 && diff < uScanWidth) ? sin((diff / uScanWidth) * 3.14159) : 0.0;
        float scanTrail = diff >= uScanWidth ? exp(-(diff - uScanWidth) * 0.055) : 0.0;
        float vScan = scanCore * 2.0 + scanTrail * 1.4;
        float hRatio = clamp((p.y + 8.0) / 28.0, 0.0, 1.0);
        vec3 highColor = mix(uScanColor, vec3(0.82, 0.25, 1.0), hRatio * 0.78);
        vec3 baseCity = mix(vec3(0.01, 0.05, 0.16), highColor, pow(hRatio, 1.4));
        float win = step(0.98, fract(aRandom * 777.0)) * 2.0;
        baseCity += win * highColor * 0.5;
        vColor = baseCity * uTransmission + uScanColor * vScan * 2.4;
        gl_PointSize = (1.0 + vScan * 1.8) * (46.0 / max(1.0, -mvPosition.z));
        vAlpha = (0.32 + win * 0.45 + vScan) * depthFade;
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float core = smoothstep(0.15, 0.0, d);
        float intensity = core * 0.8 + exp(-d * 8.0);
        gl_FragColor = vec4(mix(vColor, vec3(1.0), core * 0.6) * intensity, vAlpha * intensity);
      }
    `,
  });

  const pts = new THREE.Points(geo, mat);
  scene.add(pts);

  let raf = 0;
  let elapsed = 0;
  let lastT = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastT) * 0.001, 0.05);
    lastT = now;
    elapsed += dt;

    const p = ctx.getParams();
    mat.uniforms.uTime.value = elapsed;
    mat.uniforms.uScanSpeed.value = Number(p.scanSpeed ?? 22);
    mat.uniforms.uScanWidth.value = Number(p.scanWidth ?? 14);
    mat.uniforms.uScanColor.value.set(String(p.scanColor ?? '#38bdf8'));
    mat.uniforms.uTransmission.value = Number(p.transmission ?? 0.72);

    orbit.step(dt, 0.06);
    renderer.render(scene, camera);

    if (now - hudTick > 350) {
      hudTick = now;
      ctx.onHudUpdate('004 赛博城市全息扫描 · 120,000 点云建筑群 + 体积扫描波');
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      orbit.dispose();
      geo.dispose();
      mat.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 005 - Quantum Network (3D Nodes + Edges + Streaming Packets)
// ============================================================================
export function mountQuantumNetworkScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 46);
  scene.background = new THREE.Color('#040711');
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.4,
    pitch: 0.25,
    distance: 13.5,
    minDistance: 5,
    maxDistance: 28,
  });

  const NODE_COUNT = 54;
  const nodes: THREE.Vector3[] = [];
  for (let i = 0; i < NODE_COUNT; i++) {
    const u = (i + 0.5) / NODE_COUNT;
    const phi = Math.acos(1 - 2 * u);
    const theta = GOLDEN_ANGLE * i;
    const r = 3.2 + (i % 4) * 0.95;
    nodes.push(
      new THREE.Vector3(
        Math.cos(theta) * Math.sin(phi) * r,
        Math.cos(phi) * r * 0.85,
        Math.sin(theta) * Math.sin(phi) * r,
      ),
    );
  }

  const edges: [number, number][] = [];
  const linePos: number[] = [];
  for (let i = 0; i < NODE_COUNT; i++) {
    for (let j = i + 1; j < NODE_COUNT; j++) {
      if (nodes[i].distanceTo(nodes[j]) < 3.4) {
        edges.push([i, j]);
        linePos.push(nodes[i].x, nodes[i].y, nodes[i].z, nodes[j].x, nodes[j].y, nodes[j].z);
      }
    }
  }

  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
  const edgeMat = new THREE.LineBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
  });
  scene.add(new THREE.LineSegments(edgeGeo, edgeMat));

  const nodeGeo = new THREE.SphereGeometry(0.11, 14, 14);
  const nodeMat = new THREE.MeshBasicMaterial({ color: '#7dd3fc' });
  const nodeInst = new THREE.InstancedMesh(nodeGeo, nodeMat, NODE_COUNT);
  const dummy = new THREE.Object3D();
  nodes.forEach((n, i) => {
    dummy.position.copy(n);
    dummy.scale.setScalar(i % 6 === 0 ? 1.45 : 0.9);
    dummy.updateMatrix();
    nodeInst.setMatrixAt(i, dummy.matrix);
  });
  nodeInst.instanceMatrix.needsUpdate = true;
  scene.add(nodeInst);

  const PACKET_COUNT = 220;
  const pktGeo = new THREE.SphereGeometry(0.06, 10, 10);
  const pktMat = new THREE.MeshBasicMaterial({ color: '#f472b6', blending: THREE.AdditiveBlending, transparent: true });
  const pktInst = new THREE.InstancedMesh(pktGeo, pktMat, PACKET_COUNT);
  scene.add(pktInst);

  const packets = Array.from({ length: PACKET_COUNT }, (_, i) => ({
    edge: i % Math.max(1, edges.length),
    t: (i * 0.37) % 1,
    speed: 0.35 + (i % 7) * 0.11,
  }));

  let raf = 0;
  let lastT = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastT) * 0.001, 0.05);
    lastT = now;

    const p = ctx.getParams();
    const speed = Number(p.packetSpeed ?? 1.0);
    edgeMat.color.set(String(p.edgeColor ?? '#38bdf8'));
    pktMat.color.set(String(p.packetColor ?? '#f472b6'));

    for (let i = 0; i < packets.length; i++) {
      const pk = packets[i];
      pk.t += dt * pk.speed * speed;
      if (pk.t >= 1) {
        pk.t -= 1;
        pk.edge = (pk.edge + 13) % Math.max(1, edges.length);
      }
      const [a, b] = edges[pk.edge] ?? [0, 0];
      dummy.position.lerpVectors(nodes[a], nodes[b], pk.t);
      dummy.scale.setScalar(0.8 + 0.5 * Math.sin(pk.t * Math.PI));
      dummy.updateMatrix();
      pktInst.setMatrixAt(i, dummy.matrix);
    }
    pktInst.instanceMatrix.needsUpdate = true;

    orbit.step(dt, 0.14);
    renderer.render(scene, camera);

    if (now - hudTick > 350) {
      hudTick = now;
      ctx.onHudUpdate(`005 量子拓扑网络 · ${NODE_COUNT} 节点 · ${edges.length} 量子信道 · ${PACKET_COUNT} 数据包实时传输`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      orbit.dispose();
      edgeGeo.dispose();
      edgeMat.dispose();
      nodeGeo.dispose();
      nodeMat.dispose();
      pktGeo.dispose();
      pktMat.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 008 - Rails in Space (Closed Catmull-Rom + Frenet Ribbon Energy Tunnel)
// ============================================================================
export function mountRailsInSpaceScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 62);
  scene.background = new THREE.Color('#02030a');
  scene.fog = new THREE.FogExp2('#02030a', 0.0085);

  const SEGMENTS = 480;
  const controlPoints = Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2;
    const r = 44 + Math.sin(a * 3) * 8 + Math.cos(a * 5) * 4;
    return new THREE.Vector3(Math.cos(a) * r, Math.sin(a * 2) * 16 + Math.cos(a * 4) * 4, Math.sin(a) * r);
  });
  const curve = new THREE.CatmullRomCurve3(controlPoints, true, 'centripetal', 0.45);
  const frames = curve.computeFrenetFrames(SEGMENTS, true);

  const PALETTES: Record<string, string[]> = {
    neon: ['#ff3d91', '#ff9f43', '#ffe066', '#4de8ff', '#806cff', '#40e6a1'],
    plasma: ['#45f0d1', '#3cc9ff', '#697cff', '#c45cff', '#70ff9b'],
    solar: ['#ff4d4d', '#ff8736', '#ffd45c', '#fff0ae', '#ff5f9e'],
  };

  let ribbonMesh: THREE.Mesh | null = null;
  let ribbonMat: THREE.ShaderMaterial | null = null;
  let builtKey = '';

  const buildTunnel = (paletteKey: string, ribbonCount: number, tunnelRadius: number, weave: number) => {
    if (ribbonMesh) {
      scene.remove(ribbonMesh);
      ribbonMesh.geometry.dispose();
      ribbonMat?.dispose();
    }
    const cols = PALETTES[paletteKey] ?? PALETTES.neon;
    const samplesPer = SEGMENTS + 1;
    const vCount = ribbonCount * samplesPer * 2;
    const pos = new Float32Array(vCount * 3);
    const col = new Float32Array(vCount * 3);
    const sides = new Float32Array(vCount);
    const aPath = new Float32Array(vCount);
    const phases = new Float32Array(vCount);
    const idx = new Uint32Array(ribbonCount * SEGMENTS * 6);
    const pt = new THREE.Vector3();
    const rad = new THREE.Vector3();
    const lat = new THREE.Vector3();
    const cen = new THREE.Vector3();
    const vtx = new THREE.Vector3();
    let vc = 0;
    let ic = 0;

    for (let rIdx = 0; rIdx < ribbonCount; rIdx++) {
      const baseA = (rIdx / ribbonCount) * Math.PI * 2;
      const phase = rIdx * GOLDEN_ANGLE;
      const scaled = (rIdx / ribbonCount) * cols.length;
      const cA = new THREE.Color(cols[Math.floor(scaled) % cols.length]);
      const cB = new THREE.Color(cols[(Math.floor(scaled) + 1) % cols.length]);
      const c = cA.lerp(cB, scaled - Math.floor(scaled));
      const freq = 2 + (rIdx % 5);

      for (let s = 0; s <= SEGMENTS; s++) {
        const prog = s / SEGMENTS;
        const a = baseA + Math.sin(prog * Math.PI * 2 * freq + phase) * weave;
        curve.getPointAt(prog % 1, pt);
        rad.copy(frames.normals[s]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[s], Math.sin(a));
        lat.copy(frames.normals[s]).multiplyScalar(-Math.sin(a)).addScaledVector(frames.binormals[s], Math.cos(a));
        cen.copy(pt).addScaledVector(rad, tunnelRadius);

        for (const side of [-1, 1]) {
          vtx.copy(cen).addScaledVector(lat, 0.045 * side);
          pos[vc * 3] = vtx.x; pos[vc * 3 + 1] = vtx.y; pos[vc * 3 + 2] = vtx.z;
          col[vc * 3] = c.r; col[vc * 3 + 1] = c.g; col[vc * 3 + 2] = c.b;
          sides[vc] = side;
          aPath[vc] = prog;
          phases[vc] = phase;
          vc++;
        }
      }

      const start = rIdx * samplesPer * 2;
      for (let s = 0; s < SEGMENTS; s++) {
        const cur = start + s * 2;
        const nxt = cur + 2;
        idx[ic++] = cur; idx[ic++] = cur + 1; idx[ic++] = nxt;
        idx[ic++] = nxt; idx[ic++] = cur + 1; idx[ic++] = nxt + 1;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSide', new THREE.BufferAttribute(sides, 1));
    geo.setAttribute('aPath', new THREE.BufferAttribute(aPath, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));

    ribbonMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uGlow: { value: 1.0 }, uPulseSpeed: { value: 1.0 } },
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `
        attribute float aSide;
        attribute float aPath;
        attribute float aPhase;
        varying float vSide;
        varying float vPath;
        varying float vPhase;
        varying vec3 vColor;
        void main() {
          vSide = aSide; vPath = aPath; vPhase = aPhase; vColor = color;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uGlow;
        uniform float uPulseSpeed;
        varying float vSide;
        varying float vPath;
        varying float vPhase;
        varying vec3 vColor;
        void main() {
          float across = clamp(1.0 - abs(vSide), 0.0, 1.0);
          float core = pow(across, 2.2);
          float halo = pow(across, 0.48);
          float p1 = 0.5 + 0.5 * sin(vPath * 1100.0 - uTime * 8.0 * uPulseSpeed + vPhase);
          float p2 = 0.5 + 0.5 * sin(vPath * 72.0 - uTime * 2.2 * uPulseSpeed + vPhase * 1.7);
          float pulse = 0.42 + p1 * 0.22 + p2 * 0.6;
          vec3 c = vColor * (core * 2.0 + halo * 0.42) * pulse * uGlow;
          gl_FragColor = vec4(c, clamp((core * 0.85 + halo * 0.3) * pulse, 0.0, 1.0));
        }
      `,
    });
    ribbonMesh = new THREE.Mesh(geo, ribbonMat);
    scene.add(ribbonMesh);
  };

  // Starfield backdrop
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(3000 * 3);
  for (let i = 0; i < 3000; i++) {
    const r = 160 + (i % 140);
    const th = i * GOLDEN_ANGLE;
    const z = ((i / 3000) * 2 - 1);
    const rr = Math.sqrt(Math.max(0, 1 - z * z));
    starPos[i * 3] = Math.cos(th) * rr * r;
    starPos[i * 3 + 1] = z * r;
    starPos[i * 3 + 2] = Math.sin(th) * rr * r;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: '#dbeafe', size: 0.75, transparent: true, opacity: 0.75 });
  scene.add(new THREE.Points(starGeo, starMat));

  const pointer = new THREE.Vector2();
  const onPointerMove = (e: PointerEvent) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1));
  };
  renderer.domElement.addEventListener('pointermove', onPointerMove);

  const camPt = new THREE.Vector3();
  const lookPt = new THREE.Vector3();
  const upVec = new THREE.Vector3();
  let progress = 0;
  let elapsed = 0;
  let raf = 0;
  let lastT = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastT) * 0.001, 0.05);
    lastT = now;
    elapsed += dt;

    const p = ctx.getParams();
    const paletteKey = String(p.palette ?? 'neon');
    const railCount = Math.round(Number(p.railCount ?? 96));
    const tunnelRadius = Number(p.tunnelRadius ?? 8.2);
    const weave = Number(p.weave ?? 0.16);
    const key = `${paletteKey}:${railCount}:${tunnelRadius.toFixed(1)}:${weave.toFixed(2)}`;
    if (key !== builtKey) {
      builtKey = key;
      buildTunnel(paletteKey, railCount, tunnelRadius, weave);
    }

    if (ribbonMat) {
      ribbonMat.uniforms.uTime.value = elapsed;
      ribbonMat.uniforms.uGlow.value = Number(p.glowStrength ?? 1.05);
      ribbonMat.uniforms.uPulseSpeed.value = Number(p.pulseSpeed ?? 1.0);
    }

    const flightSpeed = Number(p.flightSpeed ?? 12);
    progress = (progress + (dt * flightSpeed) / curve.getLength()) % 1;
    const fIdx = Math.min(SEGMENTS, Math.floor(progress * SEGMENTS));
    curve.getPointAt(progress, camPt);
    curve.getPointAt((progress + 0.03) % 1, lookPt);
    upVec.copy(frames.normals[fIdx]);

    camera.position.copy(camPt)
      .addScaledVector(frames.binormals[fIdx], pointer.x * 2.1)
      .addScaledVector(frames.normals[fIdx], pointer.y * 1.6);
    camera.up.copy(upVec);
    camera.lookAt(lookPt);

    renderer.render(scene, camera);

    if (now - hudTick > 350) {
      hudTick = now;
      ctx.onHudUpdate(`008 星际能量丝带隧道 · ${railCount} 根闭环光轨 · 移动指针偏移航向`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      if (ribbonMesh) {
        ribbonMesh.geometry.dispose();
        ribbonMat?.dispose();
      }
      starGeo.dispose();
      starMat.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 012 - SDF Liquid Metaballs (Raymarching Smooth Union)
// ============================================================================
export function mountSdfLiquidMetaballsScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 45);
  const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uSmoothness: { value: 0.72 },
      uSpeed: { value: 1.0 },
      uHue: { value: 0.56 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime;
      uniform vec2 uRes;
      uniform vec2 uPointer;
      uniform float uSmoothness;
      uniform float uSpeed;
      uniform float uHue;

      float smin(float a, float b, float k) {
        float h = clamp(0.5 + 0.5 * (b - a) / max(0.001, k), 0.0, 1.0);
        return mix(b, a, h) - k * h * (1.0 - h);
      }

      float mapSdf(vec3 p) {
        float t = uTime * uSpeed;
        vec3 c1 = vec3(sin(t) * 1.45, cos(t * 1.3) * 0.9, sin(t * 0.6) * 0.5);
        vec3 c2 = vec3(cos(t * 1.1) * 1.35, sin(t * 0.8) * 1.1, cos(t * 0.7) * 0.6);
        vec3 c3 = vec3(0.0, sin(t * 1.5) * 0.85, cos(t) * 1.25);
        vec3 c4 = vec3(uPointer.x * 2.2, uPointer.y * 1.5, 0.25);
        float d = length(p - c1) - 0.88;
        d = smin(d, length(p - c2) - 0.94, uSmoothness);
        d = smin(d, length(p - c3) - 0.78, uSmoothness);
        d = smin(d, length(p - c4) - 0.75, uSmoothness * 1.1);
        return d;
      }

      vec3 calcNormal(vec3 p) {
        vec2 e = vec2(0.0025, 0.0);
        return normalize(vec3(
          mapSdf(p + e.xyy) - mapSdf(p - e.xyy),
          mapSdf(p + e.yxy) - mapSdf(p - e.yxy),
          mapSdf(p + e.yyx) - mapSdf(p - e.yyx)
        ));
      }

      vec3 palette(float t) {
        return 0.52 + 0.48 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
      }

      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / max(1.0, uRes.y);
        vec3 ro = vec3(0.0, 0.0, 5.2);
        vec3 rd = normalize(vec3(uv, -1.65));
        float dist = 0.0;
        bool hit = false;
        for (int i = 0; i < 72; i++) {
          float d = mapSdf(ro + rd * dist);
          if (d < 0.002) { hit = true; break; }
          if (dist > 14.0) break;
          dist += d;
        }
        vec3 col = mix(vec3(0.02, 0.03, 0.07), vec3(0.06, 0.09, 0.16), 1.0 - length(uv) * 0.7);
        if (hit) {
          vec3 p = ro + rd * dist;
          vec3 n = calcNormal(p);
          vec3 v = -rd;
          vec3 l = normalize(vec3(0.6, 0.85, 0.7));
          float diff = max(dot(n, l), 0.0);
          float spec = pow(max(dot(reflect(-l, n), v), 0.0), 48.0);
          float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
          vec3 irid = palette(uHue + fres * 0.5 + dot(n, vec3(0.2, 0.3, 0.1)));
          col = irid * (0.28 + diff * 0.68) + vec3(1.0) * spec * 0.85 + irid * fres * 0.72;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  scene.add(quad);

  const onPointerMove = (e: PointerEvent) => {
    const rect = renderer.domElement.getBoundingClientRect();
    mat.uniforms.uPointer.value.set(
      ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1),
    );
  };
  renderer.domElement.addEventListener('pointermove', onPointerMove);

  let raf = 0;
  let elapsed = 0;
  let lastT = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastT) * 0.001, 0.05);
    lastT = now;
    elapsed += dt;

    const p = ctx.getParams();
    const sz = renderer.getSize(new THREE.Vector2());
    const pr = renderer.getPixelRatio();
    mat.uniforms.uTime.value = elapsed;
    mat.uniforms.uRes.value.set(sz.x * pr, sz.y * pr);
    mat.uniforms.uSmoothness.value = Number(p.smoothness ?? 0.72);
    mat.uniforms.uSpeed.value = Number(p.speed ?? 1.0);
    mat.uniforms.uHue.value = Number(p.hue ?? 0.56);

    renderer.render(scene, orthoCam);

    if (now - hudTick > 350) {
      hudTick = now;
      ctx.onHudUpdate('012 SDF 液态融合元球 · Polynomial Smooth Union Raymarching · 移动鼠标牵引液滴');
    }
  };
  raf = requestAnimationFrame(animate);
  void camera;

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      quad.geometry.dispose();
      mat.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 027 - Fluid Neon Shader (FBM Domain Warp Contour Isolines)
// ============================================================================
export function mountFluidNeonShaderScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, disposeStage } = createThreeStage(ctx.container, 45);
  const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uPointerInfluence: { value: 0 },
      uWarp: { value: 0.75 },
      uLineDensity: { value: 6.5 },
      uSpeed: { value: 0.85 },
      uNeon: { value: 1.15 },
      uColorA: { value: new THREE.Color('#091326') },
      uColorB: { value: new THREE.Color('#0ea5e9') },
      uColorC: { value: new THREE.Color('#f43f5e') },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime;
      uniform vec2 uPointer;
      uniform float uPointerInfluence;
      uniform float uWarp;
      uniform float uLineDensity;
      uniform float uSpeed;
      uniform float uNeon;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uColorC;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float v = 0.0; float a = 0.5;
        for (int i = 0; i < 5; i++) { v += noise(p) * a; p = mat2(1.72, 1.03, -1.03, 1.72) * p + 0.13; a *= 0.52; }
        return v;
      }
      void main() {
        vec2 uv = vUv * 2.0 - 1.0;
        vec2 pointer = uPointer * 0.75;
        float t = uTime * uSpeed;
        vec2 q = uv;
        q += vec2(fbm(q * 1.7 + t * 0.18), fbm(q * 1.9 - t * 0.16)) * uWarp;
        q += normalize(uv - pointer + 0.0001) * exp(-length(uv - pointer) * 2.4) * 0.22 * uPointerInfluence;
        float field = fbm(q * 2.4 + vec2(t * 0.2, -t * 0.12));
        field += 0.5 * sin((q.x + q.y) * uLineDensity + t * 2.0);
        field += 0.35 * sin(length(q - pointer) * 16.0 - t * 3.0) * uPointerInfluence;
        float bands = smoothstep(0.46, 0.5, abs(sin(field * 4.4)));
        float glow = pow(1.0 - abs(fract(field * 2.0) - 0.5) * 2.0, 5.0);
        float core = exp(-length(uv - pointer) * 3.0) * uPointerInfluence;
        vec3 color = mix(uColorA, uColorB, smoothstep(-0.2, 1.0, field));
        color = mix(color, uColorC, bands * 0.62 + core * 0.35);
        color += (glow + core * 0.8) * uNeon * vec3(0.42, 0.9, 1.0);
        color *= 0.18 + bands * 0.85 + glow * 0.95;
        color += vec3(0.012, 0.016, 0.032);
        float vig = 1.0 - smoothstep(0.25, 1.38, length(uv));
        gl_FragColor = vec4(color * vig, 1.0);
      }
    `,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  scene.add(quad);

  let influenceTarget = 0;
  const onPointerMove = (e: PointerEvent) => {
    const rect = renderer.domElement.getBoundingClientRect();
    mat.uniforms.uPointer.value.set(
      ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1),
    );
    influenceTarget = 1;
  };
  const onPointerLeave = () => {
    influenceTarget = 0;
  };
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerleave', onPointerLeave);

  let raf = 0;
  let elapsed = 0;
  let lastT = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastT) * 0.001, 0.05);
    lastT = now;
    elapsed += dt;

    const p = ctx.getParams();
    mat.uniforms.uTime.value = elapsed;
    mat.uniforms.uWarp.value = Number(p.warp ?? 0.75);
    mat.uniforms.uLineDensity.value = Number(p.lineDensity ?? 6.5);
    mat.uniforms.uSpeed.value = Number(p.speed ?? 0.85);
    mat.uniforms.uNeon.value = Number(p.neon ?? 1.15);
    mat.uniforms.uColorB.value.set(String(p.colorB ?? '#0ea5e9'));
    mat.uniforms.uColorC.value.set(String(p.colorC ?? '#f43f5e'));
    mat.uniforms.uPointerInfluence.value += (influenceTarget - mat.uniforms.uPointerInfluence.value) * Math.min(1, dt * 5);

    renderer.render(scene, orthoCam);

    if (now - hudTick > 350) {
      hudTick = now;
      ctx.onHudUpdate('027 流体霓虹等高线着器 · 5层 FBM Domain Warp + 指针波纹扭曲');
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      quad.geometry.dispose();
      mat.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 028 - Gold Triangle Particle Sphere
// ============================================================================
export function mountGoldParticleSphereScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 42);
  scene.background = new THREE.Color('#050507');
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.35,
    pitch: 0.16,
    distance: 7.4,
    minDistance: 4.2,
    maxDistance: 14,
  });

  const TRI_COUNT = 2200;
  const positions = new Float32Array(TRI_COUNT * 9);
  const dirs = new Float32Array(TRI_COUNT * 9);
  const seeds = new Float32Array(TRI_COUNT * 3);
  const scales = new Float32Array(TRI_COUNT * 3);
  const barys = new Float32Array(TRI_COUNT * 9);
  const triLocal = [
    [0, 1],
    [-0.8660254, -0.5],
    [0.8660254, -0.5],
  ];

  for (let i = 0; i < TRI_COUNT; i++) {
    const u = (i + 0.5) / TRI_COUNT;
    const phi = Math.acos(1 - 2 * u);
    const th = GOLDEN_ANGLE * i;
    const dx = Math.cos(th) * Math.sin(phi);
    const dy = Math.cos(phi);
    const dz = Math.sin(th) * Math.sin(phi);
    const s = 0.65 + ((i * 73) % 100) / 140;
    const sd = ((i * 19937) % 1000) / 1000;

    for (let v = 0; v < 3; v++) {
      const vi = i * 3 + v;
      positions[vi * 3] = triLocal[v][0];
      positions[vi * 3 + 1] = triLocal[v][1];
      positions[vi * 3 + 2] = 0;
      dirs[vi * 3] = dx;
      dirs[vi * 3 + 1] = dy;
      dirs[vi * 3 + 2] = dz;
      seeds[vi] = sd;
      scales[vi] = s;
      barys[vi * 3] = v === 0 ? 1 : 0;
      barys[vi * 3 + 1] = v === 1 ? 1 : 0;
      barys[vi * 3 + 2] = v === 2 ? 1 : 0;
    }
  }

  const facetGeo = new THREE.BufferGeometry();
  facetGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  facetGeo.setAttribute('aNormalDirection', new THREE.BufferAttribute(dirs, 3));
  facetGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  facetGeo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  facetGeo.setAttribute('aBarycentric', new THREE.BufferAttribute(barys, 3));

  const facetMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uRadius: { value: 2.2 },
      uFacetSize: { value: 0.082 },
      uFacetScale: { value: 1.0 },
      uGoldCoverage: { value: 0.52 },
      uWaveAmplitude: { value: 0.24 },
      uWaveSpeed: { value: 1.0 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uRadius;
      uniform float uFacetSize;
      uniform float uFacetScale;
      uniform float uGoldCoverage;
      uniform float uWaveAmplitude;
      uniform float uWaveSpeed;
      attribute vec3 aNormalDirection;
      attribute float aSeed;
      attribute float aScale;
      attribute vec3 aBarycentric;
      varying vec3 vBarycentric;
      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPosition;
      varying float vGold;
      void main() {
        vec3 direction = normalize(aNormalDirection);
        float time = uTime * uWaveSpeed;
        float pattern = (sin(direction.y * 8.2 + time * 0.74) + sin((direction.x * 0.7 + direction.z) * 10.4 - time * 0.52) + sin((direction.x - direction.y * 0.35 + direction.z * 0.48) * 13.0 + time * 0.31)) / 3.0;
        float threshold = mix(0.62, -0.62, uGoldCoverage);
        float gold = smoothstep(threshold - 0.14, threshold + 0.14, pattern);
        float pulse = 0.5 + 0.5 * sin(time * mix(1.4, 2.2, aSeed) + aSeed * 31.4 + dot(direction, vec3(4.0, 7.0, 5.0)));
        float lift = uWaveAmplitude * (gold * mix(0.28, 1.0, pulse) + pattern * 0.18);
        vec3 refUp = abs(direction.y) > 0.94 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        vec3 tangent = normalize(cross(refUp, direction));
        vec3 bitangent = normalize(cross(direction, tangent));
        float spin = aSeed * 6.2831853 + time * mix(0.08, 0.22, aSeed);
        mat2 rot = mat2(cos(spin), -sin(spin), sin(spin), cos(spin));
        vec2 local = rot * position.xy * uFacetSize * uFacetScale * aScale;
        vec3 shellPos = direction * (uRadius + lift) + tangent * local.x + bitangent * local.y;
        vec4 worldPos = modelMatrix * vec4(shellPos, 1.0);
        vColor = mix(vec3(0.03, 0.032, 0.038), mix(vec3(0.45, 0.27, 0.04), vec3(1.0, 0.74, 0.22), 0.35 + aSeed * 0.5), gold);
        vBarycentric = aBarycentric;
        vGold = gold;
        vWorldNormal = normalize(mat3(modelMatrix) * direction);
        vWorldPosition = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec3 vBarycentric;
      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPosition;
      varying float vGold;
      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(cameraPosition - vWorldPosition);
        vec3 l = normalize(vec3(2.6, 3.8, 4.2) - vWorldPosition);
        float dif = max(dot(n, l), 0.0);
        float spec = pow(max(dot(n, normalize(l + v)), 0.0), mix(18.0, 52.0, vGold));
        float rim = pow(1.0 - max(dot(n, v), 0.0), 2.3);
        float nearEdge = min(min(vBarycentric.x, vBarycentric.y), vBarycentric.z);
        float edge = 1.0 - smoothstep(0.03, 0.09, nearEdge);
        vec3 col = vColor * (0.36 + dif * 0.72) + vec3(1.0, 0.76, 0.28) * spec * (0.18 + vGold * 0.74) + mix(vec3(0.1), vec3(0.95, 0.6, 0.14), vGold) * rim * 0.35 + mix(vec3(0.1), vec3(1.0, 0.75, 0.26), vGold) * edge * (0.12 + vGold * 0.28);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const coreGeo = new THREE.SphereGeometry(2.04, 48, 48);
  const coreMat = new THREE.MeshBasicMaterial({ color: '#07080c' });
  const wireGeo = new THREE.IcosahedronGeometry(2.58, 2);
  const wireMat = new THREE.MeshBasicMaterial({ color: '#c88c32', wireframe: true, transparent: true, opacity: 0.16 });

  const sphereGroup = new THREE.Group();
  sphereGroup.add(new THREE.Mesh(coreGeo, coreMat), new THREE.Mesh(facetGeo, facetMat), new THREE.Mesh(wireGeo, wireMat));
  scene.add(sphereGroup);

  let raf = 0;
  let elapsed = 0;
  let lastT = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastT) * 0.001, 0.05);
    lastT = now;
    elapsed += dt;

    const p = ctx.getParams();
    facetMat.uniforms.uTime.value = elapsed;
    facetMat.uniforms.uGoldCoverage.value = Number(p.goldCoverage ?? 0.52);
    facetMat.uniforms.uWaveAmplitude.value = Number(p.waveAmplitude ?? 0.24);
    facetMat.uniforms.uWaveSpeed.value = Number(p.waveSpeed ?? 1.0);
    facetMat.uniforms.uFacetScale.value = Number(p.facetScale ?? 1.0);
    sphereGroup.rotation.y += dt * 0.12;

    orbit.step(dt, 0);
    renderer.render(scene, camera);

    if (now - hudTick > 350) {
      hudTick = now;
      ctx.onHudUpdate(`028 黑金三角面片粒子球 · ${TRI_COUNT} 实例化黄金三角翼片 + 程序化大陆遮罩`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      orbit.dispose();
      facetGeo.dispose();
      facetMat.dispose();
      coreGeo.dispose();
      coreMat.dispose();
      wireGeo.dispose();
      wireMat.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 029 - Resonance Pendulum Lab (17 Forced Damped Harmonic Oscillators)
// ============================================================================
export function mountResonancePendulumScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 44);
  scene.background = new THREE.Color('#050811');
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.2,
    pitch: 0.12,
    distance: 10.6,
    minDistance: 5,
    maxDistance: 20,
  });

  scene.add(new THREE.AmbientLight('#cbd5e1', 0.65));
  const dir = new THREE.DirectionalLight('#ffffff', 1.45);
  dir.position.set(5, 8, 6);
  scene.add(dir);

  const COUNT = 17;
  const G_EFF = 64;
  const root = new THREE.Group();
  root.position.y = 1.6;
  scene.add(root);

  const beamGeo = new THREE.BoxGeometry(7.6, 0.1, 0.16);
  const beamMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.7, roughness: 0.3 });
  root.add(new THREE.Mesh(beamGeo, beamMat));

  const cylGeo = new THREE.CylinderGeometry(0.015, 0.015, 1, 8);
  const bobGeo = new THREE.SphereGeometry(0.145, 22, 22);
  const barGeo = new THREE.BoxGeometry(0.24, 1, 0.14);
  const hotColor = new THREE.Color('#fff1a8');

  const pendulums = Array.from({ length: COUNT }, (_, i) => {
    const ratio = i / (COUNT - 1);
    const length = THREE.MathUtils.lerp(3.05, 1.05, ratio);
    const fn = Math.sqrt(G_EFF / length) / (Math.PI * 2);
    const baseColor = new THREE.Color(`hsl(${188 + ratio * 145}, 88%, ${54 + Math.sin(ratio * Math.PI) * 9}%)`);
    const x = (i - (COUNT - 1) / 2) * 0.43;

    const swing = new THREE.Group();
    swing.position.set(x, 0, 0);

    const rodMat = new THREE.MeshBasicMaterial({ color: '#64748b' });
    const rod = new THREE.Mesh(cylGeo, rodMat);
    rod.scale.y = length;
    rod.position.y = -length * 0.5;

    const bobMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      emissive: baseColor,
      emissiveIntensity: 0.12,
      metalness: 0.35,
      roughness: 0.25,
    });
    const bob = new THREE.Mesh(bobGeo, bobMat);
    bob.position.y = -length;

    swing.add(rod, bob);
    root.add(swing);

    const barMat = new THREE.MeshBasicMaterial({ color: baseColor, transparent: true, opacity: 0.72 });
    const bar = new THREE.Mesh(barGeo, barMat);
    bar.position.set(x, -3.55, 0);
    root.add(bar);

    return { fn, baseColor, swing, bobMat, rodMat, bar, barMat, angle: 0, vel: 0, resp: 0 };
  });

  let raf = 0;
  let simTime = 0;
  let lastT = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastT) * 0.001, 0.025);
    lastT = now;

    const p = ctx.getParams();
    const timeScale = Number(p.timeScale ?? 1.0);
    const sdt = dt * timeScale;
    simTime += sdt;

    const sweep = Boolean(p.frequencySweep ?? false);
    const driveFreq = sweep
      ? THREE.MathUtils.lerp(0.55, 1.45, (Math.sin((simTime / 12) * Math.PI * 2 - Math.PI / 2) + 1) * 0.5)
      : Number(p.driveFrequency ?? 0.96);
    const driveStrength = Number(p.driveStrength ?? 14);
    const damping = Number(p.dampingRatio ?? 0.045);
    const driveOmega = Math.PI * 2 * driveFreq;

    for (const d of pendulums) {
      const wn = Math.PI * 2 * d.fn;
      const drive = Math.sin(simTime * driveOmega) * driveStrength;
      const acc = drive - 2 * damping * wn * d.vel - wn * wn * d.angle;
      d.vel += acc * sdt;
      d.angle = THREE.MathUtils.clamp(d.angle + d.vel * sdt, -0.92, 0.92);
      d.resp = THREE.MathUtils.damp(d.resp, Math.min(1, Math.abs(d.angle) / 0.72), 5, sdt);
      d.swing.rotation.z = d.angle;

      const bh = 0.05 + d.resp * 0.92;
      d.bar.scale.y = bh;
      d.bar.position.y = -3.75 + bh * 0.5;

      const match = Math.exp(-Math.pow(driveFreq - d.fn, 2) * 70);
      const heat = Math.min(1, d.resp * 0.72 + match * d.resp * 0.55);
      d.bobMat.color.copy(d.baseColor).lerp(hotColor, heat * 0.58);
      d.bobMat.emissiveIntensity = 0.08 + heat * 0.85;
    }

    orbit.step(dt, 0);
    renderer.render(scene, camera);

    if (now - hudTick > 250) {
      hudTick = now;
      ctx.onHudUpdate(`029 机械受迫共振摆阵列 · 17 阶固有频率 · 当前驱动频率 f = ${driveFreq.toFixed(2)} Hz`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    reset: () => {
      simTime = 0;
      pendulums.forEach((d) => {
        d.angle = 0;
        d.vel = 0;
        d.resp = 0;
      });
    },
    dispose: () => {
      cancelAnimationFrame(raf);
      orbit.dispose();
      beamGeo.dispose(); beamMat.dispose();
      cylGeo.dispose(); bobGeo.dispose(); barGeo.dispose();
      pendulums.forEach((d) => {
        d.bobMat.dispose();
        d.rodMat.dispose();
        d.barMat.dispose();
      });
      disposeStage();
    },
  };
}

// ============================================================================
// 032 - Parametric Jellyfish (Canvas2D Bioluminescent Trig Swarm)
// ============================================================================
export function mountParametricJellyfishScene(ctx: SceneRunContext): ActiveSceneHandle {
  const canvas = document.createElement('canvas');
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  ctx.container.innerHTML = '';
  ctx.container.appendChild(canvas);

  const c2d = canvas.getContext('2d')!;
  let width = 1;
  let height = 1;
  let dpr = 1;

  const resize = () => {
    const r = ctx.container.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, r.width);
    height = Math.max(1, r.height);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    c2d.fillStyle = '#050505';
    c2d.fillRect(0, 0, width, height);
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(ctx.container);

  let raf = 0;
  let hudTick = 0;

  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const p = ctx.getParams();
    const points = Math.round(Number(p.points ?? 12000));
    const scale = Number(p.scale ?? 1.0);
    const speed = Number(p.speed ?? 1.0);
    const brightness = Number(p.brightness ?? 0.8);
    const trail = Number(p.trail ?? 0.26);

    const t = now * 0.0009 * speed;
    const cx = width * 0.5;
    const cy = height * 0.5;
    const s = Math.min(width, height) * 0.68 * scale;

    c2d.fillStyle = `rgba(0, 0, 0, ${trail})`;
    c2d.fillRect(0, 0, width, height);
    c2d.fillStyle = `rgba(225, 244, 255, ${brightness})`;

    for (let i = points; i > 0; i--) {
      const y = i / 235;
      const k = 4 * Math.cos(i / 21);
      const e = y / 8 - 20;
      const d = Math.hypot(k, e);
      const c = d - t * Math.PI;
      const q = 3 * Math.sin(k * 2) + 0.3 / Math.max(0.08, Math.abs(k)) + Math.sin(y / 19) * k * (9 + 2 * Math.sin(e * 14 - d * 3 + t * 2));
      const px = (q + 50 * Math.cos(c)) / 400;
      const py = (q * Math.sin(c) + d * 39 - 475) / 400;
      const sx = cx + px * s;
      const sy = cy + (py - 0.469) * s;
      const rad = k * k > 15 ? 1.35 : 0.72;
      c2d.globalAlpha = 0.24 + Math.min(0.7, Math.abs(k) / 8);
      c2d.fillRect(sx - rad, sy - rad, rad * 2, rad * 2);
    }
    c2d.globalAlpha = 1;

    if (now - hudTick > 400) {
      hudTick = now;
      ctx.onHudUpdate(`032 参数化水母点阵 · ${points.toLocaleString()} 三角耦合数学光点 · 极简余晖拖尾`);
    }
  };
  raf = requestAnimationFrame(draw);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.remove();
    },
  };
}
