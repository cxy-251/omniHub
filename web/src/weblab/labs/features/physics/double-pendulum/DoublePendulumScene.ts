import { body, fixed, path, rod, scene, support, vector, type ExperimentScene } from '../../../animation/ExperimentScene';
import { observationCloud } from '../../../ui/experiment/ObservationPlots';
import { signalLanes } from '../../../ui/experiment/SignalLanes';
import type { DoublePendulumViewState } from './DoublePendulumTypes';
import {appendDoublePendulumInquiry} from './DoublePendulumInquiry';

/** Necessary height bounds from V = g(m1*y1 + m2*y2) <= E and link lengths.
 * These reserve all energetically reachable positions, not just the current pose.
 */
export function doublePendulumBounds(s: DoublePendulumViewState): ExperimentScene['bounds'] {
    const { mass1: m1, mass2: m2, length1: l1, length2: l2 } = s;
    const e = s.framingEnergy / s.gravity;
    const upper1 = Math.min(l1, (e + m2 * l2) / (m1 + m2));
    const upper2 = Math.min(l1 + l2, (e + m1 * l1) / m2, (e + m1 * l2) / (m1 + m2));
    const margin = Math.max(0.14 * Math.sqrt(m1), 0.16 * Math.sqrt(m2)) + 0.17;
    const reach = l1 + l2 + margin;
    return [-reach, reach, -reach, Math.max(0.52, upper1, upper2) + margin];
}
export function createDoublePendulumScene(s: DoublePendulumViewState, title: string): ExperimentScene {
    const result = scene(title, 'RK4 数值积分 · 相近初值 · 能量偏差实时测量',
        '相近释放角逐渐分离；修改质量、杆长或重力后，两条轨迹同时重新演化。', doublePendulumBounds(s));
    const pivot = { x: 0, y: 0 };
    for (const [trail, ink] of [[s.trail, 'amber'], [s.companionTrail, 'cyan']] as const) {
        for (let chunk = 0; chunk < 4; chunk++) {
            const a = Math.floor(trail.length * chunk / 4), b = Math.min(trail.length, Math.floor(trail.length * (chunk + 1) / 4) + 1);
            path(result, trail.slice(a, b), ink, chunk === 3 ? 3 : 2, 0.30 + chunk * 0.22, true, true);
        }
    }
    support(result, { x: -0.75, y: 0.32 }, { x: 0.75, y: 0.32 }); rod(result, { x: 0, y: 0.32 }, pivot);
    path(result, [pivot, s.companionPositions.first, s.companionPositions.second], 'cyan', 2.4, 0.8);
    body(result, s.companionPositions.first, 0.042 * Math.sqrt(s.mass1), 'cyan'); body(result, s.companionPositions.second, 0.048 * Math.sqrt(s.mass2), 'cyan');
    rod(result, pivot, s.positions.first); rod(result, s.positions.first, s.positions.second);
    body(result, pivot, 0.036, 'white'); body(result, s.positions.first, 0.052 * Math.sqrt(s.mass1), 'amber'); body(result, s.positions.second, 0.06 * Math.sqrt(s.mass2), 'coral');
    if (s.phaseTrail) {
        result.detail = observationCloud('双摆相空间', [-Math.PI, Math.PI, -1.08, 1.08], 'θ₂', 'p₂ / p*', [
            { points: s.phaseTrail.map(p => ({ x: p.x, y: p.y / s.phaseMomentumScale })), ink: 'amber', opacity: 0.6, highlightLast: true },
            { points: s.companionPhaseTrail.map(p => ({ x: p.x, y: p.y / s.phaseMomentumScale })), ink: 'cyan', opacity: 0.6, highlightLast: true },
        ]);
        result.detail.caption = '下杆角度 × 正则动量 · 最近 30 s';
        const speedLimit = s.phaseMomentumScale / (s.mass2 * s.length2), scale = 0.14 / speedLimit;
        for (const [at, velocity, ink] of [[s.positions.second, s.tipVelocity, 'amber'],
            [s.companionPositions.second, s.companionTipVelocity, 'cyan']] as const)
            vector(result, at, { x: at.x + scale * velocity.x, y: at.y + scale * velocity.y }, ink, 0.8);
    }
    result.readouts = [
        { label: 'Energy', value: `${fixed(s.totalEnergy, 5)} J` }, { label: 'Drift', value: `${(s.energyDrift * 100).toExponential(2)} %` },
        { label: 'Separation', value: `${fixed(s.divergence)} m` }, { label: 'Time', value: `${fixed(s.elapsedTime, 2)} s` }, { label: 'Step', value: '1 / 240 s' },
    ];
    if(s.showSeparation&&s.separationTrail){const left=Math.max(0,s.elapsedTime-30);
        result.detail=signalLanes([{label:'末端距离 m',ink:'amber',points:s.separationTrail,current:s.divergence,minimum:0,maximum:2*(s.length1+s.length2)}],
            [left,left+30],s.elapsedTime,`初始角差 ${s.initialDifference?.toFixed(2)}° · 两份模型独立演化`);}
    appendDoublePendulumInquiry(result,s);
    return result;
}
