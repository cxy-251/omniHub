import type { Point } from '../../../animation/ExperimentScene';

export function circularTrackState(theta: number, omega: number, gravity: number, radius = 2.2) {
    const sin = Math.sin(theta), cos = Math.cos(theta);
    return {
        position: { x: radius * sin, y: 1.1 - radius * cos },
        velocity: { x: radius * omega * cos, y: radius * omega * sin },
        normalAcceleration: { x: -radius * omega ** 2 * sin, y: radius * omega ** 2 * cos },
        kinetic: radius ** 2 * omega ** 2 / 2, potential: gravity * radius * (1 - cos),
        reactionPerMass: radius * omega ** 2 + gravity * cos,
    };
}

export function ballisticPosition(t: number, gravity: number, vx = 3.8, vy = 7): Point {
    return { x: vx * t, y: vy * t - gravity * t * t / 2 };
}
export function ballisticShots(time: number, gravity: number): { index: number; age: number; point: Point }[] {
    const flight = 14 / gravity, interval = flight / 2.2, latest = Math.floor(time / interval), result = [];
    for (let i = 0; i < 3; i++) {
        const index = latest - i, age = time - index * interval;
        if (index >= 0 && age <= flight) result.push({ index, age, point: ballisticPosition(age, gravity) });
    }
    return result;
}
/** Inspection follows an actual in-flight shot. A not-yet-emitted older slot uses the oldest available shot. */
export function inspectedBallisticShot(time:number,gravity:number,index=0){const shots=ballisticShots(time,gravity);return shots[Math.max(0,Math.min(shots.length-1,Math.round(index)))];}

/** Same two exact frictionless tracks as before. Velocities are arrival-before-capture values. */
export function descentSample(gravity: number, elapsed: number) {
    const r = 1.2, span = Math.PI * r, drop = 2 * r, length = Math.hypot(span, drop);
    const straightTime = Math.sqrt(2 * length * length / (gravity * drop)), cycloidTime = Math.PI * Math.sqrt(r / gravity);
    const ts = Math.max(0, Math.min(elapsed, straightTime)), tc = Math.max(0, Math.min(elapsed, cycloidTime));
    const fraction = gravity * drop * ts * ts / (2 * length * length), angle = tc * Math.sqrt(gravity / r);
    return {
        straight: { x: span * fraction, y: -drop * fraction },
        cycloid: { x: r * (angle - Math.sin(angle)), y: -r * (1 - Math.cos(angle)) },
        straightVelocity: { x: gravity * drop * ts * span / (length * length), y: -gravity * drop * ts * drop / (length * length) },
        cycloidVelocity: { x: Math.sqrt(gravity * r) * (1 - Math.cos(angle)), y: -Math.sqrt(gravity * r) * Math.sin(angle) },
        straightTime, cycloidTime,
    };
}
export function descentAtTime(gravity: number, time: number) {
    const { straightTime } = descentSample(gravity, 0), elapsed = time % (straightTime + 0.45);
    const q = descentSample(gravity, elapsed);
    return { straight: q.straight, cycloid: q.cycloid, straightTime, cycloidTime: q.cycloidTime, elapsed };
}
