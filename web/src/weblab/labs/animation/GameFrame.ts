import { playbackDelta } from './FixedStepClock';

/** Feed existing models safe 60 Hz slices without losing ordinary low-FPS time. */
export function advanceGameFrame(delta: number, update: (dt: number) => boolean): boolean {
    const dt = playbackDelta(delta);
    const count = Math.max(1, Math.ceil(dt * 60 - 1e-9));
    let changed = false;
    for (let step = 0; step < count; step++) changed = update(dt / count) || changed;
    return changed;
}
