import { body, circle, fixed, label, path, rail, rotor, scene, vector, type ExperimentScene, type Ink, type Point } from '../../animation/ExperimentScene';
import { observationCloud } from '../../ui/experiment/ObservationPlots';
import { signalLanes } from '../../ui/experiment/SignalLanes';
import { configurationPoint, logDistance, lorenzDistance } from './NonlinearObservations';
import type { ChaoticBilliardsViewState } from './chaotic-billiards/ChaoticBilliardsTypes';
import {appendBilliardInquiry} from './chaotic-billiards/BilliardInquiry';
import type { LorenzAttractorViewState, LorenzState } from './lorenz-attractor/LorenzAttractorTypes';
import {projectLorenz,appendLorenzInquiry} from './lorenz-attractor/LorenzInquiry';
import type { PlanarThreeBodyViewState } from './restricted-three-body/RestrictedThreeBodyTypes';
import {appendThreeBodyInquiry} from './restricted-three-body/ThreeBodyInquiry';
import {observedPath} from '../../animation/ScientificPlots';
import { rollingRaceScene } from './rolling-body-race/RollingRaceScene';
import type { RollingBodyRaceViewState } from './rolling-body-race/RollingBodyRaceTypes';

const inks: Ink[] = ['cyan', 'amber', 'purple', 'coral'];
const samples = (fn: (t: number) => Point, from: number, to: number, count = 240): Point[] =>
    Array.from({ length: count + 1 }, (_, i) => fn(from + (to - from) * i / count));

export function billiardsExhibit(s: ChaoticBilliardsViewState): ExperimentScene {
    const { radius: r } = s.parameters, a = s.parameters.boundary === 'circle' ? 0 : s.parameters.straightHalfLength;
    const out = scene('Chaotic billiards', 'v′ = v − 2(v · n)n · |v′| = |v|',
        '相近发射遵循同一镜面反射律；固定边界与固定相机便于比较真实轨道分离。', [-a-r-0.25, a+r+0.25, -r-0.35, r+0.35]);
    const boundary = [
        ...samples(q => ({ x: a + r * Math.cos(q), y: r * Math.sin(q) }), -Math.PI / 2, Math.PI / 2, 128),
        ...samples(q => ({ x: -a + r * Math.cos(q), y: r * Math.sin(q) }), Math.PI / 2, Math.PI * 1.5, 128),
    ]; boundary.push(boundary[0]); rail(out, boundary, 'purple');
    for (const [trail, particle, color, collision] of [
        [s.primaryTrail, s.snapshot.primary, 'cyan', s.snapshot.primaryCollision],
        ...(s.showNearby ? [[s.nearbyTrail, s.snapshot.nearby, 'amber', s.snapshot.nearbyCollision]] as const : []),
    ] as const) {
        path(out, [...trail, particle], color, 2.2, 0.95, true, true); body(out, particle, 0.055, color);
        vector(out, particle, { x: particle.x + particle.vx * 0.24, y: particle.y + particle.vy * 0.24 }, color);
        if (s.showNormals && collision&&s.inspectedContact===undefined) {
            circle(out, collision.point, 0.06, color, 0.75);
            vector(out, collision.point, { x: collision.point.x - collision.normal.x * 0.35, y: collision.point.y - collision.normal.y * 0.35 }, 'white', 0.7);
        }
    }
    const contacts = s.primaryContacts ?? [], nearby = s.nearbyContacts ?? [];
    const histories: readonly [typeof contacts, Ink][] = [[contacts, 'cyan'], ...(s.showNearby ? [[nearby, 'amber'] as [typeof contacts, Ink]] : [])];
    if (s.showNormals&&s.inspectedContact===undefined) for (const [history, ink] of histories) {
        const contact = history[history.length - 1]; if (!contact) continue;
        const scale = 0.38 / s.parameters.particleSpeed;
        path(out, [{ x: contact.point.x - contact.incoming.x * scale, y: contact.point.y - contact.incoming.y * scale },
            contact.point], ink, 2, 0.45);
        vector(out, contact.point, { x: contact.point.x + contact.outgoing.x * scale,
            y: contact.point.y + contact.outgoing.y * scale }, ink, 0.9);
    }
    out.detail = observationCloud('碰撞截面 · 每个点是一回真实反射', [0, 1, -1.08, 1.08], 's / L', 'sin χ', [
        { points: contacts.map(contact => contact.section), ink: 'cyan', highlightLast: true },
        ...(s.showNearby ? [{ points: nearby.map(contact => contact.section), ink: 'amber' as const, opacity: 0.65, highlightLast: true }] : []),
    ]);
    out.detail.caption = '碰撞截面 · 一点对应一次反射';
    label(out.detail, '−1', { x: 0, y: -1 }, 'muted', -15, 0);
    label(out.detail, '+1', { x: 0, y: 1 }, 'muted', -15, 0);
    out.readouts = [
        { label: 'Collisions', value: `${s.snapshot.primaryCollisionCount} / ${s.snapshot.nearbyCollisionCount}` },
        { label: 'Separation', value: `${s.diagnostics.separation.toExponential(3)} u` },
        { label: 'Speed', value: `${fixed(s.diagnostics.primarySpeed, 4)} u/s` },
        { label: 'Time', value: `${fixed(s.snapshot.elapsedTime, 2)} s` },
        { label: '截面样本', value: `${contacts.length} / ${nearby.length}` },
    ]; appendBilliardInquiry(out,s);return out;
}

export function lorenzProjection(point: LorenzState, angle: number): Point {
    return projectLorenz(point,angle);
}
export function lorenzExhibit(s: LorenzAttractorViewState): ExperimentScene {
    const parameters=s.parameters??{sigma:10,rho:28,beta:8/3},span=Math.max(35,parameters.rho*1.25),zTop=Math.max(60,2*parameters.rho+10);
    const out = scene('Lorenz attractor', 'ẋ = σ(y − x) · ẏ = x(ρ − z) − y · ż = xy − βz',
        '抽象状态空间，不是空间机械装置；白十字为固定平衡态，近邻轨迹是否分离由方程决定。', [-span, span, -28, zTop-25]);
    if(s.projection==='xy')out.bounds=[-span,span,-span,span];
    const project = (p: LorenzState): Point => projectLorenz(p, s.viewAngle,s.projection??'xz');
    const primary = project(s.snapshot.primary), shadow = project(s.snapshot.shadow);
    path(out, s.primaryTrail.map(project), 'cyan', 1.5, .55, true, true);
    path(out,s.primaryTrail.filter(p=>s.snapshot.elapsedTime-p.time<1.4).map(project),'cyan',2.9,1,true,true);
    if (s.showShadow) {path(out, s.shadowTrail.map(project), 'amber', 1.4, 0.5, true, true);
        path(out,s.shadowTrail.filter(p=>s.snapshot.elapsedTime-p.time<1.4).map(project),'amber',2.5,.95,true,true);}
    body(out, primary, 0.65, 'cyan'); if (s.showShadow) body(out, shadow, 0.48, 'amber');
    const equilibria:LorenzState[]=[{x:0,y:0,z:0}];
    if(parameters.rho>1){const a=Math.sqrt(parameters.beta*(parameters.rho-1));equilibria.push({x:a,y:a,z:parameters.rho-1},{x:-a,y:-a,z:parameters.rho-1});}
    for(const state of equilibria){const p=project(state);path(out,[{x:p.x-.5,y:p.y},{x:p.x+.5,y:p.y}],'white',1.2,.7);
        path(out,[{x:p.x,y:p.y-.5},{x:p.x,y:p.y+.5}],'white',1.2,.7);}
    const t=s.snapshot.elapsedTime,d=lorenzDistance(s.snapshot.primary,s.snapshot.shadow);
    const separation=s.primaryTrail.flatMap((p,i)=>{const q=s.shadowTrail[i];return q&&Math.abs(q.time-p.time)<1e-7?[{x:p.time-t,y:logDistance(p,q)}]:[];});
    out.detail=signalLanes([{label:'z',ink:'cyan',points:s.primaryTrail.map(p=>({x:p.time-t,y:p.z})),current:s.snapshot.primary.z,minimum:0,maximum:zTop},
        ...(s.showShadow?[{label:'log Δ',ink:'amber' as const,points:separation,current:Math.log10(Math.max(1e-16,d)),minimum:-16,maximum:3}]:[])],
        [-28,0],0,'真实状态历史 · 最近 28 s / log₁₀ 三维间距');
    out.readouts = [{ label: 'Separation', value: d.toExponential(3) }, { label: 'Time', value: `${fixed(s.snapshot.elapsedTime, 2)} s` },
        { label: 'x / y / z', value: `${fixed(s.snapshot.primary.x, 1)} / ${fixed(s.snapshot.primary.y, 1)} / ${fixed(s.snapshot.primary.z, 1)}` },
        { label: 'Camera', value: s.rotateView ? '主动旋转投影' : '固定投影' },
        {label:'状态空间散度',value:(-parameters.sigma-1-parameters.beta).toFixed(3)}];appendLorenzInquiry(out,s); return out;
}

export function threeBodyExhibit(s: PlanarThreeBodyViewState, span: number): ExperimentScene {
    const out = scene('Planar three-body problem', 'aᵢ = G Σⱼ mⱼ (rⱼ − rᵢ) / (|rⱼ − rᵢ|² + ε²)³ᐟ²',
        '质心世界坐标固定；逃逸时请明确调整视野，不逐帧缩放轨迹掩盖真实运动。', [-span, span, -span, span]);
    path(out, [{ x: -span, y: 0 }, { x: span, y: 0 }], 'muted', 1, 0.2);
    path(out, [{ x: 0, y: -span }, { x: 0, y: span }], 'muted', 1, 0.2);
    const bodies=s.snapshot.bodies;
    path(out,[...bodies,bodies[0]],'white',1,.16);
    s.snapshot.bodies.forEach((p, i) => {
        path(out, [...s.trails[i], p], inks[i], 2.4, 0.95, true, true);
        body(out, p, 0.11 * Math.cbrt(p.mass), inks[i]);
        // These are point masses, not colliding finite-radius bodies. Reuse the shared
        // fixed-pixel material marker so selecting a distant state stays legible.
        out.shapes[out.shapes.length-1].pixelRadius=8*Math.cbrt(p.mass);
        if (s.showVelocityVectors) vector(out, p, { x: p.x + p.vx * 0.25, y: p.y + p.vy * 0.25 }, inks[i]);
    });
    if (s.showBarycenter) {
        const p = s.diagnostics.barycenter; circle(out, p, 0.055, 'white', 0.9);
        path(out, [{ x: p.x-0.1, y:p.y }, { x:p.x+0.1,y:p.y }], 'white', 1.4);
        path(out, [{ x:p.x,y:p.y-0.1 }, { x:p.x,y:p.y+0.1 }], 'white', 1.4);
        label(out, 'CM', p, 'muted', 14, -16);
    }
    const energy = s.diagnostics;
    out.readouts = [{ label: 'Energy', value: fixed(energy.totalEnergy, 6) },
        { label: 'Energy drift', value: `${(energy.normalizedEnergyDrift*100).toExponential(2)} %` },
        { label: 'Momentum', value: energy.momentumMagnitude.toExponential(2) },
        { label: 'Closest pair', value: fixed(energy.minimumDistance, 4) },
        { label: 'Time', value: `${fixed(s.snapshot.elapsedTime, 2)} s` },
        {label:'总角动量',value:bodies.reduce((sum,b)=>sum+b.mass*(b.x*b.vy-b.y*b.vx),0).toFixed(5)}];
    const shapeHistory=s.trails[0].flatMap((p,i)=>s.trails[1][i]&&s.trails[2][i]?
        [configurationPoint([p,s.trails[1][i],s.trails[2][i]])]:[]);
    const detail=scene('三体构型空间','','边长比例去除平移、转动、整体尺度；不是世界轨道。',[-.62,.62,-.65,.42]);
    const top=1/(2*Math.sqrt(3)),bottom=-1/Math.sqrt(3);
    path(detail,[{x:-.5,y:top},{x:.5,y:top},{x:0,y:bottom},{x:-.5,y:top}],'muted',1.2,.5);
    const configuration=configurationPoint(bodies),defined=Number.isFinite(configuration.x)&&Number.isFinite(configuration.y);
    if(defined){path(detail,[{x:0,y:0},configuration],'purple',1,.25);body(detail,configuration,.018,'amber');}
    observedPath(detail,shapeHistory,'cyan',1.5,.65);
    circle(detail,{x:0,y:0},.014,'white',.8);
    label(detail,'等边',{x:0,y:0},'muted',0,18);detail.caption='边长比例构型 · 白点等边 / 边界共线';out.detail=detail;
    if(!defined)detail.caption='三体完全重合：边长比例未定义，不补零点';appendThreeBodyInquiry(out,s);return out;
}

export function rollingExhibit(s: RollingBodyRaceViewState): ExperimentScene { return rollingRaceScene(s); }
