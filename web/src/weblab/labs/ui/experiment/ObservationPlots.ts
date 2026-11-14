import { block, circle, label, path, scene, vector, type ExperimentScene, type Ink, type Point } from '../../animation/ExperimentScene';

export const observationInks: readonly Ink[] = ['cyan', 'amber', 'purple', 'coral', 'white'];

/** Analytic finish-time references, with actual elapsed time clamped only after capture. */
export function arrivalTimeline(elapsed: number, rows: readonly { label: string; finish: number; ink: Ink }[]): ExperimentScene {
    if (rows.some(row => !Number.isFinite(row.finish) || row.finish <= 0)) throw new Error('Arrival times must be positive and finite');
    const end = Math.max(1, ...rows.map(row => row.finish)), current = Math.max(0, Math.min(end, elapsed));
    const s = scene('到达时间对照', '', '', [-end * 0.8, end * 1.12, -0.6, Math.max(1, rows.length) - 0.25]);
    s.independentAxes = true;
    for (let i = 0; i <= 4; i++) path(s, [{ x: end * i / 4, y: -0.18 },
        { x: end * i / 4, y: rows.length - 0.5 }], 'muted', 1, 0.16);
    rows.forEach((row, i) => {
        const y = rows.length - 1 - i, time = Math.max(0, Math.min(elapsed, row.finish));
        path(s, [{ x: 0, y }, { x: row.finish, y }], row.ink, 2, 0.25);
        path(s, [{ x: 0, y }, { x: time, y }], row.ink, 2.8, 0.95);
        path(s, [{ x: row.finish, y: y - 0.1 }, { x: row.finish, y: y + 0.1 }], row.ink, 1.5);
        s.shapes.push({ kind: 'particle', points: [{ x: time, y }], pixelRadius: 2.5, ink: row.ink });
        label(s, `${row.label}  ${row.finish.toFixed(2)} s`, { x: -end * 0.4, y }, row.ink, 0, 0, true);
    });
    path(s, [{ x: current, y: -0.18 }, { x: current, y: rows.length - 0.5 }], 'white', 1, 0.4);
    return s;
}

/** A model-supplied angle and a fixed-reference magnitude, never a renderer-owned clock. */
export function phasorDial(s: ExperimentScene, center: Point, radius: number,
    phasors: readonly { angle: number; magnitude: number; ink: Ink }[]): void {
    circle(s, center, radius, 'muted', 0.35);
    path(s, [{ x: center.x - radius, y: center.y }, { x: center.x + radius, y: center.y }], 'muted', 1, 0.2);
    phasors.forEach(p => {
        const length = radius * p.magnitude;
        const tip = { x: center.x + length * Math.cos(p.angle), y: center.y + length * Math.sin(p.angle) };
        vector(s, center, tip, p.ink, 0.9);
        s.shapes.push({ kind: 'particle', points: [tip], pixelRadius: 1.8, ink: p.ink });
    });
}

/** A connected path would invent intermediate samples. Each observation is an independent point. */
export function observationCloud(title: string, bounds: ExperimentScene['bounds'], xLabel: string, yLabel: string,
    series: readonly { points: readonly Point[]; ink: Ink; opacity?: number; highlightLast?: boolean }[]): ExperimentScene {
    const s = scene(title, '', '', bounds); s.independentAxes = true;
    const [left, right, bottom, top] = bounds;
    for (let i = 0; i <= 4; i++) {
        const x = left + (right - left) * i / 4, y = bottom + (top - bottom) * i / 4;
        path(s, [{ x, y: bottom }, { x, y: top }], 'muted', 1, 0.17);
        path(s, [{ x: left, y }, { x: right, y }], 'muted', 1, 0.17);
    }
    series.forEach(({ points, ink, opacity = 0.8, highlightLast }) => {
        // One shape per series: native Graphics points, not one material sprite/node per sample.
        s.shapes.push({ kind: 'particle', points: [...points], pixelRadius: 1.4, ink, opacity });
        if (highlightLast && points.length) s.shapes.push({ kind: 'particle', points: [points[points.length - 1]], pixelRadius: 2.8, ink });
    });
    label(s, xLabel, { x: right, y: bottom }, 'muted', -24, -14);
    label(s, yLabel, { x: left, y: top }, 'muted', 30, -10);
    return s;
}

/** Absolute reference energy fixes the scale; drift is never hidden by renormalizing each frame. */
export function energyStrip(s: ExperimentScene, values: readonly number[], reference: number, at: Point,
    width: number, height: number, inks: readonly Ink[] = observationInks): void {
    if (!(reference > 0) || !Number.isFinite(reference)) return;
    block(s, { x: at.x + width / 2, y: at.y }, width, height, 'grid');
    let x = at.x;
    values.forEach((value, i) => {
        const span = Math.max(0, value) / reference * width;
        if (span > 1e-8) block(s, { x: x + span / 2, y: at.y }, span, height * 0.7, inks[i % inks.length]);
        x += span;
    });
}

/** Identical fixed velocity scale on both sides; no interpolation of an instantaneous impact. */
export function velocityComparison(before: readonly number[], after: readonly number[], inks: readonly Ink[], limit: number,
    title: string): ExperimentScene {
    const s = scene(title, '', '', [-1.2, 1.2, -0.55, 1.45]);
    s.independentAxes = true;
    label(s, '碰撞前', { x: -0.62, y: 1.3 }, 'muted', 0, 0);
    label(s, '碰撞后', { x: 0.62, y: 1.3 }, 'white', 0, 0);
    before.forEach((v, i) => {
        const y = 0.8 - i * 0.62, ink = inks[i % inks.length];
        for (const [x, value] of [[-0.62, v], [0.62, after[i]]] as const) {
            path(s, [{ x: x - 0.48, y }, { x: x + 0.48, y }], 'muted', 1, 0.25);
            vector(s, { x, y }, { x: x + value / limit * 0.46, y }, ink);
            label(s, `${value > 0 ? '+' : ''}${value.toFixed(2)}`, { x, y: y - 0.21 }, ink, 0, 0);
        }
    });
    return s;
}
