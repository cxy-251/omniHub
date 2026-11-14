import { block, body, circle, fixed, label, path, scene, spring, support, vector,
    type ExperimentScene, type Ink, type Point } from '../../../animation/ExperimentScene';
import { phasePortrait } from '../../../animation/ScientificPlots';
import { energyStrip, observationInks, phasorDial } from '../../../ui/experiment/ObservationPlots';
import type { MechanicsModel } from './MechanicsModel';
import { chainMode, coupledOscillators, drivenNaturalFrequencies, drivenOscillator, wavePendulum } from './OscillationAnalysis';

const tau = 2 * Math.PI;
const sample = (from: number, to: number, fn: (t: number) => Point, count = 240): Point[] =>
    Array.from({ length: count + 1 }, (_, i) => fn(from + (to - from) * i / count));
const fields = new WeakMap<MechanicsModel, Float32Array>();
const colors: readonly Ink[] = ['cyan', 'purple', 'amber'];
function read(s: ExperimentScene, values: Record<string, string>): void { s.readouts = Object.entries(values).map(([label, value]) => ({ label, value })); }

export function oscillatorScene(m: MechanicsModel): ExperimentScene {
    if (m.variant === 0) return pendulumWave(m);
    if (m.variant === 1) return coupledScene(m);
    if (m.variant === 2) return modeScene(m);
    return resonanceScene(m);
}

function pendulumWave(m: MechanicsModel): ExperimentScene {
    const s = scene('摆波', 'θᵢ = 0.28cos(√(g/Lᵢ)t)', '', [-4.9, 4.9, -1.25, 2.1]);
    support(s, { x: -4.5, y: 1.6 }, { x: 4.5, y: 1.6 }, 'muted');
    const pivots: Point[] = [];
    for (let i = 0; i < 11; i++) {
        const q = wavePendulum(i, m.time, m.parameter), pivot = { x: -4 + i * 0.8, y: 1.6 }, ink = colors[i % 3];
        const position = (time: number): Point => {
            const a = wavePendulum(i, time, m.parameter).theta;
            return { x: pivot.x + q.length * Math.sin(a), y: pivot.y - q.length * Math.cos(a) };
        };
        path(s, sample(Math.max(0, m.time - 0.8), m.time, position, 48), ink, 2.1, 0.75, true, true);
        path(s, [pivot, position(m.time)], 'white', 1.4, 0.85);
        body(s, position(m.time), 0.16, ink); pivots.push(pivot);
    }
    s.shapes.push({ kind: 'particle', points: pivots, pixelRadius: 2, ink: 'white' });
    const detail = scene('相位纹理', '', '', [-0.5, 10.5, -12.5, 0.5]); detail.independentAxes = true;
    let values = fields.get(m); if (!values) { values = new Float32Array(11 * 96); fields.set(m, values); }
    for (let row = 0; row < 96; row++) {
        const time = m.time - 12 * (1 - row / 95);
        for (let column = 0; column < 11; column++) values[row * 11 + column] = time < 0 ? NaN : Math.cos(wavePendulum(column, 0, m.parameter).frequency * time);
    }
    detail.field = { columns: 11, rows: 96, values, minimum: -1, maximum: 1, bounds: [-0.5, 10.5, -12, 0], diverging: true };
    detail.caption = '相位纹理 · 每列一个摆 · 12 s';
    label(detail, '短摆', { x: 0, y: -12 }, 'muted', 0, -12);
    label(detail, '长摆', { x: 10, y: -12 }, 'muted', 0, -12);
    s.detail = detail;
    read(s, { 'First period': `${fixed(tau / wavePendulum(0, 0, m.parameter).frequency)} s`,
        'Last period': `${fixed(tau / wavePendulum(10, 0, m.parameter).frequency)} s`, Amplitude: '0.280 rad', Model: 'Small-angle approximation' });
    return s;
}

function coupledScene(m: MechanicsModel): ExperimentScene {
    const t = m.time, q = coupledOscillators(t, m.parameter), initial = coupledOscillators(0, m.parameter).energy;
    const s = scene('耦合振子', 'ω₊² = 3 · ω₋² = 3 + 2k꜀ · E₁ + E₂ = E₀', '', [-5, 5, -2.3, 2.6]);
    const b1 = { x: -1.6 + q.x1, y: 0.8 }, b2 = { x: 1.6 + q.x2, y: 0.8 };
    support(s, { x: -4.6, y: 0.3 }, { x: 4.6, y: 0.3 });
    support(s, { x: -4.6, y: 0.3 }, { x: -4.6, y: 1.5 }); support(s, { x: 4.6, y: 0.3 }, { x: 4.6, y: 1.5 });
    spring(s, { x: -4.6, y: 0.8 }, b1, 'cyan'); spring(s, b1, b2, 'purple'); spring(s, b2, { x: 4.6, y: 0.8 }, 'coral');
    block(s, b1, 0.65, 0.72, 'cyan'); block(s, b2, 0.65, 0.72, 'coral');
    for (const [point, speed, ink] of [[b1, q.v1, 'cyan'], [b2, q.v2, 'coral']] as const)
        vector(s, { x: point.x, y: 1.38 }, { x: point.x + speed * 0.24, y: 1.38 }, ink);
    phasorDial(s, { x: -0.65, y: 1.82 }, 0.24, [{ angle: q.w1 * t, magnitude: 1, ink: 'cyan' }]);
    phasorDial(s, { x: 0.65, y: 1.82 }, 0.24, [{ angle: q.w2 * t, magnitude: 1, ink: 'coral' }]);
    energyStrip(s, [q.e1, q.e2], initial, { x: -3.6, y: 2.32 }, 7.2, 0.1, ['cyan', 'coral']);
    for (const [coordinate, ink, y] of [['x1', 'cyan', -0.8], ['x2', 'coral', -1.65]] as const) {
        path(s, [{ x: -4.2, y }, { x: 4.2, y }], 'muted', 1, 0.25);
        path(s, sample(Math.max(0, t - 8), t, time => ({ x: 4.2 - (t - time) * 1.05,
            y: y + coupledOscillators(time, m.parameter)[coordinate] * 0.48 })), ink, 2.1, 0.9, true, true);
    }
    s.detail = phasePortrait(sample(Math.max(0, t - 40), t, time => ({ x: time - t, y: coupledOscillators(time, m.parameter).e1 / initial })),
        { x: 0, y: q.e1 / initial }, [-40.5, 0.5, -0.08, 1.1], 't − now', 'E / E₀', 'cyan');
    path(s.detail, sample(Math.max(0, t - 40), t, time => ({ x: time - t, y: coupledOscillators(time, m.parameter).e2 / initial })), 'coral', 1.8, 0.8, true, true);
    s.detail.caption = '青 / 橙两端能量 · 40 s';
    read(s, { x1: `${fixed(q.x1)} m`, x2: `${fixed(q.x2)} m`, Energy: `${fixed(q.energy, 5)} J`,
        'ω1 / ω2': `${fixed(q.w1, 2)} / ${fixed(q.w2, 2)}`, '拍周期': `${fixed(q.beatPeriod, 2)} s` });
    return s;
}

function modeScene(m: MechanicsModel): ExperimentScene {
    const mode = Math.round(m.parameter), q = chainMode(m.time, mode), initial = chainMode(0, mode).energy;
    const s = scene('简正模', `yᵢ = 0.8sin(${mode}πi/10)cos(ωt)`, '', [-5, 5, -1.8, 1.8]);
    const points = q.displacements.map((y, i) => ({ x: -4.4 + 0.88 * i, y }));
    for (let j = 7; j >= 1; j--) if (m.time >= j * 0.045) {
        path(s, chainMode(m.time - j * 0.045, mode).displacements.map((y, i) => ({ x: -4.4 + 0.88 * i, y })),
            'purple', 1.2, 0.4 - j * 0.04, true, true);
    }
    for (let i = 1; i < points.length; i++) spring(s, points[i - 1], points[i], q.basis[i] < 0 ? 'purple' : 'cyan');
    support(s, { x: -4.4, y: -1 }, { x: -4.4, y: 1 }); support(s, { x: 4.4, y: -1 }, { x: 4.4, y: 1 });
    for (let i = 1; i <= 9; i++) {
        const ink = Math.abs(q.basis[i]) < 1e-9 ? 'white' : q.basis[i] < 0 ? 'purple' : 'amber';
        body(s, points[i], 0.18, ink);
        vector(s, points[i], { x: points[i].x, y: points[i].y + q.velocities[i] * 0.12 }, ink, 0.55);
        if (Math.abs(q.basis[i]) < 1e-9) circle(s, points[i], 0.27, 'white', 0.6);
    }
    energyStrip(s, [q.kinetic, q.potential], initial, { x: -3.8, y: -1.45 }, 7.6, 0.1, ['amber', 'purple']);
    s.detail = phasePortrait([], { x: 0, y: 0 }, [-0.94, 0.94, -3.5, 3.5], 'yᵢ', 'vᵢ');
    s.detail.shapes = s.detail.shapes.filter(shape => shape.kind !== 'body');
    for (let i = 1; i <= 9; i++) {
        const amplitude = 0.8 * q.basis[i], ink = Math.abs(amplitude) < 1e-9 ? 'white' : amplitude < 0 ? 'purple' : 'amber';
        path(s.detail, sample(0, tau, phase => ({ x: amplitude * Math.cos(phase), y: -amplitude * q.frequency * Math.sin(phase) }), 96), ink, 1.1, 0.35);
        body(s.detail, { x: q.displacements[i], y: q.velocities[i] }, 0.023, ink);
    }
    s.detail.caption = '九质点相图 · 节点留在原点';
    read(s, { Mode: String(mode), 'Natural ω': `${fixed(q.frequency)} rad/s`, Energy: `${fixed(q.energy, 5)} J`, Masses: '9' });
    return s;
}

function resonanceScene(m: MechanicsModel): ExperimentScene {
    const states = drivenNaturalFrequencies.map(w => drivenOscillator(m.time, m.parameter, w));
    const peak = states.reduce((best, q, i) => q.amplitude > states[best].amplitude ? i : best, 0);
    const s = scene('受迫共振', 'A = F₀/√((ω₀²−ω²)²+(cω)²)', '', [-3.8, 3.8, -2.3, 2.3]);
    states.forEach((q, i) => {
        const y = 1.7 - i * 0.67, ink = i === peak ? 'amber' : 'cyan', at = { x: 0.8 + q.displacement, y };
        path(s, [{ x: -2.6, y }, { x: 2, y }], 'muted', 1, 0.25);
        path(s, [{ x: 0.8 - q.amplitude, y }, { x: 0.8 + q.amplitude, y }], ink, 4, 0.23);
        spring(s, { x: -2.6, y }, at, ink); body(s, at, 0.14, ink);
        vector(s, { x: at.x, y: y + 0.24 }, { x: at.x + q.force * 0.5, y: y + 0.24 }, 'white', 0.55);
        label(s, drivenNaturalFrequencies[i].toFixed(1), { x: -3.2, y }, 'muted', 0, 0);
        phasorDial(s, { x: 2.75, y }, 0.25, [{ angle: m.parameter * m.time, magnitude: 0.9, ink: 'white' },
            { angle: q.phase, magnitude: q.amplitude / 1.1, ink }]);
    });
    support(s, { x: -2.6, y: -2 }, { x: -2.6, y: 2.1 });
    s.detail = phasePortrait([], { x: m.parameter, y: states[peak].amplitude }, [0.8, 4.2, -0.05, 1.15], 'ω', 'A');
    s.detail.shapes = s.detail.shapes.filter(shape => shape.kind !== 'body');
    drivenNaturalFrequencies.forEach((natural, i) => path(s.detail!, sample(1, 4, drive => ({ x: drive, y: drivenOscillator(0, drive, natural).amplitude })),
        i === peak ? 'amber' : observationInks[i % observationInks.length], i === peak ? 2.3 : 1.1, i === peak ? 1 : 0.3));
    path(s.detail, [{ x: m.parameter, y: 0 }, { x: m.parameter, y: 1.1 }], 'white', 1, 0.4);
    body(s.detail, { x: m.parameter, y: states[peak].amplitude }, 0.035, 'amber');
    s.detail.caption = '响应曲线 · 金色是当前最强一行';
    read(s, { 'Drive ω': `${fixed(m.parameter)} rad/s`, 'Peak natural ω': `${drivenNaturalFrequencies[peak].toFixed(1)} rad/s`,
        'Peak amplitude': `${fixed(states[peak].amplitude)} m`, '相位滞后': `${fixed(states[peak].lag * 180 / Math.PI, 1)}°`,
        '周期平均功率': `${fixed(states[peak].meanPower, 4)} W`, Damping: '0.400 N·s/m' });
    return s;
}
