import * as THREE from 'three';
import {
  attachOrbitCamera,
  createThreeStage,
  type ActiveSceneHandle,
  type SceneRunContext,
} from './web3dEnginesA';
import {
  FULLSCREEN_QUAD_VERT,
  SIMPLEX_3D_GLSL,
  createPingPongTargets,
  mountCanvas2DStage,
  seedRenderTarget,
} from './web3dShared';

// ============================================================================
// 006 - Ethereal Cosmic Nebula (5-Filament Curl Noise Volume)
// ============================================================================
export function mountCosmicNebulaScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 42);
  scene.background = new THREE.Color('#010005');
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: -0.28,
    pitch: 0.14,
    distance: 12.5,
    minDistance: 4.5,
    maxDistance: 26,
  });

  const COUNT = 120000;
  const FILAMENTS = 5;
  let seed = 606 + 0x6d2b79f5;
  const rand = () => {
    seed += 0x6d2b79f5;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };

  const pos = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    const arm = Math.floor(rand() * FILAMENTS);
    const radius = Math.pow(rand(), 0.62) * 7.2;
    const angle = radius * 1.14 + (arm / FILAMENTS) * Math.PI * 2 + (rand() - 0.5) * 0.48;
    const tube = 0.12 + radius * 0.045;
    const bandLift = Math.sin(angle * 1.8 + arm * 0.7) * (0.22 + radius * 0.035);
    const vertical = (rand() + rand() + rand() - 1.5) * tube * 1.6 + bandLift;
    const lateral = (rand() + rand() + rand() - 1.5) * tube;
    const depth = (rand() + rand() + rand() - 1.5) * tube * 1.9;
    pos[i * 3] = Math.cos(angle) * radius + Math.cos(angle + Math.PI * 0.5) * lateral;
    pos[i * 3 + 1] = vertical;
    pos[i * 3 + 2] = Math.sin(angle) * radius * 0.62 + Math.sin(angle + Math.PI * 0.5) * lateral + depth;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const uniforms = {
    uTime: { value: 0 },
    uNoiseScale: { value: 0.18 },
    uFlowSpeed: { value: 0.18 },
    uTwist: { value: 0.35 },
    uOpacity: { value: 0.2 },
    uParticleSize: { value: 3.6 },
    uRibbonLength: { value: 1.15 },
    uColor1: { value: new THREE.Color('#ff0055') },
    uColor2: { value: new THREE.Color('#00ffee') },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime, uNoiseScale, uFlowSpeed, uTwist, uOpacity, uParticleSize, uRibbonLength;
      uniform vec3 uColor1, uColor2;
      varying float vAlpha, vCore;
      varying vec3 vColor;
      varying vec2 vScreenVelocity;
      ${SIMPLEX_3D_GLSL}
      vec3 snoiseVec3(vec3 x) {
        return vec3(
          snoise(x),
          snoise(vec3(x.y - 19.1, x.z + 33.4, x.x + 47.2)),
          snoise(vec3(x.z + 74.2, x.x - 124.5, x.y + 99.4))
        );
      }
      vec3 curlNoise(vec3 p) {
        const float e = 0.1;
        vec3 px0 = snoiseVec3(p - vec3(e,0,0)), px1 = snoiseVec3(p + vec3(e,0,0));
        vec3 py0 = snoiseVec3(p - vec3(0,e,0)), py1 = snoiseVec3(p + vec3(0,e,0));
        vec3 pz0 = snoiseVec3(p - vec3(0,0,e)), pz1 = snoiseVec3(p + vec3(0,0,e));
        return vec3(py1.z - py0.z - pz1.y + pz0.y, pz1.x - pz0.x - px1.z + px0.z, px1.y - px0.y - py1.x + py0.x) * (0.5 / e);
      }
      void main() {
        vec3 p = position;
        vec3 flow = curlNoise(p * uNoiseScale + uTime * uFlowSpeed);
        float speed = length(flow);
        float angle = uTime * uTwist / (length(p.xy) + 1.0);
        float s = sin(angle), c = cos(angle);
        p.xy = mat2(c, -s, s, c) * p.xy;
        p += flow * (0.22 + uRibbonLength * 0.08);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vec4 projV = projectionMatrix * modelViewMatrix * vec4(p + flow * (0.12 + uRibbonLength * 0.12), 1.0);
        vScreenVelocity = (gl_Position.w > 0.01 && projV.w > 0.01) ? (projV.xy / projV.w) - (gl_Position.xy / gl_Position.w) : vec2(0.0);
        float coreWeight = 1.0 - smoothstep(1.2, 7.4, length(position));
        gl_PointSize = clamp(uParticleSize * (15.0 / max(-mv.z, 1.0)) * mix(0.72, 1.45, coreWeight), 1.0, 8.5);
        float colorMix = smoothstep(0.35, 2.75, speed) * 0.66 + coreWeight * 0.22;
        vColor = mix(uColor2, uColor1, pow(clamp(colorMix, 0.0, 1.0), 1.25));
        float radialFade = 1.0 - smoothstep(6.2, 8.8, length(p));
        float depthFade = exp(-pow(abs(mv.z) * 0.035, 2.0));
        vCore = coreWeight;
        vAlpha = uOpacity * radialFade * depthFade * mix(0.78, 1.45, coreWeight);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uRibbonLength;
      varying float vAlpha, vCore;
      varying vec3 vColor;
      varying vec2 vScreenVelocity;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float speed2D = length(vScreenVelocity);
        if (speed2D > 0.0001) {
          vec2 dir = normalize(vScreenVelocity);
          vec2 tanv = vec2(-dir.y, dir.x);
          float stretch = clamp(1.0 + speed2D * 28.0 * uRibbonLength, 1.0, 3.8);
          uv = dir * dot(uv, dir) + tanv * (dot(uv, tanv) * stretch);
        }
        float dist = length(uv);
        if (dist > 0.5) discard;
        float halo = smoothstep(0.5, 0.0, dist);
        float core = smoothstep(0.18, 0.0, dist);
        vec3 col = vColor * (halo * 0.5 + core * (1.5 + vCore * 0.7));
        gl_FragColor = vec4(col, vAlpha * (halo * 0.34 + core * 1.1));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.rotation.set(0.18, -0.28, -0.06);
  points.frustumCulled = false;
  scene.add(points);

  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;
  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.05);
    lastNow = now;
    const p = ctx.getParams();
    uniforms.uTime.value += dt;
    uniforms.uNoiseScale.value = Number(p.noiseScale ?? 0.18);
    uniforms.uFlowSpeed.value = Number(p.flowSpeed ?? 0.18);
    uniforms.uTwist.value = Number(p.twist ?? 0.35);
    uniforms.uOpacity.value = Number(p.opacity ?? 0.2);
    uniforms.uParticleSize.value = Number(p.particleSize ?? 3.6);
    uniforms.uRibbonLength.value = Number(p.ribbonLength ?? 1.15);
    uniforms.uColor1.value.set(String(p.color1 ?? '#ff0055'));
    uniforms.uColor2.value.set(String(p.color2 ?? '#00ffee'));

    orbit.step(dt, 0.05);
    renderer.render(scene, camera);
    if (now - hudTick > 400) {
      hudTick = now;
      ctx.onHudUpdate(`120,000 粒子 5 臂 Curl-Noise 星云体积场 · 涡旋扭曲 ${uniforms.uTwist.value.toFixed(2)}`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose() {
      cancelAnimationFrame(raf);
      geo.dispose();
      mat.dispose();
      orbit.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 007 - Relativistic Black Hole (Doppler Disk + Photon Ring + Polar Jets)
// ============================================================================
export function mountRelativisticBlackHoleScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 42);
  camera.near = 0.05;
  camera.far = 150;
  camera.updateProjectionMatrix();
  scene.background = new THREE.Color('#000005');
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.35,
    pitch: 0.28,
    distance: 14.5,
    minDistance: 2.8,
    maxDistance: 42,
  });

  const STAR_COUNT = 26000;
  const MAX_DISK = 220000;
  const JET_COUNT = 12000;
  const PHOTON_COUNT = 8000;

  const starPos = new Float32Array(STAR_COUNT * 3);
  const starSize = new Float32Array(STAR_COUNT);
  const starCol = new Float32Array(STAR_COUNT * 3);
  for (let i = 0; i < STAR_COUNT; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    const r = 28 + Math.random() * 52;
    starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    starPos[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th);
    starPos[i * 3 + 2] = r * Math.cos(ph);
    starSize[i] = 0.3 + Math.random() * 0.7;
    const t = Math.random();
    if (t < 0.12) {
      starCol[i * 3] = 0.55; starCol[i * 3 + 1] = 0.78; starCol[i * 3 + 2] = 1.0;
    } else if (t < 0.65) {
      const v = 0.8 + Math.random() * 0.2;
      starCol[i * 3] = v; starCol[i * 3 + 1] = v; starCol[i * 3 + 2] = v * 0.92;
    } else {
      starCol[i * 3] = 1.0; starCol[i * 3 + 1] = 0.62; starCol[i * 3 + 2] = 0.26;
    }
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('aStarSize', new THREE.BufferAttribute(starSize, 1));
  starGeo.setAttribute('aStarColor', new THREE.BufferAttribute(starCol, 3));
  const starMat = new THREE.ShaderMaterial({
    vertexShader: `attribute float aStarSize; attribute vec3 aStarColor; varying vec3 vC; void main(){ vC=aStarColor; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=clamp(aStarSize*(18.0/-mv.z),1.0,3.2); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vC; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5)discard; float a=smoothstep(0.5,0.0,d); gl_FragColor=vec4(vC,a*0.85); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  scene.add(new THREE.Points(starGeo, starMat));

  const horizonGeo = new THREE.SphereGeometry(1.0, 48, 48);
  const horizonMat = new THREE.MeshBasicMaterial({ color: '#000000' });
  scene.add(new THREE.Mesh(horizonGeo, horizonMat));

  const photonPos = new Float32Array(PHOTON_COUNT * 3);
  const photonSize = new Float32Array(PHOTON_COUNT);
  const photonCol = new Float32Array(PHOTON_COUNT * 3);
  for (let i = 0; i < PHOTON_COUNT; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = 1.06 + Math.pow(Math.random(), 1.4) * 0.34;
    photonPos[i * 3] = Math.cos(a) * rad;
    photonPos[i * 3 + 1] = (Math.random() - 0.5) * 0.035;
    photonPos[i * 3 + 2] = Math.sin(a) * rad;
    const heat = Math.pow(1 - Math.min(1, (rad - 1.06) / 0.34), 0.65);
    photonSize[i] = 0.25 + Math.random() * 0.35 + heat * 0.2;
    photonCol[i * 3] = 1.0;
    photonCol[i * 3 + 1] = 0.36 + heat * 0.25;
    photonCol[i * 3 + 2] = 0.06 + heat * 0.14;
  }
  const photonGeo = new THREE.BufferGeometry();
  photonGeo.setAttribute('position', new THREE.BufferAttribute(photonPos, 3));
  photonGeo.setAttribute('aStarSize', new THREE.BufferAttribute(photonSize, 1));
  photonGeo.setAttribute('aStarColor', new THREE.BufferAttribute(photonCol, 3));
  const photonPoints = new THREE.Points(photonGeo, starMat);
  scene.add(photonPoints);

  const diskRadii = new Float32Array(MAX_DISK);
  const diskAngles = new Float32Array(MAX_DISK);
  const diskHeights = new Float32Array(MAX_DISK);
  const diskRandoms = new Float32Array(MAX_DISK);
  for (let i = 0; i < MAX_DISK; i++) {
    const r = 1.6 + 7.4 * Math.pow(Math.random(), 1.5);
    diskRadii[i] = r;
    diskAngles[i] = Math.random() * Math.PI * 2;
    diskHeights[i] = (Math.random() * 2 - 1) * r * 0.05;
    diskRandoms[i] = Math.random();
  }
  const diskGeo = new THREE.BufferGeometry();
  diskGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_DISK * 3), 3));
  diskGeo.setAttribute('aRadius', new THREE.BufferAttribute(diskRadii, 1));
  diskGeo.setAttribute('aAngle', new THREE.BufferAttribute(diskAngles, 1));
  diskGeo.setAttribute('aHeight', new THREE.BufferAttribute(diskHeights, 1));
  diskGeo.setAttribute('aRandom', new THREE.BufferAttribute(diskRandoms, 1));
  diskGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 11);

  const diskUniforms = {
    uTime: { value: 0 },
    uDopplerStrength: { value: 0.52 },
    uCameraPos: { value: new THREE.Vector3() },
  };
  const diskMat = new THREE.ShaderMaterial({
    uniforms: diskUniforms,
    vertexShader: /* glsl */ `
      uniform float uTime, uDopplerStrength;
      uniform vec3 uCameraPos;
      attribute float aRadius, aAngle, aHeight, aRandom;
      varying vec3 vColor;
      varying float vAlpha, vBrightness;
      void main() {
        float ang = aAngle + uTime * (0.75 / sqrt(max(aRadius, 0.1)));
        float infall = fract(aRandom * 5.13 + uTime * (0.014 / (aRadius * 0.6 + 0.3)));
        float r = max(1.6, aRadius - infall * (aRadius - 1.6) * 0.85);
        float turb = (1.0 - (r - 1.6) / 7.4 * 0.6) * 0.11;
        float n = aRandom * 6.28318;
        vec3 p = vec3(cos(ang) * r + sin(uTime * 0.9 + n * 1.7) * turb, aHeight, sin(ang) * r + cos(uTime * 1.25 + n * 2.3) * turb);
        vec3 vel = normalize(vec3(-sin(ang), 0.0, cos(ang)));
        float dop = dot(vel, normalize(uCameraPos - p));
        float ct = clamp((r - 1.6) / 7.4, 0.0, 1.0);
        vec3 col = ct < 0.2 ? mix(vec3(1.0, 0.72, 0.38), vec3(1.0, 0.34, 0.04), ct / 0.2)
                            : mix(vec3(1.0, 0.34, 0.04), vec3(0.25, 0.03, 0.005), (ct - 0.2) / 0.8);
        float dopFactor = 1.0 + dop * uDopplerStrength * 0.58;
        float beam = clamp(pow(max(dopFactor, 0.08), 2.1), 0.18, 2.25);
        col = dop > 0.0 ? mix(col, vec3(0.5, 0.68, 0.92), dop * uDopplerStrength * 0.42)
                        : mix(col, vec3(0.72, 0.18, 0.02), abs(dop) * uDopplerStrength * 0.55);
        col *= beam;
        float innerGlow = exp(-ct * 10.5) * 0.52;
        float band = exp(-pow((ct - 0.18) / 0.16, 2.0));
        col += vec3(1.0, 0.58, 0.18) * innerGlow * (0.42 + beam * 0.24) + vec3(1.0, 0.36, 0.05) * band * 0.42;
        vColor = col;
        float sv = 0.3 + fract(aRandom * 777.3) * 0.7;
        vAlpha = sv * (1.0 - smoothstep(0.76, 1.0, ct)) * (0.012 + innerGlow * 0.011 + band * 0.016) * mix(0.45, 1.2, dop * 0.5 + 0.5);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float rawSize = (0.9 + sv * 1.2) * (14.0 / max(-mv.z, 0.5)) * max(pow(max(dopFactor, 0.1), 0.85), 0.55);
        gl_PointSize = min(rawSize, 6.2);
        vBrightness = clamp(rawSize / max(gl_PointSize, 0.1), 1.0, 2.2);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha, vBrightness;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d2 = dot(uv, uv);
        if (d2 > 0.25) discard;
        float soft = exp(-d2 * 14.0);
        gl_FragColor = vec4(min(vColor, vec3(2.0, 1.15, 0.72)), vAlpha * soft * vBrightness);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const diskPoints = new THREE.Points(diskGeo, diskMat);
  diskPoints.frustumCulled = false;
  scene.add(diskPoints);

  const totalJet = JET_COUNT * 2;
  const jetSpeeds = new Float32Array(totalJet);
  const jetAngles = new Float32Array(totalJet);
  const jetPhases = new Float32Array(totalJet);
  const jetDirs = new Float32Array(totalJet);
  for (let i = 0; i < totalJet; i++) {
    jetSpeeds[i] = 0.4 + Math.random() * 0.9;
    jetAngles[i] = Math.random() * Math.PI * 2;
    jetPhases[i] = Math.random();
    jetDirs[i] = i < JET_COUNT ? 1 : -1;
  }
  const jetGeo = new THREE.BufferGeometry();
  jetGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(totalJet * 3), 3));
  jetGeo.setAttribute('aSpeed', new THREE.BufferAttribute(jetSpeeds, 1));
  jetGeo.setAttribute('aAngle', new THREE.BufferAttribute(jetAngles, 1));
  jetGeo.setAttribute('aPhase', new THREE.BufferAttribute(jetPhases, 1));
  jetGeo.setAttribute('aDir', new THREE.BufferAttribute(jetDirs, 1));
  const jetUniforms = {
    uTime: { value: 0 },
    uJetIntensity: { value: 0.48 },
    uJetSpread: { value: 0.13 },
  };
  const jetMat = new THREE.ShaderMaterial({
    uniforms: jetUniforms,
    vertexShader: /* glsl */ `
      uniform float uTime, uJetIntensity, uJetSpread;
      attribute float aSpeed, aAngle, aPhase, aDir;
      varying float vFade;
      ${SIMPLEX_3D_GLSL}
      void main() {
        float prog = fract(aPhase + aSpeed * uTime * 0.32);
        float h = prog * 18.0 * aDir;
        float spread = prog * uJetSpread * 11.0;
        vec3 np = vec3(cos(aAngle), h * 0.5, sin(aAngle)) + uTime;
        vec3 p = vec3(cos(aAngle) * spread + snoise(np * 2.0) * spread * 0.5, h, sin(aAngle) * spread + snoise(np * 3.0 + 100.0) * spread * 0.5);
        vFade = smoothstep(0.0, 0.1, prog) * pow(1.0 - prog, 2.35) * uJetIntensity;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(5.2 * (10.0 / max(-mv.z, 0.5)) * (0.35 + vFade), 1.0, 9.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float a = exp(-pow(d * 2.5, 2.0)) * vFade * 0.38;
        vec3 col = mix(vec3(0.08, 0.28, 0.85), vec3(0.62, 0.82, 1.0), pow(vFade, 0.55));
        gl_FragColor = vec4(col * 0.95, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const jetPoints = new THREE.Points(jetGeo, jetMat);
  jetPoints.frustumCulled = false;
  scene.add(jetPoints);

  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;
  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.05);
    lastNow = now;
    const p = ctx.getParams();
    const density = THREE.MathUtils.clamp(Number(p.diskDensity ?? 0.55), 0.12, 1.0);
    diskUniforms.uTime.value += dt;
    diskUniforms.uDopplerStrength.value = Number(p.dopplerStrength ?? 0.52);
    diskUniforms.uCameraPos.value.copy(camera.position);
    diskGeo.setDrawRange(0, Math.floor(MAX_DISK * density));
    jetUniforms.uTime.value = diskUniforms.uTime.value;
    jetUniforms.uJetIntensity.value = Number(p.jetIntensity ?? 0.48);
    jetUniforms.uJetSpread.value = Number(p.jetSpread ?? 0.13);
    photonPoints.rotation.y += dt * 0.28;
    orbit.step(dt, 0.08);
    renderer.render(scene, camera);

    if (now - hudTick > 400) {
      hudTick = now;
      ctx.onHudUpdate(
        `吸积盘 ${Math.floor(MAX_DISK * density).toLocaleString()} 粒子 · 多普勒聚束 ${diskUniforms.uDopplerStrength.value.toFixed(2)} · 相对论双极喷流`,
      );
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose() {
      cancelAnimationFrame(raf);
      starGeo.dispose(); starMat.dispose();
      horizonGeo.dispose(); horizonMat.dispose();
      photonGeo.dispose();
      diskGeo.dispose(); diskMat.dispose();
      jetGeo.dispose(); jetMat.dispose();
      orbit.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 009 - Fluid Cursor Field (Interactive Ping-Pong Oil/Chrome Ripple)
// ============================================================================
export function mountFluidCursorFieldScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 45);
  const TRAIL_SIZE = 512;
  let targets = createPingPongTargets(TRAIL_SIZE, true);
  let idx = 0;

  const trailScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const trailUniforms = {
    uPrevTrail: { value: targets[0].texture },
    uPointer: { value: new THREE.Vector2(0.5, 0.5) },
    uPrevPointer: { value: new THREE.Vector2(0.5, 0.5) },
    uVelocity: { value: new THREE.Vector2(0, 0) },
    uTexel: { value: new THREE.Vector2(1 / TRAIL_SIZE, 1 / TRAIL_SIZE) },
    uAspect: { value: 1.6 },
    uTime: { value: 0 },
    uDelta: { value: 0.016 },
    uDistortionStrength: { value: 1.2 },
    uDrag: { value: 0 },
    uForce: { value: 0 },
    uFluidDecay: { value: 0.85 },
    uRippleRadius: { value: 0.08 },
    uTrailPersistence: { value: 0.86 },
  };
  const trailMat = new THREE.ShaderMaterial({
    uniforms: trailUniforms,
    vertexShader: FULLSCREEN_QUAD_VERT,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D uPrevTrail;
      uniform vec2 uPointer, uPrevPointer, uVelocity, uTexel;
      uniform float uAspect, uTime, uDelta, uDistortionStrength, uDrag, uForce, uFluidDecay, uRippleRadius, uTrailPersistence;
      float distSeg(vec2 p, vec2 a, vec2 b) {
        vec2 ab = b - a;
        float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 0.00001), 0.0, 1.0);
        return length(p - (a + ab * t));
      }
      vec4 sampleTrail(vec2 uv) {
        return texture2D(uPrevTrail, uv) * 0.52
          + texture2D(uPrevTrail, uv + vec2(uTexel.x, 0.0)) * 0.12
          + texture2D(uPrevTrail, uv - vec2(uTexel.x, 0.0)) * 0.12
          + texture2D(uPrevTrail, uv + vec2(0.0, uTexel.y)) * 0.12
          + texture2D(uPrevTrail, uv - vec2(0.0, uTexel.y)) * 0.12;
      }
      void main() {
        vec4 prev = texture2D(uPrevTrail, vUv);
        vec2 pf = prev.xy * 2.0 - 1.0;
        vec4 trail = sampleTrail(vUv - pf * (0.006 + uTrailPersistence * 0.012));
        vec2 flow = trail.xy * 2.0 - 1.0;
        float density = trail.z;
        float memory = trail.a;
        float pers = mix(0.78, 0.993, uTrailPersistence);
        float fade = pow(pers, uDelta * 60.0) * exp(-uFluidDecay * uDelta * 0.22);
        flow *= fade; density *= fade; memory *= fade;

        vec2 av = vec2(uAspect, 1.0);
        vec2 uv = vUv * av, ptr = uPointer * av, pPtr = uPrevPointer * av;
        float r = max(uRippleRadius, 0.015);
        float d = distSeg(uv, pPtr, ptr);
        float imp = smoothstep(r, 0.0, d);
        vec2 vel = uVelocity * av;
        float spd = length(vel);
        vec2 dir = spd > 0.0001 ? normalize(vel) : vec2(0.0, 1.0);
        vec2 tanv = vec2(-dir.y, dir.x);
        vec2 rad = normalize((uv - ptr) + 0.0001);
        float rip = sin(d / r * 6.28318 - uTime * 8.0);
        float swirl = sin(dot(vUv, vec2(19.0, 31.0)) + uTime * 2.2);
        float str = uForce * uDistortionStrength * (1.0 + uDrag * 1.9);
        flow += dir * imp * str * 0.066 + tanv * imp * str * (0.04 + 0.025 * swirl) + rad * imp * max(rip, -0.2) * str * 0.032;
        float ring = smoothstep(r * 0.9, r * 0.28, abs(d - r * 0.42));
        density += imp * str * 0.58 + ring * str * 0.24;
        memory += imp * (0.18 + str * 0.28);
        if (length(flow) > 1.0) flow = normalize(flow);
        gl_FragColor = vec4(flow * 0.5 + 0.5, clamp(density, 0.0, 1.0), clamp(memory, 0.0, 1.0));
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
  const trailQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), trailMat);
  trailScene.add(trailQuad);

  const fieldUniforms = {
    uTrail: { value: targets[0].texture },
    uResolution: { value: new THREE.Vector2(Math.max(1, ctx.container.clientWidth), Math.max(1, ctx.container.clientHeight)) },
    uDistortionStrength: { value: 1.2 },
    uTime: { value: 0 },
    uSpecularIntensity: { value: 1.45 },
    uSpecularShininess: { value: 42.0 },
  };
  const fieldMat = new THREE.ShaderMaterial({
    uniforms: fieldUniforms,
    vertexShader: FULLSCREEN_QUAD_VERT,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D uTrail;
      uniform vec2 uResolution;
      uniform float uDistortionStrength, uTime, uSpecularIntensity, uSpecularShininess;
      vec3 palette(float t) {
        return 0.5 + 0.5 * cos(6.2831853 * (t + vec3(0.0, 0.33, 0.67)));
      }
      void main() {
        vec2 texel = vec2(2.5) / max(uResolution, vec2(1.0));
        float dC = texture2D(uTrail, vUv).z;
        float dR = texture2D(uTrail, vUv + vec2(texel.x, 0.0)).z;
        float dU = texture2D(uTrail, vUv + vec2(0.0, texel.y)).z;
        vec3 n = normalize(vec3(-(dR - dC), -(dU - dC), 0.012 / max(uDistortionStrength, 0.1)));
        vec3 viewDir = vec3(0.0, 0.0, 1.0);
        vec3 lightDir = normalize(vec3(0.5, 0.8, 1.0));
        vec3 ref = reflect(-viewDir, n);
        float mem = texture2D(uTrail, vUv).a;
        vec3 irid = palette(ref.x * 0.4 + ref.y * 0.4 + uTime * 0.15 + mem * 0.5);
        float mask = smoothstep(0.01, 0.05, dC);
        float spec = pow(max(dot(n, normalize(lightDir + viewDir)), 0.0), uSpecularShininess) * mask * uSpecularIntensity;
        float diff = max(dot(n, lightDir), 0.0) * mask;
        float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0) * mask;
        vec3 metal = vec3(0.015, 0.02, 0.04) + irid * diff * 1.2 + vec3(1.0, 0.95, 0.9) * spec + irid * fres * 0.8;
        vec3 bg = vec3(0.01, 0.01, 0.015);
        float alpha = smoothstep(0.0, 0.05, dC);
        vec3 col = mix(bg, metal, alpha);
        col -= (smoothstep(0.0, 0.08, dC) - smoothstep(0.08, 0.15, dC)) * 0.25;
        vec2 fl = texture2D(uTrail, vUv).xy * 2.0 - 1.0;
        col += irid * length(fl) * 0.2 * alpha;
        vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
        col *= smoothstep(1.35, 0.28, length((vUv - 0.5) * aspect));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
  const displayQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fieldMat);
  scene.add(displayQuad);

  const ptr = new THREE.Vector2(0.5, 0.5);
  const easedPtr = new THREE.Vector2(0.5, 0.5);
  const prevPtr = new THREE.Vector2(0.5, 0.5);
  let drag = 0;
  let dragTarget = 0;
  let pointerMoved = false;

  const updatePointer = (e: PointerEvent) => {
    const r = renderer.domElement.getBoundingClientRect();
    ptr.set((e.clientX - r.left) / Math.max(1, r.width), 1 - (e.clientY - r.top) / Math.max(1, r.height));
    pointerMoved = true;
  };
  const onDown = (e: PointerEvent) => { dragTarget = 1; updatePointer(e); };
  const onUp = () => { dragTarget = 0; };
  renderer.domElement.addEventListener('pointermove', updatePointer);
  renderer.domElement.addEventListener('pointerdown', onDown);
  window.addEventListener('pointerup', onUp);

  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;
  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.045);
    lastNow = now;
    const t = trailUniforms.uTime.value + dt;

    if (!pointerMoved) {
      ptr.set(0.5 + Math.cos(t * 1.1) * 0.22, 0.5 + Math.sin(t * 1.55) * 0.16);
    }

    const p = ctx.getParams();
    easedPtr.lerp(ptr, 1 - Math.exp(-16 * dt));
    drag += (dragTarget - drag) * (1 - Math.exp(-8.5 * dt));

    const vx = (easedPtr.x - prevPtr.x) / Math.max(dt, 1 / 120);
    const vy = (easedPtr.y - prevPtr.y) / Math.max(dt, 1 / 120);
    const speed = Math.hypot(vx, vy);
    const force = THREE.MathUtils.clamp(speed * 0.42 + drag * 0.28 + (pointerMoved ? 0 : 0.35), 0, 2.8);

    const w = Math.max(1, ctx.container.clientWidth);
    const h = Math.max(1, ctx.container.clientHeight);
    fieldUniforms.uResolution.value.set(w, h);
    trailUniforms.uAspect.value = w / h;
    trailUniforms.uTime.value = t;
    trailUniforms.uDelta.value = dt;
    trailUniforms.uPointer.value.copy(easedPtr);
    trailUniforms.uPrevPointer.value.copy(prevPtr);
    trailUniforms.uVelocity.value.set(vx, vy);
    trailUniforms.uDrag.value = drag;
    trailUniforms.uForce.value = force;
    trailUniforms.uDistortionStrength.value = Number(p.distortionStrength ?? 1.25);
    trailUniforms.uFluidDecay.value = Number(p.fluidDecay ?? 0.85);
    trailUniforms.uRippleRadius.value = Number(p.rippleRadius ?? 0.08);
    trailUniforms.uTrailPersistence.value = Number(p.trailPersistence ?? 0.88);

    const readRt = targets[idx];
    const writeRt = targets[1 - idx];
    trailUniforms.uPrevTrail.value = readRt.texture;
    renderer.setRenderTarget(writeRt);
    renderer.render(trailScene, quadCam);
    renderer.setRenderTarget(null);
    idx = 1 - idx;
    prevPtr.copy(easedPtr);

    fieldUniforms.uTrail.value = writeRt.texture;
    fieldUniforms.uTime.value = t;
    fieldUniforms.uDistortionStrength.value = trailUniforms.uDistortionStrength.value;
    fieldUniforms.uSpecularIntensity.value = Number(p.specularIntensity ?? 1.45);
    fieldUniforms.uSpecularShininess.value = Number(p.specularShininess ?? 42);
    renderer.render(scene, camera);

    if (now - hudTick > 400) {
      hudTick = now;
      ctx.onHudUpdate(`512² FBO 流体曳尾虹彩液态金属膜 · 在画布移动鼠标或按住拖拽激发波纹`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose() {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointermove', updatePointer);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      targets[0].dispose();
      targets[1].dispose();
      trailQuad.geometry.dispose();
      trailMat.dispose();
      displayQuad.geometry.dispose();
      fieldMat.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 013 - GPGPU Text Morphing (FBO Spring + Curl Swirl Letter Assembly)
// ============================================================================
function sampleTextPoints(glyph: string): Float32Array {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const c = canvas.getContext('2d');
  if (!c) return new Float32Array(0);
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#000000';
  c.font = 'bold 260px Inter, system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(glyph, canvas.width / 2, canvas.height / 2);
  const img = c.getImageData(0, 0, canvas.width, canvas.height).data;
  const pts: number[] = [];
  for (let y = 0; y < canvas.height; y += 3) {
    for (let x = 0; x < canvas.width; x += 3) {
      if (img[(y * canvas.width + x) * 4 + 3] > 128) {
        pts.push((x - canvas.width / 2) * 0.032, -(y - canvas.height / 2) * 0.032, 0);
      }
    }
  }
  return new Float32Array(pts);
}

function hash01(v: number) {
  const r = Math.sin(v * 12.9898) * 43758.5453;
  return r - Math.floor(r);
}

export function mountTextMorphingScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 45);
  scene.background = new THREE.Color('#04050d');
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.0,
    pitch: 0.06,
    distance: 14.5,
    minDistance: 6,
    maxDistance: 28,
  });

  const TEX = 192;
  const N = TEX * TEX;
  const posRT = createPingPongTargets(TEX, false);
  const velRT = createPingPongTargets(TEX, false);

  const initPos = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const lon = hash01(i * 1.31) * Math.PI * 2;
    const vert = hash01(i * 2.17 + 11) * 2 - 1;
    const h = Math.sqrt(1 - vert * vert);
    const rad = 5.5 + hash01(i * 3.73 + 29) * 3.5;
    initPos[i * 4] = Math.cos(lon) * h * rad;
    initPos[i * 4 + 1] = vert * rad;
    initPos[i * 4 + 2] = Math.sin(lon) * h * rad;
    initPos[i * 4 + 3] = 1;
  }
  seedRenderTarget(renderer, posRT[0], initPos, TEX);
  seedRenderTarget(renderer, posRT[1], initPos, TEX);
  seedRenderTarget(renderer, velRT[0], new Float32Array(N * 4), TEX);
  seedRenderTarget(renderer, velRT[1], new Float32Array(N * 4), TEX);

  const buildTargetTex = (glyph: string) => {
    const src = sampleTextPoints(glyph);
    const srcCount = Math.floor(src.length / 3);
    const data = new Float32Array(N * 4);
    if (srcCount === 0) {
      for (let i = 0; i < N; i++) {
        const a = i * 2.3999632;
        const r = 1.5 + hash01(i) * 1.8;
        data[i * 4] = Math.cos(a) * r;
        data[i * 4 + 1] = Math.sin(a) * r;
        data[i * 4 + 2] = (hash01(i * 3.1) - 0.5) * 0.3;
        data[i * 4 + 3] = 1;
      }
    } else {
      for (let i = 0; i < N; i++) {
        const si = ((i * 7919) % srcCount) * 3;
        const a = i * 2.3999632;
        const r = 0.01 + hash01(i * 1.7) * 0.04;
        data[i * 4] = src[si] + Math.cos(a) * r;
        data[i * 4 + 1] = src[si + 1] + Math.sin(a) * r;
        data[i * 4 + 2] = (hash01(i * 4.13) - 0.5) * 0.26;
        data[i * 4 + 3] = 1;
      }
    }
    const tex = new THREE.DataTexture(data, TEX, TEX, THREE.RGBAFormat, THREE.FloatType);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    return tex;
  };

  let currentGlyph = '';
  let targetTex: THREE.DataTexture | null = null;
  let assemblyTimeElapsed = 0;

  const simScene = new THREE.Scene();
  const simCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const velUniforms = {
    uPosition: { value: posRT[0].texture },
    uVelocity: { value: velRT[0].texture },
    uTargetPosition: { value: null as THREE.Texture | null },
    uDelta: { value: 0.016 },
    uTime: { value: 0 },
    uAttraction: { value: 16.0 },
    uDamping: { value: 5.2 },
    uAssembly: { value: 0 },
    uTurbulence: { value: 11.0 },
  };
  const velMat = new THREE.ShaderMaterial({
    uniforms: velUniforms,
    vertexShader: FULLSCREEN_QUAD_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D uPosition, uVelocity, uTargetPosition;
      uniform float uDelta, uTime, uAttraction, uDamping, uAssembly, uTurbulence;
      varying vec2 vUv;
      ${SIMPLEX_3D_GLSL}
      vec3 curlNoise(vec3 point) {
        const float e = 0.1;
        vec3 x0 = vec3(snoise(point - vec3(e,0,0)), snoise(point - vec3(e,0,0) + 19.1), snoise(point - vec3(e,0,0) - 19.1));
        vec3 x1 = vec3(snoise(point + vec3(e,0,0)), snoise(point + vec3(e,0,0) + 19.1), snoise(point + vec3(e,0,0) - 19.1));
        vec3 y0 = vec3(snoise(point - vec3(0,e,0)), snoise(point - vec3(0,e,0) + 19.1), snoise(point - vec3(0,e,0) - 19.1));
        vec3 y1 = vec3(snoise(point + vec3(0,e,0)), snoise(point + vec3(0,e,0) + 19.1), snoise(point + vec3(0,e,0) - 19.1));
        vec3 z0 = vec3(snoise(point - vec3(0,0,e)), snoise(point - vec3(0,0,e) + 19.1), snoise(point - vec3(0,0,e) - 19.1));
        vec3 z1 = vec3(snoise(point + vec3(0,0,e)), snoise(point + vec3(0,0,e) + 19.1), snoise(point + vec3(0,0,e) - 19.1));
        vec3 c = vec3(y1.z - y0.z - z1.y + z0.y, z1.x - z0.x - x1.z + x0.z, x1.y - x0.y - y1.x + y0.x);
        return c / max(length(c), 0.0001);
      }
      void main() {
        vec3 pos = texture2D(uPosition, vUv).xyz;
        vec3 vel = texture2D(uVelocity, vUv).xyz;
        vec3 tgt = texture2D(uTargetPosition, vUv).xyz;
        vec3 off = tgt - pos;
        float dist = length(off);
        vec3 force = off * uAttraction * mix(0.58, 1.0, uAssembly);
        float energy = 1.0 - uAssembly;
        force += curlNoise(pos * 0.42 + uTime * 0.28) * uTurbulence * energy * energy * smoothstep(0.08, 2.8, dist);
        vel += force * uDelta;
        vel *= exp(-uDamping * uDelta);
        if (dist < 0.018) vel *= 0.82;
        gl_FragColor = vec4(vel, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
  const posUniforms = {
    uPosition: { value: posRT[0].texture },
    uVelocity: { value: velRT[0].texture },
    uDelta: { value: 0.016 },
  };
  const posMat = new THREE.ShaderMaterial({
    uniforms: posUniforms,
    vertexShader: FULLSCREEN_QUAD_VERT,
    fragmentShader: `uniform sampler2D uPosition, uVelocity; uniform float uDelta; varying vec2 vUv; void main(){ vec3 p=texture2D(uPosition,vUv).xyz; vec3 v=texture2D(uVelocity,vUv).xyz; gl_FragColor=vec4(p+v*uDelta, 1.0); }`,
    depthTest: false,
    depthWrite: false,
  });
  const simQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), velMat);
  simScene.add(simQuad);

  const uvs = new Float32Array(N * 2);
  const seeds = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    uvs[i * 2] = ((i % TEX) + 0.5) / TEX;
    uvs[i * 2 + 1] = (Math.floor(i / TEX) + 0.5) / TEX;
    seeds[i] = hash01(i * 5.7 + 3);
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  pGeo.setAttribute('aParticleUv', new THREE.BufferAttribute(uvs, 2));
  pGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const renderUniforms = {
    uPosition: { value: posRT[0].texture },
    uVelocity: { value: velRT[0].texture },
    uPointSize: { value: 2.6 },
  };
  const pMat = new THREE.ShaderMaterial({
    uniforms: renderUniforms,
    vertexShader: /* glsl */ `
      uniform sampler2D uPosition, uVelocity;
      uniform float uPointSize;
      attribute vec2 aParticleUv;
      attribute float aSeed;
      varying vec3 vColor;
      varying float vEnergy;
      void main() {
        vec3 p = texture2D(uPosition, aParticleUv).xyz;
        vec3 v = texture2D(uVelocity, aParticleUv).xyz;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vec3 cyan = vec3(0.18, 0.83, 1.0), violet = vec3(0.48, 0.34, 1.0), rose = vec3(1.0, 0.25, 0.62);
        float pal = fract(aSeed * 2.73 + p.y * 0.055);
        vColor = pal < 0.52 ? mix(cyan, violet, pal / 0.52) : mix(violet, rose, (pal - 0.52) / 0.48);
        vEnergy = clamp(length(v) * 0.2, 0.0, 1.0);
        gl_PointSize = clamp(uPointSize * mix(0.72, 1.28, aSeed) * (10.0 / max(2.0, -mv.z)), 1.2, 6.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vEnergy;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = 1.0 - smoothstep(0.3, 0.5, d);
        if (a < 0.01) discard;
        float core = 1.0 - smoothstep(0.0, 0.42, d);
        vec3 c = mix(vColor, vec3(0.92, 0.98, 1.0), vEnergy * 0.3);
        gl_FragColor = vec4(c * (0.72 + core * 0.45), a * 0.9);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(pGeo, pMat);
  pts.frustumCulled = false;
  scene.add(pts);

  let ping = 0;
  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.045);
    lastNow = now;
    const p = ctx.getParams();
    const glyph = String(p.glyph ?? 'AI');
    if (glyph !== currentGlyph) {
      currentGlyph = glyph;
      targetTex?.dispose();
      targetTex = buildTargetTex(glyph);
      velUniforms.uTargetPosition.value = targetTex;
      assemblyTimeElapsed = 0;
    }
    const assemblyDuration = Math.max(0.6, Number(p.assemblyTime ?? 2.4));
    assemblyTimeElapsed += dt;
    const progress = THREE.MathUtils.clamp(assemblyTimeElapsed / assemblyDuration, 0, 1);

    velUniforms.uDelta.value = dt;
    velUniforms.uTime.value += dt;
    velUniforms.uAssembly.value = progress;
    velUniforms.uTurbulence.value = Number(p.swirl ?? 11.0);
    velUniforms.uPosition.value = posRT[ping].texture;
    velUniforms.uVelocity.value = velRT[ping].texture;

    const next = 1 - ping;
    simQuad.material = velMat;
    renderer.setRenderTarget(velRT[next]);
    renderer.render(simScene, simCam);

    posUniforms.uDelta.value = dt;
    posUniforms.uPosition.value = posRT[ping].texture;
    posUniforms.uVelocity.value = velRT[next].texture;
    simQuad.material = posMat;
    renderer.setRenderTarget(posRT[next]);
    renderer.render(simScene, simCam);
    renderer.setRenderTarget(null);
    ping = next;

    renderUniforms.uPosition.value = posRT[ping].texture;
    renderUniforms.uVelocity.value = velRT[ping].texture;
    renderUniforms.uPointSize.value = Number(p.particleSize ?? 2.6);

    orbit.step(dt, 0.03);
    renderer.render(scene, camera);

    if (now - hudTick > 300) {
      hudTick = now;
      ctx.onHudUpdate(`GPGPU 文字重塑 (${N.toLocaleString()} 粒子) · 字形 "${currentGlyph}" · 聚拢 ${Math.round(progress * 100)}%`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose() {
      cancelAnimationFrame(raf);
      posRT[0].dispose(); posRT[1].dispose();
      velRT[0].dispose(); velRT[1].dispose();
      targetTex?.dispose();
      simQuad.geometry.dispose();
      velMat.dispose(); posMat.dispose();
      pGeo.dispose(); pMat.dispose();
      orbit.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 015 - Audio Reactive Metaballs (SDF Smooth Union + FFT Bass Pulse)
// ============================================================================
export function mountAudioMetaballsScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 45);
  scene.background = new THREE.Color('#0a050a');
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.25,
    pitch: 0.16,
    distance: 7.2,
    minDistance: 4.0,
    maxDistance: 14.0,
  });

  const uniforms = {
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(Math.max(1, ctx.container.clientWidth), Math.max(1, ctx.container.clientHeight)) },
    uCamPos: { value: new THREE.Vector3() },
    uCamTarget: { value: new THREE.Vector3(0, 0, 0) },
    uRadius: { value: 1.45 },
    uSmoothness: { value: 1.5 },
    uColor: { value: new THREE.Color('#00ffee') },
    uBass: { value: 0.25 },
    uMid: { value: 0.15 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FULLSCREEN_QUAD_VERT,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime, uRadius, uSmoothness, uBass, uMid;
      uniform vec2 uResolution;
      uniform vec3 uCamPos, uCamTarget, uColor;

      float opSmoothUnion(float d1, float d2, float k) {
        float h = clamp(0.5 + 0.5 * (d2 - d1) / k, 0.0, 1.0);
        return mix(d2, d1, h) - k * h * (1.0 - h);
      }
      float mapSdf(vec3 p) {
        vec3 p1 = vec3(sin(uTime) * uRadius, cos(uTime * 1.3) * uRadius, 0.0);
        vec3 p2 = vec3(cos(uTime * 1.1) * uRadius, sin(uTime * 0.8) * uRadius, 0.0);
        vec3 p3 = vec3(0.0, sin(uTime * 1.5) * uRadius * 0.55 + uBass * 1.45, cos(uTime) * uRadius);
        float d1 = length(p - p1) - (0.88 + uBass * 0.65);
        float d2 = length(p - p2) - (0.94 + uMid * 0.45);
        float d3 = length(p - p3) - (0.78 + uBass * 0.85);
        float d = opSmoothUnion(d1, d2, uSmoothness);
        return opSmoothUnion(d, d3, uSmoothness);
      }
      vec3 calcNormal(vec3 p) {
        const float e = 0.002;
        return normalize(vec3(
          mapSdf(p + vec3(e,0,0)) - mapSdf(p - vec3(e,0,0)),
          mapSdf(p + vec3(0,e,0)) - mapSdf(p - vec3(0,e,0)),
          mapSdf(p + vec3(0,0,e)) - mapSdf(p - vec3(0,0,e))
        ));
      }
      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / max(uResolution.y, 1.0);
        vec3 ro = uCamPos;
        vec3 fwd = normalize(uCamTarget - ro);
        vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
        vec3 up = cross(right, fwd);
        vec3 rd = normalize(fwd * 1.65 + right * uv.x + up * uv.y);
        float t = 0.0;
        bool hit = false;
        for (int i = 0; i < 84; i++) {
          float d = mapSdf(ro + rd * t);
          if (d < 0.0015) { hit = true; break; }
          if (t > 24.0) break;
          t += d;
        }
        vec3 col = mix(vec3(0.03, 0.015, 0.045), vec3(0.08, 0.02, 0.09), 1.0 - length(uv));
        if (hit) {
          vec3 pos = ro + rd * t;
          vec3 n = calcNormal(pos);
          vec3 lDir = normalize(vec3(0.6, 0.85, 0.55));
          float diff = max(dot(n, lDir), 0.0);
          float spec = pow(max(dot(reflect(-lDir, n), -rd), 0.0), 48.0);
          float fres = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
          vec3 base = mix(uColor, vec3(1.0, 0.05, 0.55), clamp(uBass * 1.25, 0.0, 1.0));
          col = base * (0.22 + diff * 0.95) + vec3(1.0, 0.96, 1.0) * spec * 1.15 + base * fres * 0.85;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  scene.add(quad);

  let smoothBass = 0.2;
  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;
  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.05);
    lastNow = now;
    const p = ctx.getParams();
    const audio = ctx.getAudioPulse();
    const syntheticBass = 0.25 + 0.22 * Math.sin(uniforms.uTime.value * 2.8) + 0.14 * Math.max(0, Math.sin(uniforms.uTime.value * 5.6));
    const targetBass = audio.enabled ? audio.bass : syntheticBass;
    smoothBass += (targetBass - smoothBass) * 0.18;

    uniforms.uTime.value += dt;
    uniforms.uResolution.value.set(Math.max(1, ctx.container.clientWidth), Math.max(1, ctx.container.clientHeight));
    uniforms.uRadius.value = Number(p.orbitRadius ?? 1.45);
    uniforms.uSmoothness.value = Number(p.smoothness ?? 1.5);
    uniforms.uColor.value.set(String(p.color ?? '#00ffee'));
    uniforms.uBass.value = smoothBass;
    uniforms.uMid.value = audio.enabled ? audio.mid : 0.2 + 0.15 * Math.cos(uniforms.uTime.value * 2.1);

    orbit.step(dt, 0.15);
    uniforms.uCamPos.value.copy(camera.position);
    renderer.render(scene, camera);

    if (now - hudTick > 350) {
      hudTick = now;
      ctx.onHudUpdate(`SDF 音律融合元球 · ${audio.enabled ? '实时音频驱动' : '合成节拍脉冲'} · Bass ${(smoothBass * 100).toFixed(0)}%`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose() {
      cancelAnimationFrame(raf);
      quad.geometry.dispose();
      mat.dispose();
      orbit.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 018 - Ultimate Convergence (GPGPU Instanced Tetra Swarm + Fluid Core)
// ============================================================================
export function mountUltimateConvergenceScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 48);
  scene.background = new THREE.Color('#020309');
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.3,
    pitch: 0.25,
    distance: 28,
    minDistance: 10,
    maxDistance: 54,
  });

  scene.add(new THREE.AmbientLight('#8fb8ff', 0.45));
  const key = new THREE.DirectionalLight('#ffffff', 1.8);
  key.position.set(14, 18, 16);
  const rim = new THREE.PointLight('#00ffee', 2.4, 70);
  rim.position.set(-14, -8, 12);
  scene.add(key, rim);

  const TEX = 192;
  const N = TEX * TEX;
  const posRT = createPingPongTargets(TEX, false);
  const velRT = createPingPongTargets(TEX, false);
  const initPos = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const r = 8 + Math.random() * 18;
    const a = Math.random() * Math.PI * 2;
    initPos[i * 4] = Math.cos(a) * r;
    initPos[i * 4 + 1] = (Math.random() - 0.5) * 5;
    initPos[i * 4 + 2] = Math.sin(a) * r;
    initPos[i * 4 + 3] = 1;
  }
  seedRenderTarget(renderer, posRT[0], initPos, TEX);
  seedRenderTarget(renderer, posRT[1], initPos, TEX);
  seedRenderTarget(renderer, velRT[0], new Float32Array(N * 4), TEX);
  seedRenderTarget(renderer, velRT[1], new Float32Array(N * 4), TEX);

  const simScene = new THREE.Scene();
  const simCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const velUniforms = {
    uPosition: { value: posRT[0].texture },
    uVelocity: { value: velRT[0].texture },
    uTime: { value: 0 },
    uBass: { value: 0.2 },
    uOrbitPower: { value: 8.0 },
    uAttract: { value: 0.5 },
    uPtr: { value: new THREE.Vector2(0, 0) },
  };
  const velMat = new THREE.ShaderMaterial({
    uniforms: velUniforms,
    vertexShader: FULLSCREEN_QUAD_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D uPosition, uVelocity;
      uniform float uTime, uBass, uOrbitPower, uAttract;
      uniform vec2 uPtr;
      varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec3 pos = texture2D(uPosition, vUv).xyz;
        vec3 vel = texture2D(uVelocity, vUv).xyz;
        float dist = max(length(pos), 0.1);
        vec3 nDir = normalize(-pos);
        vec3 axis = pos.y > 0.0 ? vec3(0.0, -1.0, 0.0) : vec3(0.0, 1.0, 0.0);
        vec3 orb = cross(nDir, axis);
        vec3 f = orb * uOrbitPower + nDir * (dist * uAttract);
        if (dist < 8.0) f -= nDir * (uBass * 120.0);
        f.y += (hash(vUv + uTime) * 2.0 - 1.0) * uBass * 14.0;
        vec2 sw = uPtr * 18.0 - pos.xy;
        float swD = length(sw);
        if (swD < 9.0) {
          f.xy += vec2(-sw.y, sw.x) * (1.0 - swD / 9.0) * 18.0;
        }
        vel += f * 0.016;
        vel *= 0.94;
        gl_FragColor = vec4(vel, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
  const posUniforms = { uPosition: { value: posRT[0].texture }, uVelocity: { value: velRT[0].texture } };
  const posMat = new THREE.ShaderMaterial({
    uniforms: posUniforms,
    vertexShader: FULLSCREEN_QUAD_VERT,
    fragmentShader: `uniform sampler2D uPosition, uVelocity; varying vec2 vUv; void main(){ vec3 p=texture2D(uPosition,vUv).xyz; vec3 v=texture2D(uVelocity,vUv).xyz; gl_FragColor=vec4(p+v*0.016, 1.0); }`,
    depthTest: false,
    depthWrite: false,
  });
  const simQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), velMat);
  simScene.add(simQuad);

  // Central audio/noise sphere core
  const coreGeo = new THREE.IcosahedronGeometry(3.2, 24);
  const coreUniforms = { uTime: { value: 0 }, uBass: { value: 0.25 } };
  const coreMat = new THREE.ShaderMaterial({
    uniforms: coreUniforms,
    vertexShader: /* glsl */ `
      uniform float uTime, uBass;
      varying vec3 vNormal, vWorld;
      ${SIMPLEX_3D_GLSL}
      void main() {
        float disp = snoise(position * 0.45 + uTime) * (0.42 + uBass * 1.65);
        vec3 p = position + normal * disp;
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vWorld = p;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormal, vWorld;
      uniform float uBass;
      void main() {
        float fres = pow(1.0 - abs(vNormal.z), 2.5);
        vec3 base = mix(vec3(0.06, 0.72, 1.0), vec3(1.0, 0.15, 0.55), fres);
        gl_FragColor = vec4(base * (0.65 + uBass * 0.8 + fres * 0.9), 1.0);
      }
    `,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  scene.add(coreMesh);

  // Instanced tetrahedra positioned by GPU texture
  const baseGeo = new THREE.TetrahedronGeometry(0.11, 0);
  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.copy(baseGeo as unknown as THREE.InstancedBufferGeometry);
  instGeo.instanceCount = N;
  const aUv = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    aUv[i * 2] = ((i % TEX) + 0.5) / TEX;
    aUv[i * 2 + 1] = (Math.floor(i / TEX) + 0.5) / TEX;
  }
  instGeo.setAttribute('aUv', new THREE.InstancedBufferAttribute(aUv, 2));
  const instUniforms = { uPositionTexture: { value: posRT[0].texture }, uVelocityTexture: { value: velRT[0].texture } };
  const instMat = new THREE.ShaderMaterial({
    uniforms: instUniforms,
    vertexShader: /* glsl */ `
      uniform sampler2D uPositionTexture, uVelocityTexture;
      attribute vec2 aUv;
      varying vec3 vColor;
      void main() {
        vec3 p = texture2D(uPositionTexture, aUv).xyz;
        vec3 v = texture2D(uVelocityTexture, aUv).xyz;
        float spd = length(v);
        vec3 fwd = spd > 0.001 ? normalize(v) : vec3(0.0, 1.0, 0.0);
        vec3 up = abs(fwd.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        vec3 rgt = normalize(cross(up, fwd));
        up = cross(fwd, rgt);
        mat3 rot = mat3(rgt, up, fwd);
        vec3 local = rot * (position * (0.85 + clamp(spd * 0.08, 0.0, 1.6)));
        vColor = mix(vec3(1.0, 0.05, 0.52), vec3(0.0, 0.95, 1.0), smoothstep(4.0, 26.0, length(p)));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p + local, 1.0);
      }
    `,
    fragmentShader: `varying vec3 vColor; void main(){ gl_FragColor = vec4(vColor, 1.0); }`,
  });
  const instMesh = new THREE.Mesh(instGeo, instMat);
  instMesh.frustumCulled = false;
  scene.add(instMesh);

  let ping = 0;
  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.05);
    lastNow = now;
    const p = ctx.getParams();
    const audio = ctx.getAudioPulse();
    const t = velUniforms.uTime.value + dt;
    const bass = audio.enabled ? audio.bass : 0.16 + 0.16 * Math.max(0, Math.sin(t * 2.4));

    velUniforms.uTime.value = t;
    velUniforms.uBass.value = bass * Number(p.pulseGain ?? 1.0);
    velUniforms.uOrbitPower.value = Number(p.orbitPower ?? 8.0);
    velUniforms.uAttract.value = Number(p.attractStrength ?? 0.5);
    velUniforms.uPtr.value.copy(orbit.state.pointerNdc);
    velUniforms.uPosition.value = posRT[ping].texture;
    velUniforms.uVelocity.value = velRT[ping].texture;

    const next = 1 - ping;
    simQuad.material = velMat;
    renderer.setRenderTarget(velRT[next]);
    renderer.render(simScene, simCam);

    posUniforms.uPosition.value = posRT[ping].texture;
    posUniforms.uVelocity.value = velRT[next].texture;
    simQuad.material = posMat;
    renderer.setRenderTarget(posRT[next]);
    renderer.render(simScene, simCam);
    renderer.setRenderTarget(null);
    ping = next;

    instUniforms.uPositionTexture.value = posRT[ping].texture;
    instUniforms.uVelocityTexture.value = velRT[ping].texture;
    coreUniforms.uTime.value = t;
    coreUniforms.uBass.value = bass;

    orbit.step(dt, 0.06);
    renderer.render(scene, camera);
    if (now - hudTick > 400) {
      hudTick = now;
      ctx.onHudUpdate(`${N.toLocaleString()} 实例四面体 GPGPU 聚散场 · 移动鼠标施加切向流体旋涡`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose() {
      cancelAnimationFrame(raf);
      posRT[0].dispose(); posRT[1].dispose();
      velRT[0].dispose(); velRT[1].dispose();
      simQuad.geometry.dispose();
      velMat.dispose(); posMat.dispose();
      coreGeo.dispose(); coreMat.dispose();
      baseGeo.dispose(); instGeo.dispose(); instMat.dispose();
      orbit.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 030 - Color Sorting Particles (4-Column Hue/Saturation/Pole/Chroma Physics)
// ============================================================================
export function mountColorSortingParticlesScene(ctx: SceneRunContext): ActiveSceneHandle {
  const stage = mountCanvas2DStage(ctx.container);
  type SortMode = 'attract' | 'stack' | 'poles' | 'rings';
  const MODES: SortMode[] = ['attract', 'stack', 'poles', 'rings'];
  const LABELS: Record<SortMode, string> = {
    attract: 'HUE ATTRACTORS',
    stack: 'SATURATION STACK',
    poles: 'HUE POLES',
    rings: 'CHROMA RINGS',
  };
  interface Particle {
    x: number; y: number; vx: number; vy: number;
    hue: number; sat: number; light: number; seed: number; mode: SortMode;
  }

  const fract = (v: number) => v - Math.floor(v);
  const randIdx = (i: number, seed: number) => fract(Math.sin(i * 127.1 + seed * 311.7) * 43758.5453123);
  const colBounds = (mode: SortMode, w: number, h: number) => {
    const idx = MODES.indexOf(mode);
    const top = h * 0.2;
    const bottom = h * 0.9;
    const cw = w / MODES.length;
    const left = idx * cw + cw * 0.08;
    const right = (idx + 1) * cw - cw * 0.08;
    return { left, right, top, bottom, cx: (left + right) / 2, cy: (top + bottom) / 2 };
  };

  let seed = 1;
  let builtPerMode = 320;
  let particles: Particle[] = [];

  const rebuild = (perMode: number) => {
    builtPerMode = perMode;
    const { width, height } = stage.getSize();
    particles = [];
    for (const mode of MODES) {
      const box = colBounds(mode, width, height);
      for (let i = 0; i < perMode; i++) {
        particles.push({
          x: box.left + randIdx(i + 701, seed) * Math.max(1, box.right - box.left),
          y: box.top + randIdx(i + 907, seed) * Math.max(1, box.bottom - box.top),
          vx: 0,
          vy: 0,
          hue: (randIdx(i, seed) * 360 + seed * 23) % 360,
          sat: 62 + randIdx(i + 97, seed) * 38,
          light: 42 + randIdx(i + 211, seed) * 38,
          seed: randIdx(i + 509, seed),
          mode,
        });
      }
    }
  };
  rebuild(builtPerMode);

  const onClick = () => {
    seed += 1;
    rebuild(builtPerMode);
  };
  stage.canvas.addEventListener('click', onClick);

  let raf = 0;
  let prevTime = performance.now();
  let hudTick = 0;
  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const dt = Math.min((now - prevTime) * 0.001, 0.04);
    prevTime = now;
    const p = ctx.getParams();
    const perMode = Math.round(Number(p.samplesPerMethod ?? 320));
    if (perMode !== builtPerMode) rebuild(perMode);

    const settleTime = Math.max(0.4, Number(p.settleTime ?? 1.8));
    const pointSize = Number(p.pointSize ?? 2.4);
    const trail = Number(p.trailPersistence ?? 0.32);
    const noise = Number(p.motionNoise ?? 0.18);

    const { width, height } = stage.getSize();
    const c = stage.ctx2d;
    c.fillStyle = `rgba(1, 3, 10, ${1 - trail * 0.82})`;
    c.fillRect(0, 0, width, height);

    c.fillStyle = 'rgba(255, 255, 255, 0.03)';
    for (const mode of MODES) {
      const b = colBounds(mode, width, height);
      c.fillRect(b.left, b.top, b.right - b.left, b.bottom - b.top);
    }

    const omega = 5 / settleTime;
    const damping = Math.exp(-omega * 2 * dt);
    let totalDist = 0;

    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      const box = colBounds(pt.mode, width, height);
      const uw = Math.max(1, box.right - box.left);
      const uh = Math.max(1, box.bottom - box.top);
      const h = pt.hue / 360;
      const s = pt.sat / 100;
      const l = pt.light / 100;

      let tx = box.cx;
      let ty = box.cy;
      if (pt.mode === 'attract') {
        const anchors = [
          [box.left + uw * 0.14, box.top + uh * 0.1],
          [box.right - uw * 0.14, box.top + uh * 0.14],
          [box.left + uw * 0.18, box.bottom - uh * 0.14],
          [box.right - uw * 0.18, box.bottom - uh * 0.1],
        ];
        const a = anchors[Math.floor(h * 4) % 4];
        tx = a[0] + (pt.seed - 0.5) * uw * 0.22;
        ty = a[1] + (s - 0.7) * uh * 0.22;
      } else if (pt.mode === 'stack') {
        tx = box.left + s * uw + (pt.seed - 0.5) * 18;
        ty = box.top + (1 - l) * uh;
      } else if (pt.mode === 'poles') {
        const pole = Math.floor(h * 5);
        tx = box.left + ((pole + 0.5) / 5) * uw + Math.sin(l * Math.PI * 2 + pt.seed * 3) * 18;
        ty = box.top + (1 - l) * uh;
      } else {
        const ang = h * Math.PI * 2;
        const rad = Math.min(uw, uh) * (0.16 + s * 0.34);
        tx = box.cx + Math.cos(ang) * rad;
        ty = box.cy + Math.sin(ang) * rad * 0.78;
      }

      pt.vx += (tx - pt.x) * omega * omega * dt + Math.sin(now * 0.0013 + pt.seed * 19) * noise;
      pt.vy += (ty - pt.y) * omega * omega * dt + Math.cos(now * 0.0011 + pt.seed * 23) * noise;
      pt.vx *= damping;
      pt.vy *= damping;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      totalDist += Math.hypot(tx - pt.x, ty - pt.y);

      c.beginPath();
      c.fillStyle = `hsl(${pt.hue} ${pt.sat}% ${pt.light}%)`;
      c.globalAlpha = 0.75 + pt.seed * 0.25;
      c.arc(pt.x, pt.y, pointSize * (0.65 + pt.seed * 0.75), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;

    c.save();
    c.textAlign = 'center';
    c.textBaseline = 'top';
    c.fillStyle = 'rgba(242, 247, 255, 0.7)';
    c.font = '700 11px ui-monospace, monospace';
    c.fillText('SAME COLOR SET · FOUR SORTING RULES (CLICK CANVAS TO SHUFFLE)', width / 2, height * 0.06);
    c.font = `${width < 720 ? 9 : 11}px ui-monospace, monospace`;
    for (const mode of MODES) {
      const box = colBounds(mode, width, height);
      c.fillText(LABELS[mode], box.cx, height * 0.13);
    }
    c.restore();

    if (now - hudTick > 350) {
      hudTick = now;
      const pct = Math.max(0, Math.min(100, Math.round((1 - totalDist / Math.max(1, particles.length * 140)) * 100)));
      ctx.onHudUpdate(`四算法同源色彩分拣 (${particles.length} 粒子) · 收敛度 ${pct}% · 点击画布打乱重排`);
    }
  };
  raf = requestAnimationFrame(draw);

  return {
    reset: onClick,
    dispose() {
      cancelAnimationFrame(raf);
      stage.canvas.removeEventListener('click', onClick);
      stage.dispose();
    },
  };
}
