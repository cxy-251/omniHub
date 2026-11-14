import type { ExperimentScene, Point } from '../../animation/ExperimentScene';
import { scalarColor } from '../../animation/ScalarPalette';

/** Bounded, caller-sampled geometry: colour encodes a supplied scalar, never an animation clock. */
export function scalarStroke(s: ExperimentScene, points: readonly Point[], values: readonly number[],
    minimum: number, maximum: number, width = 3, opacity = 0.9): void {
    if (points.length !== values.length) throw new Error('Scalar stroke requires one value per point');
    const range = Math.max(1e-12, maximum - minimum);
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i], value = (values[i - 1] + values[i]) / 2;
        if (![a.x, a.y, b.x, b.y, value].every(Number.isFinite)) continue;
        const color = scalarColor(0.3 + 0.7 * Math.max(0, Math.min(1, (value - minimum) / range)));
        s.shapes.push({ kind: 'path', points: [a, b], width, color: [color[0], color[1], color[2], Math.round(opacity * 255)] });
    }
}
