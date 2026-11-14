import { block, body, circle, distance, fixed, label, mix, path, polar, polygon, rail, rod, scene, spring, support, vector, type ExperimentScene, type Point } from '../../../animation/ExperimentScene';
import { diskEnergy } from '../../../animation/BilliardsWorld';
import { phasePortrait, signalPlot } from '../../../animation/ScientificPlots';
import { kineticEnergy, mechanicsVariants, momentum, pendulumEnergy, type MechanicsModel } from './MechanicsModel';
import { mechanicsPresentations } from './MechanicsPresentation';
import { oscillatorScene } from './OscillatorScenes';
import { trackScene } from './TrackScenes';
import { ballisticPosition, ballisticShots, descentAtTime } from './TrackAnalysis';
import { energyStrip, observationCloud, observationInks, velocityComparison } from '../../../ui/experiment/ObservationPlots';
import { machineSignals } from '../machining-traces/MachiningObservations';
import {sliderCrank as computeSliderCrank,fourBar as computeFourBar,camLift as computeCamLift,couplerPoint,classicKinematics} from './MechanicsKinematics';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
export const sliderCrank=computeSliderCrank;
export const fourBar=computeFourBar;
export const camLift=computeCamLift;
const TAU = 2 * Math.PI;
const origin = { x: 0, y: 0 };
const sample = (fn: (t: number) => Point, a: number, b: number, n = 180): Point[] => Array.from({ length: n + 1 }, (_, i) => fn(a + (b - a) * i / n));
function read(s: ExperimentScene, values: Record<string, string>): void { s.readouts = Object.entries(values).map(([label, value]) => ({ label, value })); }
function base(m: MechanicsModel): ExperimentScene { return scene(mechanicsVariants[m.family][m.variant], '', ''); }
function floor(s: ExperimentScene, y = -1.8, left = -4.6, right = 4.6): void {
    support(s, { x: left, y }, { x: right, y });
    for (let x = left; x < right; x += 0.35) path(s, [{ x, y: y - 0.08 }, { x: x - 0.16, y: y - 0.27 }], 'muted', 1, 0.5);
}
/** Retain the original pure API for saved callers and geometry checks. */
export function projectile(t: number, gravity: number, vx = 3.8, vy = 7): Point { return ballisticPosition(t, gravity, vx, vy); }
export function projectileShots(time: number, gravity: number): ReturnType<typeof ballisticShots> { return ballisticShots(time, gravity); }
export function descentRace(gravity: number, time: number): ReturnType<typeof descentAtTime> { return descentAtTime(gravity, time); }
export function mechanicsScene(m: MechanicsModel,values:Readonly<ParameterValues>={}): ExperimentScene {
    const s = m.family === 'kinetic-tracks' ? trackScene(m,values) : m.family === 'oscillator-fields' ? oscillatorScene(m)
        : m.family === 'collision-machines' ? collisions(m) : mechanisms(m);
    enrich(m, s,values);
    s.note = mechanicsPresentations[m.family][m.variant].subtitle;
    return s;
}
function collisions(m: MechanicsModel): ExperimentScene {
    const s = base(m);
    if (m.variant === 0) {
        s.formula = 'θ̈ = −(g/L)sinθ · K + U = E₀';
        s.note = 'Ideal cradle: instantaneous elastic transfer through the touching equal masses.';
        const r = 0.25, l = 2.3;
        // Posts clear the complete allowed 0.85 rad sweep, not just this frame's bob position.
        support(s, { x: -3.4, y: 1.8 }, { x: 3.4, y: 1.8 }, 'muted');
        support(s, { x: -3.4, y: 1.8 }, { x: -3.4, y: -0.95 }, 'muted');
        support(s, { x: 3.4, y: 1.8 }, { x: 3.4, y: -0.95 }, 'muted');
        support(s, { x: -3.6, y: -0.95 }, { x: 3.6, y: -0.95 }, 'muted');
        for (let i = 0; i < 5; i++) {
            const pivot = { x: (i - 2) * r * 2, y: 1.8 }, theta = i === m.activeEnd ? m.theta : 0;
            const bob = { x: pivot.x + l * Math.sin(theta), y: pivot.y - l * Math.cos(theta) };
            path(s, [pivot, bob], 'white', 1.5, 0.8); body(s, bob, r, i === m.activeEnd ? 'amber' : 'white');
            circle(s, pivot, 0.038, 'white', 0.75);
            const flash = Math.max(0, 1 - (m.time - m.lastTransferTime) / 0.22);
            if (flash > 0) circle(s, { x: pivot.x, y: -0.5 }, r + (1 - flash) * 0.13, 'amber', flash * 0.8);
        }
        const e = pendulumEnergy(m.theta, m.omega, 9.81, l);
        read(s, { Energy: `${fixed(e, 5)} J`, Drift: `${((e - m.energy0) / m.energy0 * 100).toExponential(1)} %`, Transfers: String(m.impacts), Model: 'Instantaneous ideal impacts' });
    } else if (m.variant < 3) {
        s.formula = '两车碰撞：Σmu = Σmv · Σ½mu² = Σ½mv²';
        s.note = 'Collisions resolve at contact. Fixed walls exert external impulse; total momentum may change.';
        floor(s, -0.8, -4.3, 4.3); support(s, { x: -4.3, y: -0.8 }, { x: -4.3, y: 0.6 }); support(s, { x: 4.3, y: -0.8 }, { x: 4.3, y: 0.6 });
        m.bodies.forEach((b, i) => {
            // One-dimensional carts: flat contact faces match the model's x half-widths,
            // including unequal masses. Different-radius spheres on a floor would not.
            const at = { x: b.x, y: -0.32 };
            block(s, at, b.radius * 2, 0.5, observationInks[i]);
            body(s, { x: b.x - b.radius * 0.6, y: -0.65 }, 0.07, 'white');
            body(s, { x: b.x + b.radius * 0.6, y: -0.65 }, 0.07, 'white');
            if (m.variant === 2) label(s, `${fixed(b.mass, 1)} kg`, at, 'white', 0, 34);
            const end = { x: at.x + b.v * 0.25, y: at.y + 0.55 }, sign = Math.sign(b.v);
            path(s, [{ x: at.x, y: at.y + 0.55 }, end], observationInks[i], 2.5);
            path(s, [{ x: end.x - sign * 0.09, y: end.y - 0.055 }, end, { x: end.x - sign * 0.09, y: end.y + 0.055 }], observationInks[i], 2);
        });
        for (const contact of m.contacts) {
            const fade = Math.max(0, 1 - (m.time - contact.time) / 0.4);
            if (fade > 0) {
                path(s, [{ x: contact.x, y: -0.65 }, { x: contact.x, y: 0.38 }], 'white', 2, fade * 0.8, false, true);
                circle(s, { x: contact.x, y: -0.32 }, 0.08 + (1 - fade) * 0.25, 'white', fade);
            }
        }
        read(s, { Energy: `${fixed(kineticEnergy(m.bodies), 5)} J`, 'Total momentum': `${fixed(momentum(m.bodies))} kg·m/s`, Impacts: String(m.impacts), Restitution: '1.000' });
    } else {
        s.formula = 'J ∥ n · v′ₜ = vₜ · e = 1';
        s.note = 'Event-resolved disk–disk and wall contacts. The chamber is fixed; no automatic reset.';
        const box = [{ x: -4, y: -2 }, { x: 4, y: -2 }, { x: 4, y: 2 }, { x: -4, y: 2 }, { x: -4, y: -2 }];
        rail(s, box); const world = m.gas!;
        world.disks.forEach((disk, i) => {
            const ink = observationInks[disk.ink];
            path(s, m.gasTrails[i], ink, 1.5, 0.75, true, true); body(s, disk, disk.radius, ink);
        });
        world.impacts.forEach(impact => {
            const fade = Math.max(0, 1 - (world.time - impact.time) * 2);
            circle(s, impact, 0.06 + (world.time - impact.time) * 0.25, observationInks[impact.ink], fade);
            path(s, [{ x: impact.x - impact.normal.x * 0.22, y: impact.y - impact.normal.y * 0.22 },
                { x: impact.x + impact.normal.x * 0.22, y: impact.y + impact.normal.y * 0.22 }], 'white', 1.4, fade * 0.6);
        });
        const energy = diskEnergy(world.disks);
        read(s, { Particles: String(world.disks.length), Energy: `${fixed(energy, 5)} J`, Impacts: String(world.collisions),
            Drift: `${((energy / world.initialEnergy - 1) * 100).toExponential(1)} %` });
    }
    return s;
}
function mechanisms(m: MechanicsModel): ExperimentScene {
    const s = base(m), omega = m.variant === 0 ? 1 : m.parameter, angle = m.time * omega;
    s.note = 'Motor-driven kinematics. Link constraints are solved geometrically; no torque simulation is claimed.';
    if (m.variant === 0) {
        const q = sliderCrank(angle, m.parameter), offset = -q.length / 2;
        const shift = (p: Point): Point => ({ x: p.x + offset, y: p.y });
        s.formula = 'x = r cos θ + √(L² - r² sin²θ)';
        floor(s, -1.45, -3.2, 4); support(s, { x: offset, y: -1.45 }, shift(origin));
        support(s, { x: offset - 0.25, y: -0.5 }, { x: q.length + 1.4 + offset, y: -0.5 });
        circle(s, shift(origin), q.radius, 'purple', 0.6);
        block(s, shift(q.slider), 0.65, 0.75, 'cyan'); rod(s, shift(origin), shift(q.crank), 'amber'); rod(s, shift(q.crank), shift(q.slider));
        body(s, shift(origin), 0.12, 'white'); body(s, shift(q.crank), 0.10, 'amber'); body(s, shift(q.slider), 0.10, 'cyan');
        read(s, { Displacement: `${fixed(q.slider.x)} m`, 'Rod length': `${fixed(distance(q.crank, q.slider), 5)} m`, 'Closure error': Math.abs(distance(q.crank, q.slider) - q.length).toExponential(1), 'Motor ω': '1.000 rad/s' });
    } else if (m.variant === 1) {
        const r = 1.2, pin = polar(origin, r, angle), carriage = { x: pin.x, y: 0 };
        s.formula = 'x = r cosθ · v = −rω sinθ'; floor(s, -1.85, -3.4, 3.4);
        support(s, { x: 0, y: -1.85 }, origin);
        path(s, [{ x: -4, y: 0 }, { x: 4, y: 0 }], 'muted', 4, 0.5);
        block(s, carriage, 0.58, 3.1, 'cyan'); path(s, [{ x: carriage.x, y: -1.4 }, { x: carriage.x, y: 1.4 }], 'grid', 8);
        circle(s, origin, r, 'purple', 0.6); rod(s, origin, pin, 'amber'); body(s, origin, 0.12, 'white'); body(s, pin, 0.13, 'amber');
        read(s, { x: `${fixed(pin.x)} m`, Velocity: `${fixed(-r * omega * Math.sin(angle))} m/s`, Stroke: `${fixed(2 * r)} m`, 'Motor ω': `${fixed(omega)} rad/s` });
    } else if (m.variant === 2) {
        const q = fourBar(angle); s.formula = '|AB| = 0.8 · |BC| = 2.7 · |CD| = 1.7';
        floor(s, -1.6, -2.6, 3); support(s, { x: q.a.x, y: -1.6 }, q.a); support(s, { x: q.d.x, y: -1.6 }, q.d);
        path(s, sample(t => fourBar(t).c, 0, TAU), 'cyan', 1.5, 0.5, true);
        rod(s, q.a, q.b, 'amber'); rod(s, q.b, q.c); rod(s, q.c, q.d, 'cyan');
        [q.a, q.b, q.c, q.d].forEach((p, i) => body(s, p, 0.10, i === 1 ? 'amber' : 'cyan'));
        read(s, { AB: fixed(distance(q.a, q.b), 5), BC: fixed(distance(q.b, q.c), 5), CD: fixed(distance(q.c, q.d), 5), 'Motor ω': `${fixed(omega)} rad/s` });
    } else {
        const radius = (a: number): number => 1 + camLift(a), height = radius(Math.PI / 2 - angle);
        s.bounds = [-4, 4, -2.3, 4]; s.formula = '径向尖顶凸轮 · 简谐升 / 停 / 回 / 停';
        s.note = 'Prescribed motor motion with a radial point follower. Spring keeps the follower in contact.';
        support(s, { x: 0, y: -1.95 }, origin);
        support(s, { x: -2.4, y: -1.95 }, { x: -2.4, y: 2.5 });
        support(s, { x: -2.4, y: 2.5 }, { x: 0.6, y: 2.5 });
        const outline = sample(a => polar(origin, radius(a), a + angle), 0, TAU, 300);
        polygon(s, outline, 'amber', 0.12); path(s, outline, 'muted', 11, 0.5); path(s, outline, 'amber', 3, 1, false, true);
        rod(s, { x: 0, y: height }, { x: 0, y: height + 1.25 }); block(s, { x: 0, y: 2.5 }, 0.85, 0.3, 'cyan');
        spring(s, { x: 0, y: height + 0.15 }, { x: 0, y: 2.3 }, 'purple');
        body(s, { x: 0, y: height }, 0.06, 'coral'); body(s, origin, 0.14, 'white');
        rod(s, origin, polar(origin, 0.6, angle), 'amber'); floor(s, -1.95, -2.7, 2.7);
        read(s, { Lift: `${fixed(height - 1)} m`, 'Contact y': `${fixed(height)} m`, 'Motor ω': `${fixed(omega)} rad/s`, Follower: 'Radial point contact' });
    }
    return s;
}

/** Every secondary view uses the same model sample or the same closed-form solution as its mechanism. */
function enrich(m: MechanicsModel, s: ExperimentScene,values:Readonly<ParameterValues>): void {
    const t = m.time, v = m.variant, p = m.parameter;
    if (m.family === 'collision-machines' && v === 0) {
        s.bounds = [-3.9, 3.9, -1.65, 2.2];
        for (const x of [-1, 1]) path(s, sample(a => ({ x: x + 2.3 * Math.sin(a), y: 1.8 - 2.3 * Math.cos(a) }), -p, p, 90), 'purple', 1, 0.35);
        const kinetic = 0.5 * 2.3 ** 2 * m.omega ** 2, potential = 9.81 * 2.3 * (1 - Math.cos(m.theta));
        energyStrip(s, [kinetic, potential], m.energy0, { x: -1.8, y: -1.32 }, 3.6, 0.13, ['amber', 'purple']);
        const recent = m.history.filter(row => t - row.time <= 8);
        s.detail = phasePortrait(recent.map(row => ({ x: row.time - t, y: 0.5 * 2.3 ** 2 * row.omega ** 2 / m.energy0 })),
            { x: 0, y: kinetic / m.energy0 }, [-8.2, 0.2, -0.08, 1.12], 't − now', 'E / E₀', 'amber');
        s.detail.caption = '金色动能 · 紫色势能 · 8 s';
        path(s.detail, recent.map(row => ({ x: row.time - t, y: 9.81 * 2.3 * (1 - Math.cos(row.theta)) / m.energy0 })), 'purple', 1.8, 0.8, false, true);
    } else if (m.family === 'collision-machines' && v < 3) {
        s.bounds = [-4.8, 4.8, -3.1, 1.5];
        path(s, [{ x: -4.3, y: -1.25 }, { x: 4.3, y: -1.25 }], 'muted', 1, 0.4);
        m.bodies.forEach((_, index) => path(s, m.history.filter(row => t - row.time <= 8).map(row => ({ x: row.carts[index], y: -1.4 - (t - row.time) * 0.15 })),
            observationInks[index], 2, 0.85, true, true));
        const contacts = m.contacts.filter(contact => t - contact.time <= 8);
        s.shapes.push({ kind: 'particle', points: contacts.map(contact => ({ x: contact.x, y: -1.4 - (t - contact.time) * 0.15 })),
            radius: 0.035, ink: 'white', opacity: 0.85, history: true });
        label(s, '8 s 时空轨迹', { x: 0, y: -2.8 }, 'muted', 0, 0);
        const last = m.contacts[m.contacts.length - 1];
        const before = last?.before ?? m.bodies.slice(0, 2).map(b => b.v), after = last?.after ?? before;
        const masses = last?.masses ?? m.bodies.slice(0, 2).map(b => b.mass);
        const limit = Math.sqrt(2 * m.initialKineticEnergy / Math.min(...m.bodies.map(b => b.mass)));
        s.detail = velocityComparison(before, after, (last?.indices ?? [0, 1]).map(i => observationInks[i]), limit,
            last ? `${last.indices.length === 1 ? '撞墙 · 墙提供外冲量' : '最近一次两车碰撞'} · t=${last.time.toFixed(2)}s` : '等待第一次碰撞 · 速度对照');
        s.detail.caption = last ? `${last.indices.length === 1 ? '撞墙 · 外冲量' : '两车碰撞'} · ${last.time.toFixed(2)}s` : '等待首次碰撞 · 初速度';
        const eBefore = before.reduce((e, v, i) => e + 0.5 * masses[i] * v * v, 0);
        s.detail.readouts = [{ label: '碰撞前动能', value: eBefore.toFixed(5) },
            { label: '碰撞后动能', value: after.reduce((e, v, i) => e + 0.5 * masses[i] * v * v, 0).toFixed(5) }];
        energyStrip(s, m.bodies.map(b => 0.5 * b.mass * b.v * b.v), m.initialKineticEnergy, { x: -4.2, y: 1.08 }, 8.4, 0.11);
    } else if (m.family === 'collision-machines' && v === 3) {
        s.bounds = [-4.4, 4.4, -2.4, 2.4];
        const world = m.gas!, limit = Math.sqrt(2 * world.initialEnergy);
        s.detail = observationCloud('速度空间 · 距圆心越远，速率越大', [-limit, limit, -limit, limit], 'vₓ', 'vᵧ',
            observationInks.map((ink, index) => ({ ink, points: world.disks.filter(d => d.ink === index).map(d => ({ x: d.vx, y: d.vy })) })));
        // Equal units on both axes: the RMS-speed ring is a true circle, not a stretched velocity ellipse.
        s.detail.independentAxes = false;
        s.detail.caption = '速度空间 · 白圈是均方根速率';
        circle(s.detail, origin, Math.sqrt(2 * world.initialEnergy / world.disks.length), 'white', 0.25);
        world.disks.forEach(d => body(s.detail!, { x: d.vx, y: d.vy }, limit * 0.027, observationInks[d.ink]));
        energyStrip(s, observationInks.map((_, index) => diskEnergy(world.disks.filter(d => d.ink === index))), world.initialEnergy,
            { x: -3.8, y: 2.28 }, 7.6, 0.11);
    } else if (m.family === 'mechanical-linkages') {
        const omega = v === 0 ? 1 : p, angle = t * omega,along=Number(values.couplerAlong??.55),normal=Number(values.couplerNormal??.22),coupler=(a:number)=>couplerPoint(a,along,normal);
        if (v === 0) {
            s.bounds = [-3.8, 4.4, -2.1, 2.4];
            s.detail = signalPlot(a => sliderCrank(a, p).slider.x, angle, 0.9 * p - 0.9, 0.9 * p + 0.9, 'x');
        } else if (v === 1) {
            s.bounds = [-3.8, 3.8, -2.3, 2.3];
            s.detail = signalPlot(a => 1.2 * Math.cos(a), angle, -1.2, 1.2, 'x');
        } else if (v === 2) {
            s.bounds = [-3.7, 3.8, -2.8, 3.4];
            const q = fourBar(angle), at = coupler(angle);
            path(s, sample(coupler, 0, TAU, 600), 'cyan', 2.4, 0.7, true, true);
            path(s, sample(coupler, angle - 0.8, angle, 100), 'amber', 3, 1, true, true);
            polygon(s, [q.b, q.c, at], 'cyan', 0.1); rod(s, mix(q.b, q.c, along), at, 'cyan'); body(s, at, 0.09, 'amber');
            s.detail = signalPlot(a => coupler(a).y, angle, -0.6, 2.8, 'y');
        } else {
            s.detail = signalPlot(a => camLift(Math.PI / 2 - a), angle, 0, 0.8, 'lift');
        }
        const output=(a:number):number=>v===0?sliderCrank(a,p).slider.x:v===1?1.2*Math.cos(a):v===2?coupler(a).y:camLift(Math.PI/2-a);
        const velocity=(a:number)=>{const q=classicKinematics(v,a,p,along,normal);return v<2?q.velocity.x:q.velocity.y;};
        const acceleration=(a:number)=>{const q=classicKinematics(v,a,p,along,normal);return q.acceleration?(v<2?q.acceleration.x:q.acceleration.y):NaN;};
        s.detail=machineSignals(`classic:${v}:${p}:${along}:${normal}`,angle,[{label:v===2?'描点 y':'位移',ink:'cyan',sample:output},
            {label:'速度',ink:'purple',sample:velocity},{label:'加速',ink:'amber',sample:acceleration}],
            '同一输入角 θ · 位置 / 速度 / 加速度分行比较');
        s.note+=' 全周期曲线是当前构型的解析参考；每行独立刻度，白游标与机构同步。';
    }
}
