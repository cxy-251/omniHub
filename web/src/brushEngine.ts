// Clean-room WebGL2 calligraphy brush physics, GPU ink simulation, and replay engine.
//
// Responsiveness & stroke fidelity design:
// - Zero-lag root tracking: for stylus/mouse, `root` locks directly onto the pointer tip so ink
//   never trails behind the Apple Pencil nib, while `tip` trails behind `root` on a compact leash
//   to form crisp teardrop heads, turn lag (转折), tilt lateral edges (侧锋), and exit flicks (出锋).
// - Pre-baked background target (`bgTex`): paper grain, practice grids, and copybook characters are
//   composited once into an RGBA8 texture whenever settings change, reducing per-frame composite
//   to 3 fast texture lookups.
// - Light simulation: `熟宣` skips diffusion completely; absorbent papers run at most 1 light
//   4-neighbor capillary step per frame inside active wet tiles.

export type BrushId = 'xiaokai' | 'zhongkai' | 'dakai' | 'doubi';
export type InkId = 'black' | 'light' | 'vermilion' | 'gold';
export type PaperId = 'banshu' | 'sheng' | 'shu' | 'maobian';
export type GuideKind = 'mizige' | 'tianzige' | 'jiugong' | 'blank';

export type BrushPreset = {
  id: BrushId;
  label: string;
  detail: string;
  baseWidth: number; // max diameter in CSS px at widthScale = 1
  softness: number;  // 0 (stiff wolf hair) .. 1 (soft sheep hair)
  capacity: number;  // ink reservoir multiplier
};

export const BRUSH_PRESETS: BrushPreset[] = [
  { id: 'xiaokai', label: '小楷', detail: '狼毫劲挺', baseWidth: 12, softness: 0.2, capacity: 0.8 },
  { id: 'zhongkai', label: '中楷', detail: '兼毫方圆', baseWidth: 24, softness: 0.5, capacity: 1.0 },
  { id: 'dakai', label: '大楷', detail: '羊毫蓄墨', baseWidth: 40, softness: 0.78, capacity: 1.25 },
  { id: 'doubi', label: '斗笔', detail: '榜书大字', baseWidth: 66, softness: 0.92, capacity: 1.5 },
];

export type InkPreset = {
  id: InkId;
  label: string;
  absorbance: [number, number, number];
  darkColor: [number, number, number];
  isGold?: boolean;
};

export const INK_PRESETS: InkPreset[] = [
  { id: 'black', label: '玄墨', absorbance: [2.95, 2.95, 3.0], darkColor: [0.92, 0.89, 0.82] },
  { id: 'light', label: '清淡墨', absorbance: [1.05, 1.02, 0.98], darkColor: [0.72, 0.7, 0.65] },
  { id: 'vermilion', label: '朱砂红', absorbance: [0.24, 2.35, 2.75], darkColor: [0.92, 0.4, 0.34] },
  { id: 'gold', label: '泥金', absorbance: [0.22, 0.65, 2.2], darkColor: [0.93, 0.76, 0.36], isGold: true },
];

export type PaperPreset = {
  id: PaperId;
  label: string;
  tint: [number, number, number];
  darkTint: [number, number, number];
  guideColor: [number, number, number];
  darkGuideColor: [number, number, number];
  absorbency: number;
  grain: number;
  friction: number;
  fiber: number;
};

export const PAPER_PRESETS: PaperPreset[] = [
  {
    id: 'banshu',
    label: '半熟宣',
    tint: [0.965, 0.945, 0.9],
    darkTint: [0.095, 0.11, 0.135],
    guideColor: [0.68, 0.24, 0.19],
    darkGuideColor: [0.76, 0.72, 0.64],
    absorbency: 0.24,
    grain: 0.38,
    friction: 0.4,
    fiber: 0.45,
  },
  {
    id: 'sheng',
    label: '生宣',
    tint: [0.97, 0.955, 0.918],
    darkTint: [0.09, 0.105, 0.13],
    guideColor: [0.68, 0.24, 0.19],
    darkGuideColor: [0.76, 0.72, 0.64],
    absorbency: 0.82,
    grain: 0.52,
    friction: 0.58,
    fiber: 0.7,
  },
  {
    id: 'shu',
    label: '熟宣',
    tint: [0.955, 0.935, 0.885],
    darkTint: [0.1, 0.115, 0.14],
    guideColor: [0.68, 0.24, 0.19],
    darkGuideColor: [0.76, 0.72, 0.64],
    absorbency: 0.04,
    grain: 0.2,
    friction: 0.22,
    fiber: 0.26,
  },
  {
    id: 'maobian',
    label: '毛边纸',
    tint: [0.925, 0.865, 0.705],
    darkTint: [0.115, 0.12, 0.125],
    guideColor: [0.66, 0.24, 0.18],
    darkGuideColor: [0.78, 0.72, 0.58],
    absorbency: 0.44,
    grain: 0.76,
    friction: 0.72,
    fiber: 0.86,
  },
];

export type BrushSample = {
  x: number;
  y: number;
  pressure: number;
  altitude: number;
  azimuthX: number;
  azimuthY: number;
  time: number;
  isPencil: boolean;
};

export type RecordedStroke = {
  brushId: BrushId;
  widthScale: number;
  inkId: InkId;
  paperId: PaperId;
  dipMode: boolean;
  startInk: number;
  seed: number;
  samples: BrushSample[];
};

export type GuideLayoutInfo = {
  style: GuideKind;
  x: number;
  y: number;
  cellW: number;
  cellH: number;
  gapW: number;
  gapH: number;
  cols: number;
  rows: number;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const hypot = Math.hypot;

/** Converts PointerEvent tilt/altitude fields into altitude (radians) and unit azimuth vector. */
export function extractPenTilt(e: PointerEvent | React.PointerEvent): { altitude: number; azimuthX: number; azimuthY: number } {
  const ev = e as unknown as { altitudeAngle?: number; azimuthAngle?: number; tiltX?: number; tiltY?: number };
  if (typeof ev.altitudeAngle === 'number' && typeof ev.azimuthAngle === 'number') {
    if (ev.altitudeAngle >= Math.PI / 2 - 0.025) {
      return { altitude: Math.PI / 2, azimuthX: 0, azimuthY: 0 };
    }
    return {
      altitude: ev.altitudeAngle,
      azimuthX: Math.cos(ev.azimuthAngle),
      azimuthY: Math.sin(ev.azimuthAngle),
    };
  }
  const tx = Math.tan(((ev.tiltX || 0) * Math.PI) / 180);
  const ty = Math.tan(((ev.tiltY || 0) * Math.PI) / 180);
  const l = hypot(tx, ty);
  if (l < 1e-3) return { altitude: Math.PI / 2, azimuthX: 0, azimuthY: 0 };
  return { altitude: Math.atan(1 / l), azimuthX: tx / l, azimuthY: ty / l };
}

// ---------------------------------------------------------------------------
// Stamp packing & Zero-lag Brush physics
// ---------------------------------------------------------------------------

export const STAMP_FLOATS = 20;

export class StampList {
  data = new Float32Array(STAMP_FLOATS * 128);
  count = 0;

  push(v: ArrayLike<number>) {
    if ((this.count + 1) * STAMP_FLOATS > this.data.length) {
      const next = new Float32Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    this.data.set(v, this.count * STAMP_FLOATS);
    this.count++;
  }

  clear() {
    this.count = 0;
  }

  get view() {
    return this.data.subarray(0, this.count * STAMP_FLOATS);
  }
}

export type StampBatch = {
  contact: StampList;
  seep: StampList;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

export class BrushEngine {
  isActive = false;
  pxScale = 1;

  private preset: BrushPreset = BRUSH_PRESETS[1];
  private ink: InkPreset = INK_PRESETS[0];
  private paper: PaperPreset = PAPER_PRESETS[0];
  private widthScale = 1;
  private dipMode = false;
  private inkLoad = 1;

  private rootX = 0;
  private rootY = 0;
  private tipX = 0;
  private tipY = 0;
  private width = 4;
  private press = 0;
  private dwell = 0;
  private speed = 0;
  private momentum = 0;
  private headX = 0;
  private headY = 1;
  private axisX = 0;
  private axisY = -1;
  private distance = 0;
  private pendingStep = 0;
  private startTime = 0;
  private lastTime = 0;
  private entry = 1;
  private seed = 0.5;
  private isPencil = false;
  private lastSample: BrushSample | null = null;

  private contact = new StampList();
  private seep = new StampList();
  private spareContact = new StampList();
  private spareSeep = new StampList();
  private minX = Infinity;
  private minY = Infinity;
  private maxX = -Infinity;
  private maxY = -Infinity;
  private scratch = new Float32Array(STAMP_FLOATS);

  get currentInkLoad() {
    return this.inkLoad;
  }

  dipInk() {
    this.inkLoad = 1;
  }

  configure(opts: {
    preset: BrushPreset;
    ink: InkPreset;
    paper: PaperPreset;
    widthScale: number;
    dipMode: boolean;
    inkLoad?: number;
    pxScale?: number;
  }) {
    this.preset = opts.preset;
    this.ink = opts.ink;
    this.paper = opts.paper;
    this.widthScale = opts.widthScale;
    this.dipMode = opts.dipMode;
    if (opts.inkLoad !== undefined) this.inkLoad = clamp(opts.inkLoad, 0, 1);
    if (opts.pxScale !== undefined) this.pxScale = opts.pxScale;
  }

  takeStamps(): StampBatch {
    const out: StampBatch = {
      contact: this.contact,
      seep: this.seep,
      minX: this.minX,
      minY: this.minY,
      maxX: this.maxX,
      maxY: this.maxY,
    };
    this.contact = this.spareContact;
    this.seep = this.spareSeep;
    this.contact.clear();
    this.seep.clear();
    this.spareContact = out.contact;
    this.spareSeep = out.seep;
    this.minX = Infinity;
    this.minY = Infinity;
    this.maxX = -Infinity;
    this.maxY = -Infinity;
    return out;
  }

  private get maxWidthSim() {
    return Math.max(4, this.preset.baseWidth * this.widthScale * this.pxScale);
  }

  private tiltAmount(s: BrushSample): number {
    if (!s.isPencil) return 0;
    return clamp((Math.cos(s.altitude) - 0.65) / 0.3, 0, 1);
  }

  private entryAt(time: number): number {
    if (!this.isPencil) return 1;
    const e = clamp(Math.max((time - this.startTime) / 0.045, this.distance / (0.22 * this.maxWidthSim)), 0.36, 1);
    return e * (2 - e);
  }

  private targetPress(s: BrushSample): number {
    if (s.isPencil) {
      // Nonlinear S-like calligraphy curve: light strokes stay crisp & thin, firm presses swell boldly,
      // and fast travel naturally lifts (提笔) slightly.
      const pNorm = clamp(s.pressure / 0.8, 0, 1);
      const curved = Math.pow(pNorm, 1.42);
      const speedLift = 1 - 0.24 * clamp(this.speedN, 0, 1);
      return clamp((0.05 + 0.95 * curved) * speedLift, 0.04, 1);
    }
    const ease = Math.min(1, Math.max((s.time - this.startTime) / 0.14, this.distance / (0.24 * this.maxWidthSim)));
    const p = Math.max(0.14, 0.62 - 0.38 * Math.min(1, this.speed / (1100 * this.pxScale)));
    return (p + (1 - p) * this.dwell) * (0.22 + 0.78 * ease);
  }

  private footprintWidth(press: number, tilt: number): number {
    return this.maxWidthSim * (0.06 + 0.94 * press) * (1 + 0.55 * tilt) * this.entry;
  }

  begin(s: BrushSample, seed: number) {
    this.isActive = true;
    this.isPencil = s.isPencil;
    const sx = s.x * this.pxScale;
    const sy = s.y * this.pxScale;
    this.lastSample = { ...s };
    this.rootX = sx;
    this.rootY = sy;
    this.startTime = s.time;
    this.lastTime = s.time;
    this.speed = 0;
    this.dwell = 0;
    this.momentum = 0;
    this.headX = 0;
    this.headY = 1;
    this.distance = 0;
    this.pendingStep = 0;
    this.seed = seed;
    this.entry = this.entryAt(s.time);
    this.press = this.targetPress(s);
    this.width = this.footprintWidth(this.press, this.tiltAmount(s));
    // Upper-left oblique brush landing (起笔斜切), giving horizontal/vertical starts a chiseled entry.
    const initLeash = this.width * (0.85 + 0.3 * this.preset.softness);
    this.tipX = sx - 0.62 * initLeash;
    this.tipY = sy - 0.78 * initLeash;
    const al = hypot(s.azimuthX, s.azimuthY);
    if (al > 0.1) {
      this.axisX = s.azimuthX / al;
      this.axisY = s.azimuthY / al;
    } else {
      this.axisX = 0.62;
      this.axisY = 0.78;
    }
    this.deposit(this.rootX, this.rootY, this.tipX, this.tipY, this.width, 0);
  }

  move(s: BrushSample) {
    if (!this.isActive) return;
    const rawDt = s.time - this.lastTime;
    this.lastSample = { ...s };
    const hasTime = rawDt > 0.0004;
    const dt = hasTime ? Math.min(0.05, rawDt) : 1 / 120;
    if (s.time > this.lastTime) this.lastTime = s.time;

    const px = s.x * this.pxScale;
    const py = s.y * this.pxScale;

    let newRootX = px;
    let newRootY = py;
    if (!s.isPencil) {
      const k = 1 - Math.exp(-dt / 0.0025);
      newRootX = this.rootX + (px - this.rootX) * k;
      newRootY = this.rootY + (py - this.rootY) * k;
      const speedNorm = this.speed / Math.max(1, this.pxScale);
      const still = 1 - Math.min(1, speedNorm / 80);
      const hurry = clamp((speedNorm - 220) / 800, 0, 1);
      this.dwell = clamp(this.dwell + dt * (still / 0.65 - hurry / 0.3), 0, 1);
    }

    this.entry = this.entryAt(s.time);
    const target = this.targetPress(s);
    const lag = target > this.press ? 0.006 : 0.004;
    this.press += (target - this.press) * (1 - Math.exp(-dt / lag));

    const tilt = this.tiltAmount(s);
    const newWidth = this.footprintWidth(this.press, tilt);
    // Long teardrop leash (> radius 0.5w) ensures the pointed tip protrudes outside the belly,
    // creating authentic brush shape at turns & strokes without lagging `root` behind the pen nib.
    const leash = newWidth * (0.95 + 1.15 * tilt) * (0.8 + 0.4 * this.preset.softness);

    let newTipX = this.tipX;
    let newTipY = this.tipY;
    const bx = newTipX - newRootX;
    const by = newTipY - newRootY;
    const bl = hypot(bx, by);
    if (bl > leash && bl > 1e-4) {
      newTipX = newRootX + (bx / bl) * leash;
      newTipY = newRootY + (by / bl) * leash;
    }

    const al = hypot(s.azimuthX, s.azimuthY);
    if (tilt > 0.01 && al > 0.1) {
      const restX = newRootX - (s.azimuthX / al) * leash;
      const restY = newRootY - (s.azimuthY / al) * leash;
      const kt = tilt * (1 - Math.exp(-dt / 0.035));
      newTipX += (restX - newTipX) * kt;
      newTipY += (restY - newTipY) * kt;
    } else if (!this.isPencil) {
      const kt = 0.28 * (1 - Math.exp(-dt / 0.045));
      newTipX += (newRootX - 0.62 * leash * 0.85 - newTipX) * kt;
      newTipY += (newRootY - 0.78 * leash * 0.85 - newTipY) * kt;
    }

    const sx = newRootX - this.rootX;
    const sy = newRootY - this.rootY;
    const segLen = hypot(sx, sy);

    if (segLen > 0.25) {
      const totalStep = segLen + this.pendingStep;
      this.pendingStep = 0;
      this.headX = sx / segLen;
      this.headY = sy / segLen;
      if (hasTime) {
        this.speed += (segLen / dt - this.speed) * 0.35;
      }
      const spacing = Math.max(0.75, Math.min(this.width, newWidth) * 0.1);
      const count = Math.max(1, Math.ceil(segLen / spacing));
      const distStep = segLen / count;
      const inkStep = totalStep / count;
      for (let i = 1; i <= count; i++) {
        const t = i / count;
        const rx = this.rootX + sx * t;
        const ry = this.rootY + sy * t;
        const tx = this.tipX + (newTipX - this.tipX) * t;
        const ty = this.tipY + (newTipY - this.tipY) * t;
        const w = this.width + (newWidth - this.width) * t;
        this.distance += distStep;
        this.deposit(rx, ry, tx, ty, w, inkStep);
      }
      this.rootX = newRootX;
      this.rootY = newRootY;
      this.tipX = newTipX;
      this.tipY = newTipY;
      this.width = newWidth;
    } else {
      // Only re-stamp in place when pressure genuinely increases (顿笔); ignore stationary lift-off jitter
      // so endings never pile up a swollen round blob.
      const grew = newWidth > this.width + 0.6;
      this.tipX = newTipX;
      this.tipY = newTipY;
      this.width = Math.min(this.width, newWidth);
      if (hasTime) this.speed *= Math.pow(0.86, dt * 120);
      if (grew) {
        this.width = newWidth;
        this.deposit(newRootX, newRootY, newTipX, newTipY, newWidth, 0);
      }
    }

    const flick = this.flickFactor;
    const liftTau = 0.11 + 0.14 * flick;
    this.momentum = Math.max(this.speed, this.momentum * Math.exp(-dt / liftTau));
  }

  private get flickFactor(): number {
    const f = clamp((Math.max(-this.headX, -this.headY) - 0.2) / 0.4, 0, 1);
    return f * f * (3 - 2 * f);
  }

  tick(dt: number, nowSec: number) {
    if (!this.isActive) return;
    const step = Math.max(0, dt);
    const still = Math.max(0, 1 - this.speed / (180 * this.pxScale));
    if (still <= 0.02) return;
    this.speed *= Math.pow(0.82, step * 60);
    const load = this.dipMode ? this.inkLoad : 0.85;
    if (load <= 0.04) return;
    const rate = step * still * load * clamp((nowSec - this.startTime) / 0.18, 0, 1);
    if (this.paper.absorbency > 0.35 && !this.ink.isGold) {
      const absorb = this.paper.absorbency;
      this.emitStamp(
        this.rootX,
        this.rootY,
        this.tipX,
        this.tipY,
        this.width,
        rate * (0.45 + 0.85 * absorb),
        rate * (0.35 + 1.8 * absorb),
        true,
      );
      if (this.dipMode) {
        this.consume(this.width * this.width * rate * 1.2);
      }
    }
  }

  end() {
    if (!this.isActive) return;
    if (this.pendingStep > 0) {
      this.deposit(this.rootX, this.rootY, this.tipX, this.tipY, this.width, this.pendingStep);
      this.pendingStep = 0;
    }
    if (this.distance > 1.5) {
      // Taper cleanly along stroke heading (出锋) when lifting with momentum, avoiding blunt round dots.
      this.flickOff();
    }
    this.isActive = false;
  }

  cancel() {
    this.isActive = false;
    this.takeStamps();
  }

  private flickOff() {
    const w = this.width;
    const carry = Math.min(w * 1.35, this.momentum * 0.024 * (1 + 1.4 * this.flickFactor));
    if (carry < 1.5) return;
    const count = clamp(Math.ceil(carry / Math.max(0.75, w * 0.08)), 3, 18);
    const stepLen = carry / count;
    let rx = this.rootX;
    let ry = this.rootY;
    let tx = this.tipX;
    let ty = this.tipY;
    for (let i = 1; i <= count; i++) {
      const f = Math.max(0.05, Math.pow(1 - i / count, 1.3));
      const wi = w * f;
      rx += this.headX * stepLen;
      ry += this.headY * stepLen;
      const bx = tx - rx;
      const by = ty - ry;
      const bl = hypot(bx, by);
      const leash = wi * 0.9;
      if (bl > leash && bl > 1e-4) {
        tx = rx + (bx / bl) * leash;
        ty = ry + (by / bl) * leash;
      }
      this.distance += stepLen;
      this.deposit(rx, ry, tx, ty, wi, stepLen);
    }
    this.rootX = rx;
    this.rootY = ry;
    this.tipX = tx;
    this.tipY = ty;
  }

  private get speedN(): number {
    return Math.min(1.5, this.speed / (1750 * this.pxScale));
  }

  private get currentDryness(): number {
    if (!this.dipMode) {
      // Keep light bristle texture along brisk strokes so strokes feel fibrous rather than vector tubes.
      const fastFlick = clamp((this.speedN - 0.38) / 0.95, 0, 1);
      return 0.06 + fastFlick * 0.48 * (0.5 + 0.5 * this.paper.grain);
    }
    const load = this.inkLoad;
    const empty = clamp((0.48 - load) / 0.48, 0, 1);
    const base = 0.85 * Math.pow(empty, 1.35);
    const hurry = this.speedN * (0.14 + 0.32 * empty);
    const last = 0.3 * (1 - Math.min(1, load / 0.04));
    return clamp(base + hurry + (this.paper.grain - 0.5) * 0.14 + last, 0, 1.2);
  }

  private deposit(rx: number, ry: number, tx: number, ty: number, w: number, stepLen: number) {
    const load = this.dipMode ? this.inkLoad : 0.92;
    if (load <= 0.004) return;
    const absorb = this.paper.absorbency;
    const pigment = 1.12 * (0.58 + 0.42 * Math.min(1, load / 0.28));
    const inkWater =
      ((0.04 + 1.05 * load * load + 1.8 * Math.max(0, load - 0.78)) *
        (0.45 + 0.65 * absorb) *
        (0.48 + 0.52 * this.entry)) /
      (1 + 0.45 * this.speedN);
    const water = this.ink.isGold ? 0.12 : inkWater;
    this.emitStamp(rx, ry, tx, ty, w, pigment, water, false);
    if (this.dipMode) {
      const touching = Math.max(0.24, 1 - 0.78 * this.currentDryness);
      this.consume(stepLen * w * (0.45 + 1.0 * load) * touching);
    }
  }

  private consume(area: number) {
    const reservoir = 28 * this.maxWidthSim * this.maxWidthSim * this.preset.capacity;
    this.inkLoad = Math.max(0, this.inkLoad - area / Math.max(1, reservoir));
  }

  private emitStamp(
    rx: number,
    ry: number,
    tx: number,
    ty: number,
    w: number,
    pigmentScale: number,
    water: number,
    isSeep: boolean,
  ) {
    const dryness = isSeep ? 0 : this.currentDryness;
    const rootR = Math.max(0.7, w * 0.5);
    // Sharp pointed tip (9% of belly) gives true teardrop calligraphy brush footprints.
    const tipR = Math.max(0.4, w * 0.09);
    const dx = rx - tx;
    const dy = ry - ty;
    const dl = hypot(dx, dy);
    if (dl > 0.5) {
      this.axisX = dx / dl;
      this.axisY = dy / dl;
    }
    const feather = this.ink.isGold
      ? 0
      : Math.max(0, this.paper.absorbency - 0.22) * Math.min(1, water / 1.4) * 2.4 * this.pxScale;
    const pad = rootR + 3 + feather;
    const rough = (this.ink.isGold ? 0.45 : 1) * Math.min(1.05, this.paper.grain * (0.18 + 1.45 * dryness));

    this.minX = Math.min(this.minX, rx - pad, tx - pad);
    this.minY = Math.min(this.minY, ry - pad, ty - pad);
    this.maxX = Math.max(this.maxX, rx + pad, tx + pad);
    this.maxY = Math.max(this.maxY, ry + pad, ty + pad);

    const a = this.ink.absorbance;
    const s = this.scratch;
    s[0] = tx;
    s[1] = ty;
    s[2] = rx;
    s[3] = ry;
    s[4] = tipR;
    s[5] = rootR;
    s[6] = dryness;
    s[7] = this.distance;
    s[8] = a[0] * pigmentScale;
    s[9] = a[1] * pigmentScale;
    s[10] = a[2] * pigmentScale;
    s[11] = water;
    s[12] = isSeep ? 0 : rough;
    s[13] = this.seed;
    s[14] = this.axisX;
    s[15] = this.axisY;
    s[16] = feather;
    s[17] = this.ink.isGold ? 1 : 0;
    s[18] = 0;
    s[19] = 0;

    if (isSeep) this.seep.push(s);
    else this.contact.push(s);
  }
}

// ---------------------------------------------------------------------------
// WebGL2 Shaders (GLSL ES 3.00)
// ---------------------------------------------------------------------------

const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUV;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const NOISE_GLSL = `
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + 17.7;
    a *= 0.5;
  }
  return s / 0.9375;
}
`;

const PAPERGEN_FS = `#version 300 es
precision highp float;
${NOISE_GLSL}
uniform vec4 uPaperParams; // seed, fiber, scale
out vec4 outColor;
void main() {
  vec2 p = gl_FragCoord.xy;
  float seed = uPaperParams.x, fiber = uPaperParams.y, s = uPaperParams.z;
  float cloud = fbm(p / (s * 14.0) + seed);
  float fine = fbm(p / (s * 2.2) + seed * 3.1);
  float tooth = vnoise(p / (s * 0.85) + seed * 7.0);
  float fib = 0.0;
  for (int i = 0; i < 4; i++) {
    float ang = seed + float(i) * 0.83;
    vec2 d = vec2(cos(ang), sin(ang));
    vec2 q = vec2(dot(p, d) / (s * 24.0), dot(p, vec2(-d.y, d.x)) / (s * 1.1));
    fib = max(fib, pow(vnoise(q + float(i) * 37.0), 7.0));
  }
  float pulp = 0.42 * cloud + 0.36 * fine + 0.22 * tooth;
  float perm = clamp(0.22 + 2.2 * pulp * pulp + 0.85 * fib * fiber, 0.14, 1.5);
  float grain = clamp(0.48 * fine + 0.34 * tooth + 0.34 * fib * fiber, 0.0, 1.0);
  outColor = vec4(perm / 1.5, grain, fib, 1.0);
}`;

// Pre-bake static paper + practice grid + copybook into a cached RGBA8 texture.
const BAKE_BG_FS = `#version 300 es
precision highp float;
uniform sampler2D uPaperT;
uniform sampler2D uCopyT;
uniform vec2 uViewSize;
uniform vec4 uTint;       // paper rgb, fiber visibility
uniform vec4 uGuide;      // style, rows, cols, guideAlpha
uniform vec4 uGuideGrid;  // origin uv.xy, cell size uv.xy
uniform vec4 uGuideGap;   // gap uv.xy
uniform vec4 uGuideColor; // rgb, darkMode (0/1)
uniform float uCopyOpacity;
out vec4 outColor;

float lineMask(float dist, float halfWidth) {
  return 1.0 - smoothstep(halfWidth - 0.65, halfWidth + 0.65, dist);
}

void main() {
  vec2 uv = gl_FragCoord.xy / max(uViewSize, vec2(1.0));
  bool darkMode = uGuideColor.a > 0.5;
  vec4 pt = texture(uPaperT, uv);
  vec3 col = uTint.rgb;
  float grainDelta = 0.045 * (pt.g - 0.5) + 0.025 * pt.b;
  col *= darkMode ? (1.0 + grainDelta * uTint.a * 1.6) : (1.0 - grainDelta * uTint.a);

  float style = uGuide.x;
  if (style > 0.5) {
    vec2 n = vec2(uGuide.z, uGuide.y);
    vec2 cellPx = uGuideGrid.zw * uViewSize;
    vec2 gapPx = uGuideGap.xy * uViewSize;
    vec2 pitchPx = cellPx + gapPx;
    vec2 rel = (uv - uGuideGrid.xy) * uViewSize;
    float lw = max(0.65, min(cellPx.x, cellPx.y) * 0.0065);
    vec2 idx = clamp(floor((rel + gapPx * 0.5) / max(pitchPx, vec2(1.0))), vec2(0.0), n - 1.0);
    vec2 cp = rel - idx * pitchPx;
    if (all(greaterThanEqual(cp, vec2(-2.0 * lw))) && all(lessThanEqual(cp, cellPx + 2.0 * lw))) {
      float border = min(min(abs(cp.x), abs(cellPx.x - cp.x)), min(abs(cp.y), abs(cellPx.y - cp.y)));
      if (any(lessThan(cp, vec2(0.0))) || any(greaterThan(cp, cellPx))) {
        vec2 o = max(max(-cp, cp - cellPx), vec2(0.0));
        border = max(border, length(o));
      }
      float line = lineMask(border, lw);
      float inner_ = 0.0;
      float period = max(6.0, cellPx.x * 0.065);
      float dashX = step(0.5, fract(cp.x / period));
      float dashY = step(0.5, fract(cp.y / period));
      if (style < 2.5) {
        inner_ = max(inner_, lineMask(abs(cp.x - cellPx.x * 0.5), lw * 0.65) * dashY);
        inner_ = max(inner_, lineMask(abs(cp.y - cellPx.y * 0.5), lw * 0.65) * dashX);
      }
      if (style > 1.5 && style < 2.5) {
        vec2 n1 = normalize(vec2(cellPx.y, -cellPx.x));
        vec2 n2 = normalize(vec2(cellPx.y, cellPx.x));
        float diag = min(abs(dot(cp, n1)), abs(dot(cp - vec2(0.0, cellPx.y), n2)));
        inner_ = max(inner_, lineMask(diag, lw * 0.6) * dashX);
      }
      if (style > 2.5) {
        vec2 cu = clamp(cp / max(cellPx, vec2(1.0)), 0.0, 0.9999);
        vec2 third = abs(fract(cu * 3.0 + 0.5) - 0.5) * cellPx / 3.0;
        inner_ = max(inner_, lineMask(third.x, lw * 0.6) * dashY);
        inner_ = max(inner_, lineMask(third.y, lw * 0.6) * dashX);
      }
      inner_ *= float(all(greaterThanEqual(cp, vec2(0.0))) && all(lessThanEqual(cp, cellPx)));
      float ga = max(line, inner_ * 0.68) * uGuide.w;
      col = mix(col, uGuideColor.rgb, ga);
    }
  }

  if (uCopyOpacity > 0.005) {
    vec4 cb = texture(uCopyT, uv);
    col = mix(col, cb.rgb, cb.a * uCopyOpacity);
  }
  outColor = vec4(col, 1.0);
}`;

const STAMP_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aTipRoot;
layout(location = 1) in vec4 aRadii;
layout(location = 2) in vec4 aPigment;
layout(location = 3) in vec4 aMisc;
layout(location = 4) in vec4 aExtra;
layout(location = 5) in vec2 aCorner;
uniform vec2 uSimSize;
flat out vec4 sTipRoot;
flat out vec4 sRadii;
flat out vec4 sPigment;
flat out vec4 sMisc;
flat out vec4 sExtra;
void main() {
  vec2 lo = min(aTipRoot.xy - aRadii.x, aTipRoot.zw - aRadii.y) - 3.0 - aExtra.x;
  vec2 hi = max(aTipRoot.xy + aRadii.x, aTipRoot.zw + aRadii.y) + 3.0 + aExtra.x;
  vec2 px = mix(lo, hi, aCorner);
  sTipRoot = aTipRoot;
  sRadii = aRadii;
  sPigment = aPigment;
  sMisc = aMisc;
  sExtra = aExtra;
  gl_Position = vec4(px / uSimSize * 2.0 - 1.0, 0.0, 1.0);
}`;

const STAMP_COMMON = `
${NOISE_GLSL}
flat in vec4 sTipRoot;
flat in vec4 sRadii;
flat in vec4 sPigment;
flat in vec4 sMisc;
flat in vec4 sExtra;

float teardropSDF(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 ba = b - a;
  float h = length(ba);
  if (h <= abs(rb - ra) + 1e-3) return rb >= ra ? length(p - b) - rb : length(p - a) - ra;
  vec2 ax = ba / h;
  vec2 q = vec2(abs(dot(p - a, vec2(-ax.y, ax.x))), dot(p - a, ax));
  float bb = (ra - rb) / h;
  float aa = sqrt(max(0.0, 1.0 - bb * bb));
  float k = dot(q, vec2(-bb, aa));
  if (k < 0.0) return length(q) - ra;
  if (k > aa * h) return length(q - vec2(0.0, h)) - rb;
  return dot(q, vec2(aa, bb)) - ra;
}

float stampCoverage(vec2 p, sampler2D paperTex) {
  ivec2 sz = textureSize(paperTex, 0);
  vec4 pt = texelFetch(paperTex, clamp(ivec2(p), ivec2(0), sz - 1), 0);
  float d = teardropSDF(p, sTipRoot.xy, sTipRoot.zw, sRadii.x, sRadii.y);
  float grain = pt.g;
  float feather = sExtra.x;
  // Subtle paper-tooth edge texture even on rich ink strokes
  float cov = 1.0 - smoothstep(-0.75 - feather * 0.3, 0.75 + feather, d + sMisc.x * ((grain - 0.5) * 4.2));

  vec2 axis = sMisc.zw;
  float lat = dot(p - sTipRoot.zw, vec2(-axis.y, axis.x)) / max(sRadii.y, 0.5);
  float hairs = 8.0 + sRadii.y * 0.5;
  float along = sRadii.w + dot(p - sTipRoot.zw, axis);
  float bn = vnoise(vec2(lat * hairs + sMisc.y * 31.0, along * 0.006));
  float bfine = vnoise(vec2(lat * hairs * 3.2 + sMisc.y * 11.0, along * 0.02));
  float carry = 0.6 * bn + 0.4 * bfine;

  float dry = sRadii.z;
  // Keep stroke core lush while giving edges & brisk strokes organic hair tracks
  float edgeBand = smoothstep(0.35 * sRadii.y, -0.2, -d);
  float hairMask = smoothstep(-0.18 + 0.68 * clamp(dry, 0.0, 1.0), 0.1 + 0.68 * clamp(dry, 0.0, 1.0), 0.65 * carry + 0.35 * grain);
  float dryBlend = max(smoothstep(0.18, 0.55, dry), edgeBand * 0.55);
  return cov * mix(1.0, hairMask, dryBlend);
}
`;

const STAMP_LAYER_FS = `#version 300 es
precision highp float;
${STAMP_COMMON}
uniform sampler2D uPaper;
uniform float uInvDensityScale;
out vec4 outColor;
void main() {
  vec2 p = gl_FragCoord.xy;
  float c = stampCoverage(p, uPaper);
  outColor = sPigment * c * uInvDensityScale;
}`;

const STAMP_SEEP_FS = `#version 300 es
precision highp float;
${STAMP_COMMON}
uniform sampler2D uPaper;
uniform float uInvDensityScale;
layout(location = 0) out vec4 outWet;
layout(location = 1) out vec4 outDry;
void main() {
  vec2 p = gl_FragCoord.xy;
  float c = stampCoverage(p, uPaper) * uInvDensityScale;
  outWet = vec4(sPigment.rgb * 0.24, sPigment.a) * c;
  outDry = vec4(sPigment.rgb * 0.76, 0.0) * c;
}`;

const TRANSFER_FS = `#version 300 es
precision highp float;
uniform sampler2D uLayer;
uniform sampler2D uDone;
uniform vec4 uShares;
layout(location = 0) out vec4 outWet;
layout(location = 1) out vec4 outDry;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 d = max(texelFetch(uLayer, p, 0) - texelFetch(uDone, p, 0), vec4(0.0));
  outWet = vec4(d.rgb * uShares.y, d.a);
  outDry = vec4(d.rgb * uShares.x, 0.0);
}`;

// Lightweight 4-neighbor capillary diffusion step for fast iPad GPU execution.
const STEP_FS = `#version 300 es
precision highp float;
uniform sampler2D uWet;
uniform sampler2D uDry;
uniform sampler2D uPaper;
uniform vec4 uA; // diffusion, mobility, fiber capacity, evaporation per step
uniform vec4 uB; // fixing rate per step, settleAll (0/1), maxWater, densityScale
layout(location = 0) out vec4 outWet;
layout(location = 1) out vec4 outDry;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 hi = textureSize(uWet, 0) - 1;
  float dScale = uB.w;
  vec4 c = texelFetch(uWet, p, 0) * dScale;
  vec4 dr = texelFetch(uDry, p, 0) * dScale;
  ivec2 offs[4] = ivec2[4](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1));
  if (c == vec4(0.0)) {
    bool dryAround = true;
    for (int i = 0; i < 4; i++) {
      if (texelFetch(uWet, clamp(p + offs[i], ivec2(0), hi), 0).a * dScale > uA.z) {
        dryAround = false;
        break;
      }
    }
    if (dryAround) {
      outDry = dr / dScale;
      outWet = vec4(0.0);
      return;
    }
  }
  float permC = texelFetch(uPaper, p, 0).r * 1.5;
  float K = uA.x, mob = uA.y, cap = uA.z;
  float wc = c.a;
  vec3 concC = c.rgb / max(wc, 1e-3);
  float exC = max(0.0, wc - cap);
  float gC = min(0.15 + exC * 2.0, 1.3);
  float dW = 0.0;
  vec3 dP = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    ivec2 q = clamp(p + offs[i], ivec2(0), hi);
    vec4 n = texelFetch(uWet, q, 0) * dScale;
    float permN = texelFetch(uPaper, q, 0).r * 1.5;
    float k = K * 0.5 * (permC + permN);
    float exN = max(0.0, n.a - cap);
    float fin = k * min(0.15 + exN * 2.0, 1.3) * min(exN, max(0.0, n.a - wc));
    float fout = k * gC * min(exC, max(0.0, wc - n.a));
    dW += fin - fout;
    dP += mob * (fin * smoothstep(0.0, 0.1, exN) * n.rgb / max(n.a, 1e-3)
                 - fout * smoothstep(0.0, 0.1, exC) * concC);
  }
  float w = max(0.0, wc + dW);
  vec3 pg = max(vec3(0.0), c.rgb + dP);
  w = max(0.0, w - uA.w * (0.7 + 0.3 * permC));
  float f = clamp(uB.x + (1.0 - smoothstep(0.0, 0.05, w)) + uB.y, 0.0, 1.0);
  if (uB.y > 0.5) w = 0.0;
  outDry = vec4(dr.rgb + pg * f, dr.a) / dScale;
  outWet = vec4(pg * (1.0 - f), min(w, uB.z)) / dScale;
}`;

// Fast 3-lookup composite: pre-baked background + wet + dry.
const COMPOSITE_FS = `#version 300 es
precision highp float;
uniform sampler2D uWet;
uniform sampler2D uDry;
uniform sampler2D uBg;
uniform vec2 uViewSize;
uniform vec4 uMisc; // darkMode (0/1), bare (0/1), flipY (0/1), densityScale
out vec4 outColor;

void main() {
  float fy = uMisc.z > 0.5 ? (uViewSize.y - gl_FragCoord.y) : gl_FragCoord.y;
  vec2 uv = vec2(gl_FragCoord.x, fy) / max(uViewSize, vec2(1.0));
  bool darkMode = uMisc.x > 0.5;
  bool bare = uMisc.y > 0.5;
  float dScale = uMisc.w;

  vec4 wet = texture(uWet, uv) * dScale;
  vec3 dry = texture(uDry, uv).rgb * dScale;
  vec3 col = bare ? vec3(1.0) : texture(uBg, uv).rgb;

  float wetness = bare ? 0.0 : clamp(wet.a * 1.4, 0.0, 1.0);
  col *= 1.0 - (darkMode ? 0.03 : 0.055) * wetness;

  vec3 density = dry + wet.rgb * 1.1;
  float peak = max(density.r, max(density.g, density.b));
  density *= peak > 1e-4 ? 3.1 * (1.0 - exp(-peak * 1.55 / 3.1)) / peak : 1.0;

  if (darkMode && !bare) {
    float cov = 1.0 - exp(-peak * 0.95);
    float minC = min(density.r, min(density.g, density.b));
    vec3 inkCol = vec3(0.92, 0.89, 0.82);
    if (peak - minC > peak * 0.25) {
      inkCol = density.b > density.g * 1.8
        ? vec3(0.93, 0.76, 0.36)
        : vec3(0.92, 0.42, 0.36);
    }
    col = mix(col, inkCol, cov);
    outColor = vec4(col, 1.0);
    return;
  }

  col *= exp(-density);
  if (bare) {
    float a = clamp(1.0 - min(col.r, min(col.g, col.b)), 0.0, 1.0);
    outColor = vec4(max(col - (1.0 - a), 0.0), a);
    return;
  }
  outColor = vec4(col, 1.0);
}`;

// ---------------------------------------------------------------------------
// WebGL2 Helpers & PaperRenderer
// ---------------------------------------------------------------------------

type GL = WebGL2RenderingContext;

type Target = {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  width: number;
  height: number;
  bytes: number;
};

type UndoSnapshot = {
  x0: number;
  y0: number;
  w: number;
  h: number;
  wet: Target;
  dry: Target;
};

function compileShader(gl: GL, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`Shader compile error: ${info}`);
  }
  return s;
}

class ShaderProgram {
  readonly prog: WebGLProgram;
  private locs = new Map<string, WebGLUniformLocation | null>();

  constructor(private gl: GL, vsSrc: string, fsSrc: string) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    const p = gl.createProgram()!;
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(p);
      gl.deleteProgram(p);
      throw new Error(`Program link error: ${info}`);
    }
    this.prog = p;
  }

  use() {
    this.gl.useProgram(this.prog);
    return this;
  }

  private loc(name: string) {
    if (!this.locs.has(name)) this.locs.set(name, this.gl.getUniformLocation(this.prog, name));
    return this.locs.get(name)!;
  }

  f1(name: string, x: number) {
    this.gl.uniform1f(this.loc(name), x);
    return this;
  }

  f2(name: string, x: number, y: number) {
    this.gl.uniform2f(this.loc(name), x, y);
    return this;
  }

  f4(name: string, x: number, y: number, z: number, w: number) {
    this.gl.uniform4f(this.loc(name), x, y, z, w);
    return this;
  }

  tex(name: string, unit: number, texture: WebGLTexture) {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
    this.gl.uniform1i(this.loc(name), unit);
    return this;
  }

  dispose() {
    this.gl.deleteProgram(this.prog);
  }
}

export class WebGLCalligraphyRenderer {
  readonly gl: GL;
  readonly hasFloat: boolean;
  private densityScale: number;

  private pPaper: ShaderProgram;
  private pBakeBg: ShaderProgram;
  private pStamp: ShaderProgram;
  private pSeep: ShaderProgram;
  private pTransfer: ShaderProgram;
  private pStep: ShaderProgram;
  private pComposite: ShaderProgram;

  private emptyVAO: WebGLVertexArrayObject;
  private stampVAO: WebGLVertexArrayObject;
  private stampBuf: WebGLBuffer;
  private cornerBuf: WebGLBuffer;

  width = 0;
  height = 0;
  private wet: Target[] = [];
  private dry: Target[] = [];
  private pairFBOs: WebGLFramebuffer[] = [];
  private paperTex: Target | null = null;
  private bgTex: Target | null = null;
  private layer: Target | null = null;
  private layerDone: Target | null = null;
  private copyTex: WebGLTexture | null = null;
  private cur = 0;
  private bgDirty = true;

  private baseWet: Target | null = null;
  private baseDry: Target | null = null;
  private undoStack: UndoSnapshot[] = [];
  private redoStack: UndoSnapshot[] = [];
  private undoBytes = 0;
  private readonly maxUndo = 80;
  private readonly undoBudget = 96 << 20;
  private stepOpen = false;
  private stepBox: { x0: number; y0: number; x1: number; y1: number } | null = null;

  private readonly tileSize = 96;
  private tilesX = 0;
  private tilesY = 0;
  private tileUntil: number[] = [];
  private liveCount = 0;
  private simClock = 0;
  private simAge = 0;
  private readonly stepDT = 1 / 120;

  paper: PaperPreset = PAPER_PRESETS[0];
  darkMode = false;
  paperTintOverride: [number, number, number] | null = null;
  guide: GuideLayoutInfo = { style: 'mizige', x: 0, y: 0, cellW: 0.25, cellH: 0.25, gapW: 0.02, gapH: 0.02, cols: 4, rows: 4 };
  copyOpacity = 0.24;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl;
    this.hasFloat = !!gl.getExtension('EXT_color_buffer_float');
    this.densityScale = this.hasFloat ? 1.0 : 4.0;

    this.pPaper = new ShaderProgram(gl, FULLSCREEN_VS, PAPERGEN_FS);
    this.pBakeBg = new ShaderProgram(gl, FULLSCREEN_VS, BAKE_BG_FS);
    this.pStamp = new ShaderProgram(gl, STAMP_VS, STAMP_LAYER_FS);
    this.pSeep = new ShaderProgram(gl, STAMP_VS, STAMP_SEEP_FS);
    this.pTransfer = new ShaderProgram(gl, FULLSCREEN_VS, TRANSFER_FS);
    this.pStep = new ShaderProgram(gl, FULLSCREEN_VS, STEP_FS);
    this.pComposite = new ShaderProgram(gl, FULLSCREEN_VS, COMPOSITE_FS);

    this.emptyVAO = gl.createVertexArray()!;
    this.stampVAO = gl.createVertexArray()!;
    this.stampBuf = gl.createBuffer()!;
    this.cornerBuf = gl.createBuffer()!;

    gl.bindVertexArray(this.stampVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.stampBuf);
    for (let i = 0; i < 5; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, STAMP_FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  get isWet() {
    return this.liveCount > 0;
  }

  invalidateBackground() {
    this.bgDirty = true;
  }

  private makeTarget(w: number, h: number, isRGBA8 = false): Target {
    const gl = this.gl;
    const width = Math.max(1, Math.round(w));
    const height = Math.max(1, Math.round(h));
    const use8 = isRGBA8 || !this.hasFloat;
    const internal = use8 ? gl.RGBA8 : gl.RGBA16F;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, internal, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fbo, width, height, bytes: width * height * (use8 ? 4 : 8) };
  }

  private disposeTarget(t: Target | null | undefined) {
    if (!t) return;
    this.gl.deleteFramebuffer(t.fbo);
    this.gl.deleteTexture(t.tex);
  }

  private clearTarget(t: Target) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  private copyRect(src: Target, sx: number, sy: number, w: number, h: number, dst: Target, dx: number, dy: number) {
    if (w <= 0 || h <= 0) return;
    const gl = this.gl;
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst.fbo);
    gl.blitFramebuffer(sx, sy, sx + w, sy + h, dx, dy, dx + w, dy + h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  }

  private disposeSheet() {
    for (const t of [...this.wet, ...this.dry, this.paperTex, this.bgTex, this.layer, this.layerDone, this.baseWet, this.baseDry]) {
      this.disposeTarget(t);
    }
    for (const fbo of this.pairFBOs) this.gl.deleteFramebuffer(fbo);
    for (const u of [...this.undoStack, ...this.redoStack]) {
      this.disposeTarget(u.wet);
      this.disposeTarget(u.dry);
    }
    this.wet = [];
    this.dry = [];
    this.pairFBOs = [];
    this.paperTex = null;
    this.bgTex = null;
    this.layer = null;
    this.layerDone = null;
    this.baseWet = null;
    this.baseDry = null;
    this.undoStack = [];
    this.redoStack = [];
    this.undoBytes = 0;
  }

  resize(w: number, h: number) {
    const gl = this.gl;
    const maxTex = (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) || 4096;
    const nw = Math.max(1, Math.min(maxTex, Math.round(w)));
    const nh = Math.max(1, Math.min(maxTex, Math.round(h)));
    if (nw === this.width && nh === this.height && this.wet.length === 2) return;

    this.disposeSheet();
    this.width = nw;
    this.height = nh;
    this.wet = [this.makeTarget(nw, nh), this.makeTarget(nw, nh)];
    this.dry = [this.makeTarget(nw, nh), this.makeTarget(nw, nh)];
    for (let i = 0; i < 2; i++) {
      this.clearTarget(this.wet[i]);
      this.clearTarget(this.dry[i]);
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.wet[i].tex, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.dry[i].tex, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      this.pairFBOs.push(fbo);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.paperTex = this.makeTarget(nw, nh, true);
    this.bgTex = this.makeTarget(nw, nh, true);
    this.layer = this.makeTarget(nw, nh);
    this.layerDone = this.makeTarget(nw, nh);
    this.clearTarget(this.layer);
    this.clearTarget(this.layerDone);
    this.baseWet = this.makeTarget(nw, nh);
    this.baseDry = this.makeTarget(nw, nh);
    this.clearTarget(this.baseWet);
    this.clearTarget(this.baseDry);

    this.cur = 0;
    this.stepOpen = false;
    this.stepBox = null;
    this.tilesX = Math.ceil(nw / this.tileSize);
    this.tilesY = Math.ceil(nh / this.tileSize);
    this.tileUntil = new Array(this.tilesX * this.tilesY).fill(0);
    this.liveCount = 0;
    this.simClock = 0;
    this.simAge = 0;
    this.regeneratePaper();
  }

  regeneratePaper() {
    if (!this.paperTex) return;
    const gl = this.gl;
    let seed = 7;
    for (const ch of this.paper.id) seed = (seed * 31 + ch.charCodeAt(0)) % 97;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.paperTex.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.emptyVAO);
    this.pPaper.use().f4('uPaperParams', seed, this.paper.fiber, 2.8, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.bgDirty = true;
  }

  setCopybookCanvas(canvas: HTMLCanvasElement | null) {
    const gl = this.gl;
    if (this.copyTex) gl.deleteTexture(this.copyTex);
    this.copyTex = null;
    this.bgDirty = true;
    if (!canvas) return;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.copyTex = tex;
  }

  private bakeBackground() {
    if (!this.paperTex || !this.bgTex) return;
    const gl = this.gl;
    const tint = this.darkMode ? this.paper.darkTint : (this.paperTintOverride ?? this.paper.tint);
    const guideRgb = this.darkMode ? this.paper.darkGuideColor : this.paper.guideColor;
    const guideStyle =
      this.guide.style === 'tianzige' ? 1 : this.guide.style === 'mizige' ? 2 : this.guide.style === 'jiugong' ? 3 : 0;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bgTex.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.emptyVAO);
    this.pBakeBg
      .use()
      .f2('uViewSize', this.width, this.height)
      .f4('uTint', tint[0], tint[1], tint[2], this.paper.fiber)
      .f4('uGuide', guideStyle, this.guide.rows, this.guide.cols, this.darkMode ? 0.2 : 0.26)
      .f4('uGuideGrid', this.guide.x, this.guide.y, this.guide.cellW, this.guide.cellH)
      .f4('uGuideGap', this.guide.gapW, this.guide.gapH, 0, 0)
      .f4('uGuideColor', guideRgb[0], guideRgb[1], guideRgb[2], this.darkMode ? 1 : 0)
      .f1('uCopyOpacity', this.copyTex ? this.copyOpacity : 0)
      .tex('uPaperT', 0, this.paperTex.tex)
      .tex('uCopyT', 1, this.copyTex ?? this.paperTex.tex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.bgDirty = false;
  }

  clearInk() {
    if (this.wet.length < 2) return;
    this.closeStep();
    this.clearRedo();
    this.undoStack.forEach(u => {
      this.disposeTarget(u.wet);
      this.disposeTarget(u.dry);
    });
    this.undoStack = [];
    this.undoBytes = 0;
    for (let i = 0; i < 2; i++) {
      this.clearTarget(this.wet[i]);
      this.clearTarget(this.dry[i]);
    }
    if (this.layer) this.clearTarget(this.layer);
    if (this.layerDone) this.clearTarget(this.layerDone);
    if (this.baseWet) this.clearTarget(this.baseWet);
    if (this.baseDry) this.clearTarget(this.baseDry);
    this.tileUntil.fill(0);
    this.liveCount = 0;
  }

  beginStroke() {
    if (!this.layer || !this.layerDone || !this.baseWet || !this.baseDry) return;
    if (!this.stepOpen) {
      this.clearRedo();
      this.copyRect(this.wet[this.cur], 0, 0, this.width, this.height, this.baseWet, 0, 0);
      this.copyRect(this.dry[this.cur], 0, 0, this.width, this.height, this.baseDry, 0, 0);
      this.stepOpen = true;
      this.stepBox = null;
    }
    this.clearTarget(this.layer);
    this.clearTarget(this.layerDone);
  }

  endStroke() {
    this.closeStep();
  }

  private closeStep() {
    const b = this.stepBox;
    if (this.stepOpen && b && this.baseWet && this.baseDry && b.x1 > b.x0 && b.y1 > b.y0) {
      const w = b.x1 - b.x0;
      const h = b.y1 - b.y0;
      const wet = this.makeTarget(w, h);
      const dry = this.makeTarget(w, h);
      this.copyRect(this.baseWet, b.x0, b.y0, w, h, wet, 0, 0);
      this.copyRect(this.baseDry, b.x0, b.y0, w, h, dry, 0, 0);
      const snap: UndoSnapshot = { x0: b.x0, y0: b.y0, w, h, wet, dry };
      this.undoStack.push(snap);
      this.undoBytes += wet.bytes + dry.bytes;
      while (this.undoStack.length > this.maxUndo || (this.undoBytes > this.undoBudget && this.undoStack.length > 1)) {
        const old = this.undoStack.shift()!;
        this.undoBytes -= old.wet.bytes + old.dry.bytes;
        this.disposeTarget(old.wet);
        this.disposeTarget(old.dry);
      }
    }
    this.stepOpen = false;
    this.stepBox = null;
  }

  private clearRedo() {
    for (const r of this.redoStack) {
      this.undoBytes -= r.wet.bytes + r.dry.bytes;
      this.disposeTarget(r.wet);
      this.disposeTarget(r.dry);
    }
    this.redoStack = [];
  }

  private swapSnapshot(snap: UndoSnapshot): UndoSnapshot {
    const invWet = this.makeTarget(snap.w, snap.h);
    const invDry = this.makeTarget(snap.w, snap.h);
    this.copyRect(this.wet[this.cur], snap.x0, snap.y0, snap.w, snap.h, invWet, 0, 0);
    this.copyRect(this.dry[this.cur], snap.x0, snap.y0, snap.w, snap.h, invDry, 0, 0);
    for (let i = 0; i < 2; i++) {
      this.copyRect(snap.wet, 0, 0, snap.w, snap.h, this.wet[i], snap.x0, snap.y0);
      this.copyRect(snap.dry, 0, 0, snap.w, snap.h, this.dry[i], snap.x0, snap.y0);
    }
    if (this.paper.absorbency >= 0.12) {
      this.markWet({ x0: snap.x0, y0: snap.y0, x1: snap.x0 + snap.w, y1: snap.y0 + snap.h }, 0.9);
    }
    this.disposeTarget(snap.wet);
    this.disposeTarget(snap.dry);
    return { x0: snap.x0, y0: snap.y0, w: snap.w, h: snap.h, wet: invWet, dry: invDry };
  }

  undo(): boolean {
    this.closeStep();
    const s = this.undoStack.pop();
    if (!s) return false;
    const oldBytes = s.wet.bytes + s.dry.bytes;
    const inv = this.swapSnapshot(s);
    this.undoBytes += inv.wet.bytes + inv.dry.bytes - oldBytes;
    this.redoStack.push(inv);
    return true;
  }

  redo(): boolean {
    const s = this.redoStack.pop();
    if (!s) return false;
    const oldBytes = s.wet.bytes + s.dry.bytes;
    const inv = this.swapSnapshot(s);
    this.undoBytes += inv.wet.bytes + inv.dry.bytes - oldBytes;
    this.undoStack.push(inv);
    return true;
  }

  private markWet(box: { x0: number; y0: number; x1: number; y1: number }, duration: number) {
    if (this.tilesX === 0 || box.x1 <= box.x0 || box.y1 <= box.y0) return;
    if (this.liveCount === 0) this.simClock = 0;
    const until = this.simAge + duration;
    const tx0 = Math.max(0, Math.floor(box.x0 / this.tileSize));
    const ty0 = Math.max(0, Math.floor(box.y0 / this.tileSize));
    const tx1 = Math.min(this.tilesX - 1, Math.floor((box.x1 - 1) / this.tileSize));
    const ty1 = Math.min(this.tilesY - 1, Math.floor((box.y1 - 1) / this.tileSize));
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const idx = ty * this.tilesX + tx;
        if (this.tileUntil[idx] === 0) this.liveCount++;
        this.tileUntil[idx] = Math.max(this.tileUntil[idx], until);
      }
    }
  }

  applyStamps(batch: StampBatch) {
    if ((batch.contact.count === 0 && batch.seep.count === 0) || !this.layer || !this.layerDone || !this.paperTex) {
      return;
    }
    const gl = this.gl;
    const bx0 = Math.max(0, Math.floor(batch.minX) - 8);
    const by0 = Math.max(0, Math.floor(batch.minY) - 8);
    const bx1 = Math.min(this.width, Math.ceil(batch.maxX) + 8);
    const by1 = Math.min(this.height, Math.ceil(batch.maxY) + 8);
    if (bx1 <= bx0 || by1 <= by0) return;

    gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);

    if (batch.contact.count > 0) {
      gl.blendEquation(gl.MAX);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.layer.fbo);
      gl.viewport(0, 0, this.width, this.height);
      this.pStamp
        .use()
        .f2('uSimSize', this.width, this.height)
        .f1('uInvDensityScale', 1 / this.densityScale)
        .tex('uPaper', 0, this.paperTex.tex);
      this.drawStampList(batch.contact);
    }

    gl.blendEquation(gl.FUNC_ADD);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pairFBOs[this.cur]);
    gl.viewport(0, 0, this.width, this.height);

    const lowBleed = this.paper.absorbency < 0.12;
    if (batch.contact.count > 0) {
      const fixedShare = lowBleed ? 1.0 : 0.88 - 0.28 * this.paper.absorbency;
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(bx0, by0, bx1 - bx0, by1 - by0);
      gl.bindVertexArray(this.emptyVAO);
      this.pTransfer
        .use()
        .f4('uShares', fixedShare, 1 - fixedShare, 0, 0)
        .tex('uLayer', 0, this.layer.tex)
        .tex('uDone', 1, this.layerDone.tex);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
    }

    if (batch.seep.count > 0) {
      this.pSeep
        .use()
        .f2('uSimSize', this.width, this.height)
        .f1('uInvDensityScale', 1 / this.densityScale)
        .tex('uPaper', 0, this.paperTex.tex);
      this.drawStampList(batch.seep);
    }

    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    if (batch.contact.count > 0) {
      this.copyRect(this.layer, bx0, by0, bx1 - bx0, by1 - by0, this.layerDone, bx0, by0);
    }

    const pad = lowBleed ? 4 : Math.round(10 + 28 * this.paper.absorbency);
    const wetBox = {
      x0: Math.max(0, bx0 - pad),
      y0: Math.max(0, by0 - pad),
      x1: Math.min(this.width, bx1 + pad),
      y1: Math.min(this.height, by1 + pad),
    };
    if (!lowBleed) {
      this.markWet(wetBox, 0.55 + 1.1 * this.paper.absorbency);
    }
    if (this.stepOpen) {
      this.stepBox = this.stepBox
        ? {
            x0: Math.min(this.stepBox.x0, wetBox.x0),
            y0: Math.min(this.stepBox.y0, wetBox.y0),
            x1: Math.max(this.stepBox.x1, wetBox.x1),
            y1: Math.max(this.stepBox.y1, wetBox.y1),
          }
        : wetBox;
    }
  }

  private drawStampList(list: StampList) {
    const gl = this.gl;
    gl.bindVertexArray(this.stampVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.stampBuf);
    gl.bufferData(gl.ARRAY_BUFFER, list.view, gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, list.count);
    gl.bindVertexArray(null);
  }

  simulate(dt: number) {
    if (this.liveCount === 0 || !this.paperTex) return;
    this.simClock += Math.min(Math.max(0, dt), 0.04);
    if (this.simClock < this.stepDT) return;
    this.simClock = 0;
    this.simAge += Math.min(Math.max(dt, this.stepDT), 0.04);

    const rects: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (let ty = 0; ty < this.tilesY; ty++) {
      let tx = 0;
      while (tx < this.tilesX) {
        if (this.tileUntil[ty * this.tilesX + tx] <= 0) {
          tx++;
          continue;
        }
        const start = tx;
        while (tx < this.tilesX && this.tileUntil[ty * this.tilesX + tx] > 0) tx++;
        rects.push({
          x0: start * this.tileSize,
          y0: ty * this.tileSize,
          x1: Math.min(this.width, tx * this.tileSize),
          y1: Math.min(this.height, (ty + 1) * this.tileSize),
        });
      }
    }

    // Run at most 1 lightweight diffusion step per frame for predictable 60/120Hz responsiveness.
    this.runStep(false, rects);
    this.cur = 1 - this.cur;

    const retired: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (let ty = 0; ty < this.tilesY; ty++) {
      for (let tx = 0; tx < this.tilesX; tx++) {
        const i = ty * this.tilesX + tx;
        if (this.tileUntil[i] > 0 && this.simAge >= this.tileUntil[i]) {
          this.tileUntil[i] = 0;
          this.liveCount--;
          retired.push({
            x0: tx * this.tileSize,
            y0: ty * this.tileSize,
            x1: Math.min(this.width, (tx + 1) * this.tileSize),
            y1: Math.min(this.height, (ty + 1) * this.tileSize),
          });
        }
      }
    }
    if (retired.length > 0) {
      this.runStep(true, retired);
      for (const b of retired) {
        this.copyRect(this.wet[1 - this.cur], b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, this.wet[this.cur], b.x0, b.y0);
        this.copyRect(this.dry[1 - this.cur], b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, this.dry[this.cur], b.x0, b.y0);
      }
    }
  }

  /** Settles any wet ink immediately (used when restoring an inactive sheet's strokes). */
  settleAll() {
    if (this.liveCount === 0 || !this.paperTex) return;
    const rects: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (let ty = 0; ty < this.tilesY; ty++) {
      for (let tx = 0; tx < this.tilesX; tx++) {
        const i = ty * this.tilesX + tx;
        if (this.tileUntil[i] > 0) {
          this.tileUntil[i] = 0;
          rects.push({
            x0: tx * this.tileSize,
            y0: ty * this.tileSize,
            x1: Math.min(this.width, (tx + 1) * this.tileSize),
            y1: Math.min(this.height, (ty + 1) * this.tileSize),
          });
        }
      }
    }
    this.liveCount = 0;
    if (rects.length > 0) {
      this.runStep(true, rects);
      this.cur = 1 - this.cur;
      for (const b of rects) {
        this.copyRect(this.wet[this.cur], b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, this.wet[1 - this.cur], b.x0, b.y0);
        this.copyRect(this.dry[this.cur], b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, this.dry[1 - this.cur], b.x0, b.y0);
      }
    }
  }

  private runStep(settle: boolean, rects: { x0: number; y0: number; x1: number; y1: number }[]) {
    if (!this.paperTex || rects.length === 0) return;
    const gl = this.gl;
    const absorb = this.paper.absorbency;
    const evap = 0.85;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pairFBOs[1 - this.cur]);
    gl.viewport(0, 0, this.width, this.height);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.emptyVAO);
    this.pStep
      .use()
      .f4('uA', 0.08 * Math.pow(absorb, 1.15), 0.78, 0.28, evap * this.stepDT)
      .f4('uB', (0.35 + 1.5 * evap) * this.stepDT, settle ? 1 : 0, 3.0, this.densityScale)
      .tex('uWet', 0, this.wet[this.cur].tex)
      .tex('uDry', 1, this.dry[this.cur].tex)
      .tex('uPaper', 2, this.paperTex.tex);
    gl.enable(gl.SCISSOR_TEST);
    for (const r of rects) {
      gl.scissor(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  render(bare = false, targetFbo: WebGLFramebuffer | null = null, flipY = true) {
    if (!this.paperTex || !this.bgTex || this.wet.length === 0) return;
    if (this.bgDirty && !bare) this.bakeBackground();
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.emptyVAO);
    this.pComposite
      .use()
      .f2('uViewSize', this.width, this.height)
      .f4('uMisc', this.darkMode ? 1 : 0, bare ? 1 : 0, flipY ? 1 : 0, this.densityScale)
      .tex('uWet', 0, this.wet[this.cur].tex)
      .tex('uDry', 1, this.dry[this.cur].tex)
      .tex('uBg', 2, this.bgTex.tex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  exportImageData(withPaper: boolean): ImageData | null {
    if (!this.width || !this.height) return null;
    const gl = this.gl;
    const target = this.makeTarget(this.width, this.height, true);
    this.render(!withPaper, target.fbo, false);
    const pixels = new Uint8ClampedArray(this.width * this.height * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.readPixels(0, 0, this.width, this.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.disposeTarget(target);
    return new ImageData(pixels, this.width, this.height);
  }

  dispose() {
    this.disposeSheet();
    if (this.copyTex) this.gl.deleteTexture(this.copyTex);
    this.pPaper.dispose();
    this.pBakeBg.dispose();
    this.pStamp.dispose();
    this.pSeep.dispose();
    this.pTransfer.dispose();
    this.pStep.dispose();
    this.pComposite.dispose();
    this.gl.deleteVertexArray(this.emptyVAO);
    this.gl.deleteVertexArray(this.stampVAO);
    this.gl.deleteBuffer(this.stampBuf);
    this.gl.deleteBuffer(this.cornerBuf);
  }
}
