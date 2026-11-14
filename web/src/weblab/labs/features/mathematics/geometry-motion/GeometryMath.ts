import { distance, mix, type Ink, type Point, type ExperimentScene, path } from '../../../animation/ExperimentScene';

export const TAU = 2 * Math.PI;
export const cross = (a: Point, b: Point, c: Point): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
export function circumcenter(a: Point, b: Point, c: Point): Point {
    const d = 2 * cross(a, b, c), aa = a.x ** 2 + a.y ** 2, bb = b.x ** 2 + b.y ** 2, cc = c.x ** 2 + c.y ** 2;
    return { x: (aa * (b.y - c.y) + bb * (c.y - a.y) + cc * (a.y - b.y)) / d,
        y: (aa * (c.x - b.x) + bb * (a.x - c.x) + cc * (b.x - a.x)) / d };
}
export function foot(p: Point, a: Point, b: Point): Point {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
    return { x: a.x + t * dx, y: a.y + t * dy };
}
/** A and B are fixed. Only C is the deliberate driver; no drifting reference frame. */
export function triangleAt(t: number, deformation = 1): [Point, Point, Point] {
    return [{ x: -2.2, y: -1.5 }, { x: 2.1, y: -1.0 },
        { x: -0.65 + 1.05 * deformation * Math.sin(t * 0.38), y: 1.7 + 0.28 * Math.cos(t * 0.23) }];
}
export function fixedTriangle(shape = 1): [Point, Point, Point] {
    return [{ x: -2.2, y: -1.5 }, { x: 2.1, y: -1.0 }, { x: -0.65 + (shape - 1) * 2.1, y: 1.98 }];
}
export function sample(fn: (t: number) => Point, from: number, to: number, n = 300): Point[] {
    return Array.from({ length: n + 1 }, (_, i) => fn(from + (to - from) * i / n));
}
export function measured(s: ExperimentScene, values: Record<string, string>): void {
    s.readouts = Object.entries(values).map(([label, value]) => ({ label, value }));
}
export function equilateral(a: Point, b: Point, other: Point): Point {
    const sign = cross(a, b, other) >= 0 ? -1 : 1;
    return { x: (a.x + b.x) / 2 - sign * Math.sqrt(3) / 2 * (b.y - a.y), y: (a.y + b.y) / 2 + sign * Math.sqrt(3) / 2 * (b.x - a.x) };
}
export function radicalAxis(a: Point, ra: number, b: Point, rb: number): [Point, Point] {
    const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy, f = (d2 + ra * ra - rb * rb) / (2 * d2);
    const p = { x: a.x + f * dx, y: a.y + f * dy }, d = Math.sqrt(d2);
    return [{ x: p.x - 3.8 * dy / d, y: p.y + 3.8 * dx / d }, { x: p.x + 3.8 * dy / d, y: p.y - 3.8 * dx / d }];
}
export function simsonFeet(p: Point, triangle: readonly Point[]): Point[] {
    return triangle.map((a, i) => foot(p, a, triangle[(i + 1) % 3]));
}
export function farthestPair(points: readonly Point[]): [Point, Point] {
    const pairs = [[0, 1], [0, 2], [1, 2]].sort((a, b) => distance(points[b[0]], points[b[1]]) - distance(points[a[0]], points[a[1]]));
    return [points[pairs[0][0]], points[pairs[0][1]]];
}
export function lineIntersection(a: Point, b: Point, c: Point, d: Point): Point {
    const dx = b.x - a.x, dy = b.y - a.y, ex = d.x - c.x, ey = d.y - c.y;
    const u = ((c.x - a.x) * ey - (c.y - a.y) * ex) / (dx * ey - dy * ex);
    return { x: a.x + u * dx, y: a.y + u * dy };
}
export function dashed(s: ExperimentScene, a: Point, b: Point, ink: Ink = 'muted', opacity = 0.55): void {
    for (let j = 0; j < 12; j++) path(s, [mix(a, b, j / 12), mix(a, b, (j + 0.55) / 12)], ink, 1.2, opacity);
}
export function rightAngle(s: ExperimentScene, at: Point, along: Point, toward: Point, size = 0.12): void {
    const a = distance(at, along), b = distance(at, toward);
    if (a < 1e-7 || b < 1e-7) return;
    const u = mix(at, along, size / a), v = mix(at, toward, size / b);
    path(s, [u, { x: u.x + v.x - at.x, y: u.y + v.y - at.y }, v], 'white', 1, 0.65);
}
export function invertPoint(p: Point, radius: number): Point {
    const scale = radius * radius / (p.x * p.x + p.y * p.y);
    return { x: p.x * scale, y: p.y * scale };
}
export function cycloid(t: number, radius: number): Point { return { x: radius * (t - Math.sin(t)), y: radius * (1 - Math.cos(t)) }; }
export function roulette(t: number, radius: number, rolling: number, outside: boolean, pen = rolling): Point {
    const d = outside ? radius + rolling : radius - rolling;
    return { x: d * Math.cos(t) + (outside ? -1 : 1) * pen * Math.cos(d / rolling * t),
        y: d * Math.sin(t) - pen * Math.sin(d / rolling * t) };
}
