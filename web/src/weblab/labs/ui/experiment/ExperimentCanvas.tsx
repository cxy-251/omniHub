import { useEffect, useRef } from 'react';
import type { ExperimentScene, Ink, Point, SceneShape } from '../../animation/ExperimentScene';
import { scalarColor } from '../../animation/ScalarPalette';
import { Color } from '../../core/cc';
import type { MathExhibitStage } from './MathExhibitStage';
import { pickObservation } from './ObservationFocus';
import { tint } from './WorkbenchTheme';

interface Projection {
  scale: number;
  scaleX: number;
  scaleY: number;
  cx: number;
  cy: number;
  width: number;
  height: number;
  project(p: Point): Point;
  unproject(px: number, py: number): Point;
}

function makeProjection(scene: ExperimentScene, width: number, height: number, padding: number): Projection {
  const padX = padding;
  const padY = Math.min(padding, 20);
  const spanX = Math.max(1e-9, scene.bounds[1] - scene.bounds[0]);
  const spanY = Math.max(1e-9, scene.bounds[3] - scene.bounds[2]);
  const scale = Math.max(0.01, Math.min((width - padX * 2) / spanX, (height - padY * 2) / spanY));
  const cx = (scene.bounds[0] + scene.bounds[1]) / 2;
  const cy = (scene.bounds[2] + scene.bounds[3]) / 2;
  const scaleX = scene.independentAxes ? Math.max(1, width - padX * 2) / spanX : scale;
  const scaleY = scene.independentAxes ? Math.max(1, height - padY * 2) / spanY : scale;
  return {
    scale,
    scaleX,
    scaleY,
    cx,
    cy,
    width,
    height,
    project: (p) => ({
      x: width / 2 + (p.x - cx) * scaleX,
      y: height / 2 - (p.y - cy) * scaleY,
    }),
    unproject: (px, py) => ({
      x: (px - width / 2) / scaleX + cx,
      y: (height / 2 - py) / scaleY + cy,
    }),
  };
}

function shapeColor(s: SceneShape): Color {
  if (s.color) {
    return new Color(s.color[0], s.color[1], s.color[2], (s.color[3] ?? 255) * (s.opacity ?? 1));
  }
  return tint(s.ink ?? 'white', s.opacity ?? 1);
}

function strokePolyline(
  ctx: CanvasRenderingContext2D,
  pts: readonly Point[],
  color: Color,
  width: number,
  alphaScale = 1,
): void {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.strokeStyle = color.toCSS(alphaScale);
  ctx.lineWidth = Math.max(0.5, width);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.stroke();
}

function drawGlowPath(
  ctx: CanvasRenderingContext2D,
  pts: readonly Point[],
  color: Color,
  width: number,
  strength = 0.18,
): void {
  if (pts.length < 2) return;
  strokePolyline(ctx, pts, color, Math.max(10, width + 9), strength);
  strokePolyline(ctx, pts, color, width);
}

function drawTrail(ctx: CanvasRenderingContext2D, pts: readonly Point[], color: Color, width: number): void {
  if (pts.length < 2) return;
  strokePolyline(ctx, pts, color, Math.max(0.75, width * 0.65), 0.45);
  const recent = pts.slice(-192);
  for (let band = 0; band < 4; band++) {
    const start = Math.floor((recent.length * band) / 4);
    const end = Math.floor((recent.length * (band + 1)) / 4) + 1;
    const seg = recent.slice(start, end);
    const alpha = 0.12 + band * 0.25;
    drawGlowPath(ctx, seg, new Color(color.r, color.g, color.b, color.a * alpha), width * (0.5 + band / 6), 0.18);
  }
}

function drawDisc(ctx: CanvasRenderingContext2D, p: Point, radius: number, color: Color, alphaScale = 1): void {
  if (!(radius > 0)) return;
  ctx.beginPath();
  ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color.toCSS(alphaScale);
  ctx.fill();
}

function drawGlossyOrb(ctx: CanvasRenderingContext2D, p: Point, radius: number, color: Color): void {
  drawDisc(ctx, p, radius * 2.1, color, 0.12);
  const grad = ctx.createRadialGradient(
    p.x - radius * 0.32,
    p.y - radius * 0.34,
    Math.max(0.5, radius * 0.1),
    p.x,
    p.y,
    radius,
  );
  grad.addColorStop(0, new Color(250, 253, 255, color.a).toCSS());
  grad.addColorStop(0.35, color.toCSS());
  grad.addColorStop(1, new Color(color.r * 0.42, color.g * 0.42, color.b * 0.42, color.a).toCSS());
  ctx.beginPath();
  ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = new Color(255, 255, 255, Math.round(color.a * 0.4)).toCSS();
  ctx.stroke();
}

function drawRod(
  ctx: CanvasRenderingContext2D,
  a: Point,
  b: Point,
  color: Color,
  width = 9,
  support = false,
): void {
  const shift = (dx: number, dy: number): Point[] => [
    { x: a.x + dx, y: a.y + dy },
    { x: b.x + dx, y: b.y + dy },
  ];
  strokePolyline(ctx, shift(2, 3), new Color(0, 0, 0, 110), width + 6);
  strokePolyline(ctx, [a, b], new Color(48, 62, 82), width + 4);
  strokePolyline(ctx, [a, b], color, width);
  strokePolyline(ctx, shift(0, -2), new Color(234, 242, 255, 190), Math.max(1, width * 0.15));
  for (const p of [a, b]) {
    drawDisc(ctx, p, support ? 7 : Math.max(3, width * 0.55), new Color(48, 62, 82));
    drawDisc(ctx, p, support ? 4 : Math.max(1.5, width * 0.25), new Color(234, 242, 255));
  }
}

function drawVector(ctx: CanvasRenderingContext2D, a: Point, b: Point, color: Color, width = 1.6): void {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 1e-6 || !Number.isFinite(length)) return;
  const ux = (b.x - a.x) / length;
  const uy = (b.y - a.y) / length;
  const size = Math.min(8, Math.max(4, length * 0.28));
  strokePolyline(ctx, [a, b], color, width);
  strokePolyline(
    ctx,
    [
      { x: b.x - ux * size - uy * size * 0.5, y: b.y - uy * size + ux * size * 0.5 },
      b,
      { x: b.x - ux * size + uy * size * 0.5, y: b.y - uy * size - ux * size * 0.5 },
    ],
    color,
    width,
  );
}

function drawRotor(
  ctx: CanvasRenderingContext2D,
  center: Point,
  radius: number,
  color: Color,
  angle: number,
  style: 'disc' | 'shell' | 'ring',
): void {
  if (!(radius > 0)) return;
  if (style !== 'ring') {
    drawDisc(ctx, center, radius, new Color(32, 43, 59));
    drawDisc(ctx, center, radius * 0.88, new Color(color.r * 0.32, color.g * 0.32, color.b * 0.32));
    drawDisc(ctx, center, radius * 0.72, new Color(color.r * 0.46, color.g * 0.46, color.b * 0.46));
    if (style === 'shell') drawDisc(ctx, center, radius * 0.52, new Color(13, 20, 31));
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius * 0.68, 0, Math.PI * 2);
    ctx.strokeStyle = new Color(color.r, color.g, color.b, 115).toCSS();
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
  ctx.strokeStyle = color.toCSS();
  ctx.lineWidth = style === 'ring' ? 3 : 2;
  ctx.stroke();
  const marker = {
    x: center.x + Math.cos(angle) * radius * 0.78,
    y: center.y - Math.sin(angle) * radius * 0.78,
  };
  strokePolyline(ctx, [center, marker], new Color(234, 242, 255, 220), 2);
  drawDisc(ctx, marker, Math.max(2, radius * 0.1), color);
}

function drawMachinedPlate(ctx: CanvasRenderingContext2D, points: readonly Point[], color: Color): void {
  if (points.length < 3) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  const minX = Math.min(...points.map((p) => p.x));
  const maxX = Math.max(...points.map((p) => p.x));
  const minY = Math.min(...points.map((p) => p.y));
  const maxY = Math.max(...points.map((p) => p.y));
  const grad = ctx.createLinearGradient(minX, maxY, maxX, minY);
  grad.addColorStop(0, new Color(24 + color.r * 0.25, 31 + color.g * 0.25, 43 + color.b * 0.25, color.a).toCSS());
  grad.addColorStop(0.72, new Color(24 + color.r * 0.44, 31 + color.g * 0.44, 43 + color.b * 0.44, color.a).toCSS());
  grad.addColorStop(1, new Color(24 + color.r * 0.37, 31 + color.g * 0.37, 43 + color.b * 0.37, color.a).toCSS());
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
  const closed = [...points, points[0]];
  strokePolyline(ctx, closed, new Color(9, 14, 23), 7);
  strokePolyline(ctx, closed, new Color(216, 231, 248), 3.2);
  strokePolyline(ctx, closed, new Color(color.r, color.g, color.b, 220), 1.2);
}

function drawProfiledWheel(
  ctx: CanvasRenderingContext2D,
  center: Point,
  profile: readonly Point[],
  bore: number,
  color: Color,
  strokeScale: number,
): void {
  if (profile.length < 3) return;
  const inner = profile.map((p) => {
    const dx = p.x - center.x;
    const dy = p.y - center.y;
    const r = Math.max(1e-6, Math.hypot(dx, dy));
    return { x: center.x + (dx * bore) / r, y: center.y + (dy * bore) / r };
  });
  for (let i = 0; i < profile.length; i++) {
    const next = (i + 1) % profile.length;
    const a = profile[i];
    const b = profile[next];
    const angle = Math.atan2(center.y - (a.y + b.y) / 2, (a.x + b.x) / 2 - center.x);
    const shade = 0.23 + 0.14 * (1 + Math.sin(angle - Math.PI / 4));
    ctx.beginPath();
    ctx.moveTo(inner[i].x, inner[i].y);
    ctx.lineTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(inner[next].x, inner[next].y);
    ctx.closePath();
    ctx.fillStyle = new Color(22 + color.r * shade, 29 + color.g * shade, 40 + color.b * shade, color.a).toCSS();
    ctx.fill();
  }
  const closed = [...profile, profile[0]];
  const scale = Math.max(0.55, strokeScale);
  strokePolyline(ctx, closed, new Color(5, 10, 17, color.a), 4 * scale);
  strokePolyline(ctx, closed, new Color(215, 231, 246, color.a), 1.5 * scale);
  if (bore > 0) {
    ctx.beginPath();
    ctx.arc(center.x, center.y, bore, 0, Math.PI * 2);
    ctx.strokeStyle = new Color(203, 219, 238, color.a).toCSS();
    ctx.lineWidth = 1.6 * scale;
    ctx.stroke();
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: Color,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
  ctx.fillStyle = fill.toCSS();
  ctx.fill();
}

interface FieldCache {
  canvas: HTMLCanvasElement;
  imgData: ImageData;
  columns: number;
  rows: number;
  values: Float32Array | null;
  revision: number | string | undefined;
  style: string;
}

function drawScalarField(
  ctx: CanvasRenderingContext2D,
  field: NonNullable<ExperimentScene['field']>,
  proj: Projection,
  cache: FieldCache,
): void {
  if (cache.columns !== field.columns || cache.rows !== field.rows) {
    cache.columns = field.columns;
    cache.rows = field.rows;
    cache.canvas.width = field.columns;
    cache.canvas.height = field.rows;
    cache.imgData = cache.canvas.getContext('2d')!.createImageData(field.columns, field.rows);
    cache.values = null;
  }
  const style = JSON.stringify([field.minimum, field.maximum, field.diverging, field.colors]);
  const dirty =
    field.revision === undefined ||
    cache.values !== field.values ||
    cache.revision !== field.revision ||
    cache.style !== style;
  if (dirty) {
    const range = Math.max(1e-12, field.maximum - field.minimum);
    const data = cache.imgData.data;
    for (let y = 0; y < field.rows; y++) {
      for (let x = 0; x < field.columns; x++) {
        const dstIdx = (y * field.columns + x) * 4;
        const val = field.values[(field.rows - 1 - y) * field.columns + x];
        if (!Number.isFinite(val)) {
          data[dstIdx] = 0;
          data[dstIdx + 1] = 0;
          data[dstIdx + 2] = 0;
          data[dstIdx + 3] = 0;
          continue;
        }
        const col = field.colors
          ? field.colors[Math.round(val - field.minimum)]
          : scalarColor((val - field.minimum) / range, field.diverging);
        if (!col) {
          data[dstIdx + 3] = 0;
          continue;
        }
        data[dstIdx] = col[0];
        data[dstIdx + 1] = col[1];
        data[dstIdx + 2] = col[2];
        data[dstIdx + 3] = 255;
      }
    }
    cache.canvas.getContext('2d')!.putImageData(cache.imgData, 0, 0);
    cache.values = field.values;
    cache.revision = field.revision;
    cache.style = style;
  }
  const topLeft = proj.project({ x: field.bounds[0], y: field.bounds[3] });
  const bottomRight = proj.project({ x: field.bounds[1], y: field.bounds[2] });
  const sampling = field.sampling ?? (field.colors ? 'nearest' : 'linear');
  ctx.save();
  ctx.imageSmoothingEnabled = sampling !== 'nearest';
  ctx.drawImage(
    cache.canvas,
    topLeft.x,
    topLeft.y,
    bottomRight.x - topLeft.x,
    bottomRight.y - topLeft.y,
  );
  ctx.restore();
}

function paintScene(
  ctx: CanvasRenderingContext2D,
  scene: ExperimentScene,
  width: number,
  height: number,
  padding: number,
  strokeScale: number,
  selectedObservationId: string | null,
  fieldCache: FieldCache,
): Projection {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#0b101c';
  ctx.fillRect(0, 0, width, height);

  const proj = makeProjection(scene, width, height, padding);
  if (scene.field) drawScalarField(ctx, scene.field, proj, fieldCache);

  for (const s of scene.shapes) {
    const pts = s.points.map((p) => proj.project(p));
    const a = pts[0];
    if (!a) continue;
    const c = shapeColor(s);
    if (s.kind === 'plate') {
      drawMachinedPlate(ctx, pts, c);
    } else if (s.kind === 'wheel') {
      drawProfiledWheel(ctx, a, pts.slice(1), (s.radius ?? 0) * proj.scale, c, strokeScale);
    } else if (s.kind === 'polygon') {
      if (pts.length >= 3) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
        ctx.fillStyle = c.toCSS();
        ctx.fill();
      }
    } else if (s.kind === 'rotor') {
      drawRotor(ctx, a, (s.radius ?? 0.2) * proj.scale, c, s.angle ?? 0, s.rotorStyle ?? 'disc');
    } else if (s.kind === 'vector') {
      if (pts[1]) drawVector(ctx, a, pts[1], c, 1.7 * strokeScale);
    } else if (s.kind === 'rail') {
      strokePolyline(
        ctx,
        pts.map((p) => ({ x: p.x + 1, y: p.y + 3 })),
        new Color(0, 0, 0, 120),
        14 * strokeScale,
      );
      strokePolyline(ctx, pts, new Color(36, 51, 72), 10 * strokeScale);
      strokePolyline(ctx, pts, c, 3.8 * strokeScale);
      strokePolyline(
        ctx,
        pts.map((p) => ({ x: p.x, y: p.y - 2 })),
        tint('white', 0.55),
        1.1 * strokeScale,
      );
    } else if (s.kind === 'path') {
      const w = Math.max(0.75, (s.width ?? 2) * strokeScale);
      if (s.history) drawTrail(ctx, pts, c, w);
      else if (s.glow) drawGlowPath(ctx, pts, c, w, s.glowStrength ?? 0.18);
      else strokePolyline(ctx, pts, c, w);
    } else if (s.kind === 'circle') {
      ctx.beginPath();
      ctx.arc(a.x, a.y, Math.max(0.5, (s.radius ?? 0.1) * proj.scale), 0, Math.PI * 2);
      ctx.strokeStyle = c.toCSS();
      ctx.lineWidth = (s.width ?? 2) * strokeScale;
      ctx.stroke();
    } else if (s.kind === 'particle') {
      const r = Math.max(0.75, s.pixelRadius ?? (s.radius ?? 0.04) * proj.scale);
      for (const p of pts) {
        drawDisc(ctx, p, r * 2, c, 0.12);
        drawDisc(ctx, p, r, c);
      }
    } else if (s.kind === 'body') {
      const r = Math.max(1.5, s.pixelRadius ?? Math.max(3, (s.radius ?? 0.12) * proj.scale));
      drawGlossyOrb(ctx, a, r, c);
    } else if ((s.kind === 'rod' || s.kind === 'support') && pts[1]) {
      drawRod(ctx, a, pts[1], c, (s.kind === 'support' ? 14 : 8) * strokeScale, s.kind === 'support');
    } else if (s.kind === 'spring' && pts[1]) {
      const b = pts[1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const coil: Point[] = [a];
      for (let i = 1; i < 25; i++) {
        const t = i / 25;
        const n = i < 3 || i > 22 ? 0 : i % 2 ? 5 : -5;
        coil.push({ x: a.x + dx * t - (dy / len) * n, y: a.y + dy * t + (dx / len) * n });
      }
      coil.push(b);
      strokePolyline(ctx, coil, c, 2.2 * strokeScale);
    } else if (s.kind === 'block') {
      const w = (s.width ?? 0.4) * proj.scale;
      const h = (s.height ?? 0.4) * proj.scale;
      drawRoundedRect(ctx, a.x - w / 2 - 2, a.y - h / 2 - 2, w + 4, h + 4, 5, tint('grid'));
      drawRoundedRect(ctx, a.x - w / 2, a.y - h / 2, w, h, 4, tint((s.ink as Ink) ?? 'purple', 0.9));
      if (w > 12 && h > 12) {
        drawRoundedRect(ctx, a.x - w / 2 + 4, a.y - h / 2 + 4, w - 8, h - 8, 2, new Color(0, 0, 0, 46));
      }
      if (w > 34 && h > 34) {
        for (const dx of [-1, 1]) {
          for (const dy of [-1, 1]) {
            drawDisc(ctx, { x: a.x + dx * (w / 2 - 6), y: a.y + dy * (h / 2 - 6) }, 1.5, tint('white', 0.7));
          }
        }
      }
    }
  }

  for (const h of scene.handles ?? []) {
    const hp = proj.project(h.at);
    const col = tint(h.ink ?? 'white', 0.95);
    ctx.beginPath();
    ctx.arc(hp.x, hp.y, 10, 0, Math.PI * 2);
    ctx.strokeStyle = col.toCSS(0.6);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    drawDisc(ctx, hp, 4.5, col);
  }

  for (const o of scene.observations ?? []) {
    if (o.id === selectedObservationId) {
      const op = proj.project(o.at);
      ctx.beginPath();
      ctx.arc(op.x, op.y, 15, 0, Math.PI * 2);
      ctx.strokeStyle = tint('amber', 0.95).toCSS();
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  ctx.font = `${Math.round(12 * Math.max(0.85, strokeScale))}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const lbl of scene.labels) {
    const lp = proj.project(lbl.at);
    const tx = Math.max(36, Math.min(width - 36, lp.x + (lbl.dx ?? 0)));
    const ty = Math.max(14, Math.min(height - 14, lp.y - (lbl.dy ?? 0)));
    const metrics = ctx.measureText(lbl.text);
    const pad = 4;
    ctx.fillStyle = 'rgba(11, 16, 28, 0.72)';
    ctx.fillRect(tx - metrics.width / 2 - pad, ty - 9, metrics.width + pad * 2, 18);
    ctx.fillStyle = tint(lbl.ink ?? 'white', 0.95).toCSS();
    ctx.fillText(lbl.text, tx, ty);
  }

  return proj;
}

export function ExperimentCanvas({
  stage,
  mode,
  padding = 22,
  strokeScale = 1,
  className = '',
}: {
  stage: MathExhibitStage;
  mode: 'main' | 'detail';
  padding?: number;
  strokeScale?: number;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<ExperimentScene | null>(null);
  const projRef = useRef<Projection | null>(null);
  const draggingHandleRef = useRef<{ id: string; moved: boolean } | null>(null);
  const sketchingRef = useRef(false);
  const fieldCacheRef = useRef<FieldCache | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!fieldCacheRef.current) {
      const off = document.createElement('canvas');
      off.width = 1;
      off.height = 1;
      fieldCacheRef.current = {
        canvas: off,
        imgData: off.getContext('2d')!.createImageData(1, 1),
        columns: 1,
        rows: 1,
        values: null,
        revision: undefined,
        style: '',
      };
    }

    const draw = () => {
      const raw = sceneRef.current;
      const target = mode === 'detail' ? raw?.detail ?? null : raw;
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(100, Math.round(rect.width));
      const height = Math.max(100, Math.round(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!target) {
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = '#0b101c';
        ctx.fillRect(0, 0, width, height);
        projRef.current = null;
        return;
      }
      projRef.current = paintScene(
        ctx,
        target,
        width,
        height,
        padding,
        strokeScale,
        stage.getSnapshot().selectedObservationId,
        fieldCacheRef.current!,
      );
    };

    const unsub = stage.subscribeFrames((next) => {
      sceneRef.current = next;
      draw();
    });
    const observer = new ResizeObserver(() => draw());
    observer.observe(canvas);
    draw();
    return () => {
      unsub();
      observer.disconnect();
    };
  }, [stage, mode, padding, strokeScale]);

  const toLocal = (clientX: number, clientY: number): Point | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  return (
    <canvas
      ref={canvasRef}
      className={`block h-full w-full touch-none select-none ${className}`}
      onPointerDown={(e) => {
        if (mode !== 'main') return;
        const proj = projRef.current;
        const target = sceneRef.current;
        const pt = toLocal(e.clientX, e.clientY);
        if (!proj || !target || !pt) return;
        let hitHandle: string | null = null;
        let best = 24 * 24;
        for (const h of target.handles ?? []) {
          const hp = proj.project(h.at);
          const d = (hp.x - pt.x) ** 2 + (hp.y - pt.y) ** 2;
          if (d <= best) {
            best = d;
            hitHandle = h.id;
          }
        }
        if (hitHandle) {
          draggingHandleRef.current = { id: hitHandle, moved: false };
          canvasRef.current?.setPointerCapture(e.pointerId);
          stage.dispatchHandleCapture(true);
        } else if (stage.hasSketch()) {
          sketchingRef.current = true;
          canvasRef.current?.setPointerCapture(e.pointerId);
          stage.dispatchSketchPoint(proj.unproject(pt.x, pt.y));
        }
      }}
      onPointerMove={(e) => {
        if (mode !== 'main') return;
        const proj = projRef.current;
        const pt = toLocal(e.clientX, e.clientY);
        if (!proj || !pt) return;
        if (draggingHandleRef.current) {
          draggingHandleRef.current.moved = true;
          stage.dispatchHandleMove(draggingHandleRef.current.id, proj.unproject(pt.x, pt.y));
        } else if (sketchingRef.current && stage.hasSketch()) {
          stage.dispatchSketchPoint(proj.unproject(pt.x, pt.y));
        }
      }}
      onPointerUp={(e) => {
        if (mode !== 'main') return;
        sketchingRef.current = false;
        const drag = draggingHandleRef.current;
        if (drag) {
          draggingHandleRef.current = null;
          stage.dispatchHandleCapture(false);
          if (drag.moved) return;
        }
        const proj = projRef.current;
        const target = sceneRef.current;
        const pt = toLocal(e.clientX, e.clientY);
        if (!proj || !target?.observations?.length || !pt) return;
        const picked = pickObservation(target, pt, (p) => proj.project(p), 26);
        stage.dispatchObservationPick(picked);
      }}
      onPointerCancel={() => {
        if (draggingHandleRef.current) {
          draggingHandleRef.current = null;
          stage.dispatchHandleCapture(false);
        }
      }}
    />
  );
}
