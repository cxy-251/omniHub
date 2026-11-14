import { block, body, circle, label, path, rail, scene, spring, support, vector, type ExperimentScene } from '../../../animation/ExperimentScene';
import type { ParameterValues } from '../../../parameters/ParameterSchema';
import { collector, conveyor, impactPulse, sourceNozzle } from '../../../ui/experiment/ApparatusPrimitives';
import { signalLanes } from '../../../ui/experiment/SignalLanes';
import { catchRail, CHAIN_RADIUS, MotionChainModel } from './MotionChainModel';
import {appendChainInvestigation} from './MotionChainInquiry';

export function motionChainScene(m:MotionChainModel,values:Readonly<ParameterValues>):ExperimentScene {
    // At the legal 10 m/s, 45° launch the apex is 3.35 m; reserve its physical radius as well.
    const s=scene('', '', '', m.kind==='projectile-catch'?[-5.4,6.2,-3.1,3.7]:m.kind==='loop-release'?[-5.4,2,-3.1,3.1]:[-5.4,5.4,-3.1,3.1]),p=m.position,e=m.energy();
    if(m.kind==='belt-spring'){
        const a=m.slope,pt=(distance:number)=>({x:-4.65+Math.cos(a)*distance,y:2.05-Math.sin(a)*distance});
        rail(s,[pt(0),pt(9.65)],'white');conveyor(s,pt(0),pt(2.65),m.beltTravel);
        const end=pt(9.65),tip=pt(Math.max(7.15,m.s));spring(s,tip,end,'purple');support(s,{x:end.x,y:end.y-.5},{x:end.x,y:end.y+.5});
        body(s,p,CHAIN_RADIUS,'coral');
        label(s,'带面电机',{x:-3.5,y:.5},'cyan',0,-12);label(s,'弹簧储能',{x:2.8,y:.6},'purple',0,0);
        s.formula='Δ(K + U + E弹) = W电机 − Q · 质点滑行，不计转动';
        s.note=`第 ${m.trial} 轮 · ${m.phase} · ${m.lastEvent}`;
        const max=Math.max(80,m.initialEnergy*2);
        s.detail=signalLanes([
            {label:'动能',ink:'coral',points:m.history.map(h=>({x:h.time,y:h.k})),current:e.k,minimum:0,maximum:max},
            {label:'弹性能',ink:'purple',points:m.history.map(h=>({x:h.time,y:h.elastic})),current:e.elastic,minimum:0,maximum:max},
            {label:'电机功',ink:'cyan',points:m.history.map(h=>({x:h.time,y:h.work})),current:m.work,minimum:-max,maximum:max},
        ],[0,14],m.elapsed,'本轮能量交换 · J');
    }else if(m.kind==='sliding-board'){
        rail(s,[{x:-5.15,y:-.3},{x:5.15,y:-.3}],'muted');
        block(s,{x:m.boardX,y:0},m.boardWidth,.56,'amber');block(s,p,.46,.28,'coral');
        vector(s,{x:m.boardX,y:-.7},{x:m.boardX+m.boardV*.35,y:-.7},'amber');
        vector(s,{x:m.x,y:m.y+.5},{x:m.x+m.vx*.35,y:m.y+.5},'coral');
        label(s,'光滑地面 · 无水平外力',{x:0,y:-1.3},'muted',0,0);
        sourceNozzle(s,{x:-2.9,y:.42},{x:1,y:0},'coral');collector(s,{x:4.65,y:-2.3},.7);
        s.formula='m v + M V = 常量 · 相对滑动使动能转化为热';
        s.note=`第 ${m.trial} 轮 · ${m.phase} · ${m.lastEvent}`;
        // Both trials share the original legal 0–7 m/s scale, including when launch speed changes.
        const max=7;
        s.detail=signalLanes([
            {label:'滑块 vₓ',ink:'coral',points:m.history.map(h=>({x:h.time,y:h.vx})),current:m.vx,minimum:0,maximum:max},
            {label:'木板 Vₓ',ink:'amber',points:m.history.map(h=>({x:h.time,y:h.boardV})),current:m.boardV,minimum:0,maximum:max},
        ],[0,7],m.elapsed,'水平速度靠拢或滑出 · 同刻度 m/s');
    }else if(m.kind==='loop-release'){
        const points=Array.from({length:161},(_,i)=>{const t=i*Math.PI*2/160;return{x:-.5+1.7*Math.sin(t),y:.1-1.7*Math.cos(t)};});
        rail(s,points,'white');collector(s,{x:3.75,y:-2.65},1.8);rail(s,[{x:-5.1,y:-2.8},{x:5.1,y:-2.8}],'muted');
        circle(s,{x:-.5,y:.1},.035,'muted');body(s,p,CHAIN_RADIUS,m.detach?'coral':'cyan');
        if(m.detach){circle(s,m.detach,.12,'amber');label(s,'N = 0',m.detach,'amber',20,16);}
        vector(s,p,{x:p.x+m.vx*.16,y:p.y+m.vy*.16},'coral');
        s.formula='N/m = v²/R + g cosθ ≥ 0 · N = 0 后转为抛体';
        s.note=`第 ${m.trial} 轮 · ${m.phase} · 内侧单侧约束，轨道不会拉住质点`;
        s.handles=[{id:'launch',at:{x:-.5+m.n('launch',7.1)/3,y:-1.6},ink:'amber'}];
        vector(s,{x:-.5,y:-1.6},s.handles[0].at,'amber');
        const left=Math.max(0,m.elapsed-12);
        s.detail=signalLanes([
            {label:'支持力 N/m',ink:'cyan',points:m.history.filter(h=>h.time>=left).map(h=>({x:h.time,y:h.normal})),current:m.normal,minimum:0,maximum:75},
            {label:'速率',ink:'coral',points:m.history.filter(h=>h.time>=left).map(h=>({x:h.time,y:h.v})),current:Math.hypot(m.vx,m.vy),minimum:0,maximum:12},
        ],[left,left+12],m.elapsed,'支持力先到零，才离开轨道');
    }else{
        rail(s,[m.rail.a,m.rail.b],'white');collector(s,{x:m.rail.b.x,y:m.rail.b.y-.35},.8);
        sourceNozzle(s,{x:-4.6,y:.8},{x:Math.cos(m.n('angle',20)*Math.PI/180),y:Math.sin(m.n('angle',20)*Math.PI/180)},'cyan');
        body(s,p,CHAIN_RADIUS,m.phase==='自由飞行'?'cyan':'coral');
        const angle=m.n('angle',20)*Math.PI/180,v=m.n('launch',7.8);
        s.handles=[{id:'launch',at:{x:-4.6+v*Math.cos(angle)*.28,y:.8+v*Math.sin(angle)*.28},ink:'amber'}];
        vector(s,{x:-4.6,y:.8},s.handles[0].at,'amber');
        s.formula='飞行：a = g · 接轨：保留 v切，损失 ½ m v法²';
        s.note=`第 ${m.trial} 轮 · ${m.phase} · ${m.lastEvent}`;
        s.detail=signalLanes([
            {label:'动能',ink:'cyan',points:m.history.map(h=>({x:h.time,y:h.k})),current:e.k,minimum:0,maximum:90},
            {label:'耗散',ink:'coral',points:m.history.map(h=>({x:h.time,y:h.heat})),current:m.heat,minimum:0,maximum:90},
        ],[0,4],m.elapsed,'接轨瞬间的法向动能损失 · J');
    }
    if(s.detail)s.detail.caption=`${m.time.toFixed(1)}s · 第${m.trial}轮 · ${m.phase}`;
    if(values.showHistory!==false&&m.trail.length>1)path(s,m.trail,'amber',2,.6,true,true);
    if(m.eventAt>-Infinity)impactPulse(s,p,m.time-m.eventAt);
    s.readouts=[{label:'当前阶段',value:m.phase},{label:'模拟时间',value:`${m.time.toFixed(2)} s`},
        {label:'当前轮次',value:String(m.trial)},
        {label:m.kind==='sliding-board'?'水平动量':'能量平衡误差',value:m.kind==='sliding-board'?
            `${(m.vx+m.boardMass*m.boardV).toFixed(3)} / ${m.initialMomentum.toFixed(3)}`:`${(m.balanceError*100).toFixed(3)} %`},
        {label:'累计耗散热',value:`${m.heat.toFixed(2)} J`}];
    appendChainInvestigation(s,m,values);return s;
}
