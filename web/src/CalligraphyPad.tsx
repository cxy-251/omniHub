import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BRUSH_PRESETS,
  BrushEngine,
  INK_PRESETS,
  PAPER_PRESETS,
  WebGLCalligraphyRenderer,
  extractPenTilt,
  type BrushId,
  type BrushSample,
  type GuideKind,
  type InkId,
  type PaperId,
  type PaperPreset,
  type RecordedStroke,
} from './brushEngine';
import { notify, store, stored } from './ui';

export type CopyFontId =
  | 'wenkai'
  | 'youran'
  | 'kaiti'
  | 'zhuokai'
  | 'mashanzheng'
  | 'yingbixingshu'
  | 'longcang'
  | 'honglei'
  | 'zhimangxing'
  | 'xingkai';

export type Orientation = 'horizontal' | 'vertical';

export type PadTheme = {
  id: string;
  dark: boolean;
  page: string;
  text: string;
  muted: string;
  border: string;
};

type FontStage = '入门 · 硬笔楷书' | '进阶 · 楷书风骨' | '精通 · 行楷行书';

type CopyFontSpec = {
  id: CopyFontId;
  label: string;
  stage: FontStage;
  family: string;
  loadName: string;
  cssHref?: string;
};

const COPY_FONTS: CopyFontSpec[] = [
  // 入门 · 硬笔楷书
  {
    id: 'wenkai',
    label: '霞鹜文楷',
    stage: '入门 · 硬笔楷书',
    family: "'LXGW WenKai Screen', 'Kaiti SC', 'KaiTi', serif",
    loadName: 'LXGW WenKai Screen',
    cssHref: '/vendor/fonts/lxgw-wenkai-screen/font.css',
  },
  {
    id: 'youran',
    label: '悠然小楷',
    stage: '入门 · 硬笔楷书',
    family: "'slideyouran', 'LXGW WenKai Screen', 'KaiTi', serif",
    loadName: 'slideyouran',
    cssHref: '/vendor/fonts/ysyrxk/font.css',
  },
  {
    id: 'kaiti',
    label: '标准楷体',
    stage: '入门 · 硬笔楷书',
    family: "'Kaiti SC', 'STKaiti', 'KaiTi', 'LXGW WenKai Screen', serif",
    loadName: 'Kaiti SC',
  },
  // 进阶 · 楷书风骨
  {
    id: 'zhuokai',
    label: '江西拙楷',
    stage: '进阶 · 楷书风骨',
    family: "'jiangxizhuokai', 'Ma Shan Zheng', 'KaiTi', serif",
    loadName: 'jiangxizhuokai',
    cssHref: '/vendor/fonts/jxzk/font.css',
  },
  {
    id: 'mashanzheng',
    label: '马善政楷书',
    stage: '进阶 · 楷书风骨',
    family: "'Ma Shan Zheng', 'Kaiti SC', 'KaiTi', serif",
    loadName: 'Ma Shan Zheng',
    cssHref: '/vendor/fonts/ma-shan-zheng/font.css',
  },
  // 精通 · 行楷行书
  {
    id: 'yingbixingshu',
    label: '张清平硬笔行书',
    stage: '精通 · 行楷行书',
    family: "'瑞美加张清平硬笔行书', 'Long Cang', 'Xingkai SC', cursive",
    loadName: '瑞美加张清平硬笔行书',
    cssHref: '/vendor/fonts/rmjzqpybxs/font.css',
  },
  {
    id: 'longcang',
    label: '龙藏行楷',
    stage: '精通 · 行楷行书',
    family: "'Long Cang', 'Xingkai SC', 'Ma Shan Zheng', cursive",
    loadName: 'Long Cang',
    cssHref: '/vendor/fonts/long-cang/font.css',
  },
  {
    id: 'honglei',
    label: '鸿雷行书',
    stage: '精通 · 行楷行书',
    family: "'hongleixingshu', 'Xingkai SC', 'Ma Shan Zheng', cursive",
    loadName: 'hongleixingshu',
    cssHref: '/vendor/fonts/hlxsjt/font.css',
  },
  {
    id: 'zhimangxing',
    label: '志莽行书',
    stage: '精通 · 行楷行书',
    family: "'Zhi Mang Xing', 'hongleixingshu', 'Ma Shan Zheng', cursive",
    loadName: 'Zhi Mang Xing',
    cssHref: '/vendor/fonts/zhi-mang-xing/font.css',
  },
  {
    id: 'xingkai',
    label: '系统行楷',
    stage: '精通 · 行楷行书',
    family: "'Xingkai SC', 'STXingkai', 'Long Cang', cursive",
    loadName: 'Xingkai SC',
  },
];

const FONT_STAGES: FontStage[] = ['入门 · 硬笔楷书', '进阶 · 楷书风骨', '精通 · 行楷行书'];

const PRACTICE_TEMPLATES: { title: string; text: string }[] = [
  { title: '入门·永字八法', text: '永字八法侧勒努趯策掠啄磔天地玄黄宇宙洪荒日月盈昃辰宿列张寒来暑往秋收冬藏' },
  { title: '楷书·千字文', text: '天地玄黄宇宙洪荒日月盈昃辰宿列张寒来暑往秋收冬藏闰余成岁律吕调阳云腾致雨露结为霜金生丽水玉出昆冈剑号巨阙珠称夜光' },
  { title: '行楷·兰亭序', text: '永和九年岁在癸丑暮春之初会于会稽山阴之兰亭修禊事也群贤毕至少长咸集此地有崇山峻岭茂林修竹又有清流激湍映带左右' },
  { title: '行书·岳阳楼记', text: '庆历四年春滕子京谪守巴陵郡越明年政通人和百废具兴乃重修岳阳楼增其旧制刻唐贤今人诗赋于其上属予作文以记之' },
];

const GUIDES: { id: GuideKind; label: string }[] = [
  { id: 'mizige', label: '米字格' },
  { id: 'tianzige', label: '田字格' },
  { id: 'jiugong', label: '九宫格' },
  { id: 'blank', label: '空白' },
];

const COPY_OPACITIES = [
  { value: 0.2, label: '浅' },
  { value: 0.34, label: '中' },
  { value: 0.5, label: '深' },
  { value: 0, label: '藏' },
];

const CELL_SIZES = [
  { value: 64, label: '小格' },
  { value: 88, label: '中格' },
  { value: 112, label: '大格' },
  { value: 140, label: '特大' },
];

const SHEET_GAP = 10;

function ensureFontSheet(href: string) {
  if (!href || !document.head) return;
  if (document.head.querySelector(`link[data-omnihub-font="${href}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.dataset.omnihubFont = href;
  document.head.appendChild(link);
}

function cleanCopyText(raw: string): string {
  return raw
    .replace(/\r/g, '')
    .replace(/[ \t\u3000]+/g, '')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function hexToRgbUnit(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function unitRgbCss(rgb: [number, number, number], alpha = 1): string {
  const r = Math.round(rgb[0] * 255);
  const g = Math.round(rgb[1] * 255);
  const b = Math.round(rgb[2] * 255);
  return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

type SheetGrid = {
  cols: number;
  rowsPerSheet: number;
  gap: number;
  startX: number;
  startY: number;
  sheetW: number;
  sheetH: number;
  perSheet: number;
};

function drawSheetCopybookChars(
  ctx: CanvasRenderingContext2D,
  slice: string[],
  grid: SheetGrid,
  cellSize: number,
  fontSpec: CopyFontSpec,
  orientation: Orientation,
  dark: boolean,
  alpha: number,
) {
  if (alpha <= 0 || slice.length === 0) return;
  const { cols, rowsPerSheet, gap, startX, startY } = grid;
  const fontPx = Math.round(cellSize * 0.72);
  ctx.font = `${fontPx}px ${fontSpec.family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = dark ? `rgba(220, 214, 202, ${alpha})` : `rgba(43, 36, 29, ${alpha})`;
  slice.forEach((ch, idx) => {
    const col = orientation === 'horizontal' ? idx % cols : cols - 1 - Math.floor(idx / rowsPerSheet);
    const row = orientation === 'horizontal' ? Math.floor(idx / cols) : idx % rowsPerSheet;
    const cx = startX + col * (cellSize + gap) + cellSize / 2;
    const cy = startY + row * (cellSize + gap) + cellSize / 2 + fontPx * 0.04;
    ctx.fillText(ch, cx, cy);
  });
}

function drawStaticSheetBackdrop(
  canvas: HTMLCanvasElement,
  scale: number,
  grid: SheetGrid,
  cellSize: number,
  guide: GuideKind,
  paper: PaperPreset,
  theme: PadTheme,
  slice: string[],
  fontSpec: CopyFontSpec,
  orientation: Orientation,
  copyOpacity: number,
) {
  const wPx = Math.max(1, Math.round(grid.sheetW * scale));
  const hPx = Math.max(1, Math.round(grid.sheetH * scale));
  if (canvas.width !== wPx || canvas.height !== hPx) {
    canvas.width = wPx;
    canvas.height = hPx;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  const bgRgb = theme.dark
    ? paper.darkTint
    : paper.id === 'banshu'
      ? hexToRgbUnit(theme.page) ?? paper.tint
      : paper.tint;
  ctx.fillStyle = unitRgbCss(bgRgb);
  ctx.fillRect(0, 0, grid.sheetW, grid.sheetH);

  // Subtle paper tooth specks matching WebGL bake
  ctx.fillStyle = theme.dark ? 'rgba(255,255,255,0.015)' : 'rgba(90,65,30,0.018)';
  for (let y = 0; y < grid.sheetH; y += 7) {
    for (let x = y % 14 === 0 ? 0 : 4; x < grid.sheetW; x += 13) {
      if ((x * 13 + y * 7) % 17 === 0) ctx.fillRect(x, y, 2, 1);
    }
  }

  if (guide !== 'blank') {
    const guideRgb = theme.dark ? paper.darkGuideColor : paper.guideColor;
    const alpha = theme.dark ? 0.2 : 0.26;
    ctx.strokeStyle = unitRgbCss(guideRgb, alpha);
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    for (let r = 0; r < grid.rowsPerSheet; r++) {
      for (let c = 0; c < grid.cols; c++) {
        const x = grid.startX + c * (cellSize + grid.gap);
        const y = grid.startY + r * (cellSize + grid.gap);
        ctx.strokeRect(x + 0.5, y + 0.5, cellSize - 1, cellSize - 1);
      }
    }
    ctx.strokeStyle = unitRgbCss(guideRgb, alpha * 0.68);
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    for (let r = 0; r < grid.rowsPerSheet; r++) {
      for (let c = 0; c < grid.cols; c++) {
        const x = grid.startX + c * (cellSize + grid.gap);
        const y = grid.startY + r * (cellSize + grid.gap);
        if (guide === 'tianzige' || guide === 'mizige') {
          ctx.moveTo(x + cellSize / 2, y);
          ctx.lineTo(x + cellSize / 2, y + cellSize);
          ctx.moveTo(x, y + cellSize / 2);
          ctx.lineTo(x + cellSize, y + cellSize / 2);
        }
        if (guide === 'mizige') {
          ctx.moveTo(x, y);
          ctx.lineTo(x + cellSize, y + cellSize);
          ctx.moveTo(x + cellSize, y);
          ctx.lineTo(x, y + cellSize);
        }
        if (guide === 'jiugong') {
          for (const f of [1 / 3, 2 / 3]) {
            ctx.moveTo(x + cellSize * f, y);
            ctx.lineTo(x + cellSize * f, y + cellSize);
            ctx.moveTo(x, y + cellSize * f);
            ctx.lineTo(x + cellSize, y + cellSize * f);
          }
        }
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawSheetCopybookChars(ctx, slice, grid, cellSize, fontSpec, orientation, theme.dark, copyOpacity);
}

export default function CalligraphyPad({
  copyText,
  theme,
  onEditText,
}: {
  copyText: string;
  theme: PadTheme;
  onEditText?: (next: string) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const scrollInnerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const copyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const backdropRefs = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const snapshotRefs = useRef<Map<number, HTMLCanvasElement>>(new Map());

  const [size, setSize] = useState({ w: 0, h: 0 });
  const [glError, setGlError] = useState('');
  const [brushId, setBrushId] = useState<BrushId>(() => stored<BrushId>('omnihub.callig.brush', 'zhongkai'));
  const [inkId, setInkId] = useState<InkId>(() => stored<InkId>('omnihub.callig.ink', 'black'));
  const [paperId, setPaperId] = useState<PaperId>(() => stored<PaperId>('omnihub.callig.paper', 'banshu'));
  const [dipMode, setDipMode] = useState(() => stored('omnihub.callig.dip', false));
  const [orientation, setOrientation] = useState<Orientation>(() => stored<Orientation>('omnihub.callig.dir', 'horizontal'));
  const [guide, setGuide] = useState<GuideKind>(() => stored<GuideKind>('omnihub.callig.guide', 'mizige'));
  const [copyFont, setCopyFont] = useState<CopyFontId>(() => {
    const saved = stored<string>('omnihub.callig.copyFont', 'mashanzheng');
    return COPY_FONTS.some(f => f.id === saved) ? (saved as CopyFontId) : 'mashanzheng';
  });
  const [copyOpacity, setCopyOpacity] = useState(() => stored('omnihub.callig.copyOpacity', 0.24));
  const [cellSize, setCellSize] = useState(() => stored('omnihub.callig.cellSize', 88));
  const [penOnly, setPenOnly] = useState(() => stored('omnihub.callig.penOnly', false));
  const [inkLoad, setInkLoad] = useState(1);
  const [activeSheet, setActiveSheet] = useState(0);
  const [visibleSheet, setVisibleSheet] = useState(0);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [replaying, setReplaying] = useState(false);
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const [fontTick, setFontTick] = useState(0);

  useEffect(() => store('omnihub.callig.brush', brushId), [brushId]);
  useEffect(() => store('omnihub.callig.ink', inkId), [inkId]);
  useEffect(() => store('omnihub.callig.paper', paperId), [paperId]);
  useEffect(() => store('omnihub.callig.dip', dipMode), [dipMode]);
  useEffect(() => store('omnihub.callig.dir', orientation), [orientation]);
  useEffect(() => store('omnihub.callig.guide', guide), [guide]);
  useEffect(() => store('omnihub.callig.copyFont', copyFont), [copyFont]);
  useEffect(() => store('omnihub.callig.copyOpacity', copyOpacity), [copyOpacity]);
  useEffect(() => store('omnihub.callig.cellSize', cellSize), [cellSize]);
  useEffect(() => store('omnihub.callig.penOnly', penOnly), [penOnly]);

  const rendererRef = useRef<WebGLCalligraphyRenderer | null>(null);
  const engineRef = useRef(new BrushEngine());
  const strokesBySheetRef = useRef<Map<number, RecordedStroke[]>>(new Map());
  const redoBySheetRef = useRef<Map<number, RecordedStroke[]>>(new Map());
  const savedInkDataRef = useRef<Map<number, ImageData>>(new Map());
  const activeSheetRef = useRef(0);
  const activePointerRef = useRef<number | null>(null);
  const activeSamplesRef = useRef<BrushSample[]>([]);
  const activeMetaRef = useRef<{
    brushId: BrushId;
    widthScale: number;
    inkId: InkId;
    paperId: PaperId;
    dipMode: boolean;
    startInk: number;
    seed: number;
  } | null>(null);

  const rafRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number>(0);
  const lastEventTimeMsRef = useRef<number>(0);
  const lastInkSyncMsRef = useRef<number>(0);
  const simScaleRef = useRef<number>(1);
  const innerRectRef = useRef<DOMRect | null>(null);
  const penOnlyRef = useRef(penOnly);
  penOnlyRef.current = penOnly;

  const replayStateRef = useRef<{
    active: boolean;
    strokes: RecordedStroke[];
    si: number;
    pi: number;
    engine: BrushEngine;
  } | null>(null);

  const chars = useMemo(() => [...cleanCopyText(copyText).replace(/\n/g, '')], [copyText]);

  const grid: SheetGrid = useMemo(() => {
    const sheetW = Math.max(120, size.w);
    const padX = sheetW < 520 ? 12 : 20;
    const padY = 14;
    const availW = Math.max(80, sheetW - padX * 2);
    const availH = Math.max(80, size.h - padY * 2);
    const gap = Math.max(4, Math.round(cellSize * 0.08));
    const cols = Math.max(1, Math.floor((availW + gap) / (cellSize + gap)));
    const rowsPerSheet = Math.max(3, Math.floor((availH + gap) / (cellSize + gap)));
    const totalW = cols * cellSize + (cols - 1) * gap;
    const totalGridH = rowsPerSheet * cellSize + (rowsPerSheet - 1) * gap;
    const sheetH = Math.max(size.h, padY * 2 + totalGridH);
    const startX = Math.round((sheetW - totalW) / 2);
    const startY = Math.round((sheetH - totalGridH) / 2);
    return { cols, rowsPerSheet, gap, startX, startY, sheetW, sheetH, perSheet: cols * rowsPerSheet };
  }, [size, cellSize]);

  const totalSheets = Math.max(1, Math.ceil(chars.length / Math.max(1, grid.perSheet)));
  const sheetPitch = grid.sheetH + SHEET_GAP;
  const totalScrollH = totalSheets * grid.sheetH + Math.max(0, totalSheets - 1) * SHEET_GAP;

  const currentPaper = useMemo(() => PAPER_PRESETS.find(p => p.id === paperId) ?? PAPER_PRESETS[0], [paperId]);
  const currentBrush = useMemo(() => BRUSH_PRESETS.find(b => b.id === brushId) ?? BRUSH_PRESETS[1], [brushId]);
  const currentInk = useMemo(() => INK_PRESETS.find(i => i.id === inkId) ?? INK_PRESETS[0], [inkId]);
  const currentFont = useMemo(() => COPY_FONTS.find(f => f.id === copyFont) ?? COPY_FONTS[0], [copyFont]);

  const syncCounts = useCallback((idx = activeSheetRef.current) => {
    setUndoCount(strokesBySheetRef.current.get(idx)?.length ?? 0);
    setRedoCount(redoBySheetRef.current.get(idx)?.length ?? 0);
  }, []);

  // Load selected font CSS immediately, and load all drawer font CSS when tools drawer opens
  useEffect(() => {
    if (currentFont.cssHref) ensureFontSheet(currentFont.cssHref);
  }, [currentFont]);

  useEffect(() => {
    if (!toolsOpen) return;
    for (const f of COPY_FONTS) {
      if (f.cssHref) ensureFontSheet(f.cssHref);
    }
  }, [toolsOpen]);

  const scheduleFrame = useCallback(() => {
    if (rafRef.current) return;
    const loop = (ts: number) => {
      rafRef.current = 0;
      const r = rendererRef.current;
      if (!r || !r.width || !r.height) return;

      const nowSec = ts / 1000;
      const dt = lastFrameTimeRef.current > 0 ? Math.min(0.08, nowSec - lastFrameTimeRef.current) : 1 / 60;
      lastFrameTimeRef.current = nowSec;

      const rep = replayStateRef.current;
      if (rep && rep.active) {
        const perFrame = 3;
        for (let k = 0; k < perFrame; k++) {
          if (rep.si >= rep.strokes.length) {
            rep.active = false;
            replayStateRef.current = null;
            r.endStroke();
            setReplaying(false);
            break;
          }
          const st = rep.strokes[rep.si];
          if (rep.pi === 0) {
            const preset = BRUSH_PRESETS.find(p => p.id === st.brushId) ?? BRUSH_PRESETS[1];
            const ink = INK_PRESETS.find(i => i.id === st.inkId) ?? INK_PRESETS[0];
            const paper = PAPER_PRESETS.find(p => p.id === st.paperId) ?? PAPER_PRESETS[0];
            rep.engine.configure({
              preset,
              ink,
              paper,
              widthScale: st.widthScale,
              dipMode: st.dipMode,
              inkLoad: st.startInk,
              pxScale: simScaleRef.current,
            });
            r.beginStroke();
            rep.engine.begin(st.samples[0], st.seed);
            rep.pi = 1;
          } else if (rep.pi < st.samples.length) {
            rep.engine.move(st.samples[rep.pi]);
            rep.pi++;
          } else {
            rep.engine.end();
            r.endStroke();
            rep.si++;
            rep.pi = 0;
          }
        }
        const batch = rep.engine.takeStamps();
        if (batch.contact.count > 0 || batch.seep.count > 0) r.applyStamps(batch);
      } else {
        const eng = engineRef.current;
        if (eng.isActive) {
          eng.tick(dt, performance.now() / 1000);
          if (dipMode && ts - lastInkSyncMsRef.current > 120) {
            lastInkSyncMsRef.current = ts;
            setInkLoad(eng.currentInkLoad);
          }
        }
        const batch = eng.takeStamps();
        if (batch.contact.count > 0 || batch.seep.count > 0) r.applyStamps(batch);
      }

      if (r.isWet) r.simulate(dt);
      r.render(false);

      const keepAlive =
        engineRef.current.isActive ||
        r.isWet ||
        Boolean(replayStateRef.current?.active);
      if (keepAlive) {
        rafRef.current = window.requestAnimationFrame(loop);
      } else {
        lastFrameTimeRef.current = 0;
      }
    };
    rafRef.current = window.requestAnimationFrame(loop);
  }, [dipMode]);

  // Upload copybook texture for a specific sheet onto WebGL
  const uploadSheetCopybook = useCallback(
    (sheetIdx: number) => {
      const r = rendererRef.current;
      if (!r || !grid.sheetW || !grid.sheetH || !r.width || !r.height) return;
      if (copyOpacity <= 0 || chars.length === 0) {
        r.setCopybookCanvas(null);
        scheduleFrame();
        return;
      }
      let c = copyCanvasRef.current;
      if (!c) {
        c = document.createElement('canvas');
        copyCanvasRef.current = c;
      }
      if (c.width !== r.width || c.height !== r.height) {
        c.width = r.width;
        c.height = r.height;
      }
      const ctx = c.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(simScaleRef.current, 0, 0, simScaleRef.current, 0, 0);
      ctx.clearRect(0, 0, grid.sheetW, grid.sheetH);
      const slice = chars.slice(sheetIdx * grid.perSheet, (sheetIdx + 1) * grid.perSheet);
      drawSheetCopybookChars(ctx, slice, grid, cellSize, currentFont, orientation, theme.dark, 1.0);
      r.setCopybookCanvas(c);
      scheduleFrame();
    },
    [grid, chars, cellSize, currentFont, orientation, copyOpacity, theme.dark, scheduleFrame],
  );

  // Initialize WebGL2 renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const r = new WebGLCalligraphyRenderer(canvas);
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

  // Attach native iPadOS Safari gesture/callout blockers on the scroll writing surface
  useEffect(() => {
    const inner = scrollInnerRef.current;
    if (!inner) return;
    const onTouch = (ev: TouchEvent) => {
      // When 仅笔写 is active, allow finger touches to scroll vertically while blocking stylus/callout gestures.
      const touch = ev.touches[0] ?? ev.changedTouches[0];
      const isStylus = (touch as (Touch & { touchType?: string }) | undefined)?.touchType === 'stylus';
      if (isStylus || !penOnlyRef.current) {
        if (ev.cancelable) ev.preventDefault();
      }
    };
    const block = (ev: Event) => {
      if (ev.cancelable) ev.preventDefault();
    };
    inner.addEventListener('touchstart', onTouch, { passive: false });
    inner.addEventListener('touchmove', onTouch, { passive: false });
    inner.addEventListener('gesturestart', block, { passive: false });
    inner.addEventListener('selectstart', block);
    inner.addEventListener('contextmenu', block);
    return () => {
      inner.removeEventListener('touchstart', onTouch);
      inner.removeEventListener('touchmove', onTouch);
      inner.removeEventListener('gesturestart', block);
      inner.removeEventListener('selectstart', block);
      inner.removeEventListener('contextmenu', block);
    };
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.max(1, Math.floor(r.width)), h: Math.max(1, Math.floor(r.height)) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Resize WebGL backing store to one sheet's dimensions
  useEffect(() => {
    const canvas = canvasRef.current;
    const r = rendererRef.current;
    if (!canvas || !r || !grid.sheetW || !grid.sheetH) return;
    const rawDpr = Math.min(2, window.devicePixelRatio || 1);
    const capScale = Math.sqrt(1_200_000 / Math.max(1, grid.sheetW * grid.sheetH));
    const scale = Math.max(0.75, Math.min(rawDpr, capScale));
    simScaleRef.current = scale;
    const simW = Math.max(1, Math.round(grid.sheetW * scale));
    const simH = Math.max(1, Math.round(grid.sheetH * scale));
    if (canvas.width !== simW || canvas.height !== simH) {
      canvas.width = simW;
      canvas.height = simH;
    }
    r.resize(simW, simH);
    scheduleFrame();
  }, [grid.sheetW, grid.sheetH, scheduleFrame]);

  // Sync WebGL paper, theme, and grid layout
  useEffect(() => {
    const r = rendererRef.current;
    if (!r || !grid.sheetW || !grid.sheetH) return;
    const paperChanged = r.paper.id !== currentPaper.id;
    r.paper = currentPaper;
    r.darkMode = theme.dark;
    r.paperTintOverride = !theme.dark && currentPaper.id === 'banshu' ? hexToRgbUnit(theme.page) : null;
    r.copyOpacity = copyOpacity;
    r.guide = {
      style: guide,
      x: grid.startX / grid.sheetW,
      y: grid.startY / grid.sheetH,
      cellW: cellSize / grid.sheetW,
      cellH: cellSize / grid.sheetH,
      gapW: grid.gap / grid.sheetW,
      gapH: grid.gap / grid.sheetH,
      cols: grid.cols,
      rows: grid.rowsPerSheet,
    };
    if (paperChanged) r.regeneratePaper();
    else r.invalidateBackground();
    scheduleFrame();
  }, [currentPaper, theme.dark, theme.page, guide, grid, cellSize, copyOpacity, scheduleFrame]);

  // Reset scroll to top when excerpt changes
  useEffect(() => {
    activeSheetRef.current = 0;
    setActiveSheet(0);
    setVisibleSheet(0);
    stageRef.current?.scrollTo(0, 0);
    syncCounts(0);
  }, [copyText, syncCounts]);

  // Re-upload active sheet copybook & redraw static backdrops when font/grid/text/theme changes
  useEffect(() => {
    uploadSheetCopybook(activeSheet);
    for (let i = 0; i < totalSheets; i++) {
      const bg = backdropRefs.current.get(i);
      if (!bg) continue;
      const slice = chars.slice(i * grid.perSheet, (i + 1) * grid.perSheet);
      drawStaticSheetBackdrop(
        bg,
        simScaleRef.current,
        grid,
        cellSize,
        guide,
        currentPaper,
        theme,
        slice,
        currentFont,
        orientation,
        copyOpacity,
      );
    }
  }, [
    activeSheet,
    totalSheets,
    chars,
    grid,
    cellSize,
    guide,
    currentPaper,
    theme,
    currentFont,
    orientation,
    copyOpacity,
    fontTick,
    uploadSheetCopybook,
  ]);

  // Re-paint static ink snapshots when sheets render
  useEffect(() => {
    for (let i = 0; i < totalSheets; i++) {
      if (i === activeSheet) continue;
      const snapCanvas = snapshotRefs.current.get(i);
      const img = savedInkDataRef.current.get(i);
      if (!snapCanvas) continue;
      if (!img) {
        const ctx = snapCanvas.getContext('2d');
        ctx?.clearRect(0, 0, snapCanvas.width, snapCanvas.height);
        continue;
      }
      if (snapCanvas.width !== img.width || snapCanvas.height !== img.height) {
        snapCanvas.width = img.width;
        snapCanvas.height = img.height;
      }
      snapCanvas.getContext('2d')?.putImageData(img, 0, 0);
    }
  }, [activeSheet, totalSheets, fontTick]);

  // Load current font subset characters and trigger redraw once ready
  useEffect(() => {
    const sample = chars.slice(0, grid.perSheet * 2).join('') || '永字八法';
    void document.fonts
      .load(`${Math.round(cellSize * 0.72)}px "${currentFont.loadName}"`, sample)
      .then(() => setFontTick(t => t + 1))
      .catch(() => undefined);
  }, [currentFont, cellSize, chars, grid.perSheet]);

  const restoreSheetToWebGL = useCallback(
    (sheetIdx: number) => {
      const r = rendererRef.current;
      if (!r) return;
      r.clearInk();
      const list = strokesBySheetRef.current.get(sheetIdx) ?? [];
      if (list.length > 0) {
        const eng = new BrushEngine();
        for (const st of list) {
          if (!st.samples.length) continue;
          const preset = BRUSH_PRESETS.find(p => p.id === st.brushId) ?? BRUSH_PRESETS[1];
          const ink = INK_PRESETS.find(i => i.id === st.inkId) ?? INK_PRESETS[0];
          const paper = PAPER_PRESETS.find(p => p.id === st.paperId) ?? PAPER_PRESETS[0];
          eng.configure({
            preset,
            ink,
            paper,
            widthScale: st.widthScale,
            dipMode: st.dipMode,
            inkLoad: st.startInk,
            pxScale: simScaleRef.current,
          });
          r.beginStroke();
          eng.begin(st.samples[0], st.seed);
          for (let i = 1; i < st.samples.length; i++) eng.move(st.samples[i]);
          eng.end();
          const batch = eng.takeStamps();
          if (batch.contact.count > 0 || batch.seep.count > 0) r.applyStamps(batch);
          r.endStroke();
        }
        r.settleAll();
      }
      r.render(false);
    },
    [],
  );

  const switchActiveSheet = useCallback(
    (nextIdx: number) => {
      const oldIdx = activeSheetRef.current;
      if (nextIdx === oldIdx) return;
      const r = rendererRef.current;
      if (r) {
        const oldStrokes = strokesBySheetRef.current.get(oldIdx) ?? [];
        if (oldStrokes.length > 0) {
          r.settleAll();
          const img = r.exportImageData(false);
          if (img) savedInkDataRef.current.set(oldIdx, img);
        } else {
          savedInkDataRef.current.delete(oldIdx);
        }
      }
      activeSheetRef.current = nextIdx;
      setActiveSheet(nextIdx);
      syncCounts(nextIdx);
      if (canvasRef.current) {
        canvasRef.current.style.transform = `translate3d(0, ${nextIdx * sheetPitch}px, 0)`;
      }
      uploadSheetCopybook(nextIdx);
      restoreSheetToWebGL(nextIdx);
      scheduleFrame();
    },
    [sheetPitch, syncCounts, uploadSheetCopybook, restoreSheetToWebGL, scheduleFrame],
  );

  const toSample = (
    e: PointerEvent | React.PointerEvent<HTMLDivElement>,
    rect: DOMRect,
    sheetIdx: number,
    timeMsOverride?: number,
    allowZero = false,
  ): BrushSample => {
    const isPencil = e.pointerType === 'pen';
    const tilt = isPencil ? extractPenTilt(e) : { altitude: Math.PI / 2, azimuthX: 0, azimuthY: 0 };
    const pressure = isPencil
      ? allowZero
        ? e.pressure
        : e.pressure > 0
          ? e.pressure
          : 0.22
      : 0.5;
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top - sheetIdx * sheetPitch,
      pressure,
      altitude: tilt.altitude,
      azimuthX: tilt.azimuthX,
      azimuthY: tilt.azimuthY,
      time: (timeMsOverride ?? e.timeStamp) / 1000,
      isPencil,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (replaying || glError) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.pointerType === 'pen' && !penOnly) {
      window.setTimeout(() => {
        setPenOnly(true);
        notify('检测到手写笔，已开启防误触（笔写、单指上下滑卷）');
      }, 0);
    }
    if (penOnly && e.pointerType === 'touch') return;
    if (activePointerRef.current !== null) return;

    if (dipMode && inkLoad <= 0.02) {
      notify('笔上墨已用尽，请点工具栏「蘸墨」');
      return;
    }

    const inner = scrollInnerRef.current;
    const r = rendererRef.current;
    if (!inner || !r) return;

    e.preventDefault();
    try {
      if (window.getSelection()?.rangeCount) window.getSelection()?.removeAllRanges();
      inner.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }

    const rect = inner.getBoundingClientRect();
    innerRectRef.current = rect;
    const yInInner = e.clientY - rect.top;
    const hitSheet = Math.max(0, Math.min(totalSheets - 1, Math.floor(yInInner / Math.max(1, sheetPitch))));
    if (hitSheet !== activeSheetRef.current) {
      switchActiveSheet(hitSheet);
    }

    activePointerRef.current = e.pointerId;
    redoBySheetRef.current.set(hitSheet, []);
    lastEventTimeMsRef.current = e.timeStamp;

    const widthScale = 0.4 + 0.6 * (cellSize / 88);
    const seed = Math.random();
    const startInk = dipMode ? inkLoad : 1;

    engineRef.current.configure({
      preset: currentBrush,
      ink: currentInk,
      paper: currentPaper,
      widthScale,
      dipMode,
      inkLoad: startInk,
      pxScale: simScaleRef.current,
    });

    const first = toSample(e, rect, hitSheet);
    activeSamplesRef.current = [first];
    activeMetaRef.current = {
      brushId,
      widthScale,
      inkId,
      paperId,
      dipMode,
      startInk,
      seed,
    };

    r.beginStroke();
    engineRef.current.begin(first, seed);
    scheduleFrame();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    e.preventDefault();
    const rect = innerRectRef.current ?? scrollInnerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const sheetIdx = activeSheetRef.current;
    const native = e.nativeEvent as PointerEvent;
    const coalesced = native.getCoalescedEvents ? native.getCoalescedEvents() : [];
    const list = coalesced.length ? coalesced : [native];
    const prevT = lastEventTimeMsRef.current;
    const endT = Math.max(prevT + 0.5, e.timeStamp);
    const n = list.length;

    for (let i = 0; i < n; i++) {
      const ev = list[i];
      const interpT = n > 1 && ev.timeStamp <= prevT ? prevT + ((endT - prevT) * (i + 1)) / n : ev.timeStamp;
      const sample = toSample(ev, rect, sheetIdx, interpT, true);
      activeSamplesRef.current.push(sample);
      engineRef.current.move(sample);
    }
    lastEventTimeMsRef.current = endT;
    scheduleFrame();
  };

  const finishStroke = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    activePointerRef.current = null;

    const sheetIdx = activeSheetRef.current;
    const rect = innerRectRef.current ?? scrollInnerRef.current?.getBoundingClientRect();
    const prev = activeSamplesRef.current.at(-1);
    if (rect && e.type === 'pointerup' && prev) {
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top - sheetIdx * sheetPitch;
      if (Math.hypot(lx - prev.x, ly - prev.y) > 1.5) {
        const endSample = toSample(e, rect, sheetIdx, e.timeStamp, true);
        endSample.pressure = prev.pressure * 0.45;
        activeSamplesRef.current.push(endSample);
        engineRef.current.move(endSample);
      }
    }
    engineRef.current.end();
    const r = rendererRef.current;
    if (r) {
      const batch = engineRef.current.takeStamps();
      if (batch.contact.count > 0 || batch.seep.count > 0) r.applyStamps(batch);
      r.endStroke();
    }
    if (dipMode) setInkLoad(engineRef.current.currentInkLoad);

    const meta = activeMetaRef.current;
    if (meta && activeSamplesRef.current.length > 0) {
      const arr = strokesBySheetRef.current.get(sheetIdx) ?? [];
      arr.push({ ...meta, samples: activeSamplesRef.current });
      if (arr.length > 80) arr.shift();
      strokesBySheetRef.current.set(sheetIdx, arr);
      syncCounts(sheetIdx);
    }
    activeSamplesRef.current = [];
    activeMetaRef.current = null;
    scheduleFrame();
  };

  const undo = () => {
    const sheetIdx = activeSheetRef.current;
    const arr = strokesBySheetRef.current.get(sheetIdx);
    if (replaying || !arr?.length) return;
    const r = rendererRef.current;
    if (!r || !r.undo()) return;
    const popped = arr.pop()!;
    const redoArr = redoBySheetRef.current.get(sheetIdx) ?? [];
    redoArr.push(popped);
    redoBySheetRef.current.set(sheetIdx, redoArr);
    syncCounts(sheetIdx);
    scheduleFrame();
  };

  const redo = () => {
    const sheetIdx = activeSheetRef.current;
    const redoArr = redoBySheetRef.current.get(sheetIdx);
    if (replaying || !redoArr?.length) return;
    const r = rendererRef.current;
    if (!r || !r.redo()) return;
    const popped = redoArr.pop()!;
    const arr = strokesBySheetRef.current.get(sheetIdx) ?? [];
    arr.push(popped);
    strokesBySheetRef.current.set(sheetIdx, arr);
    syncCounts(sheetIdx);
    scheduleFrame();
  };

  const clearInk = () => {
    if (replaying) return;
    rendererRef.current?.clearInk();
    strokesBySheetRef.current.clear();
    redoBySheetRef.current.clear();
    savedInkDataRef.current.clear();
    if (dipMode) setInkLoad(1);
    syncCounts(activeSheetRef.current);
    setFontTick(t => t + 1);
    scheduleFrame();
  };

  const dipInk = () => {
    engineRef.current.dipInk();
    setInkLoad(1);
  };

  const replay = () => {
    const sheetIdx = activeSheetRef.current;
    const list = strokesBySheetRef.current.get(sheetIdx) ?? [];
    if (replaying || !list.length) return;
    const r = rendererRef.current;
    if (!r) return;
    r.clearInk();
    setReplaying(true);
    replayStateRef.current = {
      active: true,
      strokes: list.slice(),
      si: 0,
      pi: 0,
      engine: new BrushEngine(),
    };
    scheduleFrame();
  };

  const exportPNG = (withPaper: boolean) => {
    const r = rendererRef.current;
    if (!r) return;
    const img = r.exportImageData(withPaper);
    if (!img) return;
    const out = document.createElement('canvas');
    out.width = img.width;
    out.height = img.height;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.putImageData(img, 0, 0);
    out.toBlob(blob => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `omnihub-calligraphy-${Date.now()}.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    }, 'image/png');
  };

  const scrollToSheet = (idx: number) => {
    const target = Math.max(0, Math.min(totalSheets - 1, idx));
    stageRef.current?.scrollTo({ top: target * sheetPitch, behavior: 'smooth' });
  };

  const handleStageScroll = () => {
    const el = stageRef.current;
    if (!el) return;
    const idx = Math.max(0, Math.min(totalSheets - 1, Math.round(el.scrollTop / Math.max(1, sheetPitch))));
    if (idx !== visibleSheet) setVisibleSheet(idx);
  };

  return (
    <div
      className="callig-root"
      style={{ background: theme.page, color: theme.text }}
      onContextMenu={e => {
        if ((e.target as HTMLElement | null)?.tagName !== 'TEXTAREA') e.preventDefault();
      }}
    >
      <div className="callig-toolbar" style={{ borderColor: theme.border }}>
        <div className="callig-toolbar-group">
          {BRUSH_PRESETS.map(b => (
            <button
              key={b.id}
              type="button"
              className={`callig-pill${brushId === b.id ? ' is-active' : ''}`}
              title={b.detail}
              onClick={() => setBrushId(b.id)}
            >
              {b.label}
            </button>
          ))}
        </div>

        {dipMode ? (
          <button
            type="button"
            className={`callig-pill${inkLoad <= 0.15 ? ' is-warn' : ''}`}
            onClick={dipInk}
            title="点击砚台蘸满墨"
          >
            蘸墨 {Math.round(inkLoad * 100)}%
          </button>
        ) : null}

        <div className="callig-toolbar-group ml-auto">
          <button type="button" className="callig-pill" disabled={!undoCount || replaying} onClick={undo}>
            撤销
          </button>
          <button type="button" className="callig-pill" disabled={replaying} onClick={clearInk}>
            清纸
          </button>
          <button
            type="button"
            className={`callig-pill${toolsOpen ? ' is-active' : ''}`}
            onClick={() => setToolsOpen(v => !v)}
          >
            ⚙ 字帖与纸墨
          </button>
        </div>
      </div>

      {toolsOpen ? (
        <div
          className="callig-drawer"
          style={{ borderColor: theme.border, background: theme.dark ? '#1b2028' : '#f3ead8' }}
        >
          <div className="callig-drawer-row">
            <span className="callig-drawer-label">供墨</span>
            <button
              type="button"
              className={`callig-pill${dipMode ? ' is-active' : ''}`}
              onClick={() => {
                setDipMode(v => !v);
                setInkLoad(1);
              }}
            >
              {dipMode ? '拟真蘸墨(出飞白)' : '连续供墨'}
            </button>
            <button
              type="button"
              className={`callig-pill${penOnly ? ' is-active' : ''}`}
              onClick={() => setPenOnly(v => !v)}
            >
              {penOnly ? '仅笔写(单指滑卷)' : '笔/手/鼠通用'}
            </button>
          </div>
          <div className="callig-drawer-row">
            <span className="callig-drawer-label">纸性</span>
            {PAPER_PRESETS.map(p => (
              <button
                key={p.id}
                type="button"
                className={`callig-pill${paperId === p.id ? ' is-active' : ''}`}
                onClick={() => setPaperId(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="callig-drawer-row">
            <span className="callig-drawer-label">墨色</span>
            {INK_PRESETS.map(i => (
              <button
                key={i.id}
                type="button"
                className={`callig-pill${inkId === i.id ? ' is-active' : ''}`}
                onClick={() => setInkId(i.id)}
              >
                {i.label}
              </button>
            ))}
          </div>
          <div className="callig-drawer-row">
            <span className="callig-drawer-label">纸格</span>
            {GUIDES.map(g => (
              <button
                key={g.id}
                type="button"
                className={`callig-pill${guide === g.id ? ' is-active' : ''}`}
                onClick={() => setGuide(g.id)}
              >
                {g.label}
              </button>
            ))}
            {CELL_SIZES.map(cs => (
              <button
                key={cs.value}
                type="button"
                className={`callig-pill${cellSize === cs.value ? ' is-active' : ''}`}
                onClick={() => setCellSize(cs.value)}
              >
                {cs.label}
              </button>
            ))}
          </div>
          <div className="callig-drawer-row">
            <span className="callig-drawer-label">排式</span>
            <button
              type="button"
              className={`callig-pill${orientation === 'horizontal' ? ' is-active' : ''}`}
              onClick={() => setOrientation('horizontal')}
            >
              横排
            </button>
            <button
              type="button"
              className={`callig-pill${orientation === 'vertical' ? ' is-active' : ''}`}
              onClick={() => setOrientation('vertical')}
            >
              竖排
            </button>
            {COPY_OPACITIES.map(op => (
              <button
                key={op.value}
                type="button"
                className={`callig-pill${copyOpacity === op.value ? ' is-active' : ''}`}
                onClick={() => setCopyOpacity(op.value)}
              >
                {op.label}
              </button>
            ))}
            {onEditText ? (
              <button
                type="button"
                className="callig-pill"
                onClick={() => {
                  setDraftText(copyText);
                  setEditOpen(v => !v);
                }}
              >
                改字帖
              </button>
            ) : null}
          </div>

          {FONT_STAGES.map(stage => (
            <div key={stage} className="callig-drawer-row">
              <span className="callig-drawer-label">{stage}</span>
              {COPY_FONTS.filter(f => f.stage === stage).map(cf => (
                <button
                  key={cf.id}
                  type="button"
                  className={`callig-pill${copyFont === cf.id ? ' is-active' : ''}`}
                  style={{ fontFamily: cf.family }}
                  onClick={() => setCopyFont(cf.id)}
                >
                  {cf.label}
                </button>
              ))}
            </div>
          ))}

          {onEditText ? (
            <div className="callig-drawer-row">
              <span className="callig-drawer-label">经典范本</span>
              {PRACTICE_TEMPLATES.map(tpl => (
                <button
                  key={tpl.title}
                  type="button"
                  className={`callig-pill${copyText === tpl.text ? ' is-active' : ''}`}
                  onClick={() => onEditText(tpl.text)}
                >
                  {tpl.title}
                </button>
              ))}
            </div>
          ) : null}

          {editOpen && onEditText ? (
            <div className="callig-drawer-row">
              <textarea
                className="min-h-16 w-full rounded border border-current/20 bg-transparent p-2 text-sm"
                value={draftText}
                onChange={e => setDraftText(e.target.value)}
                placeholder="输入或粘贴要练的字句"
              />
              <button
                type="button"
                className="callig-pill is-active"
                onClick={() => {
                  onEditText(draftText);
                  setEditOpen(false);
                }}
              >
                应用
              </button>
            </div>
          ) : null}
          <div className="callig-drawer-row">
            <span className="callig-drawer-label">回放与导出</span>
            <button type="button" className="callig-pill" disabled={!redoCount || replaying} onClick={redo}>
              重做
            </button>
            <button
              type="button"
              className="callig-pill"
              disabled={!undoCount || replaying}
              onClick={() => {
                setToolsOpen(false);
                replay();
              }}
            >
              {replaying ? '回放中…' : '回放本页'}
            </button>
            <button type="button" className="callig-pill" onClick={() => exportPNG(true)}>
              存宣纸图
            </button>
            <button type="button" className="callig-pill" onClick={() => exportPNG(false)}>
              存透明墨迹
            </button>
          </div>
          <div className="text-xs opacity-65">
            当前：{currentBrush.label} · {currentFont.label} · {currentPaper.label} · {currentInk.label}
          </div>
        </div>
      ) : null}

      <div className="callig-stage-wrap">
        <div
          ref={stageRef}
          className="callig-stage"
          style={{ touchAction: penOnly ? 'pan-y' : 'none' }}
          onScroll={handleStageScroll}
          onPointerDown={() => {
            if (toolsOpen) setToolsOpen(false);
          }}
        >
          {glError ? (
            <div className="flex h-full items-center justify-center p-4 text-sm text-danger">
              练字画布不可用（{glError}）
            </div>
          ) : (
            <div
              ref={scrollInnerRef}
              className="callig-scroll-inner"
              style={{ height: totalScrollH, touchAction: penOnly ? 'pan-y' : 'none' }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishStroke}
              onPointerCancel={finishStroke}
            >
              {Array.from({ length: totalSheets }, (_, i) => (
                <div
                  key={i}
                  className="callig-sheet"
                  style={{
                    top: i * sheetPitch,
                    width: grid.sheetW,
                    height: grid.sheetH,
                  }}
                >
                  <canvas
                    ref={el => {
                      if (el) backdropRefs.current.set(i, el);
                      else backdropRefs.current.delete(i);
                    }}
                    className="callig-canvas"
                    style={{ visibility: i === activeSheet ? 'hidden' : 'visible' }}
                  />
                  <canvas
                    ref={el => {
                      if (el) snapshotRefs.current.set(i, el);
                      else snapshotRefs.current.delete(i);
                    }}
                    className="callig-canvas"
                    style={{ visibility: i === activeSheet ? 'hidden' : 'visible' }}
                  />
                </div>
              ))}
              <canvas
                ref={canvasRef}
                className="callig-canvas callig-ink-canvas"
                style={{
                  width: grid.sheetW,
                  height: grid.sheetH,
                  transform: `translate3d(0, ${activeSheet * sheetPitch}px, 0)`,
                  pointerEvents: 'none',
                }}
              />
            </div>
          )}
        </div>

        {totalSheets > 1 ? (
          <div className="callig-floating-pager">
            <button
              type="button"
              className="callig-pill"
              disabled={visibleSheet <= 0}
              onClick={() => scrollToSheet(visibleSheet - 1)}
              title="向上滚动"
            >
              ↑
            </button>
            <span>
              {visibleSheet + 1}/{totalSheets}
            </span>
            <button
              type="button"
              className="callig-pill"
              disabled={visibleSheet >= totalSheets - 1}
              onClick={() => scrollToSheet(visibleSheet + 1)}
              title="向下滚动"
            >
              ↓
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
