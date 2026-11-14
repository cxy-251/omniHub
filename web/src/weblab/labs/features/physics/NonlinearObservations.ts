import type { Point } from '../../animation/ExperimentScene';
import type { LorenzState } from './lorenz-attractor/LorenzAttractorTypes';

/** Relative side lengths remove translation, rotation and overall size, not physical motion. */
export function configurationPoint(bodies: readonly Point[]): Point {
    const side = (i: number, j: number): number => Math.hypot(bodies[i].x - bodies[j].x, bodies[i].y - bodies[j].y);
    const a = side(0, 1), b = side(1, 2), c = side(2, 0), sum = a + b + c;
    return sum > 1e-14 ? { x: (b - c) / sum, y: (2 * a - b - c) / (Math.sqrt(3) * sum) } : { x: NaN, y: NaN };
}
export function lorenzDistance(a: LorenzState, b: LorenzState): number {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
export function logDistance(a: LorenzState, b: LorenzState): number {
    return Math.log10(Math.max(1e-16, lorenzDistance(a, b)));
}
