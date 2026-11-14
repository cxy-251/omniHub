import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { api } from '../api';
import { isSolvedState, type SolveResult } from './rubiksSolver';

type Axis = 'x' | 'y' | 'z';
type FaceKey = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';
type PaletteKey = 'classic' | 'macaron' | 'stickerless' | 'nordic' | 'cyber' | 'obsidian';
type MaterialKey = 'glossy' | 'matte' | 'metal' | 'crystal';

interface Vec3 { x: number; y: number; z: number }
interface Quat { x: number; y: number; z: number; w: number }

export interface RubiksMove {
  axis: Axis;
  layers: number[];
  dir: 1 | -1;
  label: string;
}

interface Cubelet {
  id: string;
  home: [number, number, number];
  coords: [number, number, number];
  pos: Vec3;
  rot: Quat;
}

const PALETTES: Record<PaletteKey, { label: string; body: string; faces: Record<FaceKey, string> }> = {
  classic: {
    label: '竞速亮彩',
    body: '#1e2430',
    faces: { py: '#f8fafc', ny: '#fbbf24', px: '#f43f5e', nx: '#fb923c', pz: '#10b981', nz: '#3b82f6' },
  },
  macaron: {
    label: '莫兰迪柔彩',
    body: '#353b4a',
    faces: { py: '#fdfbf7', ny: '#f6d88c', px: '#ea8697', nx: '#f2a97e', pz: '#7cc9a4', nz: '#7aaee8' },
  },
  stickerless: {
    label: '原色无框',
    body: '#475569',
    faces: { py: '#f8fafc', ny: '#facc15', px: '#ef4444', nx: '#f97316', pz: '#22c55e', nz: '#2563eb' },
  },
  nordic: {
    label: '北欧矿彩',
    body: '#2a313d',
    faces: { py: '#eef2f6', ny: '#e5b869', px: '#d66853', nx: '#e08e55', pz: '#4ea898', nz: '#4b7bec' },
  },
  cyber: {
    label: '极光霓虹',
    body: '#191c2b',
    faces: { py: '#ecfeff', ny: '#facc15', px: '#f43f5e', nx: '#ff7b29', pz: '#14f195', nz: '#00d2ff' },
  },
  obsidian: {
    label: '曜石暗金',
    body: '#171a23',
    faces: { py: '#e2e8f0', ny: '#eab308', px: '#be123c', nx: '#c2410c', pz: '#059669', nz: '#1d4ed8' },
  },
};

const MATERIALS: Record<MaterialKey, {
  label: string;
  bevel: number;
  stickerFill: number;
  stickerCorner: number;
  bodyRoughness: number;
  bodyMetalness: number;
  bodyClearcoat: number;
  bodyClearcoatRoughness: number;
  bodyEnvIntensity: number;
  stickerRoughness: number;
  stickerMetalness: number;
  stickerClearcoat: number;
  stickerClearcoatRoughness: number;
  stickerEnvIntensity: number;
}> = {
  glossy: {
    label: 'UV 亮釉',
    bevel: 0.092,
    stickerFill: 0.88,
    stickerCorner: 0.075,
    bodyRoughness: 0.36,
    bodyMetalness: 0.05,
    bodyClearcoat: 0.48,
    bodyClearcoatRoughness: 0.22,
    bodyEnvIntensity: 0.85,
    stickerRoughness: 0.68,
    stickerMetalness: 0.0,
    stickerClearcoat: 0.0,
    stickerClearcoatRoughness: 0.45,
    stickerEnvIntensity: 0.22,
  },
  matte: {
    label: '丝绒哑光',
    bevel: 0.096,
    stickerFill: 0.91,
    stickerCorner: 0.085,
    bodyRoughness: 0.68,
    bodyMetalness: 0.02,
    bodyClearcoat: 0.05,
    bodyClearcoatRoughness: 0.55,
    bodyEnvIntensity: 0.58,
    stickerRoughness: 0.88,
    stickerMetalness: 0.0,
    stickerClearcoat: 0.0,
    stickerClearcoatRoughness: 0.65,
    stickerEnvIntensity: 0.14,
  },
  metal: {
    label: '阳极金属',
    bevel: 0.075,
    stickerFill: 0.86,
    stickerCorner: 0.065,
    bodyRoughness: 0.34,
    bodyMetalness: 0.72,
    bodyClearcoat: 0.30,
    bodyClearcoatRoughness: 0.26,
    bodyEnvIntensity: 1.05,
    stickerRoughness: 0.56,
    stickerMetalness: 0.14,
    stickerClearcoat: 0.0,
    stickerClearcoatRoughness: 0.40,
    stickerEnvIntensity: 0.28,
  },
  crystal: {
    label: '冰瓷润玉',
    bevel: 0.108,
    stickerFill: 0.90,
    stickerCorner: 0.09,
    bodyRoughness: 0.30,
    bodyMetalness: 0.0,
    bodyClearcoat: 0.55,
    bodyClearcoatRoughness: 0.18,
    bodyEnvIntensity: 0.92,
    stickerRoughness: 0.58,
    stickerMetalness: 0.0,
    stickerClearcoat: 0.08,
    stickerClearcoatRoughness: 0.38,
    stickerEnvIntensity: 0.24,
  },
};

function createStickerGeometry(half: number, cornerFrac: number): THREE.ExtrudeGeometry {
  const bevelSize = 0.004;
  const s = Math.max(0.05, half - bevelSize);
  const r = Math.min(s * 0.4, half * 2 * cornerFrac);
  const shape = new THREE.Shape();
  shape.moveTo(-s + r, -s);
  shape.lineTo(s - r, -s);
  shape.quadraticCurveTo(s, -s, s, -s + r);
  shape.lineTo(s, s - r);
  shape.quadraticCurveTo(s, s, s - r, s);
  shape.lineTo(-s + r, s);
  shape.quadraticCurveTo(-s, s, -s, s - r);
  shape.lineTo(-s, -s + r);
  shape.quadraticCurveTo(-s, -s, -s + r, -s);
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 8,
  });
}

function createSoftShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
  grad.addColorStop(0.55, 'rgba(2, 6, 16, 0.24)');
  grad.addColorStop(1, 'rgba(2, 6, 16, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

const LOCAL_FACES: { key: FaceKey; normal: Vec3; uAxis: Vec3; vAxis: Vec3; corners: [Vec3, Vec3, Vec3, Vec3] }[] = [
  { key: 'px', normal: { x: 1, y: 0, z: 0 }, uAxis: { x: 0, y: 0, z: -1 }, vAxis: { x: 0, y: 1, z: 0 }, corners: [{ x: 0.5, y: -0.5, z: 0.5 }, { x: 0.5, y: -0.5, z: -0.5 }, { x: 0.5, y: 0.5, z: -0.5 }, { x: 0.5, y: 0.5, z: 0.5 }] },
  { key: 'nx', normal: { x: -1, y: 0, z: 0 }, uAxis: { x: 0, y: 0, z: 1 }, vAxis: { x: 0, y: 1, z: 0 }, corners: [{ x: -0.5, y: -0.5, z: -0.5 }, { x: -0.5, y: -0.5, z: 0.5 }, { x: -0.5, y: 0.5, z: 0.5 }, { x: -0.5, y: 0.5, z: -0.5 }] },
  { key: 'py', normal: { x: 0, y: 1, z: 0 }, uAxis: { x: 1, y: 0, z: 0 }, vAxis: { x: 0, y: 0, z: -1 }, corners: [{ x: -0.5, y: 0.5, z: 0.5 }, { x: 0.5, y: 0.5, z: 0.5 }, { x: 0.5, y: 0.5, z: -0.5 }, { x: -0.5, y: 0.5, z: -0.5 }] },
  { key: 'ny', normal: { x: 0, y: -1, z: 0 }, uAxis: { x: 1, y: 0, z: 0 }, vAxis: { x: 0, y: 0, z: 1 }, corners: [{ x: -0.5, y: -0.5, z: -0.5 }, { x: 0.5, y: -0.5, z: -0.5 }, { x: 0.5, y: -0.5, z: 0.5 }, { x: -0.5, y: -0.5, z: 0.5 }] },
  { key: 'pz', normal: { x: 0, y: 0, z: 1 }, uAxis: { x: 1, y: 0, z: 0 }, vAxis: { x: 0, y: 1, z: 0 }, corners: [{ x: -0.5, y: -0.5, z: 0.5 }, { x: 0.5, y: -0.5, z: 0.5 }, { x: 0.5, y: 0.5, z: 0.5 }, { x: -0.5, y: 0.5, z: 0.5 }] },
  { key: 'nz', normal: { x: 0, y: 0, z: -1 }, uAxis: { x: -1, y: 0, z: 0 }, vAxis: { x: 0, y: 1, z: 0 }, corners: [{ x: 0.5, y: -0.5, z: -0.5 }, { x: -0.5, y: -0.5, z: -0.5 }, { x: -0.5, y: 0.5, z: -0.5 }, { x: 0.5, y: 0.5, z: -0.5 }] },
];

function vAdd(a: Vec3, b: Vec3): Vec3 { return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }; }
function vSub(a: Vec3, b: Vec3): Vec3 { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
function vScale(a: Vec3, s: number): Vec3 { return { x: a.x * s, y: a.y * s, z: a.z * s }; }
function vDot(a: Vec3, b: Vec3): number { return a.x * b.x + a.y * b.y + a.z * b.z; }
function vCross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}
function vLen(a: Vec3): number { return Math.hypot(a.x, a.y, a.z) || 1; }
function vNorm(a: Vec3): Vec3 { const l = vLen(a); return { x: a.x / l, y: a.y / l, z: a.z / l }; }

function qAxisAngle(axis: Vec3, rad: number): Quat {
  const half = rad * 0.5;
  const s = Math.sin(half);
  return { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(half) };
}
function qMul(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}
function qNorm(q: Quat): Quat {
  const l = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l };
}
function qRotVec(q: Quat, v: Vec3): Vec3 {
  const u = { x: q.x, y: q.y, z: q.z };
  const s = q.w;
  const uv = vDot(u, v);
  const uu = vDot(u, u);
  const cross = vCross(u, v);
  return {
    x: 2 * uv * u.x + (s * s - uu) * v.x + 2 * s * cross.x,
    y: 2 * uv * u.y + (s * s - uu) * v.y + 2 * s * cross.y,
    z: 2 * uv * u.z + (s * s - uu) * v.z + 2 * s * cross.z,
  };
}

function axisVec(axis: Axis): Vec3 {
  return axis === 'x' ? { x: 1, y: 0, z: 0 } : axis === 'y' ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 };
}
function coordIdx(axis: Axis): 0 | 1 | 2 {
  return axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
}
function coordOffset(idx: number, size: number, spacing = 1.02): number {
  return (idx - (size - 1) / 2) * spacing;
}

function createCubelets(size: number): Cubelet[] {
  const list: Cubelet[] = [];
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {
      for (let z = 0; z < size; z++) {
        if (x > 0 && x < size - 1 && y > 0 && y < size - 1 && z > 0 && z < size - 1) continue;
        list.push({
          id: `${x}-${y}-${z}`,
          home: [x, y, z],
          coords: [x, y, z],
          pos: { x: coordOffset(x, size), y: coordOffset(y, size), z: coordOffset(z, size) },
          rot: { x: 0, y: 0, z: 0, w: 1 },
        });
      }
    }
  }
  return list;
}

function rotateGridIndex(x: number, y: number, z: number, size: number, axis: Axis, dir: 1 | -1): [number, number, number] {
  const c = (size - 1) / 2;
  const rx = x - c, ry = y - c, rz = z - c;
  let nx = rx, ny = ry, nz = rz;
  if (axis === 'x') {
    ny = dir === 1 ? -rz : rz;
    nz = dir === 1 ? ry : -ry;
  } else if (axis === 'y') {
    nx = dir === 1 ? rz : -rz;
    nz = dir === 1 ? -rx : rx;
  } else {
    nx = dir === 1 ? -ry : ry;
    ny = dir === 1 ? rx : -rx;
  }
  return [Math.round(nx + c), Math.round(ny + c), Math.round(nz + c)];
}

function applyMoveToCubelets(cubelets: Cubelet[], size: number, move: RubiksMove): Cubelet[] {
  const idx = coordIdx(move.axis);
  const stepQ = qAxisAngle(axisVec(move.axis), move.dir * (Math.PI / 2));
  return cubelets.map(cb => {
    if (!move.layers.includes(cb.coords[idx])) return cb;
    const nextCoords = rotateGridIndex(cb.coords[0], cb.coords[1], cb.coords[2], size, move.axis, move.dir);
    return {
      ...cb,
      coords: nextCoords,
      pos: { x: coordOffset(nextCoords[0], size), y: coordOffset(nextCoords[1], size), z: coordOffset(nextCoords[2], size) },
      rot: qNorm(qMul(stepQ, cb.rot)),
    };
  });
}

// 按贴纸颜色判断（解算后中心块可能自转，四元数不一定全等）。
function isCubeSolved(cubelets: Cubelet[], size: number): boolean {
  return isSolvedState(cubelets, size);
}

function invertMove(m: RubiksMove): RubiksMove {
  const invDir: 1 | -1 = m.dir === 1 ? -1 : 1;
  const base = m.label.replace(/'$/, '');
  return { axis: m.axis, layers: [...m.layers], dir: invDir, label: m.label.endsWith("'") ? base : `${base}'` };
}


function formatMoveLabel(axis: Axis, layer: number, size: number, dir: 1 | -1): string {
  if (layer === size - 1) {
    if (axis === 'x') return dir === -1 ? 'R' : "R'";
    if (axis === 'y') return dir === -1 ? 'U' : "U'";
    return dir === -1 ? 'F' : "F'";
  }
  if (layer === 0) {
    if (axis === 'x') return dir === 1 ? 'L' : "L'";
    if (axis === 'y') return dir === 1 ? 'D' : "D'";
    return dir === 1 ? 'B' : "B'";
  }
  if (size >= 4 && layer === size - 2) {
    if (axis === 'x') return dir === -1 ? '2R' : "2R'";
    if (axis === 'y') return dir === -1 ? '2U' : "2U'";
    return dir === -1 ? '2F' : "2F'";
  }
  if (size >= 4 && layer === 1) {
    if (axis === 'x') return dir === 1 ? '2L' : "2L'";
    if (axis === 'y') return dir === 1 ? '2D' : "2D'";
    return dir === 1 ? '2B' : "2B'";
  }
  if (size >= 5 && layer === size - 3) {
    if (axis === 'x') return dir === -1 ? '3R' : "3R'";
    if (axis === 'y') return dir === -1 ? '3U' : "3U'";
    return dir === -1 ? '3F' : "3F'";
  }
  if (size >= 6 && layer === 2) {
    if (axis === 'x') return dir === 1 ? '3L' : "3L'";
    if (axis === 'y') return dir === 1 ? '3D' : "3D'";
    return dir === 1 ? '3B' : "3B'";
  }
  return `${axis.toUpperCase()}${layer + 1}${dir === 1 ? '+' : '-'}`;
}

const FACE_DIR_MAP: Record<'U' | 'R' | 'F' | 'D' | 'L' | 'B', Vec3> = {
  U: { x: 0, y: 1, z: 0 }, D: { x: 0, y: -1, z: 0 }, R: { x: 1, y: 0, z: 0 },
  L: { x: -1, y: 0, z: 0 }, F: { x: 0, y: 0, z: 1 }, B: { x: 0, y: 0, z: -1 },
};

function getStickerFaceColor(at: Map<string, Cubelet>, pos: [number, number, number], face: 'U' | 'R' | 'F' | 'D' | 'L' | 'B'): 'U' | 'R' | 'F' | 'D' | 'L' | 'B' {
  const cb = at.get(pos.join(','));
  if (!cb) return 'U';
  const inv = { x: -cb.rot.x, y: -cb.rot.y, z: -cb.rot.z, w: cb.rot.w };
  const l = qRotVec(inv, FACE_DIR_MAP[face]);
  if (l.x > 0.5) return 'R';
  if (l.x < -0.5) return 'L';
  if (l.y > 0.5) return 'U';
  if (l.y < -0.5) return 'D';
  return l.z > 0.5 ? 'F' : 'B';
}

function extractStickers(cubelets: Cubelet[], size: number): string {
  const at = new Map(cubelets.map(c => [c.coords.join(','), c]));
  const h = size - 1;
  let s = '';
  // Face U: y=h, row: z from 0 to h, col: x from 0 to h
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      s += getStickerFaceColor(at, [c, h, r], 'U');
    }
  }
  // Face R: x=h, row: y from h to 0, col: z from h to 0
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      s += getStickerFaceColor(at, [h, h - r, h - c], 'R');
    }
  }
  // Face F: z=h, row: y from h to 0, col: x from 0 to h
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      s += getStickerFaceColor(at, [c, h - r, h], 'F');
    }
  }
  // Face D: y=0, row: z from h to 0, col: x from 0 to h
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      s += getStickerFaceColor(at, [c, 0, h - r], 'D');
    }
  }
  // Face L: x=0, row: y from h to 0, col: z from 0 to h
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      s += getStickerFaceColor(at, [0, h - r, c], 'L');
    }
  }
  // Face B: z=0, row: y from h to 0, col: x from h to 0
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      s += getStickerFaceColor(at, [h - c, h - r, 0], 'B');
    }
  }
  return s;
}

function parseFormulaString(formula: string, size: number): RubiksMove[] {
  const tokens = formula.trim().split(/\s+/).filter(Boolean);
  const out: RubiksMove[] = [];
  const mid = Math.floor(size / 2);
  const allLayers = Array.from({ length: size }, (_, i) => i);

  for (const raw of tokens) {
    const isDouble = raw.endsWith('2') || raw.endsWith("2'");
    const prime = raw.includes("'");
    const base = raw.replace(/[2']+$/g, '');
    let move: Omit<RubiksMove, 'label'> | null = null;

    if (base.endsWith('w')) {
      const face = base.slice(-2, -1);
      if (face === 'R') move = { axis: 'x', layers: [size - 2, size - 1], dir: prime ? 1 : -1 };
      else if (face === 'L') move = { axis: 'x', layers: [0, 1], dir: prime ? -1 : 1 };
      else if (face === 'U') move = { axis: 'y', layers: [size - 2, size - 1], dir: prime ? 1 : -1 };
      else if (face === 'D') move = { axis: 'y', layers: [0, 1], dir: prime ? -1 : 1 };
      else if (face === 'F') move = { axis: 'z', layers: [size - 2, size - 1], dir: prime ? 1 : -1 };
      else if (face === 'B') move = { axis: 'z', layers: [0, 1], dir: prime ? -1 : 1 };
    } else if (base.startsWith('2') && base.length === 2) {
      const face = base[1];
      if (face === 'R') move = { axis: 'x', layers: [size - 2], dir: prime ? 1 : -1 };
      else if (face === 'L') move = { axis: 'x', layers: [1], dir: prime ? -1 : 1 };
      else if (face === 'U') move = { axis: 'y', layers: [size - 2], dir: prime ? 1 : -1 };
      else if (face === 'D') move = { axis: 'y', layers: [1], dir: prime ? -1 : 1 };
      else if (face === 'F') move = { axis: 'z', layers: [size - 2], dir: prime ? 1 : -1 };
      else if (face === 'B') move = { axis: 'z', layers: [1], dir: prime ? -1 : 1 };
    } else if (base.startsWith('3') && base.length === 2) {
      const face = base[1];
      if (face === 'R') move = { axis: 'x', layers: [size - 3], dir: prime ? 1 : -1 };
      else if (face === 'L') move = { axis: 'x', layers: [2], dir: prime ? -1 : 1 };
      else if (face === 'U') move = { axis: 'y', layers: [size - 3], dir: prime ? 1 : -1 };
      else if (face === 'D') move = { axis: 'y', layers: [2], dir: prime ? -1 : 1 };
      else if (face === 'F') move = { axis: 'z', layers: [size - 3], dir: prime ? 1 : -1 };
      else if (face === 'B') move = { axis: 'z', layers: [2], dir: prime ? -1 : 1 };
    } else if (base === 'R') move = { axis: 'x', layers: [size - 1], dir: prime ? 1 : -1 };
    else if (base === 'L') move = { axis: 'x', layers: [0], dir: prime ? -1 : 1 };
    else if (base === 'U') move = { axis: 'y', layers: [size - 1], dir: prime ? 1 : -1 };
    else if (base === 'D') move = { axis: 'y', layers: [0], dir: prime ? -1 : 1 };
    else if (base === 'F') move = { axis: 'z', layers: [size - 1], dir: prime ? 1 : -1 };
    else if (base === 'B') move = { axis: 'z', layers: [0], dir: prime ? -1 : 1 };
    else if (base === 'M' && size >= 3) move = { axis: 'x', layers: [mid], dir: prime ? -1 : 1 };
    else if (base === 'E' && size >= 3) move = { axis: 'y', layers: [mid], dir: prime ? -1 : 1 };
    else if (base === 'S' && size >= 3) move = { axis: 'z', layers: [mid], dir: prime ? 1 : -1 };
    else if (base === 'x') move = { axis: 'x', layers: allLayers, dir: prime ? 1 : -1 };
    else if (base === 'y') move = { axis: 'y', layers: allLayers, dir: prime ? 1 : -1 };
    else if (base === 'z') move = { axis: 'z', layers: allLayers, dir: prime ? 1 : -1 };

    if (!move) continue;
    const label = `${base}${prime ? "'" : ''}`;
    out.push({ ...move, label });
    if (isDouble) out.push({ ...move, label });
  }
  return out;
}

interface HitFace {
  cubelet: Cubelet;
  faceKey: FaceKey;
  worldNormal: Vec3;
  worldU: Vec3;
  worldV: Vec3;
  faceCenter: Vec3;
}

function hasFaceSticker(cb: Cubelet, size: number, faceKey: FaceKey): boolean {
  const [hx, hy, hz] = cb.home;
  return (
    (faceKey === 'px' && hx === size - 1) ||
    (faceKey === 'nx' && hx === 0) ||
    (faceKey === 'py' && hy === size - 1) ||
    (faceKey === 'ny' && hy === 0) ||
    (faceKey === 'pz' && hz === size - 1) ||
    (faceKey === 'nz' && hz === 0)
  );
}

const PRESET_FORMULAS: { name: string; expr: string; desc: string }[] = [
  { name: '性感公式 (Sexy Move)', expr: "R U R' U'", desc: '最常用的三阶指法触发器，连做 6 次回到原位' },
  { name: 'T-Perm (PLL 换角换棱)', expr: "R U R' U' R' F R2 U' R' U' R U R' F'", desc: 'CFOP 顶层经典 T 字交换公式' },
  { name: 'Sune (小鱼公式)', expr: "R U R' U R U2 R'", desc: 'OLL 顶面翻色高频公式' },
  { name: '棋盘格花样', expr: 'M2 E2 S2', desc: '三阶对称棋盘格图案（再点一次还原）' },
];

export default function RubiksLab() {
  const [size, setSize] = useState<number>(3);
  const [palette, setPalette] = useState<PaletteKey>('obsidian');
  const [material, setMaterial] = useState<MaterialKey>('metal');
  const [cubelets, setCubelets] = useState<Cubelet[]>(() => createCubelets(3));
  const [history, setHistory] = useState<RubiksMove[]>([]);
  const [moveCount, setMoveCount] = useState(0);
  const [customFormula, setCustomFormula] = useState("R U R' U'");
  const [clickDir, setClickDir] = useState<1 | -1>(-1);
  const [solveSpeed, setSolveSpeed] = useState(1.2);
  const [solverPaused, setSolverPaused] = useState(false);
  const [solverStatus, setSolverStatus] = useState<{ total: number; current: number; moveLabel: string; mode: string } | null>(null);
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cubeletsRef = useRef<Cubelet[]>(cubelets);
  cubeletsRef.current = cubelets;
  const historyRef = useRef<RubiksMove[]>(history);
  historyRef.current = history;

  // 相机球坐标与缩放
  const camRef = useRef({ yaw: -0.68, pitch: 0.52, distance: 7.5 });
  // 当前正在播放的转层动画与队列
  const activeAnimRef = useRef<{
    move: RubiksMove;
    angle: number;
    target: number;
    isSolver: boolean;
    isUndo: boolean;
    dragging?: boolean;
    quarterSteps?: number;
  } | null>(null);
  const queueRef = useRef<{ move: RubiksMove; isSolver?: boolean; isUndo?: boolean }[]>([]);
  const solverPausedRef = useRef(solverPaused);
  solverPausedRef.current = solverPaused;
  const solveSpeedRef = useRef(solveSpeed);
  solveSpeedRef.current = solveSpeed;

  // Three.js 场景上下文引用，用于无刷新材质切换、射线拾取与切向拖拽投影
  const threeCtxRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    cubeGroups: Map<string, THREE.Group>;
    solidMeshes: THREE.Mesh[];
    gapMeshes: THREE.Mesh[];
    bodyMeshes: THREE.Mesh[];
    stickerMeshes: THREE.Mesh[];
    bodyMat: THREE.MeshPhysicalMaterial;
    stickerMats: Record<FaceKey, THREE.MeshPhysicalMaterial>;
    bodyGeo: THREE.BufferGeometry;
    stickerGeo: THREE.BufferGeometry;
  } | null>(null);
  const paletteRef = useRef(palette);
  paletteRef.current = palette;
  const materialRef = useRef(material);
  materialRef.current = material;
  const dragStateRef = useRef<{
    type: 'orbit' | 'sticker';
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
    hit?: HitFace;
    locked?: {
      axis: Axis;
      layer: number;
      axisPxX: number;
      axisPxY: number;
      denomSq: number;
    };
  } | null>(null);

  const solved = useMemo(() => isCubeSolved(cubelets, size), [cubelets, size]);

  // 计时器更新
  useEffect(() => {
    if (!timerRunning) return;
    const t0 = performance.now() - elapsedMs;
    const id = window.setInterval(() => {
      setElapsedMs(Math.floor(performance.now() - t0));
    }, 50);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  // 魔方复原后自动停表
  useEffect(() => {
    if (solved && timerRunning && moveCount > 0) {
      setTimerRunning(false);
    }
  }, [solved, timerRunning, moveCount]);

  const resetCube = useCallback((nextSize = size) => {
    queueRef.current = [];
    activeAnimRef.current = null;
    setSolverPaused(false);
    setSolverStatus(null);
    const fresh = createCubelets(nextSize);
    cubeletsRef.current = fresh;
    setCubelets(fresh);
    setHistory([]);
    setMoveCount(0);
    setTimerRunning(false);
    setElapsedMs(0);
    camRef.current.distance = nextSize === 1 ? 2.65 : nextSize * 2.35 + 0.8;
  }, [size]);

  const changeSize = (nextSize: number) => {
    setSize(nextSize);
    resetCube(nextSize);
  };

  const enqueueMoves = useCallback((moves: RubiksMove[], opts?: { isSolver?: boolean; isUndo?: boolean; modeLabel?: string }) => {
    if (!moves.length) return;
    if (opts?.isSolver) {
      setSolverStatus({ total: moves.length, current: 0, moveLabel: moves[0].label, mode: opts.modeLabel ?? '代数消解 + 层先优化' });
    }
    for (const move of moves) {
      queueRef.current.push({ move, isSolver: opts?.isSolver, isUndo: opts?.isUndo });
    }
  }, []);

  const scrambleCube = useCallback(() => {
    if (activeAnimRef.current || queueRef.current.length > 0) return;
    const axes: Axis[] = ['x', 'y', 'z'];
    const dirs: (1 | -1)[] = [1, -1];
    const steps = size <= 3 ? 20 : size * 7;
    const moves: RubiksMove[] = [];
    let lastAxis: Axis | null = null;
    for (let i = 0; i < steps; i++) {
      const avail = axes.filter(a => a !== lastAxis);
      const axis = avail[Math.floor(Math.random() * avail.length)];
      const layer = Math.floor(Math.random() * size);
      const dir = dirs[Math.floor(Math.random() * dirs.length)];
      moves.push({ axis, layers: [layer], dir, label: formatMoveLabel(axis, layer, size, dir) });
      lastAxis = axis;
    }
    setSolverStatus(null);
    setElapsedMs(0);
    setTimerRunning(true);
    enqueueMoves(moves);
  }, [size, enqueueMoves]);

  const undoLastMove = useCallback(() => {
    if (activeAnimRef.current || queueRef.current.length > 0) return;
    const last = historyRef.current[historyRef.current.length - 1];
    if (!last) return;
    setHistory(prev => prev.slice(0, -1));
    enqueueMoves([invertMove(last)], { isUndo: true });
  }, [enqueueMoves]);

  const solverWorkerRef = useRef<Worker | null>(null);
  const [solving, setSolving] = useState(false);
  const [solveNote, setSolveNote] = useState('');
  useEffect(() => () => solverWorkerRef.current?.terminate(), []);

  // 按当前贴纸状态求解（与打乱/操作历史无关）：3×3 用 Kociemba 两阶段，2×2 用 BFS 最优解，4×4/5×5/6×6 接入 Go 后端求解器。
  const startSmartSolve = useCallback(async () => {
    if (activeAnimRef.current || queueRef.current.length > 0 || solved || solving) return;
    if (size > 6) { setSolveNote('当前仅支持 2~6 阶状态解算'); return; }

    const t0 = performance.now();
    setSolving(true);

    if (size >= 4 && size <= 6) {
      setSolveNote(`正在请求后端 ${size} 阶自研降阶求解器…`);
      try {
        const stateStr = extractStickers(cubeletsRef.current, size);
        const res = await api<{ ok: boolean; moves?: string[]; method?: string; error?: string }>('/api/weblab/rubiks/solve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dimension: size, state: stateStr }),
        });
        setSolving(false);
        if (!res.ok || !res.moves) {
          setSolveNote(`求解失败：${res.error || '未知错误'}`);
          return;
        }
        const ms = Math.round(performance.now() - t0);
        const formula = res.moves.join(' ');
        setSolveNote(`${res.method || `${size}阶自研降阶法`}：${res.moves.length} 步，用时 ${ms} ms · ${formula}`);
        const moves = parseFormulaString(formula, size);
        if (!moves.length) return;
        setSolverPaused(false);
        enqueueMoves(moves, { isSolver: true, modeLabel: `${res.method || `${size}阶解法`}（${res.moves.length} 步）` });
      } catch (err: unknown) {
        setSolving(false);
        setSolveNote(`求解请求异常：${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }

    if (!solverWorkerRef.current) {
      solverWorkerRef.current = new Worker(new URL('./rubiksWorker.ts', import.meta.url), { type: 'module' });
    }
    const worker = solverWorkerRef.current;
    const id = Date.now();
    setSolveNote('正在根据当前状态求解…（首次需构建查找表）');
    worker.onmessage = (e: MessageEvent<{ id: number; result: SolveResult | null; error?: string }>) => {
      if (e.data.id !== id) return;
      setSolving(false);
      const r = e.data.result;
      if (!r) { setSolveNote(`求解失败${e.data.error ? `：${e.data.error}` : ''}`); return; }
      const ms = Math.round(performance.now() - t0);
      setSolveNote(`${r.method}：${r.moves.length} 步${r.rotation ? `（先整体转体 ${r.rotation}）` : ''}，用时 ${ms} ms · ${r.formula}`);
      const moves = parseFormulaString(r.formula, size);
      if (!moves.length) return;
      setSolverPaused(false);
      enqueueMoves(moves, { isSolver: true, modeLabel: `${r.method}（${r.moves.length} 步）` });
    };
    worker.postMessage({ id, cubelets: cubeletsRef.current, size });
  }, [solved, solving, size, enqueueMoves]);

  const stepSolverOnce = useCallback(() => {
    if (!solverPausedRef.current || activeAnimRef.current || queueRef.current.length === 0) return;
    const next = queueRef.current.shift()!;
    activeAnimRef.current = {
      move: next.move,
      angle: 0,
      target: next.move.dir * (Math.PI / 2),
      isSolver: !!next.isSolver,
      isUndo: !!next.isUndo,
    };
    setSolverStatus(prev => prev ? { ...prev, current: prev.current + 1, moveLabel: next.move.label } : null);
  }, []);

  // 主 3D WebGL 场景初始化与动画循环（按阶数重建魔方实体群组，材质/配色无刷新热更新）
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

    // 柔化棚拍环境反射，仅保留壳体倒角边缘轻度轮廓反光
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.06);
    scene.environment = envRT.texture;

    const ambient = new THREE.AmbientLight(0xffffff, 0.34);
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 0.92);
    const keyLight = new THREE.DirectionalLight(0xffffff, 0.85);
    keyLight.position.set(4.5, 8.0, 5.2);
    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.38);
    fillLight.position.set(-5.5, -2.5, 4.0);
    const rimLight = new THREE.DirectionalLight(0xfef3c7, 0.24);
    rimLight.position.set(2.0, 4.2, -6.5);
    scene.add(ambient, hemi, keyLight, fillLight, rimLight);

    // 底部柔和展示阴影圆盘
    const shadowTex = createSoftShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
    });
    const shadowDisk = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisk.rotation.x = -Math.PI / 2;
    shadowDisk.position.set(0, -(size * 0.5 + 0.34), 0);
    const shadowSpan = size * 1.95;
    shadowDisk.scale.set(shadowSpan * 1.25, shadowSpan, 1);
    scene.add(shadowDisk);

    const initPal = PALETTES[paletteRef.current];
    const initMat = MATERIALS[materialRef.current];
    const segs = size <= 3 ? 8 : 5;
    const flatHalf = 0.488 - initMat.bevel;
    const stFill = paletteRef.current === 'stickerless' ? Math.min(0.97, initMat.stickerFill + 0.06) : initMat.stickerFill;

    const bodyGeo: THREE.BufferGeometry = new RoundedBoxGeometry(0.976, 0.976, 0.976, segs, initMat.bevel);
    const stickerGeo: THREE.BufferGeometry = createStickerGeometry(flatHalf * stFill, initMat.stickerCorner);
    const gapGeo = new THREE.PlaneGeometry(1.02, 1.02);

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: initPal.body,
      roughness: initMat.bodyRoughness,
      metalness: initMat.bodyMetalness,
      clearcoat: initMat.bodyClearcoat,
      clearcoatRoughness: initMat.bodyClearcoatRoughness,
      envMapIntensity: initMat.bodyEnvIntensity,
    });
    const stickerMats = {} as Record<FaceKey, THREE.MeshPhysicalMaterial>;
    for (const lf of LOCAL_FACES) {
      stickerMats[lf.key] = new THREE.MeshPhysicalMaterial({
        color: initPal.faces[lf.key],
        roughness: initMat.stickerRoughness,
        metalness: initMat.stickerMetalness,
        clearcoat: initMat.stickerClearcoat,
        clearcoatRoughness: initMat.stickerClearcoatRoughness,
        envMapIntensity: initMat.stickerEnvIntensity,
      });
    }
    const gapMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

    const cubeGroups = new Map<string, THREE.Group>();
    const solidMeshes: THREE.Mesh[] = [];
    const gapMeshes: THREE.Mesh[] = [];
    const bodyMeshes: THREE.Mesh[] = [];
    const stickerMeshes: THREE.Mesh[] = [];
    const zPos = new THREE.Vector3(0, 0, 1);

    for (const cb of cubeletsRef.current) {
      const grp = new THREE.Group();
      grp.position.set(cb.pos.x, cb.pos.y, cb.pos.z);
      grp.quaternion.set(cb.rot.x, cb.rot.y, cb.rot.z, cb.rot.w);

      const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
      bodyMesh.userData = { cubeletId: cb.id, isBody: true };
      grp.add(bodyMesh);
      solidMeshes.push(bodyMesh);
      bodyMeshes.push(bodyMesh);

      for (const lf of LOCAL_FACES) {
        if (!hasFaceSticker(cb, size, lf.key)) continue;
        const nVec = new THREE.Vector3(lf.normal.x, lf.normal.y, lf.normal.z);
        const stMesh = new THREE.Mesh(stickerGeo, stickerMats[lf.key]);
        stMesh.position.copy(nVec).multiplyScalar(0.485);
        stMesh.quaternion.setFromUnitVectors(zPos, nVec);
        stMesh.userData = { cubeletId: cb.id, faceKey: lf.key };
        grp.add(stMesh);
        solidMeshes.push(stMesh);
        stickerMeshes.push(stMesh);

        const gMesh = new THREE.Mesh(gapGeo, gapMat);
        gMesh.layers.set(1);
        gMesh.position.copy(nVec).multiplyScalar(0.489);
        gMesh.quaternion.setFromUnitVectors(zPos, nVec);
        gMesh.userData = { cubeletId: cb.id, faceKey: lf.key };
        grp.add(gMesh);
        gapMeshes.push(gMesh);
      }

      scene.add(grp);
      cubeGroups.set(cb.id, grp);
    }

    threeCtxRef.current = {
      scene,
      camera,
      cubeGroups,
      solidMeshes,
      gapMeshes,
      bodyMeshes,
      stickerMeshes,
      bodyMat,
      stickerMats,
      bodyGeo,
      stickerGeo,
    };

    let lastW = 0;
    let lastH = 0;
    let lastDpr = 0;
    let rafId = 0;
    let lastTime = performance.now();

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      // 推进队列与转层动画
      if (!activeAnimRef.current && queueRef.current.length > 0) {
        const peek = queueRef.current[0];
        if (!peek.isSolver || !solverPausedRef.current) {
          const next = queueRef.current.shift()!;
          activeAnimRef.current = {
            move: next.move,
            angle: 0,
            target: next.move.dir * (Math.PI / 2),
            isSolver: !!next.isSolver,
            isUndo: !!next.isUndo,
          };
          if (next.isSolver) {
            setSolverStatus(prev => prev ? { ...prev, current: prev.current + 1, moveLabel: next.move.label } : null);
          }
        }
      }

      if (activeAnimRef.current) {
        const anim = activeAnimRef.current;
        if (!anim.dragging) {
          if (anim.quarterSteps !== undefined) {
            const snapSpeed = 14;
            const diff = anim.target - anim.angle;
            const step = snapSpeed * dt;
            if (Math.abs(diff) <= step) {
              const steps = anim.quarterSteps;
              if (steps !== 0) {
                const count = Math.abs(steps);
                const dir: 1 | -1 = steps > 0 ? 1 : -1;
                const layer = anim.move.layers[0];
                const stepMove: RubiksMove = {
                  axis: anim.move.axis,
                  layers: [layer],
                  dir,
                  label: formatMoveLabel(anim.move.axis, layer, size, dir),
                };
                let updated = cubeletsRef.current;
                for (let i = 0; i < count; i++) {
                  updated = applyMoveToCubelets(updated, size, stepMove);
                }
                cubeletsRef.current = updated;
                setCubelets(updated);
                const appended = Array.from({ length: count }, () => stepMove);
                setHistory(prev => [...prev, ...appended]);
                setMoveCount(c => c + count);
              }
              activeAnimRef.current = null;
            } else {
              anim.angle += Math.sign(diff) * step;
            }
          } else {
            const speed = (anim.isSolver ? 7.5 * solveSpeedRef.current : 10.5);
            const step = anim.move.dir * speed * dt;
            if (Math.abs(anim.angle + step) >= Math.abs(anim.target)) {
              const updated = applyMoveToCubelets(cubeletsRef.current, size, anim.move);
              cubeletsRef.current = updated;
              setCubelets(updated);
              if (!anim.isUndo && !anim.isSolver) {
                setHistory(prev => [...prev, anim.move]);
              }
              setMoveCount(c => c + 1);
              activeAnimRef.current = null;
              if (queueRef.current.length === 0 && anim.isSolver) {
                setSolverStatus(null);
                setHistory([]);
              }
            } else {
              anim.angle += step;
            }
          }
        }
      }

      // 视口尺寸同步
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(300, Math.floor(rect.width));
      const h = Math.max(260, Math.floor(rect.height));
      if (w !== lastW || h !== lastH || dpr !== lastDpr) {
        lastW = w;
        lastH = h;
        lastDpr = dpr;
        renderer.setPixelRatio(dpr);
        renderer.setSize(w, h, false);
        camera.fov = w < h ? 46 : 38;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }

      // 相机球坐标更新
      const { yaw, pitch, distance } = camRef.current;
      camera.position.set(
        distance * Math.cos(pitch) * Math.sin(yaw),
        distance * Math.sin(pitch),
        distance * Math.cos(pitch) * Math.cos(yaw),
      );
      camera.lookAt(0, 0, 0);

      // 同步所有小方块位姿（含实时拖拽/旋转层动画）
      const anim = activeAnimRef.current;
      const animIdx = anim ? coordIdx(anim.move.axis) : 0;
      const animQ = anim ? qAxisAngle(axisVec(anim.move.axis), anim.angle) : null;
      for (const cb of cubeletsRef.current) {
        const grp = cubeGroups.get(cb.id);
        if (!grp) continue;
        const inAnim = !!(anim && animQ && anim.move.layers.includes(cb.coords[animIdx]));
        const worldPos = inAnim && animQ ? qRotVec(animQ, cb.pos) : cb.pos;
        const worldRot = inAnim && animQ ? qMul(animQ, cb.rot) : cb.rot;
        grp.position.set(worldPos.x, worldPos.y, worldPos.z);
        grp.quaternion.set(worldRot.x, worldRot.y, worldRot.z, worldRot.w);
      }

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      const ctx3 = threeCtxRef.current;
      threeCtxRef.current = null;
      if (ctx3) {
        ctx3.bodyGeo.dispose();
        ctx3.stickerGeo.dispose();
        ctx3.bodyMat.dispose();
        for (const m of Object.values(ctx3.stickerMats)) m.dispose();
      }
      gapGeo.dispose();
      gapMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      envRT.dispose();
      roomEnv.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, [size]);

  // 材质与配色无刷新热更新（切换材质/配色时保留当前魔方旋转与打乱状态）
  useEffect(() => {
    const ctx3 = threeCtxRef.current;
    if (!ctx3) return;
    const pal = PALETTES[palette];
    const mat = MATERIALS[material];
    const segs = size <= 3 ? 8 : 5;
    const flatHalf = 0.488 - mat.bevel;
    const stFill = palette === 'stickerless' ? Math.min(0.97, mat.stickerFill + 0.06) : mat.stickerFill;

    const nextBodyGeo: THREE.BufferGeometry = new RoundedBoxGeometry(0.976, 0.976, 0.976, segs, mat.bevel);
    const nextStickerGeo: THREE.BufferGeometry = createStickerGeometry(flatHalf * stFill, mat.stickerCorner);
    const prevBodyGeo = ctx3.bodyGeo;
    const prevStickerGeo = ctx3.stickerGeo;

    for (const m of ctx3.bodyMeshes) m.geometry = nextBodyGeo;
    for (const m of ctx3.stickerMeshes) m.geometry = nextStickerGeo;
    ctx3.bodyGeo = nextBodyGeo;
    ctx3.stickerGeo = nextStickerGeo;
    prevBodyGeo.dispose();
    prevStickerGeo.dispose();

    ctx3.bodyMat.color.set(pal.body);
    ctx3.bodyMat.roughness = mat.bodyRoughness;
    ctx3.bodyMat.metalness = mat.bodyMetalness;
    ctx3.bodyMat.clearcoat = mat.bodyClearcoat;
    ctx3.bodyMat.clearcoatRoughness = mat.bodyClearcoatRoughness;
    ctx3.bodyMat.envMapIntensity = mat.bodyEnvIntensity;
    ctx3.bodyMat.needsUpdate = true;

    for (const lf of LOCAL_FACES) {
      const sm = ctx3.stickerMats[lf.key];
      sm.color.set(pal.faces[lf.key]);
      sm.roughness = mat.stickerRoughness;
      sm.metalness = mat.stickerMetalness;
      sm.clearcoat = mat.stickerClearcoat;
      sm.clearcoatRoughness = mat.stickerClearcoatRoughness;
      sm.envMapIntensity = mat.stickerEnvIntensity;
      sm.needsUpdate = true;
    }
  }, [size, palette, material]);

  // WebGL 射线拾取：先按 3D 实体壳体/贴纸精准命中，未命中再用无缝碰撞平面兜底块间缝隙
  const pickSticker = (clientX: number, clientY: number): HitFace | undefined => {
    const canvas = canvasRef.current;
    const ctx3 = threeCtxRef.current;
    if (!canvas || !ctx3) return undefined;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return undefined;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );

    ctx3.scene.updateMatrixWorld(true);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, ctx3.camera);

    const buildHit = (cubeletId: string, faceKey: FaceKey): HitFace | undefined => {
      const cb = cubeletsRef.current.find(c => c.id === cubeletId);
      const lf = LOCAL_FACES.find(f => f.key === faceKey);
      if (!cb || !lf || !hasFaceSticker(cb, size, faceKey)) return undefined;
      const worldNormal = qRotVec(cb.rot, lf.normal);
      return {
        cubelet: cb,
        faceKey,
        worldNormal,
        worldU: qRotVec(cb.rot, lf.uAxis),
        worldV: qRotVec(cb.rot, lf.vAxis),
        faceCenter: vAdd(cb.pos, vScale(worldNormal, 0.488)),
      };
    };

    raycaster.layers.set(0);
    const solidHits = raycaster.intersectObjects(ctx3.solidMeshes, false);
    for (const h of solidHits) {
      const ud = h.object.userData as { cubeletId?: string; faceKey?: FaceKey; isBody?: boolean };
      if (!ud.cubeletId) continue;
      if (ud.faceKey) {
        const res = buildHit(ud.cubeletId, ud.faceKey);
        if (res) return res;
      } else if (ud.isBody) {
        const localPt = h.object.worldToLocal(h.point.clone());
        const ax = Math.abs(localPt.x), ay = Math.abs(localPt.y), az = Math.abs(localPt.z);
        let fk: FaceKey = 'pz';
        if (ax >= ay && ax >= az) fk = localPt.x >= 0 ? 'px' : 'nx';
        else if (ay >= ax && ay >= az) fk = localPt.y >= 0 ? 'py' : 'ny';
        else fk = localPt.z >= 0 ? 'pz' : 'nz';
        const res = buildHit(ud.cubeletId, fk);
        if (res) return res;
      }
    }

    raycaster.layers.set(1);
    const gapHits = raycaster.intersectObjects(ctx3.gapMeshes, false);
    for (const h of gapHits) {
      const ud = h.object.userData as { cubeletId?: string; faceKey?: FaceKey };
      if (ud.cubeletId && ud.faceKey) {
        const res = buildHit(ud.cubeletId, ud.faceKey);
        if (res) return res;
      }
    }
    return undefined;
  };

  const lockStickerDragAxis = (hit: HitFace, dx: number, dy: number) => {
    const canvas = canvasRef.current;
    const ctx3 = threeCtxRef.current;
    if (!canvas || !ctx3) return undefined;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(260, Math.floor(rect.height));

    const { camera } = ctx3;
    camera.updateMatrixWorld(true);
    const projectScreen = (p: Vec3) => {
      const v = new THREE.Vector3(p.x, p.y, p.z).project(camera);
      return { x: (v.x + 1) * 0.5 * w, y: (1 - v.y) * 0.5 * h };
    };

    const wn = hit.worldNormal;
    const anx = Math.abs(wn.x), any = Math.abs(wn.y), anz = Math.abs(wn.z);
    let normal: Vec3;
    let t1: Vec3;
    let t2: Vec3;
    if (anx >= any && anx >= anz) {
      normal = { x: wn.x >= 0 ? 1 : -1, y: 0, z: 0 };
      t1 = { x: 0, y: 1, z: 0 };
      t2 = { x: 0, y: 0, z: 1 };
    } else if (any >= anx && any >= anz) {
      normal = { x: 0, y: wn.y >= 0 ? 1 : -1, z: 0 };
      t1 = { x: 1, y: 0, z: 0 };
      t2 = { x: 0, y: 0, z: 1 };
    } else {
      normal = { x: 0, y: 0, z: wn.z >= 0 ? 1 : -1 };
      t1 = { x: 1, y: 0, z: 0 };
      t2 = { x: 0, y: 1, z: 0 };
    }

    const p0 = projectScreen(hit.faceCenter);
    const p1 = projectScreen(vAdd(hit.faceCenter, vScale(t1, 0.5)));
    const p2 = projectScreen(vAdd(hit.faceCenter, vScale(t2, 0.5)));
    const norm2D = (vx: number, vy: number) => {
      const len = Math.hypot(vx, vy) || 1;
      return { x: vx / len, y: vy / len };
    };
    const e1 = norm2D(p1.x - p0.x, p1.y - p0.y);
    const e2 = norm2D(p2.x - p0.x, p2.y - p0.y);

    // 在斜交屏幕基 [e1, e2] 上分解鼠标位移，避免扁平透视面轴向跳变
    const det = e1.x * e2.y - e1.y * e2.x;
    let c1: number;
    let c2: number;
    if (Math.abs(det) > 0.05) {
      c1 = (dx * e2.y - dy * e2.x) / det;
      c2 = (e1.x * dy - e1.y * dx) / det;
    } else {
      c1 = dx * e1.x + dy * e1.y;
      c2 = dx * e2.x + dy * e2.y;
    }

    const baseTangent = Math.abs(c1) >= Math.abs(c2) ? t1 : t2;
    const rawAxis = vCross(normal, baseTangent);
    let axis: Axis = 'x';
    if (Math.abs(rawAxis.y) > 0.5) axis = 'y';
    else if (Math.abs(rawAxis.z) > 0.5) axis = 'z';

    // 计算绕 +1 弧度正方向旋转时，贴纸中心在屏幕上的位移速率（像素/弧度）
    const eps = 0.05;
    const pRot = projectScreen(qRotVec(qAxisAngle(axisVec(axis), eps), hit.faceCenter));
    const axisPxX = (pRot.x - p0.x) / eps;
    const axisPxY = (pRot.y - p0.y) / eps;
    const denomSq = Math.max(3600, axisPxX * axisPxX + axisPxY * axisPxY);
    const layer = hit.cubelet.coords[coordIdx(axis)];
    return { axis, layer, axisPxX, axisPxY, denomSq };
  };

  const finishLiveDrag = () => {
    const anim = activeAnimRef.current;
    if (!anim || !anim.dragging) return;
    const angle = anim.angle;
    let steps = Math.round(angle / (Math.PI / 2));
    if (steps === 0 && Math.abs(angle) >= 0.24) {
      steps = angle > 0 ? 1 : -1;
    }
    steps = Math.max(-2, Math.min(2, steps));
    anim.dragging = false;
    anim.quarterSteps = steps;
    anim.target = steps * (Math.PI / 2);
  };

  const triggerClickFaceTurn = (hit: HitFace, reverse: boolean) => {
    if (activeAnimRef.current || queueRef.current.length > 0) return;
    const n = hit.worldNormal;
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    let axis: Axis = 'z';
    let posSide = true;
    if (ax >= ay && ax >= az) { axis = 'x'; posSide = n.x > 0; }
    else if (ay >= ax && ay >= az) { axis = 'y'; posSide = n.y > 0; }
    else { axis = 'z'; posSide = n.z > 0; }

    const layer = posSide ? size - 1 : 0;
    const baseDir: 1 | -1 = posSide ? clickDir : (clickDir === 1 ? -1 : 1);
    const dir: 1 | -1 = reverse ? (baseDir === 1 ? -1 : 1) : baseDir;
    enqueueMoves([{ axis, layers: [layer], dir, label: formatMoveLabel(axis, layer, size, dir) }]);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      {/* 左侧 3D 视口 */}
      <div className="relative flex min-h-[540px] flex-col overflow-hidden rounded-xl border border-line bg-[radial-gradient(circle_at_48%_40%,#20293a_0%,#121824_55%,#090d14_100%)] select-none sm:min-h-[clamp(620px,76vh,860px)]">
        <div className="z-10 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/40 px-4 py-2.5 backdrop-blur">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-white">阶数</span>
            {[1, 2, 3, 4, 5, 6].map(n => (
              <button
                key={n}
                onClick={() => changeSize(n)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  size === n ? 'bg-primary text-white' : 'border border-white/15 text-slate-300 hover:border-primary'
                }`}
              >
                {n}×{n}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
            <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1">
              状态：<strong className={solved ? 'text-emerald-400' : 'text-amber-300'}>{solved ? '已复原' : '已打乱'}</strong>
            </span>
            <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1">
              步数：<strong className="text-white">{moveCount}</strong>
            </span>
            <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono">
              {(elapsedMs / 1000).toFixed(2)}s
            </span>
            <button
              className="rounded-md border border-white/15 px-2 py-1 hover:border-primary"
              onClick={() => setTimerRunning(r => !r)}
            >
              {timerRunning ? '暂停计时' : '启动计时'}
            </button>
          </div>
        </div>

        <canvas
          ref={canvasRef}
          className="h-[500px] w-full flex-1 cursor-grab touch-none active:cursor-grabbing sm:h-[clamp(580px,72vh,820px)]"
          onPointerDown={e => {
            e.currentTarget.setPointerCapture(e.pointerId);
            const canPick = !activeAnimRef.current && queueRef.current.length === 0;
            const hit = canPick ? pickSticker(e.clientX, e.clientY) : undefined;
            dragStateRef.current = {
              type: hit ? 'sticker' : 'orbit',
              startX: e.clientX,
              startY: e.clientY,
              lastX: e.clientX,
              lastY: e.clientY,
              moved: false,
              hit,
            };
          }}
          onPointerMove={e => {
            const st = dragStateRef.current;
            if (!st) return;
            const totalDx = e.clientX - st.startX;
            const totalDy = e.clientY - st.startY;
            if (st.type === 'sticker' && st.hit) {
              if (!st.locked && Math.hypot(totalDx, totalDy) >= 6 && !activeAnimRef.current && queueRef.current.length === 0) {
                const locked = lockStickerDragAxis(st.hit, totalDx, totalDy);
                if (locked) {
                  st.locked = locked;
                  st.moved = true;
                  activeAnimRef.current = {
                    move: { axis: locked.axis, layers: [locked.layer], dir: 1, label: '' },
                    angle: 0,
                    target: 0,
                    isSolver: false,
                    isUndo: false,
                    dragging: true,
                  };
                }
              }
              if (st.locked && activeAnimRef.current?.dragging) {
                const rawAngle = (totalDx * st.locked.axisPxX + totalDy * st.locked.axisPxY) / st.locked.denomSq;
                activeAnimRef.current.angle = Math.max(-Math.PI, Math.min(Math.PI, rawAngle));
              }
            } else {
              const dx = e.clientX - st.lastX;
              const dy = e.clientY - st.lastY;
              if (Math.hypot(totalDx, totalDy) > 4) st.moved = true;
              camRef.current.yaw -= dx * 0.0085;
              camRef.current.pitch = Math.max(-1.35, Math.min(1.35, camRef.current.pitch + dy * 0.0085));
              st.lastX = e.clientX;
              st.lastY = e.clientY;
            }
          }}
          onPointerUp={e => {
            const st = dragStateRef.current;
            dragStateRef.current = null;
            if (st?.locked) {
              finishLiveDrag();
            } else if (st && st.type === 'sticker' && !st.moved && st.hit) {
              triggerClickFaceTurn(st.hit, e.shiftKey || e.button === 2);
            }
          }}
          onPointerCancel={() => {
            const st = dragStateRef.current;
            dragStateRef.current = null;
            if (st?.locked) finishLiveDrag();
          }}
          onWheel={e => {
            e.preventDefault();
            const minD = size === 1 ? 1.55 : size * 1.4;
            const maxD = size === 1 ? 4.8 : size * 4.2;
            camRef.current.distance = Math.max(minD, Math.min(maxD, camRef.current.distance + e.deltaY * 0.005));
          }}
        />

        {/* 底部操作提示与解算进度浮层 */}
        <div className="z-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-black/45 px-4 py-2 text-xs text-slate-300 backdrop-blur">
          <span>操作：在贴纸上拖拽切向转层 · 单击贴纸转外层（Shift 反向） · 空白处拖拽旋转视角 · 滚轮缩放</span>
          {solverStatus ? (
            <span className="text-sky-300">
              {solverStatus.mode}：第 {solverStatus.current}/{solverStatus.total} 步（当前：{solverStatus.moveLabel}）
            </span>
          ) : null}
        </div>
      </div>

      {/* 右侧控制面板 */}
      <div className="space-y-4">
        {/* 快捷操作与智能求解 */}
        <section className="rounded-xl border border-line bg-panel p-4 space-y-3">
          <h3 className="text-sm font-semibold">魔方控制与智能解算</h3>
          <div className="grid grid-cols-2 gap-2">
            <button
              className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-white hover:opacity-90"
              onClick={scrambleCube}
            >
              随机打乱
            </button>
            <button
              className="rounded-md border border-primary px-3 py-2 text-sm font-medium text-primary hover:bg-primary/10 disabled:opacity-40"
              disabled={solved || solving || !!solverStatus}
              onClick={startSmartSolve}
            >
              {size === 1 ? '1×1 单块设计' : solving ? '求解中…' : '智能解算复原'}
            </button>
            <button
              className="rounded-md border border-line px-3 py-1.5 text-sm hover:border-primary disabled:opacity-40"
              disabled={history.length === 0 || !!solverStatus}
              onClick={undoLastMove}
            >
              撤销一步 ({history.length})
            </button>
            <button
              className="rounded-md border border-line px-3 py-1.5 text-sm hover:border-primary"
              onClick={() => resetCube(size)}
            >
              立即重置
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 text-xs">
            <span className="text-muted">单击贴纸默认方向</span>
            <button
              className="rounded border border-line px-2.5 py-1 hover:border-primary"
              onClick={() => setClickDir(d => (d === -1 ? 1 : -1))}
            >
              {clickDir === -1 ? '顺时针 (CW)' : '逆时针 (CCW)'}
            </button>
          </div>

          <div className="space-y-1.5 pt-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted">解算动画倍速</span>
              <span>{solveSpeed.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min="0.4"
              max="6.0"
              step="0.1"
              value={solveSpeed}
              onChange={e => setSolveSpeed(Number(e.target.value))}
              className="w-full"
            />
            {solverStatus ? (
              <div className="flex gap-2 pt-1">
                <button
                  className="flex-1 rounded border border-line px-2 py-1 hover:border-primary"
                  onClick={() => setSolverPaused(p => !p)}
                >
                  {solverPaused ? '继续解算' : '暂停解算'}
                </button>
                <button
                  className="flex-1 rounded border border-line px-2 py-1 hover:border-primary disabled:opacity-40"
                  disabled={!solverPaused}
                  onClick={stepSolverOnce}
                >
                  单步执行
                </button>
              </div>
            ) : null}
            {solveNote ? <p className="break-all pt-1 text-xs text-muted">{solveNote}</p> : null}
          </div>
        </section>

        {/* 公式控制台与预设 */}
        <section className="rounded-xl border border-line bg-panel p-4 space-y-3">
          <h3 className="text-sm font-semibold">公式执行器（支持 R L U D F B M E S x y z）</h3>
          <form
            className="flex gap-2"
            onSubmit={e => {
              e.preventDefault();
              const parsed = parseFormulaString(customFormula, size);
              enqueueMoves(parsed);
            }}
          >
            <input
              value={customFormula}
              onChange={e => setCustomFormula(e.target.value)}
              placeholder="例如: R U R' U'"
              className="min-w-0 flex-1 rounded-md border border-line bg-background px-3 py-1.5 font-mono text-sm"
            />
            <button className="rounded-md border border-primary px-3 py-1.5 text-sm text-primary hover:bg-primary/10">
              执行
            </button>
          </form>
          <div className="space-y-1.5">
            {PRESET_FORMULAS.map(item => (
              <div key={item.name} className="flex items-center justify-between gap-2 rounded-lg border border-line/70 px-2.5 py-1.5 text-xs">
                <div className="min-w-0">
                  <div className="font-medium truncate">{item.name}</div>
                  <div className="font-mono text-muted truncate">{item.expr}</div>
                </div>
                <button
                  className="shrink-0 rounded border border-line px-2 py-1 hover:border-primary"
                  onClick={() => {
                    setCustomFormula(item.expr);
                    enqueueMoves(parseFormulaString(item.expr, size));
                  }}
                >
                  运行
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* 外观材质与分层微调 */}
        <section className="rounded-xl border border-line bg-panel p-4 space-y-3">
          <h3 className="text-sm font-semibold">材质与配色方案</h3>
          <div className="grid grid-cols-3 gap-1.5 text-xs">
            {(Object.keys(PALETTES) as PaletteKey[]).map(k => (
              <button
                key={k}
                onClick={() => setPalette(k)}
                className={`rounded-md border px-2 py-1.5 ${palette === k ? 'border-primary text-primary' : 'border-line text-muted'}`}
              >
                {PALETTES[k].label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-xs">
            {(Object.keys(MATERIALS) as MaterialKey[]).map(k => (
              <button
                key={k}
                onClick={() => setMaterial(k)}
                className={`rounded-md border px-2 py-1.5 ${material === k ? 'border-primary text-primary' : 'border-line text-muted'}`}
              >
                {MATERIALS[k].label}
              </button>
            ))}
          </div>
          <div className="pt-1 text-xs text-muted">
            近期步序：{history.length ? history.slice(-14).map(m => m.label).join(' ') : '暂无记录'}
          </div>
        </section>
      </div>
    </div>
  );
}
