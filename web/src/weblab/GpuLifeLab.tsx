import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createGpuLifeEngine, type LifeRule, type LifeStats } from './gpuLifeEngine';

const GRID_CHOICES = [64, 96, 128, 160] as const;
const PALETTES = [
  { id: 0, label: '彩虹遗传光谱' },
  { id: 1, label: '深海生物荧光' },
  { id: 2, label: '热力学突变' },
] as const;

export default function GpuLifeLab() {
  const [gridSize, setGridSize] = useState<number>(96);
  const [rule, setRule] = useState<LifeRule>('conway');
  const [speed, setSpeed] = useState<number>(12);
  const [initialDensity, setInitialDensity] = useState<number>(0.24);
  const [mutation, setMutation] = useState<number>(0.06);
  const [trailDecay, setTrailDecay] = useState<number>(0.92);
  const [cellHeight, setCellHeight] = useState<number>(0.14);
  const [brushSize, setBrushSize] = useState<number>(2.5);
  const [palette, setPalette] = useState<number>(0);
  const [paused, setPaused] = useState<boolean>(false);
  const [interactMode, setInteractMode] = useState<'paint' | 'erase' | 'orbit'>('paint');
  const [fullscreen, setFullscreen] = useState<boolean>(false);
  const [stats, setStats] = useState<LifeStats>({ generation: 0, population: 0, species: 0 });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ReturnType<typeof createGpuLifeEngine> | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  const stateRef = useRef({
    gridSize,
    rule,
    speed,
    initialDensity,
    mutation,
    trailDecay,
    cellHeight,
    brushSize,
    palette,
    paused,
    interactMode,
  });
  stateRef.current = {
    gridSize,
    rule,
    speed,
    initialDensity,
    mutation,
    trailDecay,
    cellHeight,
    brushSize,
    palette,
    paused,
    interactMode,
  };

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#060910');

    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      80,
    );
    camera.position.set(0, 7.6, 8.6);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4.2;
    controls.maxDistance = 18;
    controls.maxPolarAngle = Math.PI * 0.48;
    controlsRef.current = controls;

    const engine = createGpuLifeEngine(renderer, stateRef.current.gridSize);
    engine.reset('random', stateRef.current.initialDensity);
    engineRef.current = engine;
    scene.add(engine.boardGroup);

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let painting = false;
    let prevUv: THREE.Vector2 | null = null;
    let eraseStroke = false;

    const hitBoardUv = (e: PointerEvent): THREE.Vector2 | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.set(
        ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1),
      );
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(engine.baseBoard, false);
      return hits.length > 0 && hits[0].uv ? hits[0].uv.clone() : null;
    };

    const paintSegment = (uv: THREE.Vector2) => {
      const prev = prevUv ?? uv;
      const g = engine.getGridSize();
      const b = stateRef.current.brushSize;
      const samples = Math.max(1, Math.min(24, Math.ceil((prev.distanceTo(uv) * g) / Math.max(1, b * 0.45))));
      for (let i = 1; i <= samples; i++) {
        const pt = prev.clone().lerp(uv, i / samples);
        const species = (pt.x * 0.47 + pt.y * 0.83 + engine.getGeneration() * 0.0025) % 1;
        engine.paintUv(pt.x, pt.y, b, eraseStroke, species);
      }
      prevUv = uv;
    };

    const onPointerDown = (e: PointerEvent) => {
      const mode = stateRef.current.interactMode;
      if (mode === 'orbit' || e.shiftKey || e.button === 1) return;
      const uv = hitBoardUv(e);
      if (!uv) return;
      e.stopImmediatePropagation();
      controls.enabled = false;
      painting = true;
      prevUv = uv;
      eraseStroke = mode === 'erase' || e.button === 2;
      paintSegment(uv);
      renderer.domElement.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!painting) return;
      const uv = hitBoardUv(e);
      if (uv) paintSegment(uv);
    };

    const finishStroke = (e: PointerEvent) => {
      if (!painting) return;
      painting = false;
      prevUv = null;
      controls.enabled = true;
      if (renderer.domElement.hasPointerCapture?.(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    renderer.domElement.addEventListener('pointerdown', onPointerDown, true);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishStroke);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    const ro = new ResizeObserver(() => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    });
    ro.observe(container);

    let accum = 0;
    let statsTimer = 0;
    let raf = 0;
    let lastNow = performance.now();

    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min((now - lastNow) * 0.001, 0.05);
      lastNow = now;
      const cur = stateRef.current;

      engine.setGridSize(cur.gridSize, cur.initialDensity);

      if (!cur.paused) {
        accum += dt * cur.speed;
        const steps = Math.min(10, Math.floor(accum));
        accum -= steps;
        for (let s = 0; s < steps; s++) {
          engine.step(cur.rule, cur.mutation, cur.trailDecay);
        }
      }

      engine.updateAppearance(cur.cellHeight, cur.palette);
      controls.update();
      renderer.render(scene, camera);

      statsTimer += dt;
      if (statsTimer >= 0.4) {
        statsTimer = 0;
        setStats(engine.readStats());
      }
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown, true);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishStroke);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      controls.dispose();
      engine.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      engineRef.current = null;
      controlsRef.current = null;
      cameraRef.current = null;
    };
  }, [fullscreen]);

  const stepOnce = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.step(rule, mutation, trailDecay);
    setStats(engine.readStats());
  };

  const resetBoard = (mode: 'random' | 'clear') => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.reset(mode, initialDensity);
    setStats(engine.readStats());
  };

  const resetCamera = () => {
    cameraRef.current?.position.set(0, 7.6, 8.6);
    controlsRef.current?.target.set(0, 0, 0);
    controlsRef.current?.update();
  };

  const view = (
    <div
      style={
        fullscreen
          ? {
              position: 'fixed',
              inset: 0,
              width: '100vw',
              height: '100dvh',
              zIndex: 90,
              background: '#060910',
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) 320px',
              gap: 12,
              padding: 12,
              overflow: 'hidden',
            }
          : {
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) 320px',
              gap: 14,
              alignItems: 'stretch',
            }
      }
    >
      <div
        style={{
          position: 'relative',
          minHeight: fullscreen ? 0 : 'clamp(580px, 74vh, 860px)',
          borderRadius: 12,
          overflow: 'hidden',
          border: '1px solid rgba(56, 189, 248, 0.22)',
          background: '#060910',
        }}
      >
        <div ref={containerRef} style={{ width: '100%', height: '100%' }} />

        <div
          style={{
            position: 'absolute',
            top: 14,
            left: 14,
            right: 14,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '10px 14px',
            borderRadius: 10,
            border: '1px solid rgba(148, 163, 184, 0.22)',
            background: 'rgba(6, 10, 18, 0.84)',
            backdropFilter: 'blur(12px)',
            color: '#e2e8f0',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 14 }}>023 · GPU 物种演化生命实验室</strong>
            <div style={{ display: 'flex', gap: 12, fontSize: 12, color: '#94a3b8', fontVariantNumeric: 'tabular-nums' }}>
              <span>世代 <strong style={{ color: '#38bdf8' }}>{stats.generation}</strong></span>
              <span>活细胞 <strong style={{ color: '#34d399' }}>{stats.population}</strong></span>
              <span>优势种群 <strong style={{ color: '#f472b6' }}>{stats.species}</strong></span>
              <span>网格 <strong style={{ color: '#e2e8f0' }}>{gridSize}×{gridSize}</strong></span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPaused((v) => !v)}>
              {paused ? '继续' : '暂停'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={stepOnce}>
              单步 +1
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => resetBoard('random')}>
              随机播种
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => resetBoard('clear')}>
              清空
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setFullscreen((v) => !v)}>
              {fullscreen ? '退出全屏' : '全屏'}
            </button>
          </div>
        </div>

        <div
          style={{
            position: 'absolute',
            right: 14,
            bottom: 12,
            padding: '5px 10px',
            borderRadius: 999,
            background: 'rgba(6, 10, 18, 0.76)',
            border: '1px solid rgba(148, 163, 184, 0.18)',
            fontSize: 11,
            color: '#94a3b8',
            pointerEvents: 'none',
          }}
        >
          棋盘上左键绘制细胞 / 右键擦除 · 棋盘外或按住 Shift 拖拽旋转 3D 视角 · 滚轮缩放
        </div>
      </div>

      <aside
        className="card"
        style={{
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 11,
          overflowY: 'auto',
          maxHeight: fullscreen ? '100%' : '860px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 14 }}>GPGPU 演化参数</strong>
          <button type="button" className="btn btn-ghost btn-sm" onClick={resetCamera}>
            重置视角
          </button>
        </div>

        <div className="flex flex-col gap-1 text-xs">
          <span className="text-muted">鼠标交互模式</span>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ['paint', '绘制种源'],
                ['erase', '擦除'],
                ['orbit', '仅旋转视角'],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                className={interactMode === m ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
                onClick={() => setInteractMode(m)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted">细胞自动机规则 (Rule)</span>
          <select
            className="rounded border border-line bg-background px-2 py-1.5 text-sm"
            value={rule}
            onChange={(e) => setRule(e.target.value as LifeRule)}
          >
            <option value="conway">Conway (B3 / S23)</option>
            <option value="highlife">HighLife (B36 / S23)</option>
            <option value="seeds">Seeds (B2 / S∅)</option>
          </select>
        </label>

        <div className="flex flex-col gap-1 text-xs">
          <span className="text-muted">GPU FBO 分辨率</span>
          <div className="grid grid-cols-4 gap-1">
            {GRID_CHOICES.map((g) => (
              <button
                key={g}
                type="button"
                className={gridSize === g ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
                onClick={() => setGridSize(g)}
              >
                {g}²
              </button>
            ))}
          </div>
        </div>

        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted">群落着色方案 (Palette)</span>
          <select
            className="rounded border border-line bg-background px-2 py-1.5 text-sm"
            value={palette}
            onChange={(e) => setPalette(Number(e.target.value))}
          >
            {PALETTES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>

        {[
          { label: '演化帧速 (Gen / s)', value: speed, min: 1, max: 30, step: 1, set: setSpeed, digits: 0 },
          { label: '基因突变率 (Mutation)', value: mutation, min: 0, max: 0.2, step: 0.005, set: setMutation, digits: 3 },
          { label: '尾迹残留 (Trail Decay)', value: trailDecay, min: 0.72, max: 0.99, step: 0.01, set: setTrailDecay, digits: 2 },
          { label: '三维柱高 (Cell Height)', value: cellHeight, min: 0.03, max: 0.32, step: 0.01, set: setCellHeight, digits: 2 },
          { label: '笔刷半径 (Brush Cells)', value: brushSize, min: 1, max: 8, step: 0.5, set: setBrushSize, digits: 1 },
          { label: '随机播种密度 (Density)', value: initialDensity, min: 0.05, max: 0.5, step: 0.01, set: setInitialDensity, digits: 2 },
        ].map((ctrl) => (
          <label key={ctrl.label} className="flex flex-col gap-1 text-xs">
            <div className="flex justify-between">
              <span className="text-muted">{ctrl.label}</span>
              <span className="tabular-nums">{ctrl.value.toFixed(ctrl.digits)}</span>
            </div>
            <input
              type="range"
              min={ctrl.min}
              max={ctrl.max}
              step={ctrl.step}
              value={ctrl.value}
              onChange={(e) => ctrl.set(Number(e.target.value))}
            />
          </label>
        ))}
      </aside>
    </div>
  );

  return fullscreen && typeof document !== 'undefined' ? createPortal(view, document.body) : view;
}
