import * as THREE from 'three';
import {
  createThreeStage,
  type ActiveSceneHandle,
  type SceneRunContext,
} from './web3dEnginesA';
import { FULLSCREEN_QUAD_VERT, mountCanvas2DStage } from './web3dShared';

// ============================================================================
// 026 - Code Meltdown (Canvas Code Texture + FBM Thermal Drip GLSL)
// ============================================================================
export function mountCodeMeltdownScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 45);
  const SOURCE_LINES = [
    'function visualModule(seed, time, pointer) {',
    '  const uv = domainWarp(pointer.xy + time * 0.08);',
    '  const heat = fbm(uv * 2.4 + seed);',
    '  const glyph = mix("CODE", "MELTDOWN", heat);',
    '  return bloom(soften(glyph, heat));',
    '}',
    '',
    'const frame = visualModule(seed, time, pointer);',
    'renderer.present(frame);',
  ];

  const makeCodeTex = (w: number, h: number, glyphSize: number) => {
    const aspect = w / Math.max(h, 1);
    const maxDim = 1280;
    const tw = Math.max(512, Math.round(aspect >= 1 ? maxDim : maxDim * aspect));
    const th = Math.max(512, Math.round(aspect >= 1 ? maxDim / aspect : maxDim));
    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const c = canvas.getContext('2d');
    if (c) {
      const scale = tw / Math.max(w, 1);
      const fs = Math.max(10, glyphSize * scale);
      const lh = fs * 1.32;
      const rows = Math.ceil(th / lh) + 1;
      c.clearRect(0, 0, tw, th);
      c.fillStyle = '#ffffff';
      c.font = `600 ${fs}px "SFMono-Regular", Menlo, Consolas, monospace`;
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      for (let r = 0; r < rows; r++) {
        c.fillText(`${SOURCE_LINES[r % SOURCE_LINES.length]}    `.repeat(6), 16, (r + 0.5) * lh);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  };

  let builtGlyph = 13;
  let codeTex = makeCodeTex(ctx.container.clientWidth, ctx.container.clientHeight, builtGlyph);

  const uniforms = {
    uCodeTexture: { value: codeTex },
    uResolution: { value: new THREE.Vector2(Math.max(1, ctx.container.clientWidth), Math.max(1, ctx.container.clientHeight)) },
    uPointer: { value: new THREE.Vector2(0.5, 0.5) },
    uPointerHeat: { value: 0 },
    uTime: { value: 0 },
    uFlowSpeed: { value: 0.9 },
    uHeatRadius: { value: 0.28 },
    uMeltStrength: { value: 0.24 },
    uTurbulence: { value: 0.72 },
    uTrailLength: { value: 4.0 },
    uAmbientHeat: { value: 0.78 },
    uColdColor: { value: new THREE.Color('#74d8ff') },
    uHotColor: { value: new THREE.Color('#ff5d3b') },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FULLSCREEN_QUAD_VERT,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D uCodeTexture;
      uniform vec2 uResolution, uPointer;
      uniform float uPointerHeat, uTime, uFlowSpeed, uHeatRadius, uMeltStrength, uTurbulence, uTrailLength, uAmbientHeat;
      uniform vec3 uColdColor, uHotColor;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p){
        vec2 c = floor(p), f = fract(p), s = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(c), hash(c + vec2(1,0)), s.x), mix(hash(c + vec2(0,1)), hash(c + vec2(1,1)), s.x), s.y);
      }
      float fbm(vec2 p){
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { v += noise(p) * a; p = mat2(1.7, 1.1, -1.1, 1.7) * p + 0.17; a *= 0.5; }
        return v;
      }
      float sampleCode(vec2 uv){ vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0)); return texture2D(uCodeTexture, uv).a * inside.x * inside.y; }
      void main() {
        float aspect = uResolution.x / max(uResolution.y, 1.0);
        vec2 as = vec2(aspect, 1.0);
        float t = uTime * uFlowSpeed;
        vec2 ambPos = vec2(0.5 + sin(t * 0.31) * 0.31, 0.5 + cos(t * 0.24) * 0.27);
        float ptrDist = length((vUv - uPointer) * as);
        float ambDist = length((vUv - ambPos) * as);
        float heat = clamp(max((1.0 - smoothstep(0.0, uHeatRadius, ptrDist)) * uPointerHeat, (1.0 - smoothstep(0.0, uHeatRadius * 0.82, ambDist)) * uAmbientHeat), 0.0, 1.0);
        float flowN = fbm(vec2(vUv.x * 15.0, vUv.y * 2.2 - t * 0.34));
        float fineN = noise(vec2(vUv.x * 42.0 + t * 0.16, vUv.y * 8.0));
        float melt = heat * heat * uMeltStrength * mix(0.3, 1.0, flowN);
        float hDrift = (fineN - 0.5) * uTurbulence * heat * 0.055;
        vec2 mUv = vUv + vec2(hDrift, melt);
        float glyph = sampleCode(mUv);
        float trail = 0.0;
        for (int i = 1; i <= 6; i++) {
          float si = float(i);
          if (si <= uTrailLength) {
            float prog = si / max(uTrailLength, 1.0);
            trail = max(trail, sampleCode(mUv + vec2(hDrift * prog * 0.4, si * (0.004 + heat * 0.008))) * (1.0 - prog * 0.78));
          }
        }
        vec2 tx = 2.0 / max(uResolution, vec2(1.0));
        float glow = (sampleCode(mUv + vec2(tx.x,0)) + sampleCode(mUv - vec2(tx.x,0)) + sampleCode(mUv + vec2(0,tx.y)) + sampleCode(mUv - vec2(0,tx.y))) * 0.25;
        vec3 col = mix(vec3(0.006, 0.012, 0.027), vec3(0.018, 0.025, 0.052), vUv.y);
        vec3 cc = mix(uColdColor, uHotColor, pow(heat, 0.62));
        col += uColdColor * glyph * mix(0.42, 0.18, heat) + cc * glyph * (0.38 + heat * 0.82) + uHotColor * trail * heat * 0.85 + cc * glow * (0.05 + heat * 0.24);
        col += uHotColor * (exp(-ambDist * 8.0) * uAmbientHeat + exp(-ptrDist * 7.0) * uPointerHeat) * 0.025;
        float vig = 1.0 - smoothstep(0.28, 1.25, length((vUv - 0.5) * vec2(1.0, 0.86)));
        gl_FragColor = vec4(col * vig, 1.0);
      }
    `,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  scene.add(quad);

  let targetHeat = 0;
  const onMove = (e: PointerEvent) => {
    const r = renderer.domElement.getBoundingClientRect();
    uniforms.uPointer.value.set((e.clientX - r.left) / Math.max(1, r.width), 1 - (e.clientY - r.top) / Math.max(1, r.height));
    targetHeat = 1;
  };
  const onLeave = () => { targetHeat = 0; };
  renderer.domElement.addEventListener('pointermove', onMove);
  renderer.domElement.addEventListener('pointerleave', onLeave);

  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;
  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.05);
    lastNow = now;
    const p = ctx.getParams();
    const glyphSize = Number(p.glyphSize ?? 13);
    if (Math.abs(glyphSize - builtGlyph) > 0.4) {
      builtGlyph = glyphSize;
      codeTex.dispose();
      codeTex = makeCodeTex(ctx.container.clientWidth, ctx.container.clientHeight, glyphSize);
      uniforms.uCodeTexture.value = codeTex;
    }
    uniforms.uTime.value += dt;
    uniforms.uPointerHeat.value += (targetHeat - uniforms.uPointerHeat.value) * (1 - Math.exp(-6 * dt));
    uniforms.uResolution.value.set(Math.max(1, ctx.container.clientWidth), Math.max(1, ctx.container.clientHeight));
    uniforms.uFlowSpeed.value = Number(p.flowSpeed ?? 0.9);
    uniforms.uHeatRadius.value = Number(p.heatRadius ?? 0.28);
    uniforms.uMeltStrength.value = Number(p.meltStrength ?? 0.24);
    uniforms.uTurbulence.value = Number(p.turbulence ?? 0.72);
    uniforms.uTrailLength.value = Number(p.trailLength ?? 4);
    uniforms.uAmbientHeat.value = Number(p.ambientHeat ?? 0.78);
    uniforms.uColdColor.value.set(String(p.coldColor ?? '#74d8ff'));
    uniforms.uHotColor.value.set(String(p.hotColor ?? '#ff5d3b'));

    renderer.render(scene, camera);
    if (now - hudTick > 400) {
      hudTick = now;
      ctx.onHudUpdate(`FBM 热熔字符着色器 · 熔融强度 ${uniforms.uMeltStrength.value.toFixed(2)} · 移动光标局部加热代码流`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose() {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerleave', onLeave);
      codeTex.dispose();
      quad.geometry.dispose();
      mat.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 031 - ASCII Motion Cards (Tactile Paper Glyph Field Switcher)
// ============================================================================
export function mountAsciiMotionCardsScene(ctx: SceneRunContext): ActiveSceneHandle {
  const stage = mountCanvas2DStage(ctx.container);
  const CARDS = [
    { title: 'Signal Orbit', desc: '双信号瓣绕蚀刻中心轨道旋舞，二值字符密度揭示交叠域。' },
    { title: 'Narrative Current', desc: '紧凑信源核心释放流动尾迹，映射行进方向与瞬时动量。' },
    { title: 'Folded Wave', desc: '多层字符波脊折叠出柔波干涉缝，随时间平滑漂移。' },
  ];
  const GLYPH_SETS: Record<string, string> = {
    Binary: '0101011001010011',
    Dense: '@%#*+=-:.',
    Math: 'Σ∆∫≈+−×·',
  };

  let cardIdx = 0;
  let elapsed = 0;
  let paused = false;
  const onClick = () => { cardIdx = (cardIdx + 1) % CARDS.length; };
  stage.canvas.addEventListener('click', onClick);

  const shapeField = (x: number, y: number, variant: number, t: number) => {
    const nx = x * 2 - 1;
    const ny = y * 2 - 1;
    if (variant === 0) {
      const a = Math.hypot(nx + 0.27 + Math.sin(t * 0.7) * 0.05, ny * 1.2 + 0.08);
      const b = Math.hypot(nx - 0.2, ny * 1.05 - 0.1);
      const cut = Math.hypot(nx * 1.15, ny * 1.28);
      return Math.max(0, 1 - Math.min(a, b) * 1.25) * (cut > 0.32 ? 1 : 0.18);
    }
    if (variant === 1) {
      const body = 1 - Math.hypot(nx * 0.9 - 0.12, ny * 1.62) * 1.42;
      const tail = 1 - Math.hypot(nx * 1.7 + 0.58, (ny - Math.sin(nx * 5.5 + t) * 0.1) * 3.1) * 1.08;
      return Math.max(0, Math.max(body, tail * 0.82));
    }
    const rA = Math.exp(-Math.abs(ny - Math.sin(nx * 4.2 + t * 0.8) * 0.24) * 5.8);
    const rB = Math.exp(-Math.abs(ny + Math.sin(nx * 3.2 - t * 0.55) * 0.2) * 6.8);
    return Math.max(0, Math.max(rA, rB * 0.74) * Math.max(0, 1 - Math.abs(nx) * 0.72));
  };

  let raf = 0;
  let prev = performance.now();
  let hudTick = 0;
  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const dt = Math.min((now - prev) * 0.001, 0.04);
    prev = now;
    const p = ctx.getParams();
    const speed = Number(p.driftSpeed ?? 0.72);
    const density = Math.max(28, Math.round(Number(p.density ?? 58)));
    const thresh = Number(p.threshold ?? 0.2);
    const glyphKey = String(p.glyphSet ?? 'Binary');
    const glyphs = GLYPH_SETS[glyphKey] ?? GLYPH_SETS.Binary;
    const ink = String(p.ink ?? '#46549f');
    const accent = String(p.accent ?? '#8a62d0');
    const presetCard = p.cardIndex !== undefined ? Number(p.cardIndex) : -1;
    const activeIdx = presetCard >= 0 && presetCard < CARDS.length ? presetCard : cardIdx;
    if (!paused) elapsed += dt * speed;

    const { width, height } = stage.getSize();
    const c = stage.ctx2d;
    c.fillStyle = '#ebebe6';
    c.fillRect(0, 0, width, height);

    const cardW = Math.min(width * 0.84, 560);
    const cardH = Math.min(height * 0.78, cardW * 0.74);
    const left = (width - cardW) * 0.5;
    const top = (height - cardH) * 0.46;

    c.save();
    c.fillStyle = '#f7f7f4';
    c.shadowColor = 'rgba(20, 26, 48, 0.16)';
    c.shadowBlur = 24;
    c.shadowOffsetY = 10;
    c.fillRect(left, top, cardW, cardH);
    c.restore();

    const cols = density;
    const rows = Math.max(16, Math.round(cols * (cardH / cardW) * 0.72));
    const cw = (cardW - 36) / cols;
    const ch = (cardH - 86) / rows;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `${Math.max(7, cw * 0.84)}px ui-monospace, monospace`;

    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const val = shapeField(col / (cols - 1), r / (rows - 1), activeIdx, elapsed)
          + Math.sin(col * 0.53 + r * 0.31 + elapsed * 1.7) * 0.1;
        if (val < thresh) continue;
        const inten = Math.min(1, Math.max(0, val));
        const drift = Math.sin(elapsed * 1.2 + col * 0.17 + r * 0.09) * inten * 2.2;
        c.globalAlpha = 0.2 + inten * 0.78;
        c.fillStyle = inten > 0.66 ? accent : ink;
        c.fillText(
          glyphs[(col + r * 7 + activeIdx * 11) % glyphs.length],
          left + 18 + (col + 0.5) * cw + drift,
          top + 18 + (r + 0.5) * ch,
        );
      }
    }
    c.globalAlpha = 1;
    c.fillStyle = '#252936';
    c.textAlign = 'left';
    c.font = '700 14px system-ui, sans-serif';
    c.fillText(`0${activeIdx + 1} · ${CARDS[activeIdx].title}`, left + 20, top + cardH - 38);
    c.fillStyle = '#5f657a';
    c.font = '12px system-ui, sans-serif';
    c.fillText(CARDS[activeIdx].desc, left + 20, top + cardH - 18);

    if (now - hudTick > 350) {
      hudTick = now;
      ctx.onHudUpdate(`ASCII 动态卡片 · ${CARDS[activeIdx].title} (${glyphKey}) · 点击卡片切换下一张`);
    }
  };
  raf = requestAnimationFrame(draw);

  return {
    reset() { cardIdx = 0; elapsed = 0; paused = false; },
    dispose() {
      cancelAnimationFrame(raf);
      stage.canvas.removeEventListener('click', onClick);
      stage.dispose();
    },
  };
}

// ============================================================================
// 035 - Trajectory Data Cinema (AIS Vessel Window Flow Map)
// ============================================================================
export function mountTrajectoryDataCinemaScene(ctx: SceneRunContext): ActiveSceneHandle {
  const stage = mountCanvas2DStage(ctx.container);
  interface Route { pts: { x: number; y: number }[]; hue: number; seed: number }
  const fract = (v: number) => v - Math.floor(v);
  const buildRoutes = (count: number): Route[] =>
    Array.from({ length: count }, (_, ri) => {
      const seed = fract(Math.sin(ri * 91.77) * 911.31);
      const startY = 0.2 + fract(Math.sin(ri * 33.2) * 17.1) * 0.66;
      const ch = fract(Math.sin(ri * 19.91) * 31.7);
      const pts = Array.from({ length: 96 }, (_, pi) => {
        const t = pi / 95;
        return {
          x: 0.18 + t * 0.68 + Math.sin(t * Math.PI * 4 + seed * 7) * 0.035 + Math.sin(ri) * 0.02,
          y: startY + Math.sin(t * Math.PI * 2.8 + seed * 9) * (0.04 + ch * 0.035) + (ch - 0.5) * 0.18 * t,
        };
      });
      return { pts, hue: 178 + seed * 68, seed };
    });

  let builtCount = 94;
  let routes = buildRoutes(builtCount);
  let progress = 0;
  let playing = true;
  const onClick = () => { playing = !playing; };
  stage.canvas.addEventListener('click', onClick);

  let raf = 0;
  let prev = performance.now();
  let hudTick = 0;
  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const dt = Math.min((now - prev) * 0.001, 0.05);
    prev = now;
    const p = ctx.getParams();
    const count = Math.max(24, Math.min(160, Math.round(Number(p.routeCount ?? 94))));
    if (count !== builtCount) {
      builtCount = count;
      routes = buildRoutes(count);
    }
    const dur = Math.max(5, Number(p.playbackDuration ?? 16));
    const hist = Number(p.historyWindow ?? 0.24);
    const glow = Number(p.glow ?? 0.68);
    const lw = Number(p.lineWidth ?? 1.15);
    if (playing) progress = (progress + dt / dur) % 1;

    const { width, height } = stage.getSize();
    const c = stage.ctx2d;
    c.fillStyle = '#02070e';
    c.fillRect(0, 0, width, height);

    // Coastline
    c.save();
    c.strokeStyle = 'rgba(180, 230, 255, 0.22)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(width * 0.12, height * 0.12);
    for (let i = 0; i <= 42; i++) {
      const t = i / 42;
      c.lineTo(width * (0.1 + t * 0.22 + Math.sin(t * 13) * 0.015), height * (0.15 + t * 0.72 + Math.sin(t * 8) * 0.025));
    }
    c.stroke();
    c.fillStyle = 'rgba(180,230,255,0.4)';
    c.font = '11px ui-monospace, monospace';
    c.fillText('SHANGHAI', width * 0.18, height * 0.62);
    c.fillText('EAST CHINA SEA', width * 0.56, height * 0.18);
    c.restore();

    for (const r of routes) {
      c.shadowBlur = 0;
      c.beginPath();
      r.pts.forEach((pt, idx) => (idx === 0 ? c.moveTo(pt.x * width, pt.y * height) : c.lineTo(pt.x * width, pt.y * height)));
      c.strokeStyle = `hsla(${r.hue}, 100%, 68%, 0.055)`;
      c.lineWidth = lw;
      c.stroke();

      const local = Math.max(0, Math.min(1, (progress - r.seed * 0.24) / 0.76));
      const head = Math.min(r.pts.length - 1, Math.floor(local * (r.pts.length - 1)));
      const start = Math.max(0, head - Math.max(3, Math.floor(r.pts.length * hist)));
      if (head > start) {
        c.beginPath();
        for (let i = start; i <= head; i++) {
          const pt = r.pts[i];
          if (i === start) c.moveTo(pt.x * width, pt.y * height);
          else c.lineTo(pt.x * width, pt.y * height);
        }
        c.shadowColor = `hsla(${r.hue}, 100%, 72%, ${glow})`;
        c.shadowBlur = 11 * glow;
        c.strokeStyle = `hsla(${r.hue}, 100%, 68%, 0.68)`;
        c.lineWidth = lw * (0.8 + r.seed * 0.55);
        c.stroke();
      }
      const hpt = r.pts[head];
      c.shadowBlur = 8 * glow;
      c.fillStyle = `hsla(${r.hue}, 100%, 82%, ${local > 0 ? 0.94 : 0.14})`;
      c.beginPath();
      c.arc(hpt.x * width, hpt.y * height, 1.5 + r.seed * 1.6, 0, Math.PI * 2);
      c.fill();
    }
    c.shadowBlur = 0;

    if (now - hudTick > 300) {
      hudTick = now;
      ctx.onHudUpdate(`东海 AIS 航迹流 (${routes.length} 条航线) · 播放进度 ${Math.round(progress * 100)}% · 点击画布${playing ? '暂停' : '继续'}`);
    }
  };
  raf = requestAnimationFrame(draw);

  return {
    reset() { progress = 0; playing = true; },
    dispose() {
      cancelAnimationFrame(raf);
      stage.canvas.removeEventListener('click', onClick);
      stage.dispose();
    },
  };
}

// ============================================================================
// 039 - Air Surface Mouse (Refracting Membrane Coordinate Grid)
// ============================================================================
export function mountAirSurfaceMouseScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 50);
  const uniforms = {
    uTime: { value: 0 },
    uPointer: { value: new THREE.Vector2(0, 0) },
    uRefraction: { value: 0.72 },
    uRippleStrength: { value: 0.42 },
    uGridScale: { value: 9.5 },
    uSpeed: { value: 0.7 },
    uInteraction: { value: 0.5 },
    uAspect: { value: 1.5 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FULLSCREEN_QUAD_VERT,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime, uRefraction, uRippleStrength, uGridScale, uSpeed, uInteraction, uAspect;
      uniform vec2 uPointer;
      float grid(vec2 uv) {
        vec2 g = abs(fract(uv) - 0.5);
        return 1.0 - smoothstep(0.0, 0.025, min(g.x, g.y));
      }
      void main() {
        vec2 uv = vUv * 2.0 - 1.0;
        vec2 delta = uv - uPointer;
        delta.x *= uAspect;
        float d = length(delta);
        float t = uTime * uSpeed;
        float ripple = sin(d * 32.0 - t * 6.0) * exp(-d * 3.2) * uRippleStrength * uInteraction;
        vec2 normalLike = normalize(uv - uPointer + 0.0001) * ripple;
        vec2 refr = uv + normalLike * uRefraction + vec2(sin(uv.y * 8.0 + t), cos(uv.x * 7.0 - t)) * 0.012;
        float g1 = grid(refr * uGridScale);
        float g2 = grid(refr * uGridScale * 0.5 + 0.25);
        float membrane = (1.0 - smoothstep(0.08, 0.95, d)) * 0.45 * uInteraction + abs(ripple) * 1.4;
        vec3 col = vec3(0.015, 0.022, 0.032) + vec3(0.32, 0.86, 1.0) * (g1 * 0.28 + g2 * 0.12 + membrane * 0.42);
        col += vec3(1.0, 0.92, 0.72) * pow(max(0.0, ripple), 2.0) * 2.2;
        float vig = 1.0 - smoothstep(0.2, 1.45, length(uv));
        gl_FragColor = vec4(col * vig, 1.0);
      }
    `,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  scene.add(quad);

  const curPtr = new THREE.Vector2(0, 0);
  const prevPtr = new THREE.Vector2(0, 0);
  let interaction = 0.55;
  let moved = false;
  const onMove = (e: PointerEvent) => {
    const r = renderer.domElement.getBoundingClientRect();
    curPtr.set(((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1, -(((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1));
    moved = true;
  };
  renderer.domElement.addEventListener('pointermove', onMove);

  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;
  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.05);
    lastNow = now;
    const p = ctx.getParams();
    uniforms.uTime.value += dt;
    if (!moved) {
      curPtr.set(Math.sin(uniforms.uTime.value * 0.9) * 0.35, Math.cos(uniforms.uTime.value * 1.2) * 0.25);
    }
    const vel = curPtr.distanceTo(prevPtr) / Math.max(dt, 0.001);
    prevPtr.copy(curPtr);
    const target = moved ? Math.min(1, Math.max(0.22, vel * 0.12)) : 0.65;
    interaction = THREE.MathUtils.damp(interaction, target, vel > 0.1 ? 14 : 4, dt);

    uniforms.uPointer.value.copy(curPtr);
    uniforms.uInteraction.value = interaction;
    uniforms.uRefraction.value = Number(p.refraction ?? 0.72);
    uniforms.uRippleStrength.value = Number(p.rippleStrength ?? 0.42);
    uniforms.uGridScale.value = Number(p.gridScale ?? 9.5);
    uniforms.uSpeed.value = Number(p.speed ?? 0.7);
    uniforms.uAspect.value = ctx.container.clientWidth / Math.max(1, ctx.container.clientHeight);
    renderer.render(scene, camera);

    if (now - hudTick > 400) {
      hudTick = now;
      ctx.onHudUpdate(`空气膜光学折射场 · 折射率偏移 ${uniforms.uRefraction.value.toFixed(2)} · 移动光标激起张力波`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose() {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointermove', onMove);
      quad.geometry.dispose();
      mat.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 043 - Metaball Liquid UI (Glass Device Bezel + Cohesive Magnetic Blobs)
// ============================================================================
export function mountMetaballLiquidUIScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 45);
  const MAX_BLOBS = 12;
  const blobs = Array.from({ length: MAX_BLOBS }, (_, i) => ({
    phase: i * 1.71,
    pos: new THREE.Vector2(Math.sin(i * 2.1) * 0.08, 0.32 - (i / (MAX_BLOBS - 1)) * 0.64),
    radius: 0.072 + ((i * 7) % 5) * 0.008,
    vel: new THREE.Vector2(),
  }));

  const uniforms = {
    uAspect: { value: 1.5 },
    uTime: { value: 0 },
    uGlow: { value: 1.0 },
    uMergeSoftness: { value: 0.5 },
    uBlobCount: { value: 8 },
    uBlobs: { value: Array.from({ length: MAX_BLOBS }, () => new THREE.Vector4()) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FULLSCREEN_QUAD_VERT,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uAspect, uTime, uGlow, uMergeSoftness;
      uniform int uBlobCount;
      uniform vec4 uBlobs[${MAX_BLOBS}];
      float roundedBox(vec2 p, vec2 hs, float r) {
        vec2 q = abs(p) - hs + r;
        return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
      }
      float liquidField(vec2 p) {
        float f = 0.0;
        for (int i = 0; i < ${MAX_BLOBS}; i++) {
          if (i >= uBlobCount) continue;
          vec2 d = p - uBlobs[i].xy;
          f += uBlobs[i].z * uBlobs[i].z / (dot(d, d) + 0.0012);
        }
        return f;
      }
      void main() {
        vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
        float shellD = roundedBox(p, vec2(0.292, 0.462), 0.072);
        float screenD = roundedBox(p, vec2(0.265, 0.435), 0.058);
        float shell = 1.0 - smoothstep(-0.002, 0.004, shellD);
        float screen = 1.0 - smoothstep(-0.002, 0.004, screenD);
        vec3 bg = mix(vec3(0.006, 0.009, 0.015), vec3(0.018, 0.028, 0.04), 1.0 - length(p) * 0.55);
        float rim = smoothstep(0.018, -0.006, shellD) - smoothstep(0.002, -0.02, screenD);
        vec3 shellCol = mix(vec3(0.025, 0.028, 0.038), vec3(0.18, 0.2, 0.24), rim);
        vec3 scrCol = mix(vec3(0.004, 0.004, 0.012), vec3(0.014, 0.008, 0.028), vUv.y);
        float field = liquidField(p);
        float thresh = 0.94 - uMergeSoftness * 0.16;
        float liq = smoothstep(thresh - 0.07, thresh + 0.07, field) * screen;
        float oGlow = smoothstep(thresh - 0.48, thresh - 0.05, field) * (1.0 - liq) * screen;
        float e = 0.0028;
        vec2 grad = vec2(liquidField(p + vec2(e,0)) - liquidField(p - vec2(e,0)), liquidField(p + vec2(0,e)) - liquidField(p - vec2(0,e)));
        vec3 n = normalize(vec3(-grad * 0.22, 1.0));
        float hl = pow(max(dot(n, normalize(vec3(-0.5, 0.72, 0.8))), 0.0), 18.0);
        float edge = 1.0 - smoothstep(0.0, 0.12, abs(field - thresh));
        float flow = 0.5 + 0.5 * sin(p.y * 8.0 - p.x * 5.0 + uTime * 0.34);
        vec3 cyan = vec3(0.04, 0.65, 0.95), mag = vec3(0.96, 0.08, 0.52);
        vec3 liqCol = mix(mag, cyan, clamp(p.y + 0.55 + flow * 0.18, 0.0, 1.0)) * (0.52 + min(field, 2.2) * 0.24);
        liqCol += vec3(1.0, 0.72, 0.9) * hl * 0.9 + vec3(0.45, 0.9, 1.0) * edge * 0.3;
        vec3 col = mix(mix(bg, shellCol, shell), scrCol, screen);
        col += mix(mag, cyan, flow) * oGlow * uGlow * 0.34;
        col = mix(col, liqCol, liq);
        col += smoothstep(0.72, 0.0, abs(p.x + p.y * 0.18 + 0.17)) * screen * 0.055;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  scene.add(quad);

  const ptr = new THREE.Vector2(0, 0);
  let dragging = false;
  const onDown = (e: PointerEvent) => {
    dragging = true;
    const r = renderer.domElement.getBoundingClientRect();
    const asp = ctx.container.clientWidth / Math.max(1, ctx.container.clientHeight);
    ptr.set((((e.clientX - r.left) / Math.max(1, r.width)) - 0.5) * asp, (0.5 - (e.clientY - r.top) / Math.max(1, r.height)));
  };
  const onMove = (e: PointerEvent) => {
    const r = renderer.domElement.getBoundingClientRect();
    const asp = ctx.container.clientWidth / Math.max(1, ctx.container.clientHeight);
    ptr.set((((e.clientX - r.left) / Math.max(1, r.width)) - 0.5) * asp, (0.5 - (e.clientY - r.top) / Math.max(1, r.height)));
  };
  const onUp = () => { dragging = false; };
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);

  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;
  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.035);
    lastNow = now;
    const p = ctx.getParams();
    const count = Math.max(3, Math.min(MAX_BLOBS, Math.round(Number(p.blobCount ?? 8))));
    const cohesion = Number(p.cohesion ?? 0.65);
    const flowSpeed = Number(p.flowSpeed ?? 0.85);
    const aspect = ctx.container.clientWidth / Math.max(1, ctx.container.clientHeight);
    uniforms.uTime.value += dt;
    const t = uniforms.uTime.value;
    const damping = Math.exp(-(2.6 + cohesion * 2.4) * dt);

    blobs.forEach((b, idx) => {
      const ratio = count === 1 ? 0.5 : idx / Math.max(1, count - 1);
      const tgt = new THREE.Vector2(Math.sin(t * flowSpeed * 0.62 + b.phase) * 0.105, 0.32 - ratio * 0.64 + Math.sin(t * flowSpeed + b.phase * 0.7) * 0.025);
      b.vel.addScaledVector(tgt.sub(b.pos), (1.4 + cohesion * 2.8) * dt);
      if (dragging && Math.abs(ptr.x) < 0.27 && Math.abs(ptr.y) < 0.44) {
        const pull = ptr.clone().sub(b.pos);
        const dist = pull.length();
        if (dist < 0.42 && dist > 1e-4) b.vel.addScaledVector(pull.normalize(), (1 - dist / 0.42) * 2.8 * dt);
      }
      b.vel.multiplyScalar(damping);
      b.pos.addScaledVector(b.vel, dt * 3.2);
      b.pos.x = THREE.MathUtils.clamp(b.pos.x, -0.2, 0.2);
      b.pos.y = THREE.MathUtils.clamp(b.pos.y, -0.36, 0.36);
      uniforms.uBlobs.value[idx].set(b.pos.x, b.pos.y, b.radius, b.phase);
    });

    uniforms.uAspect.value = aspect;
    uniforms.uGlow.value = Number(p.glow ?? 1.0);
    uniforms.uMergeSoftness.value = Number(p.mergeSoftness ?? 0.5);
    uniforms.uBlobCount.value = count;
    renderer.render(scene, camera);

    if (now - hudTick > 400) {
      hudTick = now;
      ctx.onHudUpdate(`Metaball 液态界面 UI (${count} 颗磁吸液滴) · 按住屏幕内部拖拽牵引液态融合`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose() {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      quad.geometry.dispose();
      mat.dispose();
      disposeStage();
    },
  };
}

// ============================================================================
// 058 - Cinematic Style Sequence (5-Shot Camera Choreo + Kinetic Monument)
// ============================================================================
export function mountCinematicSequenceScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 44);
  camera.near = 0.1;
  camera.far = 45;
  camera.updateProjectionMatrix();
  scene.background = new THREE.Color('#03050a');
  scene.fog = new THREE.Fog('#03050a', 11, 22);

  scene.add(new THREE.AmbientLight('#ffffff', 0.34));
  const pl1 = new THREE.PointLight('#a9eaff', 2.4, 24);
  pl1.position.set(3, 4, 4);
  const pl2 = new THREE.PointLight('#ff559e', 1.4, 24);
  pl2.position.set(-4, 1, 2);
  scene.add(pl1, pl2);

  const grid = new THREE.GridHelper(18, 36, '#183447', '#0d1923');
  grid.position.y = -0.58;
  scene.add(grid);

  const group = new THREE.Group();
  group.position.set(0, 0.45, 0);
  const coreGeo = new THREE.IcosahedronGeometry(0.78, 4);
  const coreMat = new THREE.MeshStandardMaterial({ color: '#263746', emissive: '#56d8ff', emissiveIntensity: 0.5, metalness: 0.86, roughness: 0.2 });
  const ringAGeo = new THREE.TorusGeometry(1.28, 0.045, 12, 128);
  const ringAMat = new THREE.MeshStandardMaterial({ color: '#70e2ff', emissive: '#2ccfff', emissiveIntensity: 1.2, metalness: 0.7, roughness: 0.18 });
  const ringBGeo = new THREE.TorusGeometry(1.62, 0.032, 10, 128);
  const ringBMat = new THREE.MeshStandardMaterial({ color: '#ff6cae', emissive: '#ff3f91', emissiveIntensity: 1.05, metalness: 0.72, roughness: 0.18 });
  const ringA = new THREE.Mesh(ringAGeo, ringAMat);
  ringA.rotation.set(0.9, 0.1, 0.3);
  const ringB = new THREE.Mesh(ringBGeo, ringBMat);
  ringB.rotation.set(0.2, 1.1, -0.4);
  group.add(new THREE.Mesh(coreGeo, coreMat), ringA, ringB);

  const pillarGeos: THREE.BoxGeometry[] = [];
  const pillarMats: THREE.MeshStandardMaterial[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const g = new THREE.BoxGeometry(0.14, 0.9 + (i % 3) * 0.28, 0.14);
    const m = new THREE.MeshStandardMaterial({
      color: i % 2 ? '#33233c' : '#183747',
      emissive: i % 2 ? '#b33f91' : '#2bacc8',
      emissiveIntensity: 0.38,
      metalness: 0.6,
      roughness: 0.34,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(Math.cos(a) * 2.05, -0.12 + (i % 2) * 0.22, Math.sin(a) * 2.05);
    group.add(mesh);
    pillarGeos.push(g);
    pillarMats.push(m);
  }
  scene.add(group);

  const SHOTS = [
    { fov: 44, name: 'ESTABLISH', pos: new THREE.Vector3(6.2, 2.4, 7.3), target: new THREE.Vector3(0, 0.45, 0), start: 0 },
    { fov: 39, name: 'ORBIT LEFT', pos: new THREE.Vector3(-4.8, 1.35, 4.5), target: new THREE.Vector3(0, 0.3, 0), start: 0.21 },
    { fov: 27, name: 'MACRO CORE', pos: new THREE.Vector3(0.9, 0.45, 2.75), target: new THREE.Vector3(0, 0.42, 0), start: 0.43 },
    { fov: 48, name: 'OVERHEAD', pos: new THREE.Vector3(0.12, 6.7, 0.18), target: new THREE.Vector3(0, 0, 0), start: 0.64 },
    { fov: 52, name: 'PULL BACK', pos: new THREE.Vector3(-6.3, 2.8, 7.4), target: new THREE.Vector3(0, 0.55, 0), start: 0.82 },
  ];

  let progress = 0;
  let playing = true;
  let elapsed = 0;
  const onClick = () => { playing = !playing; };
  renderer.domElement.addEventListener('click', onClick);

  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;
  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) * 0.001, 0.05);
    lastNow = now;
    elapsed += dt;
    const p = ctx.getParams();
    const duration = Math.max(6, Number(p.duration ?? 18));
    const transition = Number(p.transition ?? 0.58);
    const focalScale = Number(p.focalScale ?? 1.0);
    const shake = Number(p.cameraShake ?? 0.012);
    const speed = Number(p.sculptureSpeed ?? 0.72);
    const lightPulse = Number(p.lightPulse ?? 0.62);

    if (playing) progress = (progress + dt / duration) % 1;
    let idx = SHOTS.length - 1;
    for (let i = 0; i < SHOTS.length; i++) {
      const nextS = SHOTS[i + 1]?.start ?? 1;
      if (progress >= SHOTS[i].start && progress < nextS) { idx = i; break; }
    }
    const cur = SHOTS[idx];
    const nxt = SHOTS[(idx + 1) % SHOTS.length];
    const end = idx === SHOTS.length - 1 ? 1 : nxt.start;
    const local = (progress - cur.start) / Math.max(0.001, end - cur.start);
    const transT = THREE.MathUtils.smoothstep(local, 1 - transition * 0.72, 1);

    const camPos = cur.pos.clone().lerp(nxt.pos, transT);
    const tgtPos = cur.target.clone().lerp(nxt.target, transT);
    const shakeEnv = Math.sin(local * Math.PI) * shake;
    camPos.x += Math.sin(elapsed * 17.3) * shakeEnv;
    camPos.y += Math.sin(elapsed * 13.7) * shakeEnv * 0.55;
    tgtPos.x += Math.sin(elapsed * 9.1) * shakeEnv * 0.16;

    camera.position.copy(camPos);
    camera.lookAt(tgtPos);
    const nextFov = THREE.MathUtils.lerp(cur.fov, nxt.fov, transT) * focalScale;
    if (Math.abs(camera.fov - nextFov) > 0.01) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }

    group.rotation.y += dt * speed * 0.18;
    ringA.rotation.x += dt * speed * 0.42;
    ringB.rotation.z -= dt * speed * 0.34;
    coreMat.emissiveIntensity = 0.38 + (0.5 + 0.5 * Math.sin(elapsed * 1.7)) * lightPulse * 0.8;

    renderer.render(scene, camera);
    if (now - hudTick > 250) {
      hudTick = now;
      ctx.onHudUpdate(`镜头编排机位: ${cur.name} (${Math.round(progress * 100)}%) · 点击画布${playing ? '暂停' : '继续'}`);
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    reset() { progress = 0; playing = true; },
    dispose() {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('click', onClick);
      coreGeo.dispose(); coreMat.dispose();
      ringAGeo.dispose(); ringAMat.dispose();
      ringBGeo.dispose(); ringBMat.dispose();
      pillarGeos.forEach((g) => g.dispose());
      pillarMats.forEach((m) => m.dispose());
      scene.fog = null;
      disposeStage();
    },
  };
}
