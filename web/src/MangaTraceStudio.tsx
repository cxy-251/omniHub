import { useCallback, useEffect, useRef, useState } from 'react';
import {
  COMIC_BRUSHES,
  ComicBrushEngine,
  WebGLMangaRenderer,
  parseHexRgb,
  type ComicBrushId,
  type ComicSample,
  type ComicStrokeRecord,
  type EraserScope,
  type StabilizerLevel,
  type TargetLayer,
} from './mangaBrushEngine';
import { notify, store, stored } from './ui';

type TraceLayout = 'overlay' | 'split';
type TraceFilter = 'none' | 'lineart' | 'blueprint' | 'invert';
type TraceGrid = 'none' | 'rule3' | 'grid8' | 'diag';
type MainMode = 'line' | 'color' | 'eraser';
type LineBrushId = 'pencil' | 'ink' | 'dryink' | 'chisel' | 'airbrush';
type OpenMenu = '' | 'line' | 'color' | 'eraser' | 'settings';

const PALETTE = [
  { hex: '#111111', label: '黑墨' },
  { hex: '#2563eb', label: '起稿蓝' },
  { hex: '#dc2626', label: '漫威红' },
  { hex: '#6b7280', label: '灰影' },
  { hex: '#f1c29b', label: '肤色' },
  { hex: '#ffffff', label: '提亮白' },
];

const FILTERS: { id: TraceFilter; label: string; css: string }[] = [
  { id: 'none', label: '原图', css: 'none' },
  { id: 'lineart', label: '黑白线稿', css: 'grayscale(100%) contrast(235%) brightness(112%)' },
  { id: 'blueprint', label: '蓝图底稿', css: 'invert(100%) sepia(100%) hue-rotate(185deg) saturate(300%) contrast(145%)' },
  { id: 'invert', label: '反相', css: 'invert(100%)' },
];

const GRIDS: { id: TraceGrid; label: string }[] = [
  { id: 'none', label: '无网格' },
  { id: 'rule3', label: '九宫格' },
  { id: 'grid8', label: '透视格' },
  { id: 'diag', label: '对角线' },
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export default function MangaTraceStudio({
  src,
  pageNumber,
  totalPages,
  onPrevPage,
  onNextPage,
  onClose,
}: {
  src: string;
  pageNumber: number;
  totalPages: number;
  onPrevPage?: () => void;
  onNextPage?: () => void;
  onClose(): void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const [glError, setGlError] = useState('');
  const [layout, setLayout] = useState<TraceLayout>(() => stored<TraceLayout>('omnihub.mtrace.layout', 'overlay'));
  const [filter, setFilter] = useState<TraceFilter>(() => stored<TraceFilter>('omnihub.mtrace.filter', 'lineart'));
  const [grid, setGrid] = useState<TraceGrid>(() => stored<TraceGrid>('omnihub.mtrace.grid', 'none'));
  const [refOpacity, setRefOpacity] = useState(() => stored('omnihub.mtrace.opacity', 42));
  const [hideRef, setHideRef] = useState(false);

  const [mainMode, setMainMode] = useState<MainMode>(() => {
    const m = stored<string>('omnihub.mtrace.mode', 'line');
    return m === 'color' || m === 'eraser' ? m : 'line';
  });
  const [lineBrushId, setLineBrushId] = useState<LineBrushId>(() => {
    const saved = stored<string>('omnihub.mtrace.lineBrush', 'ink');
    if (saved === 'pencil' || saved === 'ink' || saved === 'dryink' || saved === 'chisel' || saved === 'airbrush') {
      return saved;
    }
    if (saved === 'brush') return 'dryink';
    return 'ink';
  });
  const [stabilizer, setStabilizer] = useState<StabilizerLevel>(() => {
    const s = stored<string>('omnihub.mtrace.stabilizer', 'light');
    return s === 'off' || s === 'strong' ? s : 'light';
  });
  const [lastDrawLayer, setLastDrawLayer] = useState<TargetLayer>('line');
  const [eraserScope, setEraserScope] = useState<EraserScope>(() => stored<EraserScope>('omnihub.mtrace.eraserScope', 'active'));
  const [color, setColor] = useState(() => stored('omnihub.mtrace.color', '#111111'));
  const [lineWidthScale, setLineWidthScale] = useState(() => stored('omnihub.mtrace.lineW', 1));
  const [eraserWidthScale, setEraserWidthScale] = useState(() => stored('omnihub.mtrace.eraserW', 1));
  const [lineOpacity, setLineOpacity] = useState(() => stored('omnihub.mtrace.lineAlpha', 100));
  const [fillOpacity, setFillOpacity] = useState(() => stored('omnihub.mtrace.fillAlpha', 85));
  const [hideColorLayer, setHideColorLayer] = useState(false);
  const [hideLineLayer, setHideLineLayer] = useState(false);
  const [penOnly, setPenOnly] = useState(() => stored('omnihub.mtrace.penOnly', false));
  const [openMenu, setOpenMenu] = useState<OpenMenu>('');

  const [imgSize, setImgSize] = useState({ w: 0, h: 0 });
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);

  useEffect(() => store('omnihub.mtrace.layout', layout), [layout]);
  useEffect(() => store('omnihub.mtrace.filter', filter), [filter]);
  useEffect(() => store('omnihub.mtrace.grid', grid), [grid]);
  useEffect(() => store('omnihub.mtrace.opacity', refOpacity), [refOpacity]);
  useEffect(() => store('omnihub.mtrace.mode', mainMode), [mainMode]);
  useEffect(() => store('omnihub.mtrace.lineBrush', lineBrushId), [lineBrushId]);
  useEffect(() => store('omnihub.mtrace.stabilizer', stabilizer), [stabilizer]);
  useEffect(() => store('omnihub.mtrace.eraserScope', eraserScope), [eraserScope]);
  useEffect(() => store('omnihub.mtrace.color', color), [color]);
  useEffect(() => store('omnihub.mtrace.lineW', lineWidthScale), [lineWidthScale]);
  useEffect(() => store('omnihub.mtrace.eraserW', eraserWidthScale), [eraserWidthScale]);
  useEffect(() => store('omnihub.mtrace.lineAlpha', lineOpacity), [lineOpacity]);
  useEffect(() => store('omnihub.mtrace.fillAlpha', fillOpacity), [fillOpacity]);
  useEffect(() => store('omnihub.mtrace.penOnly', penOnly), [penOnly]);

  const activeBrushId: ComicBrushId = mainMode === 'line' ? lineBrushId : mainMode === 'color' ? 'lasso' : 'eraser';
  const currentBrush = COMIC_BRUSHES.find(b => b.id === activeBrushId) ?? COMIC_BRUSHES[1];
  const lineBrushes = COMIC_BRUSHES.filter(b => b.category === 'line');
  const activeLinePreset = lineBrushes.find(b => b.id === lineBrushId) ?? lineBrushes[1];

  const switchMode = (target: MainMode) => {
    if (target !== 'eraser') setLastDrawLayer(target);
    if (mainMode === target) {
      setOpenMenu(m => (m === target ? '' : target));
    } else {
      setMainMode(target);
      setOpenMenu('');
    }
  };

  const rendererRef = useRef<WebGLMangaRenderer | null>(null);
  const engineRef = useRef(new ComicBrushEngine());

  const sessionMapRef = useRef<Map<string, { strokes: ComicStrokeRecord[]; redo: ComicStrokeRecord[] }>>(new Map());
  const strokesRef = useRef<ComicStrokeRecord[]>([]);
  const redoRef = useRef<ComicStrokeRecord[]>([]);

  const activeDrawPointerRef = useRef<number | null>(null);
  const activeSamplesRef = useRef<ComicSample[]>([]);
  const activeMetaRef = useRef<{
    brushId: ComicBrushId;
    layer: TargetLayer | 'both';
    colorRgb: [number, number, number];
    widthScale: number;
    opacityScale: number;
    stabilizer: StabilizerLevel;
    seed: number;
  } | null>(null);
  const lastEventMsRef = useRef(0);
  const rafRef = useRef(0);

  const touchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panPointerRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const pinchRef = useRef<{ dist: number; midX: number; midY: number } | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const syncCounts = useCallback(() => {
    setUndoCount(strokesRef.current.length);
    setRedoCount(redoRef.current.length);
  }, []);

  const stackedSplit = layout === 'split' && stageSize.w < 640;
  const box = (() => {
    const sw = Math.max(200, stageSize.w - (layout === 'split' ? 28 : 16));
    const sh = Math.max(200, stageSize.h - 16);
    const natW = imgSize.w || 900;
    const natH = imgSize.h || 1350;
    const availW = layout === 'split' && !stackedSplit ? Math.max(140, (sw - 14) / 2) : sw;
    const availH = stackedSplit ? Math.max(120, (sh - 12) / 2) : sh;
    const fit = Math.min(availW / natW, availH / natH);
    return {
      w: Math.max(120, Math.round(natW * fit)),
      h: Math.max(120, Math.round(natH * fit)),
    };
  })();

  const simDims = (() => {
    const rawDpr = Math.min(2, window.devicePixelRatio || 1);
    const capScale = Math.sqrt(1_600_000 / Math.max(1, box.w * box.h));
    const scale = Math.max(1, Math.min(rawDpr, capScale));
    return {
      w: Math.max(200, Math.round(box.w * scale)),
      h: Math.max(200, Math.round(box.h * scale)),
    };
  })();

  const clearLassoPreview = useCallback(() => {
    const pc = previewCanvasRef.current;
    if (!pc) return;
    pc.getContext('2d')?.clearRect(0, 0, pc.width, pc.height);
  }, []);

  const drawLassoPreview = useCallback(() => {
    const pc = previewCanvasRef.current;
    const samples = activeSamplesRef.current;
    if (!pc) return;
    const pw = simDims.w;
    const ph = simDims.h;
    if (pc.width !== pw || pc.height !== ph) {
      pc.width = pw;
      pc.height = ph;
    }
    const ctx = pc.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, pw, ph);
    if (samples.length < 2) return;

    const rgb = parseHexRgb(color);
    const r = Math.round(rgb[0] * 255);
    const g = Math.round(rgb[1] * 255);
    const b = Math.round(rgb[2] * 255);
    const alphaPreview = clamp((fillOpacity / 100) * 0.45, 0.1, 0.5);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(samples[0].nx * pw, samples[0].ny * ph);
    for (let i = 1; i < samples.length; i++) {
      ctx.lineTo(samples[i].nx * pw, samples[i].ny * ph);
    }
    ctx.closePath();
    ctx.fillStyle = `rgba(${r},${g},${b},${alphaPreview})`;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(samples[0].nx * pw, samples[0].ny * ph);
    for (let i = 1; i < samples.length; i++) {
      ctx.lineTo(samples[i].nx * pw, samples[i].ny * ph);
    }
    ctx.lineWidth = Math.max(1.5, pw / 500);
    ctx.strokeStyle = `rgba(${r},${g},${b},0.92)`;
    ctx.setLineDash([]);
    ctx.stroke();

    const first = samples[0];
    const last = samples[samples.length - 1];
    ctx.beginPath();
    ctx.moveTo(last.nx * pw, last.ny * ph);
    ctx.lineTo(first.nx * pw, first.ny * ph);
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(88, 166, 255, 0.9)';
    ctx.stroke();
    ctx.restore();
  }, [simDims.w, simDims.h, color, fillOpacity]);

  const scheduleFrame = useCallback(() => {
    if (rafRef.current) return;
    const loop = () => {
      rafRef.current = 0;
      const r = rendererRef.current;
      if (!r || !r.width || !r.height) return;
      if (activeMetaRef.current?.brushId === 'lasso') {
        drawLassoPreview();
      } else {
        const batch = engineRef.current.takeBatch();
        if (batch.stamps.count > 0) r.applyBatch(batch);
      }
      r.render(null, true);
      if (engineRef.current.isActive) {
        rafRef.current = window.requestAnimationFrame(loop);
      }
    };
    rafRef.current = window.requestAnimationFrame(loop);
  }, [drawLassoPreview]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const r = new WebGLMangaRenderer(canvas);
      rendererRef.current = r;
      setGlError('');
      return () => {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
        r.dispose();
        rendererRef.current = null;
      };
    } catch (e) {
      setGlError(e instanceof Error ? e.message : 'WebGL2 初始化失败');
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const r = rendererRef.current;
    if (!canvas || !r) return;
    if (canvas.width !== simDims.w || canvas.height !== simDims.h) {
      canvas.width = simDims.w;
      canvas.height = simDims.h;
    }
    const resized = r.resize(simDims.w, simDims.h);
    if (resized && strokesRef.current.length > 0) {
      r.replayRecords(strokesRef.current, engineRef.current);
    }
    r.render(null, true);
  }, [simDims.w, simDims.h]);

  useEffect(() => {
    const r = rendererRef.current;
    if (!r) return;
    r.hideColorLayer = hideColorLayer;
    r.hideLineLayer = hideLineLayer;
    scheduleFrame();
  }, [hideColorLayer, hideLineLayer, scheduleFrame]);

  useEffect(() => {
    const entry = sessionMapRef.current.get(src) ?? { strokes: [], redo: [] };
    sessionMapRef.current.set(src, entry);
    strokesRef.current = entry.strokes;
    redoRef.current = entry.redo;
    syncCounts();
    setZoom(1);
    setPan({ x: 0, y: 0 });
    const r = rendererRef.current;
    if (r && r.width && r.height) {
      r.replayRecords(entry.strokes, engineRef.current);
      r.render(null, true);
    }
  }, [src, syncCounts]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      setStageSize({ w: Math.max(1, Math.floor(r.width)), h: Math.max(1, Math.floor(r.height)) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const block = (ev: Event) => {
      if (ev.cancelable) ev.preventDefault();
    };
    el.addEventListener('touchstart', block, { passive: false });
    el.addEventListener('touchmove', block, { passive: false });
    el.addEventListener('gesturestart', block, { passive: false });
    el.addEventListener('selectstart', block);
    el.addEventListener('contextmenu', block);
    return () => {
      el.removeEventListener('touchstart', block);
      el.removeEventListener('touchmove', block);
      el.removeEventListener('gesturestart', block);
      el.removeEventListener('selectstart', block);
      el.removeEventListener('contextmenu', block);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (openMenu) setOpenMenu('');
        else onClose();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  const toSample = (e: PointerEvent | React.PointerEvent, rect: DOMRect, timeMs?: number, allowZero = false): ComicSample => {
    const isPencil = e.pointerType === 'pen';
    const pressure = isPencil
      ? allowZero
        ? e.pressure
        : e.pressure > 0
          ? e.pressure
          : 0.28
      : 0.5;
    return {
      nx: (e.clientX - rect.left) / Math.max(1, rect.width),
      ny: (e.clientY - rect.top) / Math.max(1, rect.height),
      pressure,
      time: (timeMs ?? e.timeStamp) / 1000,
      isPencil,
    };
  };

  const cancelActiveStroke = () => {
    activeDrawPointerRef.current = null;
    activeSamplesRef.current = [];
    activeMetaRef.current = null;
    clearLassoPreview();
    engineRef.current.cancel();
    rendererRef.current?.cancelStroke();
    scheduleFrame();
  };

  const resolveStrokeLayer = (): TargetLayer | 'both' => {
    if (mainMode === 'color') return 'color';
    if (mainMode === 'line') return 'line';
    return eraserScope === 'active' ? lastDrawLayer : eraserScope;
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (openMenu) setOpenMenu('');
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, select')) return;

    if (e.pointerType === 'pen' && !penOnly) {
      window.setTimeout(() => {
        setPenOnly(true);
        notify('检测到手写笔：笔写临摹，单指拖动 / 双指缩放');
      }, 0);
    }

    if (e.pointerType === 'touch') {
      touchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchesRef.current.size === 2) {
        if (activeDrawPointerRef.current !== null) cancelActiveStroke();
        panPointerRef.current = null;
        const [a, b] = [...touchesRef.current.values()];
        pinchRef.current = {
          dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
          midX: (a.x + b.x) / 2,
          midY: (a.y + b.y) / 2,
        };
        return;
      }
      if (touchesRef.current.size > 2) return;
      if (penOnly) {
        panPointerRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        return;
      }
    }

    if (e.pointerType === 'mouse' && e.button !== 0) {
      panPointerRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }

    const canvas = canvasRef.current;
    const r = rendererRef.current;
    if (!canvas || !r || glError) return;
    const rect = canvas.getBoundingClientRect();
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    ) {
      return;
    }
    if (activeDrawPointerRef.current !== null) return;

    e.preventDefault();
    try {
      if (window.getSelection()?.rangeCount) window.getSelection()?.removeAllRanges();
      stageRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }

    activeDrawPointerRef.current = e.pointerId;
    redoRef.current.length = 0;
    lastEventMsRef.current = e.timeStamp;

    const layer = resolveStrokeLayer();
    const rgb = parseHexRgb(color);
    const seed = Math.random();
    const wScale = mainMode === 'eraser' ? eraserWidthScale : lineWidthScale;
    const oScale = mainMode === 'color' ? fillOpacity / 100 : mainMode === 'line' ? lineOpacity / 100 : 1;

    const first = toSample(e, rect);
    activeSamplesRef.current = [first];
    activeMetaRef.current = {
      brushId: activeBrushId,
      layer,
      colorRgb: rgb,
      widthScale: wScale,
      opacityScale: oScale,
      stabilizer,
      seed,
    };

    if (activeBrushId === 'lasso') {
      drawLassoPreview();
      return;
    }

    engineRef.current.configure({
      preset: currentBrush,
      widthScale: wScale,
      opacityScale: oScale,
      stabilizer,
      simW: r.width,
      simH: r.height,
    });

    r.beginStroke(layer, currentBrush.category === 'eraser', rgb);
    engineRef.current.begin(first, seed);
    scheduleFrame();
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (touchesRef.current.has(e.pointerId)) {
      const prev = touchesRef.current.get(e.pointerId)!;
      touchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinchRef.current && touchesRef.current.size === 2) {
        const [a, b] = [...touchesRef.current.values()];
        const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        const factor = dist / pinchRef.current.dist;
        const nextZoom = clamp(zoomRef.current * factor, 1, 5);
        setZoom(nextZoom);
        if (nextZoom <= 1.01) {
          setPan({ x: 0, y: 0 });
        } else {
          setPan(p => ({
            x: p.x + (midX - pinchRef.current!.midX),
            y: p.y + (midY - pinchRef.current!.midY),
          }));
        }
        pinchRef.current = { dist, midX, midY };
        return;
      }
      if (panPointerRef.current?.id === e.pointerId && zoomRef.current > 1.01) {
        setPan(p => ({ x: p.x + (e.clientX - prev.x), y: p.y + (e.clientY - prev.y) }));
        return;
      }
    }

    if (panPointerRef.current?.id === e.pointerId && e.pointerType === 'mouse') {
      const dx = e.clientX - panPointerRef.current.x;
      const dy = e.clientY - panPointerRef.current.y;
      panPointerRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      if (zoomRef.current > 1.01) setPan(p => ({ x: p.x + dx, y: p.y + dy }));
      return;
    }

    if (activeDrawPointerRef.current !== e.pointerId) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const native = e.nativeEvent as PointerEvent;
    const coalesced = native.getCoalescedEvents ? native.getCoalescedEvents() : [];
    const list = coalesced.length ? coalesced : [native];
    const prevT = lastEventMsRef.current;
    const endT = Math.max(prevT + 0.5, e.timeStamp);
    const n = list.length;

    const isLasso = activeMetaRef.current?.brushId === 'lasso';
    for (let i = 0; i < n; i++) {
      const ev = list[i];
      const interpT = n > 1 && ev.timeStamp <= prevT ? prevT + ((endT - prevT) * (i + 1)) / n : ev.timeStamp;
      const sample = toSample(ev, rect, interpT, true);
      activeSamplesRef.current.push(sample);
      if (!isLasso) engineRef.current.move(sample);
    }
    lastEventMsRef.current = endT;
    if (isLasso) drawLassoPreview();
    else scheduleFrame();
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    touchesRef.current.delete(e.pointerId);
    if (touchesRef.current.size < 2) pinchRef.current = null;
    if (panPointerRef.current?.id === e.pointerId) panPointerRef.current = null;

    if (activeDrawPointerRef.current !== e.pointerId) return;
    activeDrawPointerRef.current = null;

    const canvas = canvasRef.current;
    const meta = activeMetaRef.current;
    const prev = activeSamplesRef.current.at(-1);
    if (canvas && e.type === 'pointerup' && prev) {
      const rect = canvas.getBoundingClientRect();
      const s = toSample(e, rect, e.timeStamp, true);
      if (Math.hypot((s.nx - prev.nx) * rect.width, (s.ny - prev.ny) * rect.height) > 1.5) {
        s.pressure = prev.pressure * 0.45;
        activeSamplesRef.current.push(s);
        if (meta?.brushId !== 'lasso') engineRef.current.move(s);
      }
    }

    const r = rendererRef.current;
    if (meta?.brushId === 'lasso') {
      clearLassoPreview();
      const committed = r ? r.commitLassoPolygon(activeSamplesRef.current, meta.colorRgb, meta.opacityScale, true) : false;
      if (committed && activeSamplesRef.current.length >= 3) {
        strokesRef.current.push({ ...meta, samples: activeSamplesRef.current });
        if (strokesRef.current.length > 150) strokesRef.current.shift();
        syncCounts();
      }
    } else {
      engineRef.current.end();
      if (r) {
        const batch = engineRef.current.takeBatch();
        if (batch.stamps.count > 0) r.applyBatch(batch);
        r.commitStroke(true);
      }
      if (meta && activeSamplesRef.current.length > 0) {
        strokesRef.current.push({ ...meta, samples: activeSamplesRef.current });
        if (strokesRef.current.length > 150) strokesRef.current.shift();
        syncCounts();
      }
    }
    activeSamplesRef.current = [];
    activeMetaRef.current = null;
    scheduleFrame();
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      const next = clamp(zoomRef.current * Math.exp(-e.deltaY * 0.002), 1, 5);
      setZoom(next);
      if (next <= 1.01) setPan({ x: 0, y: 0 });
    }
  };

  function undo() {
    if (!strokesRef.current.length) return;
    const r = rendererRef.current;
    if (!r || !r.undo()) return;
    const popped = strokesRef.current.pop()!;
    redoRef.current.push(popped);
    syncCounts();
    scheduleFrame();
  }

  function redo() {
    if (!redoRef.current.length) return;
    const r = rendererRef.current;
    if (!r || !r.redo()) return;
    const popped = redoRef.current.pop()!;
    strokesRef.current.push(popped);
    syncCounts();
    scheduleFrame();
  }

  function clearLayer(scope: 'all' | 'line' | 'color') {
    const r = rendererRef.current;
    if (!r) return;
    if (scope === 'all') {
      strokesRef.current.length = 0;
      redoRef.current.length = 0;
      r.clearAllLayers();
    } else {
      const kept = strokesRef.current.filter(st => st.layer !== scope);
      strokesRef.current.length = 0;
      strokesRef.current.push(...kept);
      redoRef.current.length = 0;
      r.replayRecords(strokesRef.current, engineRef.current);
    }
    syncCounts();
    scheduleFrame();
  }

  function exportPNG(mode: 'white' | 'transparent' | 'withRef') {
    const r = rendererRef.current;
    if (!r) return;
    const img = r.exportImageData();
    if (!img) return;
    const layerCanvas = document.createElement('canvas');
    layerCanvas.width = img.width;
    layerCanvas.height = img.height;
    layerCanvas.getContext('2d')?.putImageData(img, 0, 0);

    const out = document.createElement('canvas');
    out.width = img.width;
    out.height = img.height;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    if (mode === 'white' || mode === 'withRef') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, out.width, out.height);
    }
    if (mode === 'withRef' && imgRef.current && imgRef.current.complete) {
      ctx.save();
      ctx.globalAlpha = hideRef ? 0 : refOpacity / 100;
      const f = FILTERS.find(x => x.id === filter)?.css ?? 'none';
      ctx.filter = f;
      ctx.drawImage(imgRef.current, 0, 0, out.width, out.height);
      ctx.restore();
    }
    ctx.drawImage(layerCanvas, 0, 0);
    out.toBlob(blob => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `omnihub-manga-trace-p${pageNumber}.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    }, 'image/png');
  }

  const filterCss = FILTERS.find(f => f.id === filter)?.css ?? 'none';
  const zoomTransform = `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`;

  const gridOverlay = grid === 'none' ? null : (
    <div
      className="pointer-events-none absolute inset-0"
      style={
        grid === 'rule3'
          ? {
              backgroundImage:
                'linear-gradient(to right, rgba(239,68,68,0.38) 1px, transparent 1px), linear-gradient(to bottom, rgba(239,68,68,0.38) 1px, transparent 1px)',
              backgroundSize: '33.333% 33.333%',
            }
          : grid === 'grid8'
            ? {
                backgroundImage:
                  'linear-gradient(to right, rgba(59,130,246,0.32) 1px, transparent 1px), linear-gradient(to bottom, rgba(59,130,246,0.32) 1px, transparent 1px)',
                backgroundSize: '12.5% 12.5%',
              }
            : {
                backgroundImage:
                  'linear-gradient(to bottom right, transparent calc(50% - 0.5px), rgba(239,68,68,0.3) 50%, transparent calc(50% + 0.5px)), linear-gradient(to top right, transparent calc(50% - 0.5px), rgba(239,68,68,0.3) 50%, transparent calc(50% + 0.5px))',
              }
      }
    />
  );

  const btnCls = (active = false, tone: 'default' | 'color' = 'default') =>
    `shrink-0 rounded-md border px-2.5 py-1 text-xs leading-tight transition ${
      active
        ? tone === 'color'
          ? 'border-[#d2a8ff] bg-[#d2a8ff]/20 font-semibold text-[#e2c5ff]'
          : 'border-[#58a6ff] bg-[#58a6ff]/20 font-semibold text-[#79c0ff]'
        : 'border-white/15 bg-white/5 text-[#e6edf3] hover:bg-white/10'
    }`;

  return (
    <div
      className="fixed inset-0 z-[70] flex select-none flex-col bg-[#0b0e14] text-[#e6edf3]"
      style={{ WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}
      onContextMenu={e => e.preventDefault()}
    >
      {/* 顶部极简两工具条：✏ 线稿 + 🎨 填色 + 橡皮 */}
      <header className="flex flex-none items-center gap-1.5 overflow-x-auto border-b border-white/10 bg-[#111620]/95 px-2.5 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button type="button" className={btnCls()} onClick={onClose}>
          ← 漫画
        </button>
        <span className="shrink-0 text-xs text-[#8b949e]">
          P.{pageNumber}/{totalPages}
        </span>

        <div className="flex shrink-0 items-center gap-1 border-l border-white/10 pl-1.5">
          <button
            type="button"
            className={btnCls(mainMode === 'line')}
            onClick={() => switchMode('line')}
            title="再次点击可选择线稿笔刷、粗细与透明度"
          >
            ✏ 线稿·{activeLinePreset.label} ▾
          </button>
          <button
            type="button"
            className={btnCls(mainMode === 'color', 'color')}
            onClick={() => switchMode('color')}
            title="画一圈颜色轮廓，收笔后首尾相连自动填充（垫在线稿下方）；再点可调透明度"
          >
            🎨 填色 {fillOpacity}% ▾
          </button>
          <button
            type="button"
            className={btnCls(mainMode === 'eraser')}
            onClick={() => switchMode('eraser')}
            title="再次点击可调整橡皮大小与擦除图层"
          >
            橡皮 ▾
          </button>
        </div>

        {/* 色板 + 自选色 */}
        <div className="flex shrink-0 items-center gap-1 border-l border-white/10 pl-1.5">
          {PALETTE.map(c => (
            <button
              key={c.hex}
              type="button"
              title={c.label}
              aria-label={c.label}
              onClick={() => {
                setColor(c.hex);
                if (mainMode === 'eraser') setMainMode(lastDrawLayer);
              }}
              className={`h-5 w-5 shrink-0 rounded-full border-2 transition ${
                color.toLowerCase() === c.hex && mainMode !== 'eraser' ? 'scale-110 border-[#58a6ff]' : 'border-white/30'
              }`}
              style={{ background: c.hex }}
            />
          ))}
          <label
            title="自定义颜色"
            className="relative flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-white/30 text-[10px]"
            style={{ background: PALETTE.some(p => p.hex === color.toLowerCase()) ? 'conic-gradient(red, yellow, lime, aqua, blue, magenta, red)' : color }}
          >
            <input
              type="color"
              aria-label="自定义颜色"
              value={color}
              onChange={e => {
                setColor(e.target.value);
                if (mainMode === 'eraser') setMainMode(lastDrawLayer);
              }}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>
        </div>

        <button
          type="button"
          className={btnCls(hideRef)}
          onClick={() => setHideRef(v => !v)}
          title="临时隐藏漫画原图，单独检查自己的线稿与色块"
        >
          {hideRef ? '👁 显原图' : '👁 纯画作'}
        </button>

        <div className="ml-auto flex shrink-0 items-center gap-1">
          <button type="button" className={btnCls()} disabled={!undoCount} onClick={undo}>
            撤销
          </button>
          <button type="button" className={btnCls()} disabled={!redoCount} onClick={redo}>
            重做
          </button>
          <button type="button" className={btnCls()} disabled={!undoCount} onClick={() => clearLayer('all')}>
            清纸
          </button>
          <button
            type="button"
            className={btnCls(openMenu === 'settings')}
            onClick={() => setOpenMenu(m => (m === 'settings' ? '' : 'settings'))}
          >
            ⚙ 图层与底图
          </button>
        </div>
      </header>

      {/* 线稿笔刷 / 粗细 / 透明度 / 稳线防抖弹窗 */}
      {openMenu === 'line' ? (
        <div className="absolute left-2.5 top-12 z-30 flex w-[min(360px,calc(100vw-20px))] flex-col gap-2.5 rounded-xl border border-white/15 bg-[#161b22]/98 p-3 text-xs shadow-2xl">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[#8b949e]">线稿笔刷</span>
            {lineBrushes.map(b => (
              <button
                key={b.id}
                type="button"
                className={btnCls(lineBrushId === b.id)}
                onClick={() => setLineBrushId(b.id as LineBrushId)}
              >
                {b.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[#8b949e]">{activeLinePreset.desc}</p>
          <div className="flex items-center gap-2">
            <span className="w-14 shrink-0 text-[#8b949e]">粗细</span>
            <input
              type="range"
              min={40}
              max={300}
              value={Math.round(lineWidthScale * 100)}
              onChange={e => setLineWidthScale(Number(e.target.value) / 100)}
              className="min-w-0 flex-1 accent-[#58a6ff]"
            />
            <span className="w-10 text-right text-[#8b949e]">{lineWidthScale.toFixed(1)}×</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-14 shrink-0 text-[#8b949e]">透明度</span>
            <input
              type="range"
              min={10}
              max={100}
              value={lineOpacity}
              onChange={e => setLineOpacity(Number(e.target.value))}
              className="min-w-0 flex-1 accent-[#58a6ff]"
            />
            <span className="w-10 text-right text-[#8b949e]">{lineOpacity}%</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="w-14 shrink-0 text-[#8b949e]">稳线防抖</span>
            {(
              [
                ['off', '关'],
                ['light', '轻(推荐)'],
                ['strong', '强'],
              ] as [StabilizerLevel, string][]
            ).map(([lv, lbl]) => (
              <button key={lv} type="button" className={btnCls(stabilizer === lv)} onClick={() => setStabilizer(lv)}>
                {lbl}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* 套索填色透明度弹窗 */}
      {openMenu === 'color' ? (
        <div className="absolute left-24 top-12 z-30 flex w-[min(320px,calc(100vw-20px))] flex-col gap-2.5 rounded-xl border border-white/15 bg-[#161b22]/98 p-3 text-xs shadow-2xl">
          <div className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-[#8b949e]">填色透明</span>
            <input
              type="range"
              min={10}
              max={100}
              value={fillOpacity}
              onChange={e => setFillOpacity(Number(e.target.value))}
              className="min-w-0 flex-1 accent-[#d2a8ff]"
            />
            <span className="w-10 text-right text-[#8b949e]">{fillOpacity}%</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[#8b949e]">常用档</span>
            {[
              [30, '30% 轻阴影'],
              [60, '60% 半透叠色'],
              [85, '85% 柔和色块'],
              [100, '100% 实色铺底'],
            ].map(([val, lbl]) => (
              <button
                key={val}
                type="button"
                className={btnCls(fillOpacity === val, 'color')}
                onClick={() => setFillOpacity(Number(val))}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* 橡皮弹窗 */}
      {openMenu === 'eraser' ? (
        <div className="absolute left-40 top-12 z-30 flex w-[min(320px,calc(100vw-20px))] flex-col gap-2.5 rounded-xl border border-white/15 bg-[#161b22]/98 p-3 text-xs shadow-2xl">
          <div className="flex items-center gap-2">
            <span className="w-14 shrink-0 text-[#8b949e]">大小</span>
            <input
              type="range"
              min={40}
              max={300}
              value={Math.round(eraserWidthScale * 100)}
              onChange={e => setEraserWidthScale(Number(e.target.value) / 100)}
              className="min-w-0 flex-1 accent-[#58a6ff]"
            />
            <span className="w-10 text-right text-[#8b949e]">{eraserWidthScale.toFixed(1)}×</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[#8b949e]">擦除层</span>
            {(
              [
                ['active', `随上次工具(${lastDrawLayer === 'line' ? '线稿' : '色块'})`],
                ['line', '只擦线稿'],
                ['color', '只擦色块'],
                ['both', '两层都擦'],
              ] as [EraserScope, string][]
            ).map(([scope, label]) => (
              <button
                key={scope}
                type="button"
                className={btnCls(eraserScope === scope)}
                onClick={() => setEraserScope(scope)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* 图层、底图透光与导出弹窗 */}
      {openMenu === 'settings' ? (
        <div className="absolute right-2.5 top-12 z-30 flex max-h-[calc(100dvh-64px)] w-[min(400px,calc(100vw-20px))] flex-col gap-2.5 overflow-y-auto rounded-xl border border-white/15 bg-[#161b22]/98 p-3 text-xs shadow-2xl">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[#8b949e]">模式</span>
            <button type="button" className={btnCls(layout === 'overlay')} onClick={() => setLayout('overlay')}>
              💡 透光叠层
            </button>
            <button type="button" className={btnCls(layout === 'split')} onClick={() => setLayout('split')}>
              🖥 分屏对照
            </button>
            <button type="button" className={btnCls(penOnly)} onClick={() => setPenOnly(v => !v)}>
              {penOnly ? '仅笔写(防误触)' : '笔/手/鼠通用'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="shrink-0 text-[#8b949e]">底图透光</span>
            <input
              type="range"
              min={8}
              max={95}
              value={refOpacity}
              onChange={e => {
                setHideRef(false);
                setRefOpacity(Number(e.target.value));
              }}
              className="min-w-0 flex-1 accent-[#58a6ff]"
            />
            <span className="w-9 text-right text-[#8b949e]">{hideRef ? '0%' : `${refOpacity}%`}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[#8b949e]">图层</span>
            <button type="button" className={btnCls(!hideLineLayer)} onClick={() => setHideLineLayer(v => !v)}>
              {hideLineLayer ? '线稿已藏' : '线稿显示'}
            </button>
            <button type="button" className={btnCls(!hideColorLayer, 'color')} onClick={() => setHideColorLayer(v => !v)}>
              {hideColorLayer ? '色块已藏' : '色块显示'}
            </button>
            <button type="button" className={btnCls()} onClick={() => clearLayer('color')}>
              只清色块
            </button>
            <button type="button" className={btnCls()} onClick={() => clearLayer('line')}>
              只清线稿
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[#8b949e]">底图滤镜</span>
            {FILTERS.map(f => (
              <button key={f.id} type="button" className={btnCls(filter === f.id)} onClick={() => setFilter(f.id)}>
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[#8b949e]">辅助格</span>
            {GRIDS.map(g => (
              <button key={g.id} type="button" className={btnCls(grid === g.id)} onClick={() => setGrid(g.id)}>
                {g.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[#8b949e]">缩放</span>
            <button type="button" className={btnCls()} onClick={() => setZoom(z => clamp(z / 1.25, 1, 5))}>
              −
            </button>
            <span className="min-w-10 text-center">{Math.round(zoom * 100)}%</span>
            <button type="button" className={btnCls()} onClick={() => setZoom(z => clamp(z * 1.25, 1, 5))}>
              +
            </button>
            <button
              type="button"
              className={btnCls()}
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
            >
              复位
            </button>
            {onPrevPage ? (
              <button type="button" className={btnCls()} onClick={onPrevPage}>
                ‹ 上一页
              </button>
            ) : null}
            {onNextPage ? (
              <button type="button" className={btnCls()} onClick={onNextPage}>
                下一页 ›
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
            <span className="text-[#8b949e]">无损导出</span>
            <button type="button" className={btnCls()} onClick={() => exportPNG('white')}>
              白底作品
            </button>
            <button type="button" className={btnCls()} onClick={() => exportPNG('transparent')}>
              透明底作品
            </button>
            <button type="button" className={btnCls()} onClick={() => exportPNG('withRef')}>
              含底图导出
            </button>
          </div>
        </div>
      ) : null}

      <main
        ref={stageRef}
        className="relative flex flex-1 items-center justify-center overflow-hidden p-2"
        style={{ touchAction: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        onWheel={handleWheel}
      >
        {glError ? (
          <div className="p-6 text-sm text-danger">画板不可用（{glError}）</div>
        ) : (
          <div
            className={
              layout === 'split'
                ? `flex items-center justify-center ${stackedSplit ? 'flex-col gap-2.5' : 'flex-row gap-3.5'}`
                : 'relative flex items-center justify-center'
            }
          >
            {layout === 'split' ? (
              <div
                className="relative overflow-hidden rounded-md border border-white/15 bg-black shadow-xl"
                style={{ width: box.w, height: box.h, transform: zoomTransform, transformOrigin: 'center center' }}
              >
                <img
                  ref={imgRef}
                  src={src}
                  alt={`第 ${pageNumber} 页原图`}
                  draggable={false}
                  onLoad={e => setImgSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
                  className="pointer-events-none h-full w-full object-contain"
                  style={{ filter: filterCss, opacity: hideRef ? 0.1 : 1 }}
                />
                {gridOverlay}
              </div>
            ) : null}

            <div
              className="relative overflow-hidden rounded-md border border-white/20 bg-white shadow-2xl"
              style={{ width: box.w, height: box.h, transform: zoomTransform, transformOrigin: 'center center' }}
            >
              {layout === 'overlay' ? (
                <img
                  ref={imgRef}
                  src={src}
                  alt={`第 ${pageNumber} 页底稿`}
                  draggable={false}
                  onLoad={e => setImgSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                  style={{
                    filter: filterCss,
                    opacity: hideRef ? 0 : refOpacity / 100,
                  }}
                />
              ) : null}
              {gridOverlay}
              <canvas
                ref={canvasRef}
                className="absolute inset-0 h-full w-full cursor-crosshair"
                style={{ touchAction: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}
              />
              <canvas
                ref={previewCanvasRef}
                className="pointer-events-none absolute inset-0 h-full w-full"
              />
            </div>
          </div>
        )}

        {zoom > 1.02 ? (
          <button
            type="button"
            className="absolute bottom-3 right-3 rounded-full border border-white/20 bg-black/70 px-2.5 py-1 text-xs text-white backdrop-blur"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
          >
            {Math.round(zoom * 100)}% · 点此复位
          </button>
        ) : null}
      </main>
    </div>
  );
}
