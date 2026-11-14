import * as THREE from 'three';
import {
  attachOrbitCamera,
  createThreeStage,
  type ActiveSceneHandle,
  type SceneRunContext,
} from './web3dEnginesA';
import {
  DEFAULT_MORPH_PARTICLE_COUNT,
  MORPH_SHAPE_META,
  createParticleMorphRig,
} from './particleMorphEngine';
import {
  FULLSCREEN_QUAD_VERT,
  SIMPLEX_3D_GLSL,
  mountCanvas2DStage,
} from './web3dShared';

// ============================================================================
// 011: Particle Morphing Field (4-State GPU Morph Shader)
// ============================================================================
export function mountParticleMorphFieldScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 50);
  scene.background = new THREE.Color('#02030b');
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0,
    pitch: 0.04,
    distance: 8.2,
    minDistance: 4.2,
    maxDistance: 14,
  });

  const rig = createParticleMorphRig(DEFAULT_MORPH_PARTICLE_COUNT);
  scene.add(rig.points);

  let downX = 0;
  let downY = 0;
  let downAt = 0;
  const onPointerDown = (e: PointerEvent) => {
    downX = e.clientX;
    downY = e.clientY;
    downAt = performance.now();
  };
  const onPointerUp = (e: PointerEvent) => {
    const distSq = (e.clientX - downX) ** 2 + (e.clientY - downY) ** 2;
    if (distSq > 64 || performance.now() - downAt > 360) return;
    rig.triggerNextShape();
  };
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);

  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.05);
    lastNow = now;
    const p = ctx.getParams();

    rig.update(dt, renderer.getPixelRatio(), {
      particleCount: Number(p.particleCount ?? DEFAULT_MORPH_PARTICLE_COUNT),
      particleSize: Number(p.particleSize ?? 1.28),
      morphSpeed: Number(p.morphSpeed ?? 1.05),
      turbulenceStrength: Number(p.turbulenceStrength ?? 0.42),
      autoCycle: String(p.autoCycle ?? 'off') === 'on' || p.autoCycle === true,
      rotationSpeed: Number(p.rotationSpeed ?? 0.08) * 12.5,
    });
    orbit.step(dt, 0);
    renderer.render(scene, camera);

    hudTick++;
    if (hudTick % 16 === 0) {
      const st = rig.getState();
      const meta = MORPH_SHAPE_META[st.toShape] ?? MORPH_SHAPE_META[0];
      ctx.onHudUpdate(
        `GPU MORPH · ${meta.label} · blend=${Math.round(st.morphProgress * 100)}% · click canvas to morph`,
      );
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      rig.dispose();
      orbit.dispose();
      disposeStage();
    },
    reset: () => rig.morphToShape(0),
  };
}

// ============================================================================
// 017: Audio Ferrofluid Core (Raymarching Chrome & Iridescence)
// ============================================================================
export function mountAudioFerrofluidScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 48);
  scene.background = new THREE.Color('#050508');
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.3,
    pitch: 0.2,
    distance: 6.8,
    minDistance: 3.5,
    maxDistance: 12,
  });

  const uniforms = {
    uTime: { value: 0 },
    uCamPos: { value: camera.position.clone() },
    uCamTarget: { value: new THREE.Vector3(0, 0, 0) },
    uAspect: { value: 1 },
    uRadius: { value: 2.3 },
    uSpikeIntensity: { value: 1.2 },
    uRippleIntensity: { value: 0.3 },
    uColorDark: { value: new THREE.Color('#4400ff') },
    uColorLight: { value: new THREE.Color('#00ffee') },
    uAudio: { value: new THREE.Vector3(0, 0, 0) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FULLSCREEN_QUAD_VERT,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uCamPos;
      uniform vec3 uCamTarget;
      uniform float uAspect;
      uniform float uRadius;
      uniform float uSpikeIntensity;
      uniform float uRippleIntensity;
      uniform vec3 uColorDark;
      uniform vec3 uColorLight;
      uniform vec3 uAudio;

      ${SIMPLEX_3D_GLSL}

      float map(vec3 p) {
        float d = length(p) - uRadius;
        float spikeNoise = snoise(p * 0.8 + uTime * 0.5);
        d += spikeNoise * (0.42 + uAudio.x * uSpikeIntensity);
        float rippleNoise = snoise(p * 3.0 - uTime * 1.5);
        d += rippleNoise * (0.14 + (uAudio.y + uAudio.z) * uRippleIntensity);
        return d;
      }

      vec3 calcNormal(vec3 p) {
        const float h = 0.002;
        const vec2 k = vec2(1.0, -1.0);
        return normalize(
          k.xyy * map(p + k.xyy * h) +
          k.yyx * map(p + k.yyx * h) +
          k.yxy * map(p + k.yxy * h) +
          k.xxx * map(p + k.xxx * h)
        );
      }

      void main() {
        vec2 uv = (vUv - 0.5) * 2.0;
        uv.x *= uAspect;

        vec3 forward = normalize(uCamTarget - uCamPos);
        vec3 right = normalize(cross(forward, vec3(0.0, 1.0, 0.0)));
        vec3 up = cross(right, forward);
        vec3 rd = normalize(forward * 1.5 + right * uv.x + up * uv.y);

        float t = 0.0;
        float d = 0.0;
        for (int i = 0; i < 96; i++) {
          d = map(uCamPos + rd * t);
          t += d * 0.52;
          if (abs(d) < 0.0015 || t > 24.0) break;
        }

        if (t > 24.0) {
          vec3 bg = mix(vec3(0.025, 0.025, 0.045), vec3(0.0), length(vUv - 0.5) * 1.3);
          gl_FragColor = vec4(bg, 1.0);
          return;
        }

        vec3 p = uCamPos + rd * t;
        vec3 n = calcNormal(p);
        vec3 ref = reflect(rd, n);

        vec3 env = vec3(0.015, 0.015, 0.03);
        env += vec3(1.0) * smoothstep(0.4, 0.95, ref.y);
        env += vec3(1.0, 0.4, 0.12) * smoothstep(0.6, 0.95, dot(ref, normalize(vec3(-1.0, 0.2, 0.5)))) * 0.8;
        env += vec3(0.1, 0.6, 1.0) * smoothstep(0.6, 0.95, dot(ref, normalize(vec3(1.0, -0.1, -0.5)))) * 0.8;

        vec3 f0 = vec3(0.9, 0.92, 0.95);
        vec3 fresnel = f0 + (1.0 - f0) * pow(1.0 - max(dot(n, -rd), 0.0), 5.0);
        vec3 col = env * fresnel;

        vec3 irid = 0.5 + 0.5 * cos(4.0 * dot(n, -rd) + vec3(0.0, 2.0, 4.0) + uTime);
        col += irid * pow(1.0 - max(dot(n, -rd), 0.0), 2.0) * (0.25 + uAudio.x * 1.4) * mix(uColorDark, uColorLight, 0.5);

        vec3 lightDir = normalize(vec3(1.0, 2.5, 1.0));
        vec3 halfVec = normalize(lightDir - rd);
        float spec = pow(max(dot(n, halfVec), 0.0), 128.0) * 2.5;
        col += spec * vec3(1.0);

        float ao = clamp(map(p + n * 0.5) * 2.0, 0.14, 1.0);
        col *= ao;
        col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    depthWrite: false,
    depthTest: false,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);

  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.05);
    lastNow = now;
    const t = now * 0.001;
    const p = ctx.getParams();

    orbit.step(dt, 0.12);
    uniforms.uTime.value = t;
    uniforms.uCamPos.value.copy(camera.position);
    uniforms.uAspect.value = Math.max(1, ctx.container.clientWidth) / Math.max(1, ctx.container.clientHeight);
    uniforms.uRadius.value = Number(p.radius ?? 2.3);
    uniforms.uSpikeIntensity.value = Number(p.spikeIntensity ?? 1.2);
    uniforms.uRippleIntensity.value = Number(p.rippleIntensity ?? 0.3);
    uniforms.uColorDark.value.set(String(p.colorDark ?? '#4400ff'));
    uniforms.uColorLight.value.set(String(p.colorLight ?? '#00ffee'));

    const audio = ctx.getAudioPulse();
    const bass = audio.enabled ? audio.bass : 0.35 + 0.25 * Math.sin(t * 2.6) ** 2;
    const mid = audio.enabled ? audio.mid : 0.25 + 0.2 * Math.sin(t * 4.1 + 1.0) ** 2;
    const treble = audio.enabled ? audio.treble : 0.2 + 0.18 * Math.cos(t * 6.3) ** 2;
    uniforms.uAudio.value.set(bass, mid, treble);

    renderer.render(scene, camera);

    hudTick++;
    if (hudTick % 20 === 0) {
      ctx.onHudUpdate(
        `AUDIO FERROFLUID · R=${uniforms.uRadius.value.toFixed(1)} · bass=${bass.toFixed(2)} (${audio.enabled ? 'MIC' : 'SYNTH'})`,
      );
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      quad.geometry.dispose();
      material.dispose();
      orbit.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 025: 3D Depth-Sorted ASCII Shape Renderer (Canvas2D)
// ============================================================================
export function mountAsciiShapeRendererScene(ctx: SceneRunContext): ActiveSceneHandle {
  const stage = mountCanvas2DStage(ctx.container);
  stage.canvas.style.touchAction = 'none';
  const GLYPHS = 'WEB3D LAB 0123456789 <>/*{}[]()';

  type AsciiPt = { x: number; y: number; z: number; glyph: string; phase: number };
  const makePoints = (shape: string, density: number): AsciiPt[] => {
    const pts: AsciiPt[] = [];
    const push = (x: number, y: number, z: number, idx: number) => {
      pts.push({ x, y, z, glyph: GLYPHS[idx % GLYPHS.length], phase: (idx * 0.61803398875) % 1 });
    };
    if (shape === 'torus') {
      let idx = 0;
      const major = Math.max(28, Math.round(density * 1.45));
      const minor = Math.max(10, Math.round(density * 0.48));
      for (let i = 0; i < major; i++) {
        const u = (i / major) * Math.PI * 2;
        for (let j = 0; j < minor; j++) {
          const v = (j / minor) * Math.PI * 2;
          const r = 0.38;
          push((1 + r * Math.cos(v)) * Math.cos(u) * 0.78, r * Math.sin(v) * 0.78, (1 + r * Math.cos(v)) * Math.sin(u) * 0.78, idx++);
        }
      }
      return pts;
    }
    if (shape === 'helix') {
      const turns = 7.2;
      const count = Math.max(260, Math.round(density * 22));
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const theta = t * Math.PI * 2 * turns;
        const rad = 0.14 + t * 0.82;
        push(Math.cos(theta) * rad, (t - 0.5) * 1.55, Math.sin(theta) * rad, i);
      }
      return pts;
    }
    let idx = 0;
    const latSteps = Math.max(10, Math.round(density * 0.62));
    const lonSteps = Math.max(18, Math.round(density * 1.22));
    for (let lat = 1; lat < latSteps; lat++) {
      const phi = (lat / latSteps - 0.5) * Math.PI;
      const ring = Math.cos(phi);
      for (let lon = 0; lon < lonSteps; lon++) {
        const theta = (lon / lonSteps) * Math.PI * 2;
        push(Math.cos(theta) * ring, Math.sin(phi), Math.sin(theta) * ring, idx++);
      }
    }
    return pts;
  };

  let builtKey = '';
  let pts: AsciiPt[] = [];
  const pointer = { x: 0, y: 0 };
  const onMove = (e: PointerEvent) => {
    const rect = stage.canvas.getBoundingClientRect();
    pointer.x = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    pointer.y = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
  };
  stage.canvas.addEventListener('pointermove', onMove);

  let raf = 0;
  let hudTick = 0;

  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const { width, height } = stage.getSize();
    const c = stage.ctx2d;
    const p = ctx.getParams();

    const shape = String(p.shape ?? 'sphere');
    const density = Math.max(16, Math.round(Number(p.density ?? 34)));
    const fontSize = Number(p.fontSize ?? 13);
    const spin = Number(p.spin ?? 0.34);
    const depthFade = Number(p.depthFade ?? 0.66);
    const color = String(p.color ?? '#f4f7ff');
    const accent = String(p.accent ?? '#ff4fd8');

    const key = `${shape}|${density}`;
    if (key !== builtKey) {
      builtKey = key;
      pts = makePoints(shape, density);
    }

    const t = now * 0.001;
    const rx = -0.42 + pointer.y * 0.58 + Math.sin(t * 0.21) * 0.05;
    const ry = t * spin + pointer.x * 0.74;
    const rz = Math.sin(t * 0.17) * 0.16;
    const cosX = Math.cos(rx), sinX = Math.sin(rx);
    const cosY = Math.cos(ry), sinY = Math.sin(ry);
    const cosZ = Math.cos(rz), sinZ = Math.sin(rz);

    const grad = c.createRadialGradient(width * 0.5, height * 0.46, 0, width * 0.5, height * 0.5, Math.max(width, height) * 0.7);
    grad.addColorStop(0, '#151729');
    grad.addColorStop(0.48, '#080a14');
    grad.addColorStop(1, '#02030a');
    c.fillStyle = grad;
    c.fillRect(0, 0, width, height);

    const scale = Math.min(width, height) * 0.36;
    const cam = 3.2;
    const proj = pts
      .map((pt) => {
        const y1 = pt.y * cosX - pt.z * sinX;
        const z1 = pt.y * sinX + pt.z * cosX;
        const x2 = pt.x * cosY + z1 * sinY;
        const z2 = -pt.x * sinY + z1 * cosY;
        const x3 = x2 * cosZ - y1 * sinZ;
        const y3 = x2 * sinZ + y1 * cosZ;
        const persp = cam / (cam - z2);
        return { pt, x: width * 0.5 + x3 * scale * persp, y: height * 0.5 + y3 * scale * persp, z: z2 };
      })
      .sort((a, b) => a.z - b.z);

    c.font = `${fontSize}px "SFMono-Regular", Menlo, Consolas, monospace`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const item of proj) {
      const fade = (item.z + 1.3) / 2.6;
      const pulse = 0.78 + Math.sin(t * 2 + item.pt.phase * 12) * 0.22;
      c.globalAlpha = Math.max(0.08, Math.min(1, (0.22 + fade * depthFade) * pulse));
      c.fillStyle = fade > 0.76 ? accent : color;
      c.fillText(item.pt.glyph, item.x, item.y);
    }
    c.globalAlpha = 1;
    c.strokeStyle = 'rgba(118, 238, 255, 0.18)';
    c.lineWidth = 1;
    c.strokeRect(24, 24, width - 48, height - 48);

    hudTick++;
    if (hudTick % 25 === 0) {
      ctx.onHudUpdate(`ASCII 3D · shape=${shape} · ${pts.length} depth-sorted glyphs`);
    }
  };
  raf = requestAnimationFrame(draw);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      stage.canvas.removeEventListener('pointermove', onMove);
      stage.dispose();
    },
  };
}

// ============================================================================
// 052: Young's Double-Slit Interference Wavefront
// ============================================================================
export function mountDoubleSlitWavefrontScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 45);
  scene.background = new THREE.Color('#02040a');

  const uniforms = {
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uWavelength: { value: 0.14 },
    uSlitSeparation: { value: 0.34 },
    uSlitWidth: { value: 0.085 },
    uCoherence: { value: 0.95 },
    uPhaseOffset: { value: 0 },
    uPropagationSpeed: { value: 0.72 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FULLSCREEN_QUAD_VERT,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime;
      uniform float uAspect;
      uniform float uWavelength;
      uniform float uSlitSeparation;
      uniform float uSlitWidth;
      uniform float uCoherence;
      uniform float uPhaseOffset;
      uniform float uPropagationSpeed;

      void main() {
        vec2 point = (vUv - 0.5) * 2.0;
        point.x *= uAspect;
        float barrierX = -0.28;
        float screenX = min(0.92, uAspect * 0.72);
        vec2 slitA = vec2(barrierX, uSlitSeparation * 0.5);
        vec2 slitB = vec2(barrierX, -uSlitSeparation * 0.5);
        float waveNumber = 6.2831853 / max(0.04, uWavelength);
        float timePhase = uTime * uPropagationSpeed * 4.0;

        vec3 color = vec3(0.004, 0.008, 0.016);
        float incidentPhase = cos(waveNumber * (point.x - barrierX) - timePhase);
        float incidentMask = 1.0 - smoothstep(barrierX - 0.02, barrierX + 0.02, point.x);
        color += mix(vec3(0.03, 0.12, 0.2), vec3(0.08, 0.5, 0.75), incidentPhase * 0.5 + 0.5) * incidentMask * 0.34;
        float incidentCrest = pow(max(0.0, incidentPhase), 18.0) * incidentMask;
        color += vec3(0.18, 0.72, 1.0) * incidentCrest * 0.52;

        float distanceA = length(point - slitA);
        float distanceB = length(point - slitB);
        float waveA = cos(waveNumber * distanceA - timePhase);
        float waveB = cos(waveNumber * distanceB - timePhase + uPhaseOffset);
        float apertureA = exp(-abs(point.y - slitA.y) * 1.8);
        float apertureB = exp(-abs(point.y - slitB.y) * 1.8);
        float amplitude = (waveA * apertureA + waveB * apertureB) * 0.5;
        float probability = clamp((waveA * waveA + waveB * waveB + 2.0 * uCoherence * waveA * waveB) * 0.25, 0.0, 1.0);
        float propagated = smoothstep(barrierX, barrierX + 0.04, point.x);
        vec3 negative = vec3(0.15, 0.04, 0.34);
        vec3 positive = vec3(0.02, 0.54, 0.72);
        color += mix(negative, positive, amplitude * 0.5 + 0.5) * probability * propagated * 0.78;
        color += vec3(0.42, 0.86, 1.0) * pow(probability, 4.0) * propagated * 0.34;

        float slitOpening = max(
          1.0 - smoothstep(uSlitWidth * 0.45, uSlitWidth * 0.55, abs(point.y - slitA.y)),
          1.0 - smoothstep(uSlitWidth * 0.45, uSlitWidth * 0.55, abs(point.y - slitB.y))
        );
        float barrier = (1.0 - smoothstep(0.008, 0.018, abs(point.x - barrierX))) * (1.0 - slitOpening);
        color = mix(color, vec3(0.52, 0.61, 0.7), barrier * 0.78);
        float slitGlow = (1.0 - smoothstep(0.01, 0.04, abs(point.x - barrierX))) * slitOpening;
        color += vec3(0.42, 0.88, 1.0) * slitGlow * 0.8;

        float detector = 1.0 - smoothstep(0.006, 0.014, abs(point.x - screenX));
        float distanceToCenter = sqrt((screenX - barrierX) * (screenX - barrierX) + point.y * point.y);
        float sineTheta = point.y / max(0.001, distanceToCenter);
        float beta = 3.14159265 * uSlitWidth * sineTheta / max(0.04, uWavelength);
        float alpha = 3.14159265 * uSlitSeparation * sineTheta / max(0.04, uWavelength) + uPhaseOffset * 0.5;
        float envelope = abs(beta) < 0.001 ? 1.0 : pow(sin(beta) / beta, 2.0);
        float fringe = envelope * pow(cos(alpha), 2.0);
        color += mix(vec3(0.12, 0.18, 0.24), vec3(0.72, 0.94, 1.0), fringe) * detector * (0.3 + fringe * 1.4);
        float vignette = 1.0 - smoothstep(0.55, 1.45, length(point / vec2(max(1.0, uAspect), 1.0)));
        gl_FragColor = vec4(color * (0.65 + vignette * 0.35), 1.0);
      }
    `,
    depthWrite: false,
    depthTest: false,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);

  let raf = 0;
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const p = ctx.getParams();
    uniforms.uTime.value = now * 0.001;
    uniforms.uAspect.value = Math.max(1, ctx.container.clientWidth) / Math.max(1, ctx.container.clientHeight);
    uniforms.uWavelength.value = Number(p.wavelength ?? 0.14);
    uniforms.uSlitSeparation.value = Number(p.slitSeparation ?? 0.34);
    uniforms.uSlitWidth.value = Number(p.slitWidth ?? 0.085);
    uniforms.uCoherence.value = Number(p.coherence ?? 0.95);
    uniforms.uPhaseOffset.value = Number(p.phaseOffset ?? 0);
    uniforms.uPropagationSpeed.value = Number(p.propagationSpeed ?? 0.72);
    renderer.render(scene, camera);

    hudTick++;
    if (hudTick % 25 === 0) {
      ctx.onHudUpdate(
        `DOUBLE SLIT · λ=${uniforms.uWavelength.value.toFixed(2)} · d=${uniforms.uSlitSeparation.value.toFixed(2)} · Δφ=${uniforms.uPhaseOffset.value.toFixed(2)} rad`,
      );
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      quad.geometry.dispose();
      material.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 053: RK4 Strange Attractors (Lorenz / Rössler / Thomas)
// ============================================================================
export function mountStrangeAttractorScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 44);
  scene.background = new THREE.Color('#02040a');
  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.45,
    pitch: 0.25,
    distance: 9.2,
    minDistance: 3.8,
    maxDistance: 20,
  });

  const group = new THREE.Group();
  scene.add(group);

  const headsGeo = new THREE.SphereGeometry(0.052, 10, 10);
  const headsMat = new THREE.MeshBasicMaterial({ color: '#d9f4ff' });
  const MAX_PATHS = 20;
  const headsMesh = new THREE.InstancedMesh(headsGeo, headsMat, MAX_PATHS);
  headsMesh.frustumCulled = false;
  group.add(headsMesh);

  type PathData = { line: THREE.Line; pts: THREE.Vector3[] };
  let paths: PathData[] = [];
  let builtKey = '';

  const deriv = (sys: string, pt: THREE.Vector3, param: number) => {
    if (sys === 'rossler') {
      return new THREE.Vector3(-pt.y - pt.z, pt.x + 0.2 * pt.y, 0.2 + pt.z * (pt.x - param));
    }
    if (sys === 'thomas') {
      return new THREE.Vector3(Math.sin(pt.y) - param * pt.x, Math.sin(pt.z) - param * pt.y, Math.sin(pt.x) - param * pt.z);
    }
    return new THREE.Vector3(10 * (pt.y - pt.x), pt.x * (param - pt.z) - pt.y, pt.x * pt.y - (8 / 3) * pt.z);
  };

  const mapPt = (sys: string, pt: THREE.Vector3) => {
    if (sys === 'rossler') return new THREE.Vector3(pt.x * 0.22, pt.z * 0.22 - 1.5, pt.y * 0.22);
    if (sys === 'thomas') return pt.clone().multiplyScalar(0.72);
    return new THREE.Vector3(pt.x * 0.09, (pt.z - 24) * 0.09, pt.y * 0.09);
  };

  const rebuild = (sys: string, count: number, trailLen: number, chaos: number) => {
    for (const p of paths) {
      group.remove(p.line);
      p.line.geometry.dispose();
      (p.line.material as THREE.Material).dispose();
    }
    paths = [];

    const dt = sys === 'rossler' ? 0.018 : sys === 'thomas' ? 0.055 : 0.006;
    const warmup = sys === 'thomas' ? 420 : 700;
    const param = sys === 'lorenz' ? 20 + chaos * 16 : sys === 'rossler' ? 4.5 + chaos * 2.5 : 0.16 + chaos * 0.12;

    for (let idx = 0; idx < count; idx++) {
      const offset = (idx - (count - 1) / 2) * 0.0008;
      const pt = sys === 'thomas' ? new THREE.Vector3(0.12 + offset, 0.08, -0.05) : new THREE.Vector3(0.1 + offset, 0, 0);
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s < warmup + trailLen; s++) {
        const k1 = deriv(sys, pt, param);
        const k2 = deriv(sys, pt.clone().addScaledVector(k1, dt * 0.5), param);
        const k3 = deriv(sys, pt.clone().addScaledVector(k2, dt * 0.5), param);
        const k4 = deriv(sys, pt.clone().addScaledVector(k3, dt), param);
        pt.addScaledVector(k1, dt / 6).addScaledVector(k2, dt / 3).addScaledVector(k3, dt / 3).addScaledVector(k4, dt / 6);
        if (s >= warmup) pts.push(mapPt(sys, pt));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const hue = 0.5 + (idx / Math.max(1, count - 1)) * 0.32;
      const mat = new THREE.LineBasicMaterial({
        blending: THREE.AdditiveBlending,
        color: new THREE.Color().setHSL(hue, 0.82, 0.62),
        depthWrite: false,
        opacity: 0.18 + (idx / count) * 0.28,
        transparent: true,
      });
      const line = new THREE.Line(geo, mat);
      group.add(line);
      paths.push({ line, pts });
    }
    headsMesh.count = count;
  };

  const dummyM = new THREE.Matrix4();
  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.05);
    lastNow = now;
    const t = now * 0.001;
    const p = ctx.getParams();

    const sys = String(p.system ?? 'lorenz');
    const count = THREE.MathUtils.clamp(Math.round(Number(p.trajectoryCount ?? 10)), 2, MAX_PATHS);
    const trailLen = THREE.MathUtils.clamp(Math.round(Number(p.trailLength ?? 2200)), 600, 4000);
    const chaos = Number(p.chaos ?? 0.5);
    const intSpeed = Number(p.integrationSpeed ?? 1.0);
    const rotSpeed = Number(p.rotationSpeed ?? 0.16);

    const key = `${sys}|${count}|${trailLen}|${chaos.toFixed(2)}`;
    if (key !== builtKey) {
      builtKey = key;
      rebuild(sys, count, trailLen, chaos);
    }

    group.rotation.y += dt * rotSpeed * 0.22;
    for (let i = 0; i < paths.length; i++) {
      const pts = paths[i].pts;
      if (pts.length > 0) {
        const sIdx = Math.floor((t * intSpeed * 90 + i * 31) % pts.length);
        dummyM.makeTranslation(pts[sIdx].x, pts[sIdx].y, pts[sIdx].z);
        headsMesh.setMatrixAt(i, dummyM);
      }
    }
    headsMesh.instanceMatrix.needsUpdate = true;

    orbit.step(dt, 0);
    renderer.render(scene, camera);

    hudTick++;
    if (hudTick % 25 === 0) {
      ctx.onHudUpdate(`STRANGE ATTRACTOR · system=${sys.toUpperCase()} · ${count} RK4 orbits · ${trailLen} steps`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      for (const p of paths) {
        p.line.geometry.dispose();
        (p.line.material as THREE.Material).dispose();
      }
      headsGeo.dispose();
      headsMat.dispose();
      orbit.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 054: 48-Layer Volumetric Aurora Borealis
// ============================================================================
export function mountVolumetricAuroraScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 50);
  scene.background = new THREE.Color('#01030a');

  const uniforms = {
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uSolarWind: { value: 0.32 },
    uCurtainCount: { value: 7 },
    uFieldCurvature: { value: 0.65 },
    uAltitude: { value: 0.15 },
    uCurtainThickness: { value: 0.14 },
    uColorMix: { value: 0.62 },
    uExposure: { value: 1.1 },
    uPointer: { value: new THREE.Vector2(0, 0) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FULLSCREEN_QUAD_VERT,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime;
      uniform float uAspect;
      uniform float uSolarWind;
      uniform float uCurtainCount;
      uniform float uFieldCurvature;
      uniform float uAltitude;
      uniform float uCurtainThickness;
      uniform float uColorMix;
      uniform float uExposure;
      uniform vec2 uPointer;

      float hash31(vec3 point) {
        point = fract(point * 0.1031);
        point += dot(point, point.yzx + 33.33);
        return fract((point.x + point.y) * point.z);
      }

      float noise3(vec3 point) {
        vec3 cell = floor(point);
        vec3 local = fract(point);
        local = local * local * (3.0 - 2.0 * local);
        return mix(
          mix(mix(hash31(cell), hash31(cell + vec3(1,0,0)), local.x), mix(hash31(cell + vec3(0,1,0)), hash31(cell + vec3(1,1,0)), local.x), local.y),
          mix(mix(hash31(cell + vec3(0,0,1)), hash31(cell + vec3(1,0,1)), local.x), mix(hash31(cell + vec3(0,1,1)), hash31(cell + vec3(1,1,1)), local.x), local.y),
          local.z
        );
      }

      float starField(vec2 point) {
        vec2 grid = point * 150.0;
        vec2 cell = floor(grid);
        vec2 local = fract(grid) - 0.5;
        float seed = hash31(vec3(cell, 4.2));
        vec2 position = vec2(hash31(vec3(cell, 7.1)), hash31(vec3(cell, 12.7))) - 0.5;
        float star = pow(max(0.0, 1.0 - length(local - position * 0.76) * 18.0), 5.0);
        return star * step(0.975, seed) * (0.6 + seed);
      }

      void main() {
        vec2 uv = (vUv - 0.5) * 2.0;
        uv.x *= uAspect;
        vec3 background = mix(vec3(0.002, 0.006, 0.018), vec3(0.008, 0.018, 0.052), smoothstep(-1.0, 0.8, uv.y));
        background += vec3(0.52, 0.68, 0.92) * starField(uv + uPointer * 0.025);
        float horizon = exp(-abs(uv.y + 0.72) * 16.0);
        background += vec3(0.03, 0.14, 0.2) * horizon * 0.34;

        vec3 accumulated = vec3(0.0);
        float transmittance = 1.0;
        for (int step = 0; step < 48; step++) {
          float depth = (float(step) + 0.5) / 48.0;
          float z = depth * 4.2;
          vec3 point = vec3(
            uv.x * (0.72 + z * 0.12) + uPointer.x * z * 0.035,
            uv.y * (0.82 + z * 0.08) + uAltitude + uPointer.y * 0.05,
            z
          );
          float wind = uTime * uSolarWind * 0.18;
          float distortion = noise3(vec3(point.x * 0.7, point.y * 1.2, point.z * 0.32 + wind)) - 0.5;
          distortion += (noise3(vec3(point.x * 1.8 - wind, point.y * 2.2, point.z * 0.55)) - 0.5) * 0.35;
          float magneticCurve = point.y * point.y * uFieldCurvature * 0.42;
          float phase = point.x * uCurtainCount + distortion * 4.2 + magneticCurve + wind * 2.0;
          float sheet = exp(-abs(sin(phase)) / max(0.025, uCurtainThickness));
          float vertical = smoothstep(-0.78, -0.12, point.y) * smoothstep(1.08, 0.18, point.y);
          float folds = 0.58 + noise3(vec3(point.x * 0.8, point.y * 3.0 - wind, point.z * 0.24)) * 0.62;
          float density = sheet * vertical * folds * 0.085;
          vec3 green = vec3(0.08, 1.0, 0.48);
          vec3 violet = vec3(0.48, 0.22, 1.0);
          float spectralHeight = smoothstep(-0.15, 0.85, point.y) * uColorMix;
          vec3 emission = mix(green, violet, spectralHeight);
          emission += vec3(0.08, 0.34, 1.0) * depth * uColorMix * 0.3;
          accumulated += transmittance * emission * density;
          transmittance *= 1.0 - density * 0.72;
        }
        vec3 color = background + accumulated * uExposure;
        float vignette = 1.0 - smoothstep(0.55, 1.48, length(uv / vec2(max(1.0, uAspect), 1.0)));
        gl_FragColor = vec4(color * (0.62 + vignette * 0.38), 1.0);
      }
    `,
    depthWrite: false,
    depthTest: false,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);

  const targetPtr = new THREE.Vector2(0, 0);
  const onMove = (e: PointerEvent) => {
    const rect = renderer.domElement.getBoundingClientRect();
    targetPtr.set(
      ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1),
    );
  };
  renderer.domElement.addEventListener('pointermove', onMove);

  let raf = 0;
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const p = ctx.getParams();
    uniforms.uTime.value = now * 0.001;
    uniforms.uAspect.value = Math.max(1, ctx.container.clientWidth) / Math.max(1, ctx.container.clientHeight);
    uniforms.uSolarWind.value = Number(p.solarWind ?? 0.32);
    uniforms.uCurtainCount.value = Number(p.curtainCount ?? 7);
    uniforms.uFieldCurvature.value = Number(p.fieldCurvature ?? 0.65);
    uniforms.uAltitude.value = Number(p.altitude ?? 0.15);
    uniforms.uCurtainThickness.value = Number(p.curtainThickness ?? 0.14);
    uniforms.uColorMix.value = Number(p.colorMix ?? 0.62);
    uniforms.uExposure.value = Number(p.exposure ?? 1.1);
    uniforms.uPointer.value.lerp(targetPtr, 0.08);
    renderer.render(scene, camera);

    hudTick++;
    if (hudTick % 25 === 0) {
      ctx.onHudUpdate(
        `AURORA · 48 volumetric layers · curtains=${Math.round(uniforms.uCurtainCount.value)} · solarWind=${uniforms.uSolarWind.value.toFixed(2)}`,
      );
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointermove', onMove);
      quad.geometry.dispose();
      material.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 057: Sum of Squares Visual Geometric Proof
// ============================================================================
export function mountSumOfSquaresProofScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 42);
  scene.background = new THREE.Color('#05070b');
  scene.fog = new THREE.Fog('#05070b', 10, 18);

  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.28,
    pitch: 0.22,
    distance: 7.4,
    minDistance: 4.5,
    maxDistance: 12,
  });

  scene.add(new THREE.AmbientLight('#ffffff', 0.52));
  const dir = new THREE.DirectionalLight('#e6f4ff', 2.2);
  dir.position.set(4, 6, 5);
  scene.add(dir);
  const ptLight = new THREE.PointLight('#6ddcff', 0.8);
  ptLight.position.set(-3, 1, 2);
  scene.add(ptLight);

  const root = new THREE.Group();
  root.rotation.set(-0.2, -0.35, 0);
  scene.add(root);

  const LAYER_COLORS = ['#5eead4', '#38bdf8', '#818cf8', '#c084fc', '#f472b6', '#fb7185', '#f59e0b', '#eab308', '#84cc16'];
  const MAX_CUBES = 1024;
  const cubeGeo = new THREE.BoxGeometry(0.225, 0.225, 0.225);
  const cubeMat = new THREE.MeshStandardMaterial({ metalness: 0.24, roughness: 0.34 });

  const pyrMesh = new THREE.InstancedMesh(cubeGeo, cubeMat, MAX_CUBES);
  pyrMesh.frustumCulled = false;
  const shellMesh = new THREE.InstancedMesh(cubeGeo, cubeMat, MAX_CUBES);
  shellMesh.frustumCulled = false;
  root.add(pyrMesh);
  root.add(shellMesh);

  let builtKey = '';
  const dummyM = new THREE.Matrix4();
  const dummyQ = new THREE.Quaternion();
  const dummyPos = new THREE.Vector3();
  const dummyScale = new THREE.Vector3();
  const dummyColor = new THREE.Color();

  const rebuild = (n: number, k: number, explode: number, gap: number, proofStep: number) => {
    const cell = 0.25;
    const sideBySide = proofStep > 0;
    const pyrOffsetX = sideBySide ? -1.65 : 0;
    const pyrOffsetY = -0.2;

    let pIdx = 0;
    for (let layer = 1; layer <= n && pIdx < MAX_CUBES; layer++) {
      dummyColor.set(LAYER_COLORS[(layer - 1) % LAYER_COLORS.length]);
      for (let x = 0; x < layer; x++) {
        for (let z = 0; z < layer && pIdx < MAX_CUBES; z++) {
          dummyPos.set(
            pyrOffsetX + (x - (layer - 1) / 2) * cell,
            pyrOffsetY + (n - layer) * cell - (n - 1) * cell * 0.45,
            (z - (layer - 1) / 2) * cell,
          );
          dummyScale.setScalar(gap);
          dummyM.compose(dummyPos, dummyQ, dummyScale);
          pyrMesh.setMatrixAt(pIdx, dummyM);
          pyrMesh.setColorAt(pIdx, dummyColor);
          pIdx++;
        }
      }
    }
    pyrMesh.count = pIdx;
    pyrMesh.instanceMatrix.needsUpdate = true;
    if (pyrMesh.instanceColor) pyrMesh.instanceColor.needsUpdate = true;

    let sIdx = 0;
    if (sideBySide) {
      const center = k / 2;
      for (let x = 0; x <= k; x++) {
        for (let y = 0; y <= k; y++) {
          for (let z = 0; z <= k && sIdx < MAX_CUBES; z++) {
            const bCount = Number(x === k) + Number(y === k) + Number(z === k);
            if (bCount === 0) continue;
            const dVec = new THREE.Vector3(Number(x === k), Number(y === k), Number(z === k)).normalize();
            dummyPos.set(1.65 + (x - center) * cell, (y - center) * cell, (z - center) * cell)
              .addScaledVector(dVec, explode * 0.34);
            dummyScale.setScalar(gap);
            dummyM.compose(dummyPos, dummyQ, dummyScale);
            dummyColor.set(bCount === 1 ? '#49d9ff' : bCount === 2 ? '#ffad42' : '#ffffff');
            shellMesh.setMatrixAt(sIdx, dummyM);
            shellMesh.setColorAt(sIdx, dummyColor);
            sIdx++;
          }
        }
      }
    }
    shellMesh.count = sIdx;
    shellMesh.instanceMatrix.needsUpdate = true;
    if (shellMesh.instanceColor) shellMesh.instanceColor.needsUpdate = true;
  };

  const STEPS = [
    'S₂(n) = 1²+2²+···+n²',
    '(k+1)³ − k³ = 3k² + 3k + 1',
    '(n+1)³ − 1 = 3S₂(n) + 3Σk + n',
    'S₂(n) = n(n+1)(2n+1) / 6',
  ];

  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.05);
    lastNow = now;
    const p = ctx.getParams();

    const n = THREE.MathUtils.clamp(Math.round(Number(p.n ?? 6)), 2, 9);
    const k = THREE.MathUtils.clamp(Math.round(Number(p.examinedK ?? 5)), 1, n);
    const explode = Number(p.explodeShell ?? 0.22);
    const gap = Number(p.cubeGap ?? 0.9);
    const rotSpeed = Number(p.rotationSpeed ?? 0.14);
    const proofStep = THREE.MathUtils.clamp(Math.round(Number(p.proofStep ?? 1)), 0, 3);

    const key = `${n}|${k}|${explode.toFixed(2)}|${gap.toFixed(2)}|${proofStep}`;
    if (key !== builtKey) {
      builtKey = key;
      rebuild(n, k, explode, gap, proofStep);
    }

    root.rotation.y += dt * rotSpeed * 0.25;
    orbit.step(dt, 0);
    renderer.render(scene, camera);

    hudTick++;
    if (hudTick % 20 === 0) {
      ctx.onHudUpdate(
        `PROOF STEP ${proofStep + 1}/4: ${STEPS[proofStep]} · k=${k}: 3(${k})²+3(${k})+1 = ${(k + 1) ** 3 - k ** 3}`,
      );
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      cubeGeo.dispose();
      cubeMat.dispose();
      orbit.dispose();
      disposeStage();
    },
  };
}
