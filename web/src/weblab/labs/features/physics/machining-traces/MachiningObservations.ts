import { body, circle, label, path, scene, vector, type ExperimentScene, type Point } from '../../../animation/ExperimentScene';
import { sampleCurve, TAU } from '../../../animation/CurveSampling';
import { signalLanes, type SignalLane } from '../../../ui/experiment/SignalLanes';

const curves = new Map<string, readonly SignalLane[]>();
/** Complete-cycle references cached by geometry, not by the current animation time. */
export function machineSignals(key: string, phase: number, channels: readonly {
    label: string; ink: SignalLane['ink']; sample: (phase: number) => number;
}[], caption: string): ExperimentScene {
    let cached = curves.get(key);
    if (!cached) {
        cached = channels.map(channel => {
            const points = sampleCurve(q => ({ x: q, y: channel.sample(q) }), 240);
            const valid=points.map(p=>p.y).filter(Number.isFinite),low=valid.length?Math.min(...valid):-1,high=valid.length?Math.max(...valid):1;
            const pad = Math.max(.04, (high - low) * .08);
            return { ...channel, points, minimum: low - pad, maximum: high + pad, current: 0 };
        });
        if (curves.size >= 96) curves.clear(); curves.set(key, cached);
    }
    return signalLanes(cached.map((lane, i) => ({ ...lane, current: channels[i].sample(phase) })), [0, TAU],
        ((phase % TAU) + TAU) % TAU, caption);
}

/** Tool-local coordinates: explicit moving reference, never an auto-fit of world geometry. */
export function toolContactDetail(contact: Point, center: Point, normal: Point, radius: number, angle: number,
    outline: readonly Point[]): ExperimentScene {
    const s = scene('刀具接触局部', '', '明确的接触点局部坐标，不改变主世界相机。', [-radius * 2.5, radius * 2.5, -radius * 2.5, radius * 2.5]);
    const local = (p: Point): Point => ({ x: p.x - contact.x, y: p.y - contact.y });
    path(s, outline.map(local), 'cyan', 2.2, .9); const c = local(center);
    circle(s, c, radius, 'amber', .85); path(s, [{ x: 0, y: 0 }, c], 'white', 1.8, .8);
    vector(s, { x: 0, y: 0 }, { x: normal.x * radius * 1.8, y: normal.y * radius * 1.8 }, 'purple');
    vector(s, { x: 0, y: 0 }, { x: -normal.y * radius * 1.4, y: normal.x * radius * 1.4 }, 'cyan');
    for (let i = 0; i < 6; i++) path(s, [c, { x: c.x + radius * Math.cos(angle + i * TAU / 6),
        y: c.y + radius * Math.sin(angle + i * TAU / 6) }], 'amber', 1, .4);
    body(s, { x: 0, y: 0 }, radius * .055, 'coral'); body(s, c, radius * .045, 'white');
    label(s, 'r', { x: c.x / 2, y: c.y / 2 }, 'white', 10, 8);
    s.caption = '接触点局部 · 青切线 / 紫法线 / 白刀半径'; return s;
}
