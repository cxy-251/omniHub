import { body, circle, fixed, label, path, rail, rotor, scene, vector, type ExperimentScene, type Ink, type Point } from '../../../animation/ExperimentScene';
import { arrivalTimeline, energyStrip } from '../../../ui/experiment/ObservationPlots';
import type { RollingBodyRaceViewState, RollingRaceParameters } from './RollingBodyRaceTypes';
import {rollingInvestigation} from './RollingInquiry';
import {observe} from '../../../ui/experiment/ObservationFocus';

const inks: readonly Ink[] = ['cyan', 'amber', 'purple', 'coral'];
const names = ['实心球', '圆柱', '薄球壳', '圆环'];

/** All lanes, contact offsets and full-cycle bounds are fixed by the physical parameters. */
export function rollingTrackGeometry(p: RollingRaceParameters, index: number) {
    const angle = p.slopeAngleRadians, normal = { x: Math.sin(angle), y: Math.cos(angle) }, direction = { x: Math.cos(angle), y: -Math.sin(angle) };
    const pitch = Math.max(0.9, 2 * p.radius + 0.42), offset = (1.5 - index) * pitch;
    const width = p.rampLength * Math.cos(angle) + pitch * 3 * Math.sin(angle) + 2 * p.radius;
    const height = p.rampLength * Math.sin(angle) + pitch * 3 * Math.cos(angle) + 2 * p.radius;
    const start = { x: normal.x * offset - direction.x * p.rampLength / 2, y: normal.y * offset - direction.y * p.rampLength / 2 };
    const end = { x: start.x + direction.x * p.rampLength, y: start.y + direction.y * p.rampLength };
    const center = (distance: number): Point => ({ x: start.x + direction.x * distance + normal.x * p.radius,
        y: start.y + direction.y * distance + normal.y * p.radius });
    const marker = (distance: number,rotation=distance/p.radius): Point => { const at = center(distance), phase = -rotation;
        return { x: at.x + Math.cos(phase) * p.radius * 0.78, y: at.y + Math.sin(phase) * p.radius * 0.78 }; };
    return { start, end, normal, direction, width, height, center, marker };
}

export function rollingRaceScene(s: RollingBodyRaceViewState): ExperimentScene {
    const p = s.parameters, geometry = rollingTrackGeometry(p, 0), { width, height } = geometry;
    const out = scene('滚动竞速', 'a = gsinα/(1 + I/mr²) · θ = s/r',
        '白点为 0.78r 内点，细线描出真实滚迹；终点截停后保留到达前记录。', [-width / 2 - 1.8, width / 2 + 0.5, -height / 2 - 0.6, height / 2 + 0.6]);
    const reference = p.gravity * p.rampLength * Math.sin(p.slopeAngleRadians), velocityScale = 0.5 / Math.sqrt(2 * reference);
    s.snapshot.bodies.forEach((b, i) => {
        const begin=out.shapes.length,lane = rollingTrackGeometry(p, i), at = lane.center(b.distance), ink = inks[i];
        rail(out, [lane.start, lane.end]);
        const a = b.tangentialAcceleration??p.gravity * Math.sin(p.slopeAngleRadians) / (1 + b.inertiaFactor),angularAcceleration=b.angularAcceleration??a/p.radius;
        const stop = Math.min(s.snapshot.elapsedTime, b.finishTime), from = Math.max(0, stop - 0.8);
        path(out, Array.from({ length: 65 }, (_, j) => {const time=from+(stop-from)*j/64;return lane.marker(a*time*time/2,angularAcceleration*time*time/2);}), ink, 1.6, 0.75, true, true);
        if (b.id === 'solid-sphere') {
            body(out, at, p.radius, ink); const marker = lane.marker(b.distance,b.angularPosition);
            path(out, [at, marker], 'white', 1.5, 0.9);
            out.shapes.push({ kind: 'body', points: [marker], radius: p.radius * 0.08, pixelRadius: 1.2, ink: 'white' });
        } else rotor(out, at, p.radius, -b.angularPosition, ink, b.id === 'ring' ? 'ring' : b.id === 'hollow-sphere' ? 'shell' : 'disc');
        const name = { x: -width / 2 - 0.9, y: lane.start.y + lane.normal.y * p.radius };
        label(out, names[i], name, ink, 0, 6);
        if (s.showEnergy) energyStrip(out, [p.gravity * (p.rampLength - b.distance) * Math.sin(p.slopeAngleRadians),
            b.velocity ** 2 / 2, b.inertiaFactor * (p.radius*(b.angularVelocity??b.velocity/p.radius)) ** 2 / 2,b.heatPerMass??0], reference,
            { x: name.x - 0.64, y: name.y - 0.32 }, 1.28, 0.07, ['muted', 'cyan', 'amber','coral']);
        if (s.showGuides) {
            path(out, [{ x: lane.end.x - lane.normal.x * 0.16, y: lane.end.y - lane.normal.y * 0.16 },
                { x: lane.end.x + lane.normal.x * 0.5, y: lane.end.y + lane.normal.y * 0.5 }], 'white', 1.5, 0.6);
            // Captured finish states retain arrival velocity as a record, not a moving-body velocity.
            if (!b.finished) vector(out, at, { x: at.x + lane.direction.x * b.velocity * velocityScale,
                y: at.y + lane.direction.y * b.velocity * velocityScale }, ink, 0.7);
            const age = s.snapshot.elapsedTime - b.finishTime;
            if (age >= 0 && age < 0.25) circle(out, at, p.radius + age * 0.5, ink, 1 - age / 0.25);
        }
        const inquiry=rollingInvestigation({...s,inspectedBody:b.id});if(s.inspectedBody===b.id)circle(out,at,p.radius+.07,'white',.7);
        observe(out,{id:'rolling-body:'+b.id,label:names[i]+'的真实滚 / 滑状态',at,formula:inquiry.formula,description:inquiry.description,readoutLabels:inquiry.rows.map(r=>r.label)},out.shapes.slice(begin));
    });
    out.detail = arrivalTimeline(s.snapshot.elapsedTime, s.snapshot.bodies.map((b, i) => ({ label: names[i], finish: b.finishTime, ink: inks[i] })));
    out.detail.caption = '同次释放 · 比较四个到达时刻';
    const inquiry=rollingInvestigation(s);out.formula=inquiry.formula;out.note='原理想纯滚与有限摩擦滑滚分开；选中颜色物体查看门槛与功热，终点截停只保留到达前记录。';
    out.readouts = [{ label: 'Winner', value: names[s.snapshot.bodies.findIndex(b => b.id === s.diagnostics.winner)] },
        { label: 'First arrival', value: `${fixed(s.diagnostics.winnerTime, 2)} s` },
        { label: 'Time', value: `${fixed(s.snapshot.elapsedTime, 2)} s` }, { label: 'No slip', value: p.contactMode==='finite'?'逐物体检查静摩擦门槛':'原理想模式 · θ = s / r' },
        { label: '总播放时间', value: `${fixed(s.runningTime ?? s.snapshot.elapsedTime, 2)} s · 第 ${s.round ?? 1} 轮` },...inquiry.rows];
    return out;
}
