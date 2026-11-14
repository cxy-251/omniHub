import { block, body, circle, fixed, label, path, rod, scene, support, vector, type ExperimentScene, type Point } from '../../../animation/ExperimentScene';
import { phasePortrait } from '../../../animation/ScientificPlots';
import { arrivalTimeline, energyStrip } from '../../../ui/experiment/ObservationPlots';
import { scalarStroke } from '../../../ui/experiment/ScalarStroke';
import type { MechanicsModel } from './MechanicsModel';
import { ballisticPosition, ballisticShots, inspectedBallisticShot,circularTrackState, descentAtTime, descentSample } from './TrackAnalysis';
import type {ParameterValues} from '../../../parameters/ParameterSchema';

const tau = 2 * Math.PI;
const samples = (from: number, to: number, count = 96): number[] => Array.from({ length: count + 1 }, (_, i) => from + (to - from) * i / count);
function read(s: ExperimentScene, values: Record<string, string>): void { s.readouts = Object.entries(values).map(([label, value]) => ({ label, value })); }
function foot(s: ExperimentScene, y: number, left: number, right: number): void {
    support(s, { x: left, y }, { x: right, y }, 'muted');
    for (let x = left; x < right; x += 0.45) path(s, [{ x, y: y - 0.08 }, { x: x - 0.16, y: y - 0.25 }], 'muted', 1, 0.35);
}

export function trackScene(m: MechanicsModel,values:Readonly<ParameterValues>={}): ExperimentScene {
    return m.variant < 2 ? circularScene(m) : m.variant === 2 ? descentScene(m) : projectileScene(m,values);
}
function circularScene(m: MechanicsModel): ExperimentScene {
    const loop = m.variant === 1, r = 2.2, g = m.parameter, q = circularTrackState(m.theta, m.omega, g);
    const s = scene(loop ? '闭环约束' : '圆弧轨道', 'v = rω · K + U = E₀ · N/m = rω² + gcosθ', '',
        loop ? [-3.5, 3.5, -2.2, 3.7] : [-3.5, 3.5, -2.2, 1.5]);
    const angles = samples(loop ? -Math.PI : -1.35, loop ? Math.PI : 1.35);
    const at = (a: number): Point => ({ x: r * Math.sin(a), y: 1.1 - r * Math.cos(a) });
    path(s, angles.map(at), 'muted', 11, 0.45); path(s, angles.map(at), 'white', 2, 0.45);
    const accessible = samples(loop ? -Math.PI : -1.15, loop ? Math.PI : 1.15);
    const speeds = accessible.map(a => Math.sqrt(Math.max(0, 2 * (m.energy0 - g * r * (1 - Math.cos(a))))));
    scalarStroke(s, accessible.map(at), speeds, 0, Math.sqrt(2 * m.energy0), 3.5);
    foot(s, -1.75, -3, 3);
    for (const angle of [-1.1, 0, 1.1]) { const p = at(angle); support(s, p, { x: p.x, y: -1.75 }, 'muted'); }
    if (loop) for (const x of [-r, r]) support(s, { x, y: 1.1 }, { x, y: -1.75 }, 'muted');
    const center = { x: 0, y: 1.1 };
    path(s, [center, q.position], 'muted', 1, 0.45); circle(s, center, 0.04, 'white');
    path(s, m.history.filter(row => m.time - row.time <= 0.8).map(row => at(row.theta)), 'amber', 3, 0.9, true, true);
    const vScale = 0.8 / Math.sqrt(2 * m.energy0), aScale = 0.7 / (6 * g);
    vector(s, q.position, { x: q.position.x + q.velocity.x * vScale, y: q.position.y + q.velocity.y * vScale }, 'cyan');
    vector(s, q.position, { x: q.position.x + q.normalAcceleration.x * aScale, y: q.position.y + q.normalAcceleration.y * aScale }, 'purple');
    body(s, q.position, 0.17, 'amber');
    const referenceY = loop ? 3.52 : 1.28;
    energyStrip(s, [q.kinetic, q.potential], m.energy0, { x: -2.1, y: referenceY }, 4.2, 0.09, ['amber', 'purple']);
    const limit = loop ? Math.PI : 1.45, ymax = loop ? 1.2 : 1.8;
    const angle = Math.atan2(Math.sin(m.theta), Math.cos(m.theta));
    s.detail = phasePortrait(samples(-limit, limit).map(a => ({ x: a, y: g * r * (1 - Math.cos(a)) / m.energy0 })),
        { x: angle, y: q.potential / m.energy0 }, [-limit - 0.15, limit + 0.15, -0.12, ymax], 'θ', 'E / E₀', 'purple');
    path(s.detail, [{ x: -limit, y: 1 }, { x: limit, y: 1 }], 'white', 1.2, 0.45);
    path(s.detail, [{ x: angle, y: q.potential / m.energy0 }, { x: angle, y: (q.kinetic + q.potential) / m.energy0 }], 'amber', 3, 1);
    s.detail.caption = '势能地形 · 金色竖段为动能';
    read(s, { Speed: `${fixed(Math.hypot(q.velocity.x, q.velocity.y))} m/s`, Energy: `${fixed(q.kinetic + q.potential)} J`,
        Drift: `${((q.kinetic + q.potential - m.energy0) / m.energy0 * 100).toExponential(1)} %`, Radius: '2.20 m', 'N / m': `${fixed(q.reactionPerMass, 2)} m/s²` });
    return s;
}

function descentScene(m: MechanicsModel): ExperimentScene {
    const g = m.parameter, q = descentAtTime(g, m.time), start = { x: -Math.PI * 1.2 / 2, y: 1.5 };
    const shift = (p: Point): Point => ({ x: start.x + p.x, y: start.y + p.y });
    const end = shift(descentSample(g, q.cycloidTime).cycloid);
    const s = scene('最速降线', 'T摆线 = π√(r/g) · v² = 2gΔh', '', [-3.1, 3.1, -2, 2.3]);
    const cycloid = samples(0, q.cycloidTime).map(t => descentSample(g, t)), straight = samples(0, q.straightTime).map(t => descentSample(g, t));
    path(s, [start, end], 'muted', 10, 0.45); path(s, cycloid.map(row => shift(row.cycloid)), 'muted', 10, 0.45);
    scalarStroke(s, cycloid.map(row => shift(row.cycloid)), cycloid.map(row => Math.hypot(row.cycloidVelocity.x, row.cycloidVelocity.y)), 0, Math.sqrt(4.8 * g), 3.5);
    // The same speed colour means the same physical speed on either path.
    scalarStroke(s, straight.map(row => shift(row.straight)), straight.map(row => Math.hypot(row.straightVelocity.x, row.straightVelocity.y)), 0, Math.sqrt(4.8 * g), 3.5);
    for (const fraction of [0.2, 0.4, 0.6, 0.8]) {
        const row = descentSample(g, q.cycloidTime * fraction);
        path(s, [shift(row.cycloid), shift(row.straight)], 'white', 1, 0.19);
    }
    foot(s, -1.5, -2.7, 2.7); support(s, start, { x: start.x, y: -1.5 }, 'muted'); support(s, end, { x: end.x, y: -1.5 }, 'muted');
    const interval = (q.straightTime + 0.45) / 2;
    for (const lag of [interval, 0]) if (m.time >= lag) {
        const pair = descentAtTime(g, m.time - lag), radius = lag ? 0.1 : 0.16;
        for (const [coordinate, ink] of [['straight', 'purple'], ['cycloid', 'cyan']] as const) {
            path(s, samples(Math.max(0, pair.elapsed - 0.45), Math.min(pair.elapsed, coordinate === 'cycloid' ? q.cycloidTime : q.straightTime), 48)
                .map(t => shift(descentSample(g, t)[coordinate])), ink, 2.5, 0.7, true, true);
            if (!lag && pair.elapsed < (coordinate === 'cycloid' ? q.cycloidTime : q.straightTime)) {
                const velocity = descentSample(g, pair.elapsed)[coordinate === 'cycloid' ? 'cycloidVelocity' : 'straightVelocity'], at = shift(pair[coordinate]);
                vector(s, at, { x: at.x + velocity.x * 0.1, y: at.y + velocity.y * 0.1 }, ink);
            }
            body(s, shift(pair[coordinate]), radius, ink);
        }
    }
    label(s, '同刻位置', { x: -0.2, y: 1.65 }, 'muted', 0, 0);
    s.detail = arrivalTimeline(q.elapsed, [{ label: '摆线', finish: q.cycloidTime, ink: 'cyan' }, { label: '直线', finish: q.straightTime, ink: 'purple' }]);
    s.detail.caption = '同次释放 · 固定刻线为到达时刻';
    read(s, { Elapsed: `${fixed(Math.min(q.elapsed, q.straightTime))} s`, Straight: `${fixed(q.straightTime)} s`, Cycloid: `${fixed(q.cycloidTime)} s`,
        Status: q.elapsed > q.straightTime ? 'Reset pending' : 'Racing', '节省时间': `${fixed(q.straightTime - q.cycloidTime, 3)} s` });
    return s;
}

function projectileScene(m: MechanicsModel,values:Readonly<ParameterValues>): ExperimentScene {
    const g = m.parameter, flight = 14 / g, range = 3.8 * flight, shots = ballisticShots(m.time, g),focus=inspectedBallisticShot(m.time,g,Number(values.inspectShot??0)),age=focus.age;
    const start = { x: -range / 2, y: -1.4 }, at = (t: number): Point => { const q = ballisticPosition(t, g); return { x: start.x + q.x, y: start.y + q.y }; };
    const s = scene('抛体分解', 'x = vₓt · y = vᵧ₀t − ½gt² · vᵧ = vᵧ₀ − gt', '', [-range / 2 - 1, range / 2 + 1, -2.3, 49 / (2 * g) - 0.7]);
    foot(s, -1.75, start.x - 0.6, -start.x + 0.6);
    block(s, { x: start.x, y: -1.65 }, 0.65, 0.28, 'purple'); rod(s, { x: start.x - 0.2, y: -1.6 }, { x: start.x + 0.12, y: -1.14 });
    block(s, { x: -start.x, y: -1.63 }, 0.7, 0.2, 'cyan');
    const times = samples(0, flight);
    path(s, times.map(at), 'muted', 5, 0.45);
    scalarStroke(s, times.map(at), times.map(t => Math.hypot(3.8, 7 - g * t)), 0, Math.hypot(3.8, 7), 2.8, 0.6);
    s.shapes.push({ kind: 'particle', points: samples(0, flight, 12).map(at), pixelRadius: 1.6, ink: 'white', opacity: 0.6 });
    for (const shot of [...shots].reverse()) {
        path(s, samples(Math.max(0, shot.age - 0.35), shot.age, 48).map(at), shot.index === focus.index ? 'amber' : 'cyan', 2.3, 0.8, true, true);
        body(s, at(shot.age), shot.index === focus.index ? 0.14 : 0.1, shot.index === focus.index ? 'amber' : 'cyan');
    }
    const q = at(age), vy = 7 - g * age, scale = 0.1;
    path(s, [{ x: start.x - 0.55, y: q.y }, q, { x: q.x, y: start.y }], 'white', 1, 0.25);
    path(s, [{ x: start.x - 0.55, y: start.y }, { x: start.x - 0.55, y: at(flight / 2).y }], 'purple', 1, 0.25);
    circle(s, { x: q.x, y: start.y }, 0.065, 'cyan'); circle(s, { x: start.x - 0.55, y: q.y }, 0.065, 'purple');
    vector(s, q, { x: q.x + 3.8 * scale, y: q.y }, 'cyan'); vector(s, q, { x: q.x, y: q.y + vy * scale }, 'purple');
    vector(s, q, { x: q.x + 3.8 * scale, y: q.y + vy * scale }, 'amber');
    s.detail = phasePortrait([{ x: 0, y: 3.8 }, { x: flight, y: 3.8 }], { x: age, y: 3.8 },
        [-flight * 0.06, flight * 1.06, -8, 9], 't / s', 'm/s', 'cyan');
    s.detail.shapes = s.detail.shapes.filter(shape => shape.kind !== 'body');
    path(s.detail, times.map(t => ({ x: t, y: 7 - g * t })), 'purple', 1.8, 0.9, false, true);
    path(s.detail, times.map(t => ({ x: t, y: Math.hypot(3.8, 7 - g * t) })), 'amber', 1.8, 0.9, false, true);
    path(s.detail, [{ x: age, y: -7 }, { x: age, y: 8.1 }], 'white', 1, 0.3);
    for (const [value, ink] of [[3.8, 'cyan'], [vy, 'purple'], [Math.hypot(3.8, vy), 'amber']] as const)
        s.detail.shapes.push({ kind: 'particle', points: [{ x: age, y: value }], pixelRadius: 2.2, ink });
    s.detail.caption = '速度对照 · 青 vₓ · 紫 vᵧ · 金 |v|';
    read(s, { Shot: String(focus.index + 1), 'vx / vy': `${fixed(3.8, 2)} / ${fixed(vy, 2)} m/s`,
        Energy: `${fixed(0.5 * (3.8 ** 2 + vy * vy) + g * ballisticPosition(age, g).y)} J`, Range: `${fixed(range)} m`, '腾空时间': `${fixed(flight)} s` });
    return s;
}
