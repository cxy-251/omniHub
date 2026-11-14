import * as THREE from 'three';
import {
  attachOrbitCamera,
  createThreeStage,
  type ActiveSceneHandle,
  type SceneRunContext,
} from './web3dEnginesA';
import {mountCanvas2DStage} from './web3dShared';

// ============================================================================
// 047: Organic Seedform Motion (Phyllotaxis Growth)
// ============================================================================
export function mountPhyllotaxisGrowthScene(ctx: SceneRunContext): ActiveSceneHandle {
  const { renderer, scene, camera, disposeStage } = createThreeStage(ctx.container, 42);
  camera.near = 0.1;
  camera.far = 30;
  camera.updateProjectionMatrix();
  scene.background = new THREE.Color('#07100c');
  scene.fog = new THREE.Fog('#07100c', 9, 17);

  const orbit = attachOrbitCamera(renderer.domElement, camera, {
    yaw: 0.64,
    pitch: 0.56,
    distance: 7.4,
    minDistance: 4.0,
    maxDistance: 12.0,
  });

  scene.add(new THREE.AmbientLight('#c7d9cc', 0.48));
  const sun = new THREE.DirectionalLight('#fff0c4', 2.2);
  sun.position.set(3, 5, 4);
  scene.add(sun);
  const rim = new THREE.PointLight('#72d89a', 0.85);
  rim.position.set(-3, 1, 2);
  scene.add(rim);

  const root = new THREE.Group();
  root.rotation.set(0.16, 0, -0.08);
  scene.add(root);

  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(2.24, 96),
    new THREE.MeshStandardMaterial({color: '#18251d', metalness: 0.1, roughness: 0.76}),
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = -0.08;
  root.add(disc);

  const MAX_SEEDS = 2400;
  const kernelGeo = new THREE.SphereGeometry(0.12, 12, 8);
  const kernelMat = new THREE.MeshStandardMaterial({
    metalness: 0.12,
    roughness: 0.4,
  });
  const mesh = new THREE.InstancedMesh(kernelGeo, kernelMat, MAX_SEEDS);
  mesh.frustumCulled = false;
  root.add(mesh);

  const dummyMatrix = new THREE.Matrix4();
  const dummyQuat = new THREE.Quaternion();
  const dummyEuler = new THREE.Euler();
  const dummyPos = new THREE.Vector3();
  const dummyScale = new THREE.Vector3();
  const dummyColor = new THREE.Color();

  let progress = 0;
  let lastCount = -1;
  let lastSpread = -1;
  let hudTick = 0;

  const updateColors = (count: number, spread: number) => {
    for (let i = 0; i < MAX_SEEDS; i++) {
      const t = i / Math.max(1, count - 1);
      dummyColor.setHSL(0.09 + Math.min(1, t) * spread * 0.22, 0.72, 0.48 + Math.min(1, t) * 0.16);
      mesh.setColorAt(i, dummyColor);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    lastCount = count;
    lastSpread = spread;
  };

  let raf = 0;
  let lastNow = performance.now();

  const animate = (now: number) => {
    raf = requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastNow) * 0.001);
    lastNow = now;
    const p = ctx.getParams();

    const seedCount = Math.max(300, Math.min(MAX_SEEDS, Math.round(Number(p.seedCount ?? 1400))));
    const divergenceDeg = Number(p.divergenceAngle ?? 137.508);
    const growthRate = Number(p.growthRate ?? 0.12);
    const domeHeight = Number(p.domeHeight ?? 0.86);
    const kernelScale = Number(p.kernelScale ?? 0.82);
    const colorSpread = Number(p.colorSpread ?? 0.62);

    if (seedCount !== lastCount || Math.abs(colorSpread - lastSpread) > 1e-4) {
      updateColors(seedCount, colorSpread);
    }
    mesh.count = seedCount;

    progress = Math.min(1, progress + dt * growthRate);
    const angleStep = THREE.MathUtils.degToRad(divergenceDeg);

    for (let i = 0; i < seedCount; i++) {
      const t = i / Math.max(1, seedCount - 1);
      const angle = i * angleStep;
      const radius = Math.sqrt(t) * 2.18;
      const reveal = THREE.MathUtils.smoothstep(progress, t * 0.92, t * 0.92 + 0.08);
      const dome = domeHeight * (1 - t) * (1 - t);
      dummyPos.set(Math.cos(angle) * radius, dome, Math.sin(angle) * radius);
      dummyEuler.set(-0.32 - t * 0.5, -angle, Math.sin(angle * 0.5) * 0.08);
      dummyQuat.setFromEuler(dummyEuler);
      const size = kernelScale * (0.68 + t * 0.48) * reveal;
      dummyScale.set(size * 0.72, size * 0.32, size * 1.35);
      dummyMatrix.compose(dummyPos, dummyQuat, dummyScale);
      mesh.setMatrixAt(i, dummyMatrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    root.rotation.y += dt * 0.055;

    orbit.step(dt, 0);
    renderer.render(scene, camera);

    hudTick++;
    if (hudTick % 20 === 0) {
      ctx.onHudUpdate(
        `PHYLLOTAXIS · ${seedCount} kernels · θ=${divergenceDeg.toFixed(3)}° · growth=${Math.round(progress * 100)}%`,
      );
    }
  };
  raf = requestAnimationFrame(animate);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      orbit.dispose();
      kernelGeo.dispose();
      kernelMat.dispose();
      disc.geometry.dispose();
      (disc.material as THREE.Material).dispose();
      disposeStage();
    },
    reset: () => {
      progress = 0;
    },
  };
}

// ============================================================================
// 048: Contour Geometry Motion (2D Canvas)
// ============================================================================
type ContourShapeSpec = {
  type: 'round' | 'tri' | 'capsule' | 'diamond';
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
};

const CONTOUR_SHAPES: ContourShapeSpec[] = [
  {type: 'tri', x: -0.34, y: -0.33, w: 0.28, h: 0.25, r: -0.16},
  {type: 'round', x: 0, y: -0.35, w: 0.19, h: 0.34, r: 0},
  {type: 'tri', x: 0.33, y: -0.32, w: 0.28, h: 0.25, r: 0.16},
  {type: 'round', x: -0.34, y: 0.02, w: 0.34, h: 0.42, r: 0},
  {type: 'capsule', x: -0.08, y: 0.02, w: 0.09, h: 0.44, r: 0},
  {type: 'capsule', x: 0.08, y: 0.02, w: 0.09, h: 0.44, r: 0},
  {type: 'round', x: 0.34, y: 0.02, w: 0.34, h: 0.42, r: 0},
  {type: 'tri', x: -0.32, y: 0.36, w: 0.26, h: 0.22, r: 0.12},
  {type: 'round', x: 0, y: 0.36, w: 0.21, h: 0.3, r: 0},
  {type: 'tri', x: 0.32, y: 0.36, w: 0.26, h: 0.22, r: -0.12},
  {type: 'capsule', x: -0.52, y: 0.02, w: 0.055, h: 0.67, r: 0},
  {type: 'capsule', x: 0.52, y: 0.02, w: 0.055, h: 0.67, r: 0},
  {type: 'diamond', x: 0, y: -0.08, w: 0.08, h: 0.08, r: 0},
  {type: 'diamond', x: 0, y: 0.18, w: 0.08, h: 0.08, r: 0},
];

const CONTOUR_SMALL_SHAPES: ContourShapeSpec[] = Array.from({length: 16}, (_, index): ContourShapeSpec => {
  const side = index % 2 ? -1 : 1;
  const row = Math.floor(index / 4);
  return {
    type: index % 3 === 0 ? 'tri' : 'capsule',
    x: side * (0.08 + (index % 4) * 0.16),
    y: -0.52 + row * 0.18,
    w: 0.12,
    h: 0.045,
    r: (index % 5) * 0.28,
  };
});

function strokeRoundedRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function drawNestedContourShape(
  c: CanvasRenderingContext2D,
  shape: ContourShapeSpec,
  size: number,
  lineCount: number,
  phase: number,
) {
  c.save();
  c.translate(shape.x * size, shape.y * size);
  c.rotate(shape.r);
  const maxInset = Math.min(shape.w, shape.h) * size * 0.44;
  for (let line = 0; line < lineCount; line++) {
    const t = (line + phase) / lineCount;
    const inset = t * maxInset;
    const w = shape.w * size - inset * 2;
    const h = shape.h * size - inset * 2;
    if (w <= 3 || h <= 3) continue;
    if (shape.type === 'round') {
      strokeRoundedRect(c, -w / 2, -h / 2, w, h, Math.min(w, h) * 0.18);
    } else if (shape.type === 'capsule') {
      strokeRoundedRect(c, -w / 2, -h / 2, w, h, Math.min(w, h) * 0.48);
    } else if (shape.type === 'diamond') {
      c.beginPath();
      c.moveTo(0, -h / 2);
      c.lineTo(w / 2, 0);
      c.lineTo(0, h / 2);
      c.lineTo(-w / 2, 0);
      c.closePath();
    } else {
      c.beginPath();
      c.moveTo(0, -h / 2);
      c.lineTo(w / 2, h / 2);
      c.lineTo(-w / 2, h / 2);
      c.closePath();
    }
    c.stroke();
  }
  c.restore();
}

export function mountContourGeometryScene(ctx: SceneRunContext): ActiveSceneHandle {
  const stage = mountCanvas2DStage(ctx.container);
  let raf = 0;
  let hudTick = 0;

  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const {width, height} = stage.getSize();
    const c = stage.ctx2d;
    const p = ctx.getParams();

    const lineCount = Math.max(6, Math.round(Number(p.lineCount ?? 22)));
    const breathing = Number(p.breathing ?? 0.64);
    const speed = Number(p.speed ?? 0.5);
    const compositionScale = Number(p.compositionScale ?? 0.92);
    const lineAlpha = Number(p.lineAlpha ?? 0.9);
    const time = now * 0.001 * speed;

    const bg = c.createRadialGradient(
      width * 0.5,
      height * 0.5,
      0,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72,
    );
    bg.addColorStop(0, '#050505');
    bg.addColorStop(1, '#000000');
    c.fillStyle = bg;
    c.fillRect(0, 0, width, height);

    const size =
      Math.min(width, height) *
      0.82 *
      compositionScale *
      (1 + Math.sin(time * 1.2) * 0.025 * breathing);
    c.save();
    c.translate(width / 2, height / 2);
    c.strokeStyle = 'rgba(255,255,255,0.08)';
    c.lineWidth = 1;
    c.strokeRect(-size * 0.61, -size * 0.61, size * 1.22, size * 1.22);

    c.strokeStyle = `rgba(255,255,255,${lineAlpha})`;
    c.lineWidth = Math.max(1, size * 0.0016);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    const phase = (Math.sin(time * 1.7) * 0.5 + 0.5) * breathing;
    for (const shape of CONTOUR_SHAPES) {
      drawNestedContourShape(c, shape, size, lineCount, phase);
    }
    c.strokeStyle = `rgba(255,255,255,${lineAlpha * 0.82})`;
    const smallCount = Math.max(3, Math.floor(lineCount * 0.38));
    for (const shape of CONTOUR_SMALL_SHAPES) {
      drawNestedContourShape(c, shape, size, smallCount, phase * 1.7);
    }
    c.restore();

    hudTick++;
    if (hudTick % 30 === 0) {
      ctx.onHudUpdate(
        `CONTOUR · ${lineCount} shells · breathing=${breathing.toFixed(2)} · scale=${compositionScale.toFixed(2)}`,
      );
    }
  };
  raf = requestAnimationFrame(draw);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      stage.dispose();
    },
  };
}

// ============================================================================
// 055: ASCII Mask Painter (Interactive Canvas2D)
// ============================================================================
export function mountAsciiMaskPainterScene(ctx: SceneRunContext): ActiveSceneHandle {
  const stage = mountCanvas2DStage(ctx.container);
  stage.canvas.style.touchAction = 'none';
  const CHARS = ' .:-=+*#%@';

  let cols = 0;
  let rows = 0;
  let lastDensity = -1;
  let mask = new Float32Array(1);
  const pointer = {x: 0.52, y: 0.48, active: false};

  const getArtBounds = (w: number, h: number) => ({
    artX: w * 0.16,
    artY: h * 0.11,
    artW: w * 0.62,
    artH: h * 0.75,
  });

  const initMask = (density: number, artW: number, artH: number) => {
    cols = Math.max(18, Math.floor(artW / density));
    rows = Math.max(14, Math.floor(artH / density));
    mask = new Float32Array(cols * rows);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const nx = x / cols - 0.5;
        const ny = y / rows - 0.5;
        const face = Math.exp(-(nx * nx * 5.2 + ny * ny * 7.8));
        const hair = Math.exp(-((Math.abs(nx) - 0.23) ** 2 * 22 + (ny + 0.1) ** 2 * 14));
        const shoulder = Math.exp(-(nx * nx * 2.4 + (ny - 0.33) ** 2 * 22));
        mask[y * cols + x] = Math.min(1, face * 0.7 + hair * 0.65 + shoulder * 0.5);
      }
    }
    lastDensity = density;
  };

  const onPointerMove = (e: PointerEvent) => {
    const rect = stage.canvas.getBoundingClientRect();
    const {artX, artY, artW, artH} = getArtBounds(rect.width, rect.height);
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    pointer.x = Math.max(0, Math.min(1, (x - artX) / Math.max(1, artW)));
    pointer.y = Math.max(0, Math.min(1, (y - artY) / Math.max(1, artH)));
    pointer.active = x >= artX && x <= artX + artW && y >= artY && y <= artY + artH;
  };
  const onPointerLeave = () => {
    pointer.active = false;
  };
  stage.canvas.addEventListener('pointermove', onPointerMove);
  stage.canvas.addEventListener('pointerdown', onPointerMove);
  stage.canvas.addEventListener('pointerleave', onPointerLeave);

  let raf = 0;
  let hudTick = 0;

  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const {width, height} = stage.getSize();
    const c = stage.ctx2d;
    const p = ctx.getParams();

    const density = Math.max(8, Math.round(Number(p.density ?? 18)));
    const brushSize = Number(p.brushSize ?? 0.16);
    const contrast = Number(p.contrast ?? 0.92);
    const drift = Number(p.drift ?? 0.36);

    const {artX, artY, artW, artH} = getArtBounds(width, height);
    const expectedCols = Math.max(18, Math.floor(artW / density));
    const expectedRows = Math.max(14, Math.floor(artH / density));
    if (density !== lastDensity || expectedCols !== cols || expectedRows !== rows) {
      initMask(density, artW, artH);
    }

    if (pointer.active) {
      const px = pointer.x * cols;
      const py = pointer.y * rows;
      const radius = brushSize * Math.min(cols, rows);
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const dist = Math.hypot(x - px, y - py);
          if (dist < radius) {
            const idx = y * cols + x;
            mask[idx] = Math.min(1, mask[idx] + (1 - dist / radius) * 0.28);
          }
        }
      }
    }

    // Tool Chrome
    c.fillStyle = '#111111';
    c.fillRect(0, 0, width, height);
    c.fillStyle = '#f3efe7';
    c.fillRect(width * 0.1, height * 0.06, width * 0.82, height * 0.86);
    c.fillStyle = '#1c1c1f';
    c.fillRect(width * 0.1, height * 0.06, width * 0.82, 44);
    ['mask', 'glyph', 'export'].forEach((label, idx) => {
      const x = width * 0.12 + idx * 76;
      strokeRoundedRect(c, x, height * 0.06 + 11, 58, 22, 11);
      c.fillStyle = idx === 0 ? '#f3efe7' : 'rgba(255,255,255,0.16)';
      c.fill();
      c.fillStyle = idx === 0 ? '#151515' : '#e6e1d9';
      c.font = '11px "SFMono-Regular", Menlo, Consolas, monospace';
      c.textAlign = 'center';
      c.fillText(label, x + 29, height * 0.06 + 26);
    });
    c.textAlign = 'left';

    const railX = width * 0.1;
    c.fillStyle = '#202023';
    c.fillRect(railX, height * 0.06 + 44, width * 0.055, height * 0.86 - 44);
    ['+', '#', '@', '%', '*'].forEach((glyph, idx) => {
      c.fillStyle = idx === 1 ? '#f3efe7' : 'rgba(255,255,255,0.22)';
      c.fillRect(railX + width * 0.015, height * 0.16 + idx * 54, width * 0.025, width * 0.025);
      c.fillStyle = idx === 1 ? '#151515' : '#f3efe7';
      c.font = '15px "SFMono-Regular", Menlo, Consolas, monospace';
      c.textAlign = 'center';
      c.fillText(glyph, railX + width * 0.0275, height * 0.16 + idx * 54 + width * 0.017);
    });
    c.textAlign = 'left';

    // Artboard
    strokeRoundedRect(c, artX, artY, artW, artH, 12);
    c.fillStyle = '#faf7f1';
    c.fill();
    c.save();
    strokeRoundedRect(c, artX, artY, artW, artH, 12);
    c.clip();
    c.fillStyle = '#191819';
    c.font = `${density}px "SFMono-Regular", Menlo, Consolas, monospace`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const time = now * 0.001;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const value = mask[y * cols + x] * contrast;
        const wave = Math.sin(x * 0.28 + y * 0.21 + time * drift) * 0.13;
        const v = Math.max(0, Math.min(1, value + wave));
        const char = CHARS[Math.min(CHARS.length - 1, Math.floor(v * (CHARS.length - 1)))];
        c.globalAlpha = 0.18 + v * 0.82;
        c.fillText(char, artX + (x + 0.5) * (artW / cols), artY + (y + 0.5) * (artH / rows));
        mask[y * cols + x] *= 0.998;
      }
    }
    c.globalAlpha = 1;
    c.strokeStyle = 'rgba(0,0,0,0.42)';
    c.lineWidth = 1.3;
    c.beginPath();
    c.arc(
      artX + pointer.x * artW,
      artY + pointer.y * artH,
      brushSize * Math.min(artW, artH) * 0.5,
      0,
      Math.PI * 2,
    );
    c.stroke();
    c.restore();

    // Right inspector panel
    const sx = width * 0.795;
    const sy = height * 0.17;
    const sw = width * 0.105;
    c.fillStyle = '#242427';
    c.fillRect(sx, sy, sw, height * 0.54);
    c.fillStyle = '#f4efe7';
    c.font = '11px "SFMono-Regular", Menlo, Consolas, monospace';
    c.fillText('mask controls', sx + 12, sy + 24);
    const barRows: [string, number][] = [
      ['density', density / 36],
      ['brush', brushSize / 0.34],
      ['contrast', contrast / 1.8],
      ['drift', drift / 1.4],
    ];
    barRows.forEach(([label, val], idx) => {
      const yy = sy + 64 + idx * 52;
      c.fillStyle = 'rgba(255,255,255,0.64)';
      c.fillText(label, sx + 12, yy);
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.fillRect(sx + 12, yy + 12, sw - 24, 7);
      c.fillStyle = '#f4efe7';
      c.fillRect(sx + 12, yy + 12, (sw - 24) * Math.min(1, val), 7);
    });

    hudTick++;
    if (hudTick % 30 === 0) {
      ctx.onHudUpdate(
        `ASCII MASK · ${cols}×${rows} grid · move/drag pointer inside paper to paint`,
      );
    }
  };
  raf = requestAnimationFrame(draw);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      stage.canvas.removeEventListener('pointermove', onPointerMove);
      stage.canvas.removeEventListener('pointerdown', onPointerMove);
      stage.canvas.removeEventListener('pointerleave', onPointerLeave);
      stage.dispose();
    },
    reset: () => {
      lastDensity = -1;
    },
  };
}

// ============================================================================
// 056: Collective Trajectories (Canvas2D Motion Field)
// ============================================================================
export function mountCollectiveTrajectoriesScene(ctx: SceneRunContext): ActiveSceneHandle {
  const stage = mountCanvas2DStage(ctx.container);

  type Agent = {
    x: number;
    y: number;
    px: number;
    py: number;
    phase: number;
    radius: number;
    hue: number;
    band: number;
  };

  const rand01 = (i: number) => {
    const x = Math.sin(i * 126.17 + 40.31) * 43758.5453;
    return x - Math.floor(x);
  };

  const makeAgents = (count: number): Agent[] =>
    Array.from({length: count}, (_, i) => ({
      x: 0,
      y: 0,
      px: 0,
      py: 0,
      phase: rand01(i) * Math.PI * 2,
      radius: 0.12 + rand01(i + 20) * 0.74,
      hue: 185 + rand01(i + 30) * 170,
      band: Math.floor(rand01(i + 40) * 5),
    }));

  let agents = makeAgents(180);
  let lastCount = 180;
  let lastW = 0;
  let lastH = 0;
  let raf = 0;
  let hudTick = 0;

  const paintBackground = (c: CanvasRenderingContext2D, w: number, h: number) => {
    const bg = c.createRadialGradient(w * 0.45, h * 0.5, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    bg.addColorStop(0, '#061018');
    bg.addColorStop(1, '#010207');
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
  };

  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const {width, height} = stage.getSize();
    const c = stage.ctx2d;
    const p = ctx.getParams();

    const agentCount = Math.max(40, Math.round(Number(p.agents ?? 180)));
    const trailFade = Number(p.trailFade ?? 0.08);
    const symmetry = Math.max(1, Math.round(Number(p.symmetry ?? 4)));
    const speed = Number(p.speed ?? 0.8);
    const curvature = Number(p.curvature ?? 0.64);

    if (agentCount !== lastCount || Math.abs(width - lastW) > 2 || Math.abs(height - lastH) > 2) {
      agents = makeAgents(agentCount);
      lastCount = agentCount;
      lastW = width;
      lastH = height;
      paintBackground(c, width, height);
    }

    const time = now * 0.001 * speed;
    c.fillStyle = `rgba(1,2,7,${trailFade})`;
    c.fillRect(0, 0, width, height);

    c.save();
    c.translate(width * 0.42, height * 0.5);
    c.globalCompositeOperation = 'lighter';
    const scale = Math.min(width, height) * 0.42;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      a.px = a.x;
      a.py = a.y;
      const t = time * (0.22 + a.radius) + a.phase;
      const flower = Math.sin(t * (2.1 + a.band * 0.27)) * curvature;
      const r = a.radius + Math.sin(t * 1.7 + i) * 0.08 * curvature;
      a.x = Math.cos(t + flower * 0.32) * r;
      a.y = Math.sin(t * (1.18 + (i % 7) * 0.036)) * r * (0.64 + a.band * 0.05);
      const alpha = 0.11 + (a.band / 5) * 0.07;
      c.strokeStyle = `hsla(${a.hue}, 90%, ${58 + a.band * 6}%, ${alpha})`;
      c.lineWidth = 0.55 + a.band * 0.16;
      for (let copy = 0; copy < symmetry; copy++) {
        c.save();
        c.rotate((Math.PI * 2 * copy) / symmetry);
        c.beginPath();
        c.moveTo(a.px * scale, a.py * scale);
        c.bezierCurveTo(
          a.px * scale * 0.72,
          a.py * scale * 1.14,
          a.x * scale * 1.16,
          a.y * scale * 0.74,
          a.x * scale,
          a.y * scale,
        );
        c.stroke();
        c.restore();
      }
    }
    c.restore();

    // Frame overlay
    strokeRoundedRect(c, width * 0.055, height * 0.08, width * 0.73, height * 0.8, 16);
    c.strokeStyle = 'rgba(255,255,255,0.13)';
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.16)';
    c.font = '12px "SFMono-Regular", Menlo, Consolas, monospace';
    c.fillText('collective trajectories / accumulated motion field', width * 0.08, height * 0.12);

    const panelX = width * 0.82;
    strokeRoundedRect(c, panelX, height * 0.16, width * 0.13, height * 0.48, 10);
    c.fillStyle = 'rgba(8,12,18,0.74)';
    c.fill();
    const rows: [string, number][] = [
      ['agents', agentCount / 420],
      ['fade', trailFade / 0.25],
      ['sym', symmetry / 8],
      ['curve', curvature / 1.6],
    ];
    c.font = '11px "SFMono-Regular", Menlo, Consolas, monospace';
    rows.forEach(([label, val], idx) => {
      const y = height * 0.21 + idx * 48;
      c.fillStyle = 'rgba(219,247,255,0.76)';
      c.fillText(label, panelX + 14, y);
      c.fillStyle = 'rgba(219,247,255,0.14)';
      c.fillRect(panelX + 14, y + 12, width * 0.09, 5);
      c.fillStyle = '#48d7ff';
      c.fillRect(panelX + 14, y + 12, width * 0.09 * Math.min(1, val), 5);
    });

    hudTick++;
    if (hudTick % 30 === 0) {
      ctx.onHudUpdate(
        `TRAJECTORIES · ${agentCount} agents · ${symmetry}-fold symmetry · curvature=${curvature.toFixed(2)}`,
      );
    }
  };
  raf = requestAnimationFrame(draw);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      stage.dispose();
    },
    reset: () => {
      lastW = 0;
    },
  };
}

// ============================================================================
// 061: Fourier Epicycle Star (Complex DFT Rotating Phasor Chain)
// ============================================================================
type ComplexPt = {x: number; y: number};
type FourierCoeff = {frequency: number; amplitude: number; phase: number; re: number; im: number};

function sampleClosedPolyline(vertices: ComplexPt[], sampleCount: number): ComplexPt[] {
  if (vertices.length < 2 || sampleCount < 1) return [];
  const segs = vertices.map((start, i) => {
    const end = vertices[(i + 1) % vertices.length];
    return {start, end, length: Math.hypot(end.x - start.x, end.y - start.y)};
  });
  const totalLen = segs.reduce((s, seg) => s + seg.length, 0);
  if (totalLen <= Number.EPSILON) return Array.from({length: sampleCount}, () => ({...vertices[0]}));

  const samples: ComplexPt[] = [];
  let segIdx = 0;
  let segStartDist = 0;
  for (let i = 0; i < sampleCount; i++) {
    const targetDist = (i * totalLen) / sampleCount;
    while (segIdx < segs.length - 1 && targetDist >= segStartDist + segs[segIdx].length) {
      segStartDist += segs[segIdx].length;
      segIdx++;
    }
    const seg = segs[segIdx];
    const prog = seg.length <= Number.EPSILON ? 0 : (targetDist - segStartDist) / seg.length;
    samples.push({
      x: seg.start.x + (seg.end.x - seg.start.x) * prog,
      y: seg.start.y + (seg.end.y - seg.start.y) * prog,
    });
  }
  return samples;
}

function buildFourierShape(shapeId: string): ComplexPt[] {
  const TAU = Math.PI * 2;
  const poly = (sides: number, r = 0.95): ComplexPt[] =>
    Array.from({length: sides}, (_, i) => {
      const a = -Math.PI / 2 + (i * TAU) / sides;
      return {x: Math.cos(a) * r, y: Math.sin(a) * r};
    });
  switch (shapeId) {
    case 'circle':
      return poly(256, 0.92);
    case 'square':
      return [
        {x: -0.82, y: -0.82},
        {x: 0.82, y: -0.82},
        {x: 0.82, y: 0.82},
        {x: -0.82, y: 0.82},
      ];
    case 'triangle':
      return poly(3, 1.0);
    case 'pentagon':
      return poly(5, 0.95);
    case 'hexagon':
      return poly(6, 0.95);
    case 'heart':
      return Array.from({length: 320}, (_, i) => {
        const a = (i * TAU) / 320;
        const s = Math.sin(a);
        return {
          x: (16 * s * s * s) / 17,
          y: -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17,
        };
      });
    case 'infinity':
      return Array.from({length: 320}, (_, i) => {
        const a = (i * TAU) / 320;
        return {x: Math.sin(a) * 0.98, y: Math.sin(2 * a) * 0.48};
      });
    case 'rose':
      return Array.from({length: 480}, (_, i) => {
        const a = (i * TAU) / 480;
        const r = Math.cos(3 * a) * 0.94;
        return {x: r * Math.cos(a), y: r * Math.sin(a)};
      });
    case 'lissajous':
      return Array.from({length: 480}, (_, i) => {
        const a = (i * TAU) / 480;
        return {x: Math.sin(3 * a + Math.PI / 2) * 0.92, y: Math.sin(2 * a) * 0.84};
      });
    case 'pentagram':
    default: {
      const outer = poly(5, 1.0);
      return [0, 2, 4, 1, 3].map((idx) => outer[idx]);
    }
  }
}

function computeDFT(samples: ComplexPt[]): FourierCoeff[] {
  const N = samples.length;
  const TAU = Math.PI * 2;
  return Array.from({length: N}, (_, rawFreq) => {
    const frequency = rawFreq < N / 2 ? rawFreq : rawFreq - N;
    let re = 0;
    let im = 0;
    for (let n = 0; n < N; n++) {
      const angle = (-TAU * frequency * n) / N;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const s = samples[n];
      re += s.x * cos - s.y * sin;
      im += s.x * sin + s.y * cos;
    }
    re /= N;
    im /= N;
    if (Math.abs(re) < 1e-12) re = 0;
    if (Math.abs(im) < 1e-12) im = 0;
    return {frequency, amplitude: Math.hypot(re, im), phase: Math.atan2(im, re), re, im};
  });
}

export function mountFourierEpicycleScene(ctx: SceneRunContext): ActiveSceneHandle {
  const stage = mountCanvas2DStage(ctx.container);

  let currentShape = '';
  let targetPath: ComplexPt[] = [];
  let allCoeffs: FourierCoeff[] = [];
  let trail: ComplexPt[] = [];
  let timeAngle = 0;
  let lastTermCount = -1;
  let lastSortMode = '';
  let activeCoeffs: FourierCoeff[] = [];

  const selectTerms = (termCount: number, sortMode: string): FourierCoeff[] => {
    const safe = Math.max(1, Math.min(Math.round(termCount), allCoeffs.length));
    const cmpFreq = (a: FourierCoeff, b: FourierCoeff) =>
      Math.abs(a.frequency) - Math.abs(b.frequency) || b.frequency - a.frequency;
    if (sortMode === 'frequency') {
      return [...allCoeffs].sort(cmpFreq).slice(0, safe);
    }
    const dc = allCoeffs.find((c) => c.frequency === 0);
    const osc = allCoeffs
      .filter((c) => c.frequency !== 0)
      .sort((a, b) => b.amplitude - a.amplitude || cmpFreq(a, b));
    return dc ? [dc, ...osc.slice(0, safe - 1)] : osc.slice(0, safe);
  };

  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;

  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const dt = Math.min(0.05, (now - lastNow) * 0.001);
    lastNow = now;
    const {width, height} = stage.getSize();
    const c = stage.ctx2d;
    const p = ctx.getParams();

    const shape = String(p.shape ?? 'pentagram');
    const termCount = Math.max(3, Math.min(256, Math.round(Number(p.termCount ?? 64))));
    const sortMode = String(p.sortMode ?? 'amplitude');
    const speed = Number(p.speed ?? 0.55);
    const maxTrail = Math.max(120, Math.round(Number(p.trailLength ?? 520)));

    if (shape !== currentShape) {
      currentShape = shape;
      targetPath = sampleClosedPolyline(buildFourierShape(shape), 256);
      allCoeffs = computeDFT(targetPath);
      lastTermCount = -1;
      trail = [];
      timeAngle = 0;
    }
    if (termCount !== lastTermCount || sortMode !== lastSortMode) {
      activeCoeffs = selectTerms(termCount, sortMode);
      lastTermCount = termCount;
      lastSortMode = sortMode;
      trail = [];
    }

    timeAngle = (timeAngle + dt * speed * Math.PI * 0.65) % (Math.PI * 2);

    // Mathematical graph paper
    c.fillStyle = '#56615e';
    c.fillRect(0, 0, width, height);
    const gridSize = width < 680 ? 24 : 32;
    c.beginPath();
    for (let x = 0; x <= width; x += gridSize) {
      c.moveTo(x + 0.5, 0);
      c.lineTo(x + 0.5, height);
    }
    for (let y = 0; y <= height; y += gridSize) {
      c.moveTo(0, y + 0.5);
      c.lineTo(width, y + 0.5);
    }
    c.strokeStyle = 'rgba(247, 244, 238, 0.07)';
    c.lineWidth = 1;
    c.stroke();

    const ox = width * 0.5;
    const oy = height * 0.5;
    const scale = Math.min(width, height) * 0.27;
    c.beginPath();
    c.moveTo(ox + 0.5, 0);
    c.lineTo(ox + 0.5, height);
    c.moveTo(0, oy + 0.5);
    c.lineTo(width, oy + 0.5);
    c.strokeStyle = 'rgba(247, 244, 238, 0.14)';
    c.stroke();

    c.lineCap = 'round';
    c.lineJoin = 'round';

    // Target dashed outline
    if (targetPath.length > 2) {
      c.save();
      c.beginPath();
      c.moveTo(ox + targetPath[0].x * scale, oy + targetPath[0].y * scale);
      for (let i = 1; i < targetPath.length; i++) {
        c.lineTo(ox + targetPath[i].x * scale, oy + targetPath[i].y * scale);
      }
      c.closePath();
      c.setLineDash([5, 8]);
      c.strokeStyle = 'rgba(248, 236, 241, 0.24)';
      c.lineWidth = 1;
      c.stroke();
      c.restore();
    }

    // Epicycle chain
    let ex = 0;
    let ey = 0;
    for (let i = 0; i < activeCoeffs.length; i++) {
      const coeff = activeCoeffs[i];
      const cx = ox + ex * scale;
      const cy = oy + ey * scale;
      const angle = coeff.frequency * timeAngle + coeff.phase;
      ex += coeff.amplitude * Math.cos(angle);
      ey += coeff.amplitude * Math.sin(angle);
      const nx = ox + ex * scale;
      const ny = oy + ey * scale;
      const radiusPx = coeff.amplitude * scale;
      if (radiusPx >= 0.45) {
        c.beginPath();
        c.arc(cx, cy, radiusPx, 0, Math.PI * 2);
        c.strokeStyle = 'rgba(249, 246, 239, 0.30)';
        c.lineWidth = 0.9;
        c.stroke();
      }
      c.beginPath();
      c.moveTo(cx, cy);
      c.lineTo(nx, ny);
      c.strokeStyle = 'rgba(249, 246, 239, 0.65)';
      c.lineWidth = 1;
      c.stroke();
    }

    trail.push({x: ex, y: ey});
    if (trail.length > maxTrail) trail.shift();

    // Drawn ink trail
    if (trail.length > 1) {
      c.beginPath();
      c.moveTo(ox + trail[0].x * scale, oy + trail[0].y * scale);
      for (let i = 1; i < trail.length; i++) {
        c.lineTo(ox + trail[i].x * scale, oy + trail[i].y * scale);
      }
      c.strokeStyle = '#251b28';
      c.lineWidth = 2.25;
      c.stroke();
    }

    // Active nib
    const tipX = ox + ex * scale;
    const tipY = oy + ey * scale;
    c.beginPath();
    c.arc(tipX, tipY, 4.5, 0, Math.PI * 2);
    c.fillStyle = '#ff695e';
    c.fill();
    c.beginPath();
    c.arc(tipX, tipY, 7.5, 0, Math.PI * 2);
    c.strokeStyle = 'rgba(255, 105, 94, 0.32)';
    c.lineWidth = 2;
    c.stroke();

    hudTick++;
    if (hudTick % 25 === 0) {
      ctx.onHudUpdate(
        `FOURIER DFT · shape=${shape} · N=${activeCoeffs.length} epicycles (${sortMode}) · θ=${((timeAngle / (Math.PI * 2)) * 360).toFixed(0)}°`,
      );
    }
  };
  raf = requestAnimationFrame(draw);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      stage.dispose();
    },
    reset: () => {
      trail = [];
      timeAngle = 0;
    },
  };
}

// ============================================================================
// 062: Every Curve Is Made of Rotating Circles
// ============================================================================
export function mountEveryCurveCircleScene(ctx: SceneRunContext): ActiveSceneHandle {
  const stage = mountCanvas2DStage(ctx.container);
  const TAU = Math.PI * 2;

  type Pt = {x: number; y: number};
  type Arm = {start: Pt; end: Pt; radius: number};
  type Construction = {
    fixedCircle?: {center: Pt; radius: number};
    rollingCircle?: {center: Pt; radius: number};
    radiusLine?: {start: Pt; end: Pt};
    tracingPoint: Pt;
    arms?: Arm[];
  };

  // Precompute DFT of crest outline
  const crestOutline: Pt[] = [
    {x: -0.94, y: 0.08},
    {x: -0.52, y: -0.12},
    {x: -0.7, y: -0.58},
    {x: -0.24, y: -0.38},
    {x: 0, y: -0.96},
    {x: 0.22, y: -0.38},
    {x: 0.72, y: -0.56},
    {x: 0.52, y: -0.1},
    {x: 0.96, y: 0.1},
    {x: 0.46, y: 0.24},
    {x: 0.62, y: 0.72},
    {x: 0.14, y: 0.48},
    {x: 0, y: 0.88},
    {x: -0.16, y: 0.48},
    {x: -0.64, y: 0.7},
    {x: -0.46, y: 0.24},
  ];
  const crestSamples = sampleClosedPolyline(crestOutline, 256);
  const crestCoeffs = computeDFT(crestSamples);
  const crestSorted = (() => {
    const dc = crestCoeffs.find((c) => c.frequency === 0);
    const osc = crestCoeffs.filter((c) => c.frequency !== 0).sort((a, b) => b.amplitude - a.amplitude);
    return dc ? [dc, ...osc] : osc;
  })();

  const gcd = (a: number, b: number) => {
    let x = Math.abs(Math.round(a));
    let y = Math.abs(Math.round(b));
    while (y !== 0) {
      const t = x % y;
      x = y;
      y = t;
    }
    return Math.max(1, x);
  };

  const evalChain = (
    terms: {amplitude: number; frequency: number; phase?: number}[],
    t: number,
  ): {point: Pt; construction: Construction} => {
    const arms: Arm[] = [];
    let pt: Pt = {x: 0, y: 0};
    for (const term of terms) {
      const start = pt;
      const angle = term.frequency * t + (term.phase ?? 0);
      pt = {x: start.x + term.amplitude * Math.cos(angle), y: start.y + term.amplitude * Math.sin(angle)};
      arms.push({start, end: pt, radius: term.amplitude});
    }
    return {point: pt, construction: {tracingPoint: pt, arms}};
  };

  const evalRolling = (
    t: number,
    R: number,
    r: number,
    d: number,
    mode: 'inside' | 'outside',
  ): {point: Pt; construction: Construction} => {
    const safeR = Math.max(0.5, R);
    const safeR2 = mode === 'inside' ? Math.min(Math.max(0.2, r), safeR * 0.92) : Math.max(0.2, r);
    const orbit = mode === 'inside' ? safeR - safeR2 : safeR + safeR2;
    const freq = orbit / safeR2;
    const center = {x: orbit * Math.cos(t), y: orbit * Math.sin(t)};
    const tp =
      mode === 'inside'
        ? {x: center.x + d * Math.cos(freq * t), y: center.y - d * Math.sin(freq * t)}
        : {x: center.x - d * Math.cos(freq * t), y: center.y - d * Math.sin(freq * t)};
    return {
      point: tp,
      construction: {
        fixedCircle: {center: {x: 0, y: 0}, radius: safeR},
        rollingCircle: {center, radius: safeR2},
        radiusLine: {start: center, end: tp},
        tracingPoint: tp,
      },
    };
  };

  const sampleCurve = (
    curveId: string,
    t: number,
    R: number,
    r: number,
    d: number,
    epicycles: number,
  ): {point: Pt; construction: Construction} => {
    switch (curveId) {
      case 'rotating-vector':
        return evalChain([{amplitude: 0.86, frequency: 1}], t);
      case 'line':
        return evalChain(
          [
            {amplitude: 0.44, frequency: 1},
            {amplitude: 0.44, frequency: -1},
          ],
          t,
        );
      case 'ellipse':
        return evalChain(
          [
            {amplitude: 0.6, frequency: 1},
            {amplitude: 0.24, frequency: -1},
          ],
          t,
        );
      case 'deltoid':
        return evalRolling(t, R, Math.min(r, R * 0.45), d, 'inside');
      case 'astroid':
        return evalRolling(t, R, R * 0.25, d, 'inside');
      case 'hypotrochoid':
        return evalRolling(t, R, r, d, 'inside');
      case 'cardioid':
        return evalRolling(t, R, R, d, 'outside');
      case 'nephroid':
        return evalRolling(t, R, R * 0.5, d, 'outside');
      case 'epitrochoid':
        return evalRolling(t, R, r, d, 'outside');
      case 'rosette':
        return evalChain(
          [
            {amplitude: 0.57, frequency: 1},
            {amplitude: 0.25, frequency: -5},
            {amplitude: 0.13, frequency: 7, phase: Math.PI / 2},
          ],
          t,
        );
      case 'fourier-crest':
      default:
        return evalChain(crestSorted.slice(0, Math.max(3, Math.min(81, Math.round(epicycles)))), t);
    }
  };

  const ACCENTS: Record<string, string> = {
    'rotating-vector': '#ff6b55',
    line: '#64a0ef',
    ellipse: '#64a0ef',
    deltoid: '#ff6b55',
    astroid: '#ff6b55',
    hypotrochoid: '#c47ac7',
    cardioid: '#4bc29e',
    nephroid: '#4bc29e',
    epitrochoid: '#c47ac7',
    rosette: '#64a0ef',
    'fourier-crest': '#64a0ef',
  };

  let cachedKey = '';
  let cachedPoints: Pt[] = [];
  let cachedExtent = 1.5;
  let cachedPeriod = TAU;
  let progress = 0;

  let raf = 0;
  let lastNow = performance.now();
  let hudTick = 0;

  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const dt = Math.min(0.05, (now - lastNow) * 0.001);
    lastNow = now;
    const {width, height} = stage.getSize();
    const c = stage.ctx2d;
    const p = ctx.getParams();

    const curveId = String(p.curveId ?? 'hypotrochoid');
    const R = Number(p.R ?? 5);
    const r = Number(p.r ?? 2);
    const d = Number(p.d ?? 3);
    const epicycles = Math.round(Number(p.epicycles ?? 31));
    const speed = Number(p.speed ?? 0.55);

    const key = `${curveId}|${R.toFixed(2)}|${r.toFixed(2)}|${d.toFixed(2)}|${epicycles}`;
    if (key !== cachedKey) {
      cachedKey = key;
      const isRolling = ['deltoid', 'astroid', 'hypotrochoid', 'cardioid', 'nephroid', 'epitrochoid'].includes(curveId);
      const effR = curveId === 'astroid' ? R * 0.25 : curveId === 'nephroid' ? R * 0.5 : curveId === 'cardioid' ? R : r;
      const turns = isRolling ? Math.max(1, Math.round(effR * 2) / gcd(Math.round(R * 2), Math.round(effR * 2))) : 1;
      cachedPeriod = TAU * Math.min(12, turns);
      const count = Math.min(4000, Math.max(420, Math.round(640 * Math.min(12, turns))));
      cachedPoints = [];
      let ext = 0.6;
      for (let i = 0; i <= count; i++) {
        const res = sampleCurve(curveId, (cachedPeriod * i) / count, R, r, d, epicycles);
        cachedPoints.push(res.point);
        ext = Math.max(ext, Math.abs(res.point.x), Math.abs(res.point.y));
        if (res.construction.fixedCircle) {
          ext = Math.max(ext, res.construction.fixedCircle.radius);
        }
        if (res.construction.rollingCircle) {
          const rc = res.construction.rollingCircle;
          ext = Math.max(ext, Math.abs(rc.center.x) + rc.radius, Math.abs(rc.center.y) + rc.radius);
        }
      }
      cachedExtent = ext;
      progress = 0;
    }

    progress = (progress + (dt * speed) / 8) % 1;
    const t = progress * cachedPeriod;
    const current = sampleCurve(curveId, t, R, r, d, epicycles);
    const accent = ACCENTS[curveId] ?? '#64a0ef';

    // Dark geometric drafting paper
    c.fillStyle = '#111412';
    c.fillRect(0, 0, width, height);
    const spacing = width < 720 ? 30 : 38;
    c.beginPath();
    for (let x = 0; x <= width; x += spacing) {
      c.moveTo(x + 0.5, 0);
      c.lineTo(x + 0.5, height);
    }
    for (let y = 0; y <= height; y += spacing) {
      c.moveTo(0, y + 0.5);
      c.lineTo(width, y + 0.5);
    }
    c.strokeStyle = 'rgba(240, 236, 224, 0.045)';
    c.lineWidth = 1;
    c.stroke();

    const ox = width * 0.5;
    const oy = height * 0.5;
    const scale = (Math.min(width, height) * 0.39) / cachedExtent;
    c.lineCap = 'round';
    c.lineJoin = 'round';

    // Ghost full trajectory
    if (cachedPoints.length > 2) {
      c.beginPath();
      c.moveTo(ox + cachedPoints[0].x * scale, oy + cachedPoints[0].y * scale);
      for (let i = 1; i < cachedPoints.length; i++) {
        c.lineTo(ox + cachedPoints[i].x * scale, oy + cachedPoints[i].y * scale);
      }
      c.strokeStyle = 'rgba(236, 231, 221, 0.14)';
      c.lineWidth = 1.1;
      c.stroke();
    }

    // Construction guides
    const con = current.construction;
    if (con.fixedCircle) {
      c.beginPath();
      c.arc(
        ox + con.fixedCircle.center.x * scale,
        oy + con.fixedCircle.center.y * scale,
        con.fixedCircle.radius * scale,
        0,
        TAU,
      );
      c.strokeStyle = 'rgba(226, 222, 211, 0.22)';
      c.lineWidth = 1;
      c.stroke();
    }
    if (con.rollingCircle) {
      c.beginPath();
      c.arc(
        ox + con.rollingCircle.center.x * scale,
        oy + con.rollingCircle.center.y * scale,
        con.rollingCircle.radius * scale,
        0,
        TAU,
      );
      c.strokeStyle = 'rgba(238, 233, 222, 0.58)';
      c.lineWidth = 1.25;
      c.stroke();
    }
    if (con.radiusLine) {
      c.beginPath();
      c.moveTo(ox + con.radiusLine.start.x * scale, oy + con.radiusLine.start.y * scale);
      c.lineTo(ox + con.radiusLine.end.x * scale, oy + con.radiusLine.end.y * scale);
      c.strokeStyle = 'rgba(238, 233, 222, 0.62)';
      c.lineWidth = 1.2;
      c.stroke();
    }
    for (const arm of con.arms ?? []) {
      if (arm.radius * scale > 0.45) {
        c.beginPath();
        c.arc(ox + arm.start.x * scale, oy + arm.start.y * scale, arm.radius * scale, 0, TAU);
        c.strokeStyle = 'rgba(226, 222, 211, 0.22)';
        c.lineWidth = 1;
        c.stroke();
      }
      c.beginPath();
      c.moveTo(ox + arm.start.x * scale, oy + arm.start.y * scale);
      c.lineTo(ox + arm.end.x * scale, oy + arm.end.y * scale);
      c.strokeStyle = 'rgba(238, 233, 222, 0.65)';
      c.lineWidth = 1.1;
      c.stroke();
    }

    // Active traced arc
    const tracedEnd = Math.max(2, Math.ceil(progress * (cachedPoints.length - 1)) + 1);
    c.beginPath();
    c.moveTo(ox + cachedPoints[0].x * scale, oy + cachedPoints[0].y * scale);
    for (let i = 1; i < Math.min(tracedEnd, cachedPoints.length); i++) {
      c.lineTo(ox + cachedPoints[i].x * scale, oy + cachedPoints[i].y * scale);
    }
    c.strokeStyle = accent;
    c.lineWidth = 2.25;
    c.stroke();

    // Tracer dot
    const tx = ox + con.tracingPoint.x * scale;
    const ty = oy + con.tracingPoint.y * scale;
    c.beginPath();
    c.arc(tx, ty, 4.2, 0, TAU);
    c.fillStyle = accent;
    c.fill();
    c.beginPath();
    c.arc(tx, ty, 7.5, 0, TAU);
    c.strokeStyle = `${accent}66`;
    c.lineWidth = 2;
    c.stroke();

    hudTick++;
    if (hudTick % 25 === 0) {
      ctx.onHudUpdate(
        `CURVE CIRCLES · ${curveId} · R=${R.toFixed(1)} r=${r.toFixed(1)} d=${d.toFixed(1)} · ${Math.round(progress * 100)}%`,
      );
    }
  };
  raf = requestAnimationFrame(draw);

  return {
    dispose: () => {
      cancelAnimationFrame(raf);
      stage.dispose();
    },
    reset: () => {
      progress = 0;
    },
  };
}
