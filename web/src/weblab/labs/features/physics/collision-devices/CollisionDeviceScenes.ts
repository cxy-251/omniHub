import { block, body, label, path, rail, rod, rotor, scene, type Ink } from '../../../animation/ExperimentScene';
import type { ParameterValues } from '../../../parameters/ParameterSchema';
import { impactPulse, mountedPivot } from '../../../ui/experiment/ApparatusPrimitives';
import { observationCloud } from '../../../ui/experiment/ObservationPlots';
import { signalLanes } from '../../../ui/experiment/SignalLanes';
import { CollisionDeviceModel } from './CollisionDeviceModel';
import {appendDeviceInvestigation} from './CollisionDeviceInquiry';
import {observe} from '../../../ui/experiment/ObservationFocus';
const inks:readonly Ink[]=['cyan','amber','coral','purple'];
export function collisionDeviceScene(m:CollisionDeviceModel,values:Readonly<ParameterValues>){
    const s=scene('', '', '', [-5.35,5.35,-3,3]),r=m.right;
    rail(s,[{x:-4.8,y:-2.4},{x:r,y:-2.4},{x:r,y:2.4},{x:-4.8,y:2.4},{x:-4.8,y:-2.4}],'white');
    if(m.kind==='piston-chamber'){
        rod(s,{x:r,y:-2.4},{x:r,y:2.4},'cyan');block(s,{x:4.9,y:0},.55,1.1,'muted');rod(s,{x:r,y:0},{x:4.9,y:0},'white');
        label(s,'外部电机驱动活塞',{x:2,y:2.8},'cyan',0,0);
    }
    for(const p of m.pegs){body(s,p,.28,'muted');}
    if(m.kind==='rotating-paddle'){
        const a=m.drivePhase;
        rod(s,{x:-2.05*Math.cos(a),y:.1-2.05*Math.sin(a)},{x:2.05*Math.cos(a),y:.1+2.05*Math.sin(a)},'white');
        rotor(s,{x:0,y:.1},.21,a,'cyan');label(s,'电机固定轴',{x:0,y:.1},'muted',0,-26);
    }
    if(m.kind==='impact-pendulum'){
        mountedPivot(s,m.pivot,1.3);rod(s,m.pivot,m.bob);body(s,m.bob,m.bobRadius,'amber');
        label(s,'固定支点',{x:-.7,y:2.65},'muted',0,0);
    }
    for(const p of m.particles){
        const ink=inks[p.id%inks.length];if(values.showHistory!==false)path(s,p.trail,ink,1.35,.38,true,true);
        body(s,p,p.radius,ink);
        observe(s,{id:`apparatus-particle:${p.id}`,label:'当前运动球的真实状态',at:p,formula:'K=½m(vx²+vy²)',description:`该球当前 v=(${p.vx.toFixed(5)},${p.vy.toFixed(5)}) m/s，速率 ${Math.hypot(p.vx,p.vy).toFixed(5)} m/s，动能 ${(.5*p.mass*(p.vx*p.vx+p.vy*p.vy)).toFixed(6)} J。颜色只用于追踪个体；这里是当前球，紫色接触快照记录的是过去检测时刻。`},s.shapes.slice(-1));
    }
    for(const hit of m.contacts.slice(-12))impactPulse(s,hit,m.time-hit.time,hit.kind==='piston'||hit.kind==='paddle'?'cyan':'amber');
    const left=Math.max(0,m.time-10),hist=m.history.filter(h=>h.time>=left);
    if(m.kind==='peg-array')s.detail=observationCloud('真实接触位置 × 入射法向速率',[-5,5,0,14],'接触 x','速率',[
        {points:m.contacts.map(c=>({x:c.x,y:c.speed})),ink:'cyan',highlightLast:true}]);
    else if(m.kind==='piston-chamber')s.detail=observationCloud('腔宽 × 活塞单次冲量',[7.4,9.6,0,30],'腔宽','冲量',[
        {points:m.contacts.filter(c=>c.kind==='piston').map(c=>({x:c.width,y:c.impulse})),ink:'cyan',highlightLast:true}]);
    else s.detail=signalLanes(m.kind==='impact-pendulum'?[
        {label:'球群能量',ink:'cyan',points:hist.map(h=>({x:h.time,y:h.balls})),current:m.energy().balls/m.initialEnergy,minimum:0,maximum:1.1},
        {label:'摆锤能量',ink:'amber',points:hist.map(h=>({x:h.time,y:h.pendulum})),current:m.energy().pendulum/m.initialEnergy,minimum:0,maximum:1.1},
    ]:[
        {label:'实测 logE',ink:'coral',points:hist.map(h=>({x:h.time,y:Math.log10(Math.max(1e-8,h.total))})),current:Math.log10(Math.max(1e-8,m.energy().total/m.initialEnergy)),minimum:-2,maximum:3},
        {label:'收支 logE',ink:'cyan',points:hist.map(h=>({x:h.time,y:Math.log10(Math.max(1e-8,h.expected))})),current:Math.log10(Math.max(1e-8,(m.initialEnergy+m.work-m.heat)/m.initialEnergy)),minimum:-2,maximum:3},
    ],[left,left+10],m.time,m.kind==='impact-pendulum'?'能量 / 初能 · 同一固定参照':'log₁₀(E/E₀) · 固定量程 [-2,3]');
    s.detail.caption=`${m.time.toFixed(1)}s · ${m.impacts}次接触 · ${m.kind==='peg-array'?'位置 × 入射速率':
        m.kind==='piston-chamber'?'腔宽 × 冲量':m.kind==='impact-pendulum'?'E / E₀':'logE 量程[-2,3]'}`;
    s.formula=m.kind==='rotating-paddle'||m.kind==='piston-chamber'?'在运动边界的相对速度上反射 · ΔE = W外 − Q':'法向冲量决定碰后速度 · e = 1 时不损失碰撞动能';
    s.note=m.kind==='impact-pendulum'?'竖直平面，含重力；摆锤与球的冲量同步求解，支点不移动。':'俯视光滑桌面，不计重力；颜色只区分小球，所有接触来自模型。';
    s.readouts=[{label:'模拟时间',value:`${m.time.toFixed(2)} s`},{label:'累计接触',value:String(m.impacts)},
        {label:'能量平衡误差',value:`${(m.balanceError*100).toFixed(3)} %`},
        {label:'外部做功',value:`${m.work.toFixed(2)} J`},{label:'耗散热',value:`${m.heat.toFixed(2)} J`}];
    appendDeviceInvestigation(s,m,values);return s;
}
