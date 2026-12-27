// Clean-room WebGL2 dual-layer comic line-art & lasso-fill brush engine.
//
// Five artist-focused line brushes with distinct tip geometry & texture:
// - pencil   : textured graphite grain (light = thin & faint, heavy = thick & dark)
// - ink      : smooth tapered hard-edge studio ink pen (G-pen feel)
// - dryink   : comic dry-ink texture with organic edge breaks
// - chisel   : angled flat nib (thin horizontal, broad vertical, crisp corners)
// - airbrush : soft Gaussian-falloff spray for smooth shading & gradients
//
// Plus `lasso` (closed-contour fill onto bottom color layer) and `eraser`.

export type ComicBrushCategory = 'line' | 'color' | 'eraser';
export type ComicBrushId = 'pencil' | 'ink' | 'dryink' | 'chisel' | 'airbrush' | 'lasso' | 'eraser';
export type StabilizerLevel = 'off' | 'light' | 'strong';

export type ComicBrushPreset = {
  id: ComicBrushId;
  label: string;
  desc: string;
  category: ComicBrushCategory;
  shaderKind: number; // 0=ink, 1=airbrush, 2=pencil, 3=dryink, 4=lasso, 5=chisel, 6=eraser
  baseWidth: number;
  minWidthRatio: number;
  minAlpha: number;
  maxAlpha: number;
  widthExp: number;
  alphaExp: number;
  taperOut: boolean;
  leashMul: number;
};

export const COMIC_BRUSHES: ComicBrushPreset[] = [
  {
    id: 'pencil',
    label: '纹理铅笔',
    desc: '起稿最友好：带纸面颗粒，轻画浅细、重画浓粗',
    category: 'line',
    shaderKind: 2,
    baseWidth: 5.5,
    minWidthRatio: 0.24,
    minAlpha: 0.15,
    maxAlpha: 0.94,
    widthExp: 1.22,
    alphaExp: 1.15,
    taperOut: true,
    leashMul: 0.3,
  },
  {
    id: 'ink',
    label: '顺滑墨线',
    desc: '主力勾线：边缘锐利干净，压感粗细变化大且收笔出锋',
    category: 'line',
    shaderKind: 0,
    baseWidth: 7.5,
    minWidthRatio: 0.1,
    minAlpha: 0.42,
    maxAlpha: 1.0,
    widthExp: 1.38,
    alphaExp: 0.95,
    taperOut: true,
    leashMul: 0.6,
  },
  {
    id: 'dryink',
    label: '干墨肌理',
    desc: '美漫质感：边缘带干墨微破边，快划有自然飞白',
    category: 'line',
    shaderKind: 3,
    baseWidth: 11.0,
    minWidthRatio: 0.16,
    minAlpha: 0.3,
    maxAlpha: 0.98,
    widthExp: 1.3,
    alphaExp: 1.05,
    taperOut: true,
    leashMul: 0.75,
  },
  {
    id: 'chisel',
    label: '斜角扁笔',
    desc: '结构硬朗：扁平斜切笔尖，横细竖粗、转角自带棱角',
    category: 'line',
    shaderKind: 5,
    baseWidth: 14.0,
    minWidthRatio: 0.35,
    minAlpha: 0.55,
    maxAlpha: 1.0,
    widthExp: 1.1,
    alphaExp: 0.9,
    taperOut: false,
    leashMul: 0.15,
  },
  {
    id: 'airbrush',
    label: '柔边喷枪',
    desc: '柔和过渡：中心实、边缘羽化散开，适合明暗渐变与光晕',
    category: 'line',
    shaderKind: 1,
    baseWidth: 28.0,
    minWidthRatio: 0.45,
    minAlpha: 0.08,
    maxAlpha: 0.52,
    widthExp: 1.05,
    alphaExp: 1.25,
    taperOut: false,
    leashMul: 0.1,
  },
  {
    id: 'lasso',
    label: '套索填色',
    desc: '画颜色轮廓，收笔首尾相连自动填充底层色块',
    category: 'color',
    shaderKind: 4,
    baseWidth: 2.0,
    minWidthRatio: 1.0,
    minAlpha: 1.0,
    maxAlpha: 1.0,
    widthExp: 1.0,
    alphaExp: 1.0,
    taperOut: false,
    leashMul: 0,
  },
  {
    id: 'eraser',
    label: '橡皮',
    desc: '擦除所选图层的笔迹',
    category: 'eraser',
    shaderKind: 6,
    baseWidth: 24.0,
    minWidthRatio: 0.55,
    minAlpha: 0.95,
    maxAlpha: 1.0,
    widthExp: 1.0,
    alphaExp: 0.8,
    taperOut: false,
    leashMul: 0.15,
  },
];

export type TargetLayer = 'line' | 'color';
export type EraserScope = 'active' | 'line' | 'color' | 'both';

export type ComicSample = {
  nx: number;
  ny: number;
  pressure: number;
  time: number;
  isPencil: boolean;
};

export type ComicStrokeRecord = {
  brushId: ComicBrushId;
  layer: TargetLayer | 'both';
  colorRgb: [number, number, number];
  widthScale: number;
  opacityScale: number;
  stabilizer?: StabilizerLevel;
  seed: number;
  samples: ComicSample[];
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const hypot = Math.hypot;

export function parseHexRgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [0.07, 0.07, 0.07];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// ---------------------------------------------------------------------------
// Stamp Packing & Physics
// ---------------------------------------------------------------------------

export const COMIC_STAMP_FLOATS = 16;

export class ComicStampList {
  data = new Float32Array(COMIC_STAMP_FLOATS * 128);
  count = 0;

  push(v: ArrayLike<number>) {
    if ((this.count + 1) * COMIC_STAMP_FLOATS > this.data.length) {
      const next = new Float32Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    this.data.set(v, this.count * COMIC_STAMP_FLOATS);
    this.count++;
  }

  clear() {
    this.count = 0;
  }

  get view() {
    return this.data.subarray(0, this.count * COMIC_STAMP_FLOATS);
  }
}

export type ComicStampBatch = {
  stamps: ComicStampList;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

export class ComicBrushEngine {
  isActive = false;
  simW = 1;
  simH = 1;

  private preset: ComicBrushPreset = COMIC_BRUSHES[1];
  private widthScale = 1;
  private opacityScale = 1;
  private stabilizer: StabilizerLevel = 'light';
  private seed = 0.5;

  private rootX = 0;
  private rootY = 0;
  private tipX = 0;
  private tipY = 0;
  private width = 4;
  private alpha = 1;
  private press = 0;
  private speed = 0;
  private momentum = 0;
  private headX = 1;
  private headY = 0;
  private axisX = 1;
  private axisY = 0;
  private distance = 0;
  private lastTime = 0;
  private startTime = 0;
  private isPencil = false;
  private lastSample: ComicSample | null = null;

  private list = new ComicStampList();
  private spare = new ComicStampList();
  private minX = Infinity;
  private minY = Infinity;
  private maxX = -Infinity;
  private maxY = -Infinity;
  private scratch = new Float32Array(COMIC_STAMP_FLOATS);

  configure(opts: {
    preset: ComicBrushPreset;
    widthScale: number;
    opacityScale: number;
    stabilizer?: StabilizerLevel;
    simW: number;
    simH: number;
  }) {
    this.preset = opts.preset;
    this.widthScale = opts.widthScale;
    this.opacityScale = opts.opacityScale;
    this.stabilizer = opts.stabilizer ?? 'light';
    this.simW = Math.max(1, opts.simW);
    this.simH = Math.max(1, opts.simH);
  }

  private get refScale() {
    return Math.max(0.6, Math.min(this.simW, this.simH) / 700);
  }

  private get maxWidthPx() {
    return Math.max(1.2, this.preset.baseWidth * this.widthScale * this.refScale);
  }

  takeBatch(): ComicStampBatch {
    const out: ComicStampBatch = {
      stamps: this.list,
      minX: this.minX,
      minY: this.minY,
      maxX: this.maxX,
      maxY: this.maxY,
    };
    this.list = this.spare;
    this.list.clear();
    this.spare = out.stamps;
    this.minX = Infinity;
    this.minY = Infinity;
    this.maxX = -Infinity;
    this.maxY = -Infinity;
    return out;
  }

  private computeWidthAndAlpha(s: ComicSample, speedPx: number): { w: number; a: number; pNorm: number } {
    const p = this.preset;
    let pNorm: number;
    if (s.isPencil) {
      pNorm = clamp(s.pressure / 0.82, 0.02, 1);
    } else {
      const speedN = clamp(speedPx / (1500 * this.refScale), 0, 1);
      const ease = Math.min(1, Math.max((s.time - this.startTime) / 0.1, this.distance / (0.25 * this.maxWidthPx)));
      pNorm = clamp((0.68 - 0.36 * speedN) * (0.35 + 0.65 * ease), 0.15, 0.92);
    }

    const wCurve = Math.pow(pNorm, p.widthExp);
    const aCurve = Math.pow(pNorm, p.alphaExp);
    const speedLift = p.taperOut ? 1 - 0.2 * clamp(speedPx / (1800 * this.refScale), 0, 1) : 1;
    const w = this.maxWidthPx * (p.minWidthRatio + (1 - p.minWidthRatio) * wCurve) * speedLift;
    const a = clamp((p.minAlpha + (p.maxAlpha - p.minAlpha) * aCurve) * this.opacityScale, 0.02, 1);
    return { w: Math.max(0.7, w), a, pNorm };
  }

  begin(s: ComicSample, seed: number) {
    this.isActive = true;
    this.isPencil = s.isPencil;
    this.seed = seed;
    const sx = s.nx * this.simW;
    const sy = s.ny * this.simH;
    this.rootX = sx;
    this.rootY = sy;
    this.startTime = s.time;
    this.lastTime = s.time;
    this.speed = 0;
    this.momentum = 0;
    this.distance = 0;
    this.headX = 1;
    this.headY = 0;
    this.lastSample = { ...s };

    const { w, a, pNorm } = this.computeWidthAndAlpha(s, 0);
    this.width = w;
    this.alpha = a;
    this.press = pNorm;
    const initLeash = w * this.preset.leashMul * 0.6;
    this.tipX = sx - 0.6 * initLeash;
    this.tipY = sy - 0.8 * initLeash;
    this.axisX = 0.6;
    this.axisY = 0.8;
    this.emit(this.rootX, this.rootY, this.tipX, this.tipY, this.width, this.alpha, this.press, 0);
  }

  move(s: ComicSample) {
    if (!this.isActive) return;
    const rawDt = s.time - this.lastTime;
    const hasTime = rawDt > 0.0004;
    const dt = hasTime ? Math.min(0.05, rawDt) : 1 / 120;
    if (s.time > this.lastTime) this.lastTime = s.time;
    this.lastSample = { ...s };

    const targetX = s.nx * this.simW;
    const targetY = s.ny * this.simH;

    // Gentle hand stabilizer (off=0ms, light=5ms, strong=13ms) smooths micro-jitters on curved lines
    const stabTau =
      this.preset.category === 'eraser' || this.stabilizer === 'off'
        ? 0
        : this.stabilizer === 'strong'
          ? 0.013
          : 0.005;
    let px = targetX;
    let py = targetY;
    if (stabTau > 0) {
      const kPos = 1 - Math.exp(-dt / stabTau);
      px = this.rootX + (targetX - this.rootX) * kPos;
      py = this.rootY + (targetY - this.rootY) * kPos;
    }

    const sx = px - this.rootX;
    const sy = py - this.rootY;
    const segLen = hypot(sx, sy);

    if (hasTime && segLen > 0.1) {
      this.speed += (segLen / dt - this.speed) * 0.35;
    }

    const { w: targetW, a: targetA, pNorm } = this.computeWidthAndAlpha(s, this.speed);
    const k = 1 - Math.exp(-dt / 0.005);
    const newW = this.width + (targetW - this.width) * k;
    const newA = this.alpha + (targetA - this.alpha) * k;
    this.press += (pNorm - this.press) * k;

    const leash = newW * this.preset.leashMul;
    let newTipX = this.tipX;
    let newTipY = this.tipY;
    const bx = newTipX - px;
    const by = newTipY - py;
    const bl = hypot(bx, by);
    if (bl > leash && bl > 1e-4) {
      newTipX = px + (bx / bl) * leash;
      newTipY = py + (by / bl) * leash;
    }

    if (segLen > 0.25) {
      this.headX = sx / segLen;
      this.headY = sy / segLen;
      // Airbrush & chisel benefit from dense spacing so soft gradients & angled edges stay smooth
      const spacingMul = this.preset.shaderKind === 1 || this.preset.shaderKind === 5 ? 0.08 : 0.12;
      const spacing = Math.max(0.65, Math.min(this.width, newW) * spacingMul);
      const count = Math.max(1, Math.ceil(segLen / spacing));
      const distStep = segLen / count;
      for (let i = 1; i <= count; i++) {
        const t = i / count;
        const rx = this.rootX + sx * t;
        const ry = this.rootY + sy * t;
        const tx = this.tipX + (newTipX - this.tipX) * t;
        const ty = this.tipY + (newTipY - this.tipY) * t;
        const w = this.width + (newW - this.width) * t;
        const a = this.alpha + (newA - this.alpha) * t;
        this.distance += distStep;
        this.emit(rx, ry, tx, ty, w, a, this.press, this.speed);
      }
      this.rootX = px;
      this.rootY = py;
      this.tipX = newTipX;
      this.tipY = newTipY;
      this.width = newW;
      this.alpha = newA;
    } else {
      const grew = newW > this.width + 0.5 || newA > this.alpha + 0.05;
      this.tipX = newTipX;
      this.tipY = newTipY;
      if (hasTime) this.speed *= Math.pow(0.86, dt * 120);
      if (grew) {
        this.width = newW;
        this.alpha = newA;
        this.emit(px, py, newTipX, newTipY, newW, newA, this.press, this.speed);
      }
    }

    this.momentum = Math.max(this.speed, this.momentum * Math.exp(-dt / 0.1));
  }

  end() {
    if (!this.isActive) return;
    // Catch up stabilizer tail smoothly to where the pen lifted
    const held = this.lastSample;
    if (held && this.stabilizer !== 'off') {
      const tx = held.nx * this.simW;
      const ty = held.ny * this.simH;
      const rem = hypot(tx - this.rootX, ty - this.rootY);
      if (rem > 0.8) {
        const steps = clamp(Math.ceil(rem / 2), 2, 8);
        const sx = tx - this.rootX;
        const sy = ty - this.rootY;
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const rx = this.rootX + sx * t;
          const ry = this.rootY + sy * t;
          this.emit(rx, ry, this.tipX + sx * t * 0.6, this.tipY + sy * t * 0.6, this.width, this.alpha, this.press, this.speed);
        }
        this.rootX = tx;
        this.rootY = ty;
      }
    }

    if (this.preset.taperOut && this.distance > 1.5) {
      const w = this.width;
      const carry = Math.min(w * 1.45, this.momentum * 0.02 * this.refScale);
      if (carry > 1.2) {
        const count = clamp(Math.ceil(carry / Math.max(0.65, w * 0.1)), 3, 16);
        const stepLen = carry / count;
        let rx = this.rootX;
        let ry = this.rootY;
        let tx = this.tipX;
        let ty = this.tipY;
        for (let i = 1; i <= count; i++) {
          const f = Math.max(0.06, Math.pow(1 - i / count, 1.3));
          const wi = w * f;
          const ai = this.alpha * Math.max(0.15, f);
          rx += this.headX * stepLen;
          ry += this.headY * stepLen;
          const bx = tx - rx;
          const by = ty - ry;
          const bl = hypot(bx, by);
          const leash = wi * this.preset.leashMul;
          if (bl > leash && bl > 1e-4) {
            tx = rx + (bx / bl) * leash;
            ty = ry + (by / bl) * leash;
          }
          this.distance += stepLen;
          this.emit(rx, ry, tx, ty, wi, ai, this.press * f, this.momentum);
        }
      }
    }
    this.isActive = false;
  }

  cancel() {
    this.isActive = false;
    this.takeBatch();
  }

  private emit(rx: number, ry: number, tx: number, ty: number, w: number, a: number, press: number, speedPx: number) {
    const rootR = Math.max(0.45, w * 0.5);
    const tipR = this.preset.taperOut ? Math.max(0.35, w * 0.1) : rootR * 0.9;
    const dx = rx - tx;
    const dy = ry - ty;
    const dl = hypot(dx, dy);
    if (dl > 0.4) {
      this.axisX = dx / dl;
      this.axisY = dy / dl;
    }
    const pad = rootR + 4;
    this.minX = Math.min(this.minX, rx - pad, tx - pad);
    this.minY = Math.min(this.minY, ry - pad, ty - pad);
    this.maxX = Math.max(this.maxX, rx + pad, tx + pad);
    this.maxY = Math.max(this.maxY, ry + pad, ty + pad);

    const speedN = clamp(speedPx / (1800 * this.refScale), 0, 1);
    const s = this.scratch;
    s[0] = tx;
    s[1] = ty;
    s[2] = rx;
    s[3] = ry;
    s[4] = tipR;
    s[5] = rootR;
    s[6] = a;
    s[7] = this.distance;
    s[8] = this.preset.shaderKind;
    s[9] = this.seed;
    s[10] = this.axisX;
    s[11] = this.axisY;
    s[12] = press;
    s[13] = speedN;
    s[14] = this.refScale;
    s[15] = 0;
    this.list.push(s);
  }
}

// ---------------------------------------------------------------------------
// WebGL2 Dual-Layer Renderer (RGBA8)
// ---------------------------------------------------------------------------

const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUV;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const STAMP_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aTipRoot;
layout(location = 1) in vec4 aRadii;
layout(location = 2) in vec4 aMisc;
layout(location = 3) in vec4 aExtra;
layout(location = 4) in vec2 aCorner;
uniform vec2 uSimSize;
flat out vec4 sTipRoot;
flat out vec4 sRadii;
flat out vec4 sMisc;
flat out vec4 sExtra;
void main() {
  vec2 lo = min(aTipRoot.xy - aRadii.x, aTipRoot.zw - aRadii.y) - 4.0;
  vec2 hi = max(aTipRoot.xy + aRadii.x, aTipRoot.zw + aRadii.y) + 4.0;
  vec2 px = mix(lo, hi, aCorner);
  sTipRoot = aTipRoot;
  sRadii = aRadii;
  sMisc = aMisc;
  sExtra = aExtra;
  gl_Position = vec4(px / uSimSize * 2.0 - 1.0, 0.0, 1.0);
}`;

const STAMP_FS = `#version 300 es
precision highp float;
flat in vec4 sTipRoot;
flat in vec4 sRadii;
flat in vec4 sMisc;
flat in vec4 sExtra;
uniform vec3 uColor;
out vec4 outColor;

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

void main() {
  vec2 p = gl_FragCoord.xy;
  float kind = sMisc.x;
  float alpha = sRadii.z;
  float press = sExtra.x;
  float speedN = sExtra.y;
  float refScale = max(0.6, sExtra.z);

  float cov = 0.0;
  if (kind < 0.5) {
    // 0: 顺滑墨线 — crisp studio ink pen
    float d = teardropSDF(p, sTipRoot.xy, sTipRoot.zw, sRadii.x, sRadii.y);
    cov = 1.0 - smoothstep(-0.6, 0.6, d);
  } else if (kind < 1.5) {
    // 1: 柔边喷枪 — smooth Gaussian radial falloff, zero hard border
    float dist = length(p - sTipRoot.zw);
    float rNorm = clamp(dist / max(sRadii.y, 1.0), 0.0, 1.0);
    cov = exp(-3.4 * rNorm * rNorm) * (1.0 - smoothstep(0.65, 1.0, rNorm));
  } else if (kind < 2.5) {
    // 2: 纹理铅笔 — graphite paper-tooth grain
    float d = teardropSDF(p, sTipRoot.xy, sTipRoot.zw, sRadii.x, sRadii.y);
    float edge = 1.0 - smoothstep(-0.85, 0.85, d);
    float tooth = 0.58 * vnoise(p / (1.3 * refScale)) + 0.42 * vnoise(p / (0.55 * refScale) + 19.3);
    float fill = smoothstep(0.58 - 0.42 * press, 0.86 - 0.34 * press, tooth);
    cov = edge * mix(0.32, 1.0, fill);
  } else if (kind < 3.5) {
    // 3: 干墨肌理 — comic dry-ink edge breaks + coherent bristle tooth
    float d = teardropSDF(p, sTipRoot.xy, sTipRoot.zw, sRadii.x, sRadii.y);
    float tooth = vnoise(p / (1.5 * refScale));
    float edge = 1.0 - smoothstep(-0.75, 0.75, d + (tooth - 0.5) * 1.8 * refScale);
    vec2 axis = sMisc.zw;
    float lat = dot(p - sTipRoot.zw, vec2(-axis.y, axis.x)) / max(sRadii.y, 0.5);
    float along = sRadii.w + dot(p - sTipRoot.zw, axis);
    float hairs = 6.5 + sRadii.y * 0.42;
    float hair = 0.6 * vnoise(vec2(lat * hairs + sMisc.y * 31.0, along * 0.01))
               + 0.4 * vnoise(vec2(lat * hairs * 3.0 + sMisc.y * 11.0, along * 0.03));
    float dry = clamp((1.0 - press) * 0.35 + speedN * 0.48, 0.0, 0.78);
    float edgeBand = smoothstep(0.32 * sRadii.y, -0.2, -d);
    float mask = smoothstep(-0.18 + 0.7 * dry, 0.1 + 0.7 * dry, 0.7 * hair + 0.3 * tooth);
    cov = edge * mix(1.0, mask, max(smoothstep(0.2, 0.55, dry), edgeBand * 0.7));
  } else if (kind < 5.5 && kind > 4.5) {
    // 5: 斜角扁笔 — 35° angled chisel nib (thin horizontally, broad vertically)
    vec2 rel = p - sTipRoot.zw;
    float c = 0.819; // cos(35 deg)
    float s = 0.574; // sin(35 deg)
    vec2 q = vec2(rel.x * c + rel.y * s, (-rel.x * s + rel.y * c) * 3.1);
    float ch = mix(length(q), max(abs(q.x), abs(q.y)), 0.45) - sRadii.y;
    cov = 1.0 - smoothstep(-0.7, 0.7, ch);
  } else {
    // 6: 橡皮
    float d = teardropSDF(p, sTipRoot.xy, sTipRoot.zw, sRadii.x, sRadii.y);
    cov = 1.0 - smoothstep(-0.9, 0.9, d);
  }

  float a = clamp(cov * alpha, 0.0, 1.0);
  outColor = vec4(uColor * a, a);
}`;

const COMMIT_FS = `#version 300 es
precision highp float;
uniform sampler2D uActive;
out vec4 outColor;
void main() {
  outColor = texelFetch(uActive, ivec2(gl_FragCoord.xy), 0);
}`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
uniform sampler2D uColorTex;
uniform sampler2D uLineTex;
uniform sampler2D uActive;
uniform vec2 uViewSize;
uniform vec4 uFlags;
out vec4 outColor;

vec4 over(vec4 fg, vec4 bg) {
  return fg + bg * (1.0 - fg.a);
}

void main() {
  float fy = uFlags.y > 0.5 ? (uViewSize.y - gl_FragCoord.y) : gl_FragCoord.y;
  ivec2 p = clamp(ivec2(gl_FragCoord.x, fy), ivec2(0), ivec2(uViewSize) - 1);

  vec4 col = uFlags.z > 0.5 ? vec4(0.0) : texelFetch(uColorTex, p, 0);
  vec4 lin = uFlags.w > 0.5 ? vec4(0.0) : texelFetch(uLineTex, p, 0);
  vec4 act = texelFetch(uActive, p, 0);

  int m = int(uFlags.x + 0.5);
  if (m == 1) col = over(act, col);
  else if (m == 2) lin = over(act, lin);
  else if (m == 3) col *= (1.0 - act.a);
  else if (m == 4) lin *= (1.0 - act.a);
  else if (m == 5) {
    col *= (1.0 - act.a);
    lin *= (1.0 - act.a);
  }

  outColor = over(lin, col);
}`;

type GL = WebGL2RenderingContext;

type Target = {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  width: number;
  height: number;
  bytes: number;
};

type UndoEntry = {
  layer: TargetLayer | 'both';
  x0: number;
  y0: number;
  w: number;
  h: number;
  lineSnap?: Target;
  colorSnap?: Target;
};

function compileShader(gl: GL, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`Shader error: ${info}`);
  }
  return s;
}

class Program {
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

  f2(name: string, x: number, y: number) {
    this.gl.uniform2f(this.loc(name), x, y);
    return this;
  }

  f3(name: string, x: number, y: number, z: number) {
    this.gl.uniform3f(this.loc(name), x, y, z);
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

export class WebGLMangaRenderer {
  readonly gl: GL;
  private pStamp: Program;
  private pCommit: Program;
  private pComposite: Program;
  private emptyVAO: WebGLVertexArrayObject;
  private stampVAO: WebGLVertexArrayObject;
  private stampBuf: WebGLBuffer;
  private cornerBuf: WebGLBuffer;

  width = 0;
  height = 0;
  private colorTex: Target | null = null;
  private lineTex: Target | null = null;
  private activeTex: Target | null = null;
  private lassoCanvas: HTMLCanvasElement | null = null;

  private activeMode = 0;
  private activeColor: [number, number, number] = [0.07, 0.07, 0.07];
  private activeBox: { x0: number; y0: number; x1: number; y1: number } | null = null;

  private undoStack: UndoEntry[] = [];
  private redoStack: UndoEntry[] = [];
  private undoBytes = 0;
  private readonly maxUndo = 60;
  private readonly undoBudget = 96 << 20;

  hideColorLayer = false;
  hideLineLayer = false;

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

    this.pStamp = new Program(gl, STAMP_VS, STAMP_FS);
    this.pCommit = new Program(gl, FULLSCREEN_VS, COMMIT_FS);
    this.pComposite = new Program(gl, FULLSCREEN_VS, COMPOSITE_FS);

    this.emptyVAO = gl.createVertexArray()!;
    this.stampVAO = gl.createVertexArray()!;
    this.stampBuf = gl.createBuffer()!;
    this.cornerBuf = gl.createBuffer()!;

    gl.bindVertexArray(this.stampVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.stampBuf);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, COMIC_STAMP_FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  private makeTarget(w: number, h: number): Target {
    const gl = this.gl;
    const width = Math.max(1, Math.round(w));
    const height = Math.max(1, Math.round(h));
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fbo, width, height, bytes: width * height * 4 };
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

  private clearHistory() {
    for (const u of [...this.undoStack, ...this.redoStack]) {
      this.disposeTarget(u.lineSnap);
      this.disposeTarget(u.colorSnap);
    }
    this.undoStack = [];
    this.redoStack = [];
    this.undoBytes = 0;
  }

  private disposeTextures() {
    this.disposeTarget(this.colorTex);
    this.disposeTarget(this.lineTex);
    this.disposeTarget(this.activeTex);
    this.colorTex = null;
    this.lineTex = null;
    this.activeTex = null;
    this.clearHistory();
  }

  resize(w: number, h: number) {
    const maxTex = (this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number) || 4096;
    const nw = Math.max(1, Math.min(maxTex, Math.round(w)));
    const nh = Math.max(1, Math.min(maxTex, Math.round(h)));
    if (nw === this.width && nh === this.height && this.lineTex) return false;
    this.disposeTextures();
    this.width = nw;
    this.height = nh;
    this.colorTex = this.makeTarget(nw, nh);
    this.lineTex = this.makeTarget(nw, nh);
    this.activeTex = this.makeTarget(nw, nh);
    this.clearTarget(this.colorTex);
    this.clearTarget(this.lineTex);
    this.clearTarget(this.activeTex);
    return true;
  }

  clearAllLayers() {
    if (this.colorTex) this.clearTarget(this.colorTex);
    if (this.lineTex) this.clearTarget(this.lineTex);
    if (this.activeTex) this.clearTarget(this.activeTex);
    this.activeMode = 0;
    this.activeBox = null;
    this.clearHistory();
  }

  beginStroke(layer: TargetLayer | 'both', isEraser: boolean, rgb: [number, number, number]) {
    if (!this.activeTex) return;
    this.clearTarget(this.activeTex);
    this.activeBox = null;
    this.activeColor = rgb;
    if (isEraser) {
      this.activeMode = layer === 'both' ? 5 : layer === 'line' ? 4 : 3;
    } else {
      this.activeMode = layer === 'line' ? 2 : 1;
    }
  }

  applyBatch(batch: ComicStampBatch) {
    if (batch.stamps.count === 0 || !this.activeTex || this.activeMode === 0) return;
    const gl = this.gl;
    const bx0 = Math.max(0, Math.floor(batch.minX) - 2);
    const by0 = Math.max(0, Math.floor(batch.minY) - 2);
    const bx1 = Math.min(this.width, Math.ceil(batch.maxX) + 2);
    const by1 = Math.min(this.height, Math.ceil(batch.maxY) + 2);
    if (bx1 <= bx0 || by1 <= by0) return;

    this.activeBox = this.activeBox
      ? {
          x0: Math.min(this.activeBox.x0, bx0),
          y0: Math.min(this.activeBox.y0, by0),
          x1: Math.max(this.activeBox.x1, bx1),
          y1: Math.max(this.activeBox.y1, by1),
        }
      : { x0: bx0, y0: by0, x1: bx1, y1: by1 };

    gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.activeTex.fbo);
    gl.viewport(0, 0, this.width, this.height);

    this.pStamp
      .use()
      .f2('uSimSize', this.width, this.height)
      .f3('uColor', this.activeColor[0], this.activeColor[1], this.activeColor[2]);

    gl.bindVertexArray(this.stampVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.stampBuf);
    gl.bufferData(gl.ARRAY_BUFFER, batch.stamps.view, gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, batch.stamps.count);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  commitStroke(recordUndo = true) {
    const b = this.activeBox;
    const m = this.activeMode;
    this.activeMode = 0;
    this.activeBox = null;
    if (!b || m === 0 || !this.activeTex || !this.lineTex || !this.colorTex || b.x1 <= b.x0 || b.y1 <= b.y0) {
      if (this.activeTex) this.clearTarget(this.activeTex);
      return;
    }

    const w = b.x1 - b.x0;
    const h = b.y1 - b.y0;
    const touchesColor = m === 1 || m === 3 || m === 5;
    const touchesLine = m === 2 || m === 4 || m === 5;
    const layerTag: TargetLayer | 'both' = touchesColor && touchesLine ? 'both' : touchesLine ? 'line' : 'color';

    if (recordUndo) {
      for (const r of this.redoStack) {
        this.undoBytes -= (r.lineSnap?.bytes ?? 0) + (r.colorSnap?.bytes ?? 0);
        this.disposeTarget(r.lineSnap);
        this.disposeTarget(r.colorSnap);
      }
      this.redoStack = [];
      const entry: UndoEntry = { layer: layerTag, x0: b.x0, y0: b.y0, w, h };
      if (touchesLine) {
        entry.lineSnap = this.makeTarget(w, h);
        this.copyRect(this.lineTex, b.x0, b.y0, w, h, entry.lineSnap, 0, 0);
        this.undoBytes += entry.lineSnap.bytes;
      }
      if (touchesColor) {
        entry.colorSnap = this.makeTarget(w, h);
        this.copyRect(this.colorTex, b.x0, b.y0, w, h, entry.colorSnap, 0, 0);
        this.undoBytes += entry.colorSnap.bytes;
      }
      this.undoStack.push(entry);
      while (this.undoStack.length > this.maxUndo || (this.undoBytes > this.undoBudget && this.undoStack.length > 1)) {
        const old = this.undoStack.shift()!;
        this.undoBytes -= (old.lineSnap?.bytes ?? 0) + (old.colorSnap?.bytes ?? 0);
        this.disposeTarget(old.lineSnap);
        this.disposeTarget(old.colorSnap);
      }
    }

    const gl = this.gl;
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(b.x0, b.y0, w, h);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    if (m >= 3) {
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    } else {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    gl.bindVertexArray(this.emptyVAO);
    this.pCommit.use().tex('uActive', 0, this.activeTex.tex);

    if (touchesColor) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.colorTex.fbo);
      gl.viewport(0, 0, this.width, this.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (touchesLine) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.lineTex.fbo);
      gl.viewport(0, 0, this.width, this.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.clearTarget(this.activeTex);
  }

  cancelStroke() {
    this.activeMode = 0;
    this.activeBox = null;
    if (this.activeTex) this.clearTarget(this.activeTex);
  }

  private swapUndoEntry(e: UndoEntry): UndoEntry {
    const inv: UndoEntry = { layer: e.layer, x0: e.x0, y0: e.y0, w: e.w, h: e.h };
    if (e.lineSnap && this.lineTex) {
      inv.lineSnap = this.makeTarget(e.w, e.h);
      this.copyRect(this.lineTex, e.x0, e.y0, e.w, e.h, inv.lineSnap, 0, 0);
      this.copyRect(e.lineSnap, 0, 0, e.w, e.h, this.lineTex, e.x0, e.y0);
      this.disposeTarget(e.lineSnap);
    }
    if (e.colorSnap && this.colorTex) {
      inv.colorSnap = this.makeTarget(e.w, e.h);
      this.copyRect(this.colorTex, e.x0, e.y0, e.w, e.h, inv.colorSnap, 0, 0);
      this.copyRect(e.colorSnap, 0, 0, e.w, e.h, this.colorTex, e.x0, e.y0);
      this.disposeTarget(e.colorSnap);
    }
    return inv;
  }

  undo(): boolean {
    const e = this.undoStack.pop();
    if (!e) return false;
    const oldB = (e.lineSnap?.bytes ?? 0) + (e.colorSnap?.bytes ?? 0);
    const inv = this.swapUndoEntry(e);
    this.undoBytes += (inv.lineSnap?.bytes ?? 0) + (inv.colorSnap?.bytes ?? 0) - oldB;
    this.redoStack.push(inv);
    return true;
  }

  redo(): boolean {
    const e = this.redoStack.pop();
    if (!e) return false;
    const oldB = (e.lineSnap?.bytes ?? 0) + (e.colorSnap?.bytes ?? 0);
    const inv = this.swapUndoEntry(e);
    this.undoBytes += (inv.lineSnap?.bytes ?? 0) + (inv.colorSnap?.bytes ?? 0) - oldB;
    this.undoStack.push(inv);
    return true;
  }

  commitLassoPolygon(samples: ComicSample[], rgb: [number, number, number], opacityScale: number, recordUndo = true): boolean {
    if (samples.length < 3 || !this.activeTex || !this.colorTex) return false;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const s of samples) {
      const px = s.nx * this.width;
      const py = s.ny * this.height;
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    const bx0 = Math.max(0, Math.floor(minX) - 2);
    const by0 = Math.max(0, Math.floor(minY) - 2);
    const bx1 = Math.min(this.width, Math.ceil(maxX) + 2);
    const by1 = Math.min(this.height, Math.ceil(maxY) + 2);
    const bw = bx1 - bx0;
    const bh = by1 - by0;
    if (bw < 3 || bh < 3) return false;

    const off = this.lassoCanvas ?? (this.lassoCanvas = document.createElement('canvas'));
    if (off.width !== bw || off.height !== bh) {
      off.width = bw;
      off.height = bh;
    }
    const ctx = off.getContext('2d');
    if (!ctx) return false;
    ctx.clearRect(0, 0, bw, bh);
    ctx.beginPath();
    ctx.moveTo(samples[0].nx * this.width - bx0, samples[0].ny * this.height - by0);
    for (let i = 1; i < samples.length; i++) {
      ctx.lineTo(samples[i].nx * this.width - bx0, samples[i].ny * this.height - by0);
    }
    ctx.closePath();
    const r = Math.round(rgb[0] * 255);
    const g = Math.round(rgb[1] * 255);
    const b = Math.round(rgb[2] * 255);
    const a = clamp(opacityScale, 0.03, 1);
    ctx.fillStyle = `rgba(${r},${g},${b},${a})`;
    ctx.fill();

    this.clearTarget(this.activeTex);
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.activeTex.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, bx0, by0, gl.RGBA, gl.UNSIGNED_BYTE, off);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.bindTexture(gl.TEXTURE_2D, null);

    this.activeMode = 1;
    this.activeBox = { x0: bx0, y0: by0, x1: bx1, y1: by1 };
    this.commitStroke(recordUndo);
    return true;
  }

  replayRecords(records: ComicStrokeRecord[], engine: ComicBrushEngine) {
    if (this.colorTex) this.clearTarget(this.colorTex);
    if (this.lineTex) this.clearTarget(this.lineTex);
    if (this.activeTex) this.clearTarget(this.activeTex);
    for (const rec of records) {
      if (!rec.samples.length) continue;
      if (rec.brushId === 'lasso') {
        this.commitLassoPolygon(rec.samples, rec.colorRgb, rec.opacityScale, false);
        continue;
      }
      const preset = COMIC_BRUSHES.find(b => b.id === rec.brushId) ?? COMIC_BRUSHES[1];
      engine.configure({
        preset,
        widthScale: rec.widthScale,
        opacityScale: rec.opacityScale,
        stabilizer: rec.stabilizer ?? 'light',
        simW: this.width,
        simH: this.height,
      });
      this.beginStroke(rec.layer, preset.category === 'eraser', rec.colorRgb);
      engine.begin(rec.samples[0], rec.seed);
      for (let i = 1; i < rec.samples.length; i++) engine.move(rec.samples[i]);
      engine.end();
      const batch = engine.takeBatch();
      if (batch.stamps.count > 0) this.applyBatch(batch);
      this.commitStroke(false);
    }
  }

  render(targetFbo: WebGLFramebuffer | null = null, flipY = true) {
    if (!this.colorTex || !this.lineTex || !this.activeTex) return;
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    if (targetFbo === null) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindVertexArray(this.emptyVAO);
    this.pComposite
      .use()
      .f2('uViewSize', this.width, this.height)
      .f4('uFlags', this.activeMode, flipY ? 1 : 0, this.hideColorLayer ? 1 : 0, this.hideLineLayer ? 1 : 0)
      .tex('uColorTex', 0, this.colorTex.tex)
      .tex('uLineTex', 1, this.lineTex.tex)
      .tex('uActive', 2, this.activeTex.tex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  exportImageData(): ImageData | null {
    if (!this.width || !this.height) return null;
    const gl = this.gl;
    const target = this.makeTarget(this.width, this.height);
    this.clearTarget(target);
    this.render(target.fbo, false);
    const pixels = new Uint8ClampedArray(this.width * this.height * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.readPixels(0, 0, this.width, this.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.disposeTarget(target);
    return new ImageData(pixels, this.width, this.height);
  }

  dispose() {
    this.disposeTextures();
    this.pStamp.dispose();
    this.pCommit.dispose();
    this.pComposite.dispose();
    this.gl.deleteVertexArray(this.emptyVAO);
    this.gl.deleteVertexArray(this.stampVAO);
    this.gl.deleteBuffer(this.stampBuf);
    this.gl.deleteBuffer(this.cornerBuf);
  }
}
