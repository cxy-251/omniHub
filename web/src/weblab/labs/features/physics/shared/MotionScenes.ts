import { block,body,circle,label,path,polygon,rail,rod,scene,spring,support,vector,type ExperimentScene } from '../../../animation/ExperimentScene';
import type { ParameterValues } from '../../../parameters/ParameterSchema';
import { sourceNozzle,fieldRegion,detector,mountedPivot } from '../../../ui/experiment/ApparatusPrimitives';
import { railCart,pulley,ropeArc,movingPulleyApparatus } from '../../../ui/experiment/RopePulleyPrimitives';
import { conductorRails,currentDirection } from '../../../ui/experiment/CircuitMotionPrimitives';
import { forceOverlay } from '../../../ui/experiment/ForceOverlay';
import { signalLanes } from '../../../ui/experiment/SignalLanes';
import { RelativeMotionModel } from '../relative-motion/RelativeMotionModel';
import { ConstraintMotionModel } from '../constraint-transitions/ConstraintMotionModel';
import { SpringCollisionModel } from '../spring-collisions/SpringCollisionModel';
import { PulleySystemModel } from '../pulley-systems/PulleySystemModel';
import { InductionMotionModel } from '../electromagnetic-induction/InductionMotionModel';
import { FieldSequenceModel } from '../charged-particles/FieldSequenceModel';
import { DrivenMotionModel } from '../driven-motion/DrivenMotionModel';
import type { MotionScenario } from './MotionScenario';
import { brakingCart,relativePoint } from './ReferenceFrame2D';
import {appendMotionInvestigation} from './MotionInvestigation';

export function relativeScene(m:RelativeMotionModel):ExperimentScene{
    // Fixed complete-trial framing, not a per-frame fit: the short toss need not reserve the river's full width.
    const s=scene('','','',m.kind==='cart-toss'?[-5.6,1.8,-1.5,2.5]:[-5.5,5.5,-3.1,3.2]),q=m.state;
    if(m.kind==='cart-toss'){
        rail(s,[{x:-5.3,y:-.2},{x:5.3,y:-.2}],'muted');railCart(s,q.cartX,.1,'amber',1.15,q.cartX);
        rail(s,[{x:q.cartX-.5,y:.58},{x:q.cartX-.5,y:.78}],'amber');rail(s,[{x:q.cartX+.5,y:.58},{x:q.cartX+.5,y:.78}],'amber');
        body(s,m.position,.13,'coral');s.formula='v球/地 = v球/车 + v车/地 · 球离车后只受重力';
        label(s,`接收窗偏差 ${q.aux?.toFixed(2)??'0.00'} m`,{x:0,y:-1.1},'amber',0,0);
    }else if(m.kind==='river-crossing'){
        polygon(s,[{x:-5.2,y:-2.2},{x:5.2,y:-2.2},{x:5.2,y:2.2},{x:-5.2,y:2.2}],'cyan',.06);
        for(const y of [-2.2,2.2])rail(s,[{x:-5.2,y},{x:5.2,y}],'white');
        for(let x=-4;x<=4;x+=2)vector(s,{x,y:0},{x:x+m.n('flow',.8)*.5,y:0},'cyan',.35);
        const angle=m.n('angle',90)*Math.PI/180,ux=Math.cos(angle),uy=Math.sin(angle),nx=-uy,ny=ux;
        polygon(s,[{x:q.x-.19*ux-.17*nx,y:q.y-.19*uy-.17*ny},{x:q.x-.19*ux+.17*nx,y:q.y-.19*uy+.17*ny},{x:q.x+.3*ux,y:q.y+.3*uy}],'amber',.9);
        vector(s,m.position,{x:q.x+q.vx*.3,y:q.y+q.vy*.3},'white');
        circle(s,{x:-2,y:2.2},.22,'coral');path(s,[{x:-2,y:-2.2},{x:-2,y:2.2}],'muted',1,.35);
        s.formula='v船/岸 = v船/水 + v水/岸 · 船头方向不等于实际航向';
    }else{
        const x=q.cartX,a=m.wedgeAngle;
        const top=-.3+4*Math.sin(a);
        polygon(s,[{x:x-1.8,y:top},{x:x-1.8+4*Math.cos(a),y:-.3},{x:x-1.8,y:-.3}],'amber',.2);
        rail(s,[{x:x-1.8,y:top},{x:x-1.8+4*Math.cos(a),y:-.3}],'white');
        for(const at of [x-1.55,x-2.05+4*Math.cos(a)])circle(s,{x:at,y:-.425},.125,'white');
        body(s,m.position,.12,'coral');rail(s,[{x:-5.2,y:-.55},{x:5.2,y:-.55}],'muted');
        vector(s,{x,y:-.9},{x:x+q.cartV*.3,y:-.9},'amber');s.formula='水平外力为零：m vx + M V = 常量 · 斜面只能平动';
    }
    return s;
}
export function constraintScene(m:ConstraintMotionModel):ExperimentScene{
    const s=scene('','','',m.kind==='peg-pendulum'?[-2.4,2.4,-.9,2]:[-2.5,2.5,-.9,3.9]),q=m.state,p={x:0,y:1.5};mountedPivot(s,p);
    if(m.kind==='peg-pendulum'){
        const peg={x:0,y:1.5-m.n('peg',1)};circle(s,peg,.075,'amber');label(s,'固定钉',peg,'amber',12,8);
        if(q.peg)path(s,q.free?[p,peg]:[p,peg,m.position],'white',2.5);else if(!q.free)path(s,[p,m.position],'white',2.5);
        s.formula='碰钉改变转动中心 · 切向速度连续 · T ≥ 0 才保持绷紧';
    }else{
        const second={x:2*Math.sin(q.theta2),y:1.5-2*Math.cos(q.theta2)};
        rod(s,p,second,'cyan');body(s,second,.11,'cyan');
        if(!q.free)path(s,[p,m.position],'amber',2.3);label(s,'青：刚杆 · 金：柔绳',{x:0,y:3.2},'muted',0,0);
        s.formula='柔绳只能拉：T ≥ 0 · 刚杆可推可拉，允许压力';
    }
    if(q.free){const pivot=q.peg?{x:0,y:m.pivotY}:p,d=Math.hypot(m.position.x-pivot.x,m.position.y-pivot.y),r=m.radius;
        if(d<r){const sag=Math.sqrt(Math.max(0,r*r-d*d))/2;path(s,[pivot,{x:(pivot.x+m.position.x)/2+sag,y:(pivot.y+m.position.y)/2},m.position],'muted',1.5,.5);}}
    body(s,m.position,.14,'amber');return s;
}
export function springScene(m:SpringCollisionModel):ExperimentScene{
    const q=m.state,s=scene('','','',m.kind==='embedded-pendulum'?[-4.3,4.3,-1.9,3.1]:[-5.5,5.5,-2.7,2.7]);
    if(m.kind==='embedded-pendulum'){
        const pivot={x:0,y:1.5};mountedPivot(s,pivot);const bob=q.joined?m.position:{x:0,y:-.5};rod(s,pivot,bob,'white');
        block(s,bob,.5,.5,'amber');if(!q.joined)body(s,m.position,.09,'coral');else body(s,bob,.07,'coral');
        sourceNozzle(s,{x:-3.5,y:-.5},{x:1,y:0},'coral');s.formula='嵌入：水平冲量近似 · 随后：K + U = 常量';
    }else{
        rail(s,[{x:-5.2,y:-.22},{x:5.2,y:-.22}],'white');railCart(s,q.x1,0,'coral');railCart(s,q.x2,0,'amber');
        if(!q.separated)spring(s,{x:q.x1+.25,y:.12},{x:q.x2-.25,y:.12},'purple');
        if(m.kind==='spring-carts')railCart(s,q.x3,0,'cyan');
        if(m.kind==='spring-recoil'&&m.values.wall===true)support(s,{x:3.05,y:-.25},{x:3.05,y:1});
        s.formula=m.kind==='spring-carts'?'冲量改变车速 → 弹簧继续储能/释放 → 可能再次追碰':'弹簧到自然长后分离 · 无外冲量时质心匀速';
        const M=m.n('mass',1),cm=(q.x1+M*q.x2)/(1+M);circle(s,{x:cm,y:-.65},.055,'purple');label(s,'两车质心',{x:cm,y:-.65},'purple',0,-18);
    }return s;
}
export function pulleyScene(m:PulleySystemModel):ExperimentScene{
    const s=scene('','','',m.kind==='moving-pulley'?[-2.1,1.2,-1.5,2.9]:m.kind==='rope-release'?[-4.4,5.5,-2.8,3.1]:[-4.4,4.4,-2.8,3.1]),q=m.state;
    if(m.kind==='moving-pulley'){
        movingPulleyApparatus(s,q.q);s.formula='总绳长恒定：Δx自由端 = 2 Δy负载 · 驱动条件明确给定';
        s.handles=[{id:'offset',at:{x:-.16,y:1.4-q.q},ink:'amber'}];
        label(s,`自由端 ${q.q.toFixed(2)} m\n负载 ${(q.q/2).toFixed(2)} m`,{x:.65,y:.4},'muted',0,0);
    }else{
        rail(s,[{x:-3.5,y:0},{x:2.1,y:0}],'white');block(s,m.position,.65,.36,'coral');
        const center={x:2.1,y:-.03},r=.28,hang=-.65-Math.min(q.q,m.kind==='rope-release'?m.n('height',1.3):3);
        pulley(s,center,r,-q.q,'amber');ropeArc(s,center,r,Math.PI/2,0,'amber');
        path(s,[{x:q.x+.3,y:.25},{x:2.1,y:.25}],'amber',2.2);
        const dy=-.03-hang,slack=Math.max(0,q.q-m.n('height',1.3)),bow=q.slack?Math.sqrt(Math.max(0,(dy+slack)**2-dy*dy))/2:0;
        path(s,[{x:2.38,y:-.03},...(q.slack?[{x:2.38+bow,y:(hang-.03)/2}]:[]),{x:2.38,y:hang}],'amber',2.2);
        block(s,{x:2.38,y:hang-.19},.44,.38,'amber');mountedPivot(s,center,.6);
        const floor=-.65-(m.kind==='rope-release'?m.n('height',1.3):3)-.4;
        rail(s,[{x:1.9,y:floor},{x:2.9,y:floor}],'muted');s.formula='绷紧时两端等速 · 落地后绳松弛，台面物块继续运动';
    }return s;
}
export function inductionScene(m:InductionMotionModel):ExperimentScene{
    const s=scene('','','',[-3.9,5.2,-1.65,1.65]),q=m.state,l=m.length;
    if(m.kind==='induction-loop'){
        const w=m.n('width',1.2),end=m.n('fieldWidth',2);fieldRegion(s,[0,end,-l/2-.18,l/2+.18],'magnetic',m.magnetic);
        rail(s,[{x:q.x,y:-l/2},{x:q.x+w,y:-l/2},{x:q.x+w,y:l/2},{x:q.x,y:l/2},{x:q.x,y:-l/2}],'white');
        currentDirection(s,{x:q.x,y:-l/2},{x:q.x+w,y:-l/2},q.current,m.time);
        s.formula='ε = −dΦ/dt · 全框在匀强场内平移时 Φ 不变';
    }else{
        fieldRegion(s,[-3.3,4.9,-l/2-.2,l/2+.2],'magnetic',m.magnetic);conductorRails(s,-3.3,4.9,l/2);
        rod(s,{x:q.x,y:-l/2},{x:q.x,y:l/2},'coral');currentDirection(s,{x:q.x,y:-l/2},{x:-3.3,y:-l/2},q.current,m.time);
        if(m.kind==='two-conducting-rods')rod(s,{x:q.x2,y:-l/2},{x:q.x2,y:l/2},'cyan');
        s.formula=m.kind==='two-conducting-rods'?'I = Bl(v₁ − v₂)/R · 两杆反向受力，趋向共速':'ε = Blv · F安 = BIl · 外功 = 动能增加 + 焦耳热';
    }
    vector(s,{x:q.x,y:-l/2-.4},{x:q.x+q.v*.3,y:-l/2-.4},'coral');
    label(s,`I = ${q.current.toFixed(3)} A · Φ = ${q.flux.toFixed(3)} Wb`,{x:.6,y:1.1},'amber',0,0);
    label(s,`导体有效长度 ${l.toFixed(2)} m · 电流标记仅示方向`,{x:.6,y:-1.15},'muted',0,0);return s;
}
export function fieldSequenceScene(m:FieldSequenceModel):ExperimentScene{
    const s=scene('','','',[-5.5,5.5,-3.4,3.4]),q=m.state,w=m.n('width',1.5);
    sourceNozzle(s,{x:-4.6,y:m.kind==='magnetic-window'?-1.3:0},{x:1,y:0});
    if(m.kind==='magnetic-window'){
        if(m.values.shape==='circle'){circle(s,{x:.8,y:0},2,'cyan',.7);fieldRegion(s,[-.5,2,-1.2,1.2],'magnetic',-m.n('magnetic',2.2));}
        else{fieldRegion(s,[-.5,3.5,-2,2],'magnetic',-m.n('magnetic',2.2));rail(s,[{x:-.5,y:-2},{x:3.5,y:-2},{x:3.5,y:2},{x:-.5,y:2},{x:-.5,y:-2}],'muted');}
        s.formula='r = mv/|qB| · 从真实场边界进入和离开 · 归一化单位';
    }else{
        if(m.kind==='electric-magnetic-chain'){fieldRegion(s,[-3.8,-2.8,-2.5,2.5],'electric',1.8);label(s,'加速区',{x:-3.3,y:2.8},'purple',0,0);}
        const f=m.fieldAt(-1.6,0);fieldRegion(s,[-1.6-w/2,-1.6+w/2,-1.6,1.6],'electric',f.ey||m.n('electric',1.2));
        for(const y of [-1.6,1.6])rail(s,[{x:-1.6-w/2,y},{x:-1.6+w/2,y}],'white');
        fieldRegion(s,[.5,2.7,-2.8,2.8],'magnetic',-m.n('magnetic',.8));detector(s,4.6,-2.8,2.8);circle(s,{x:4.6,y:1.1},.55,'amber');
        s.formula=m.kind==='switched-field'?'交变电场：切换时速度连续，加速度变向 · 归一化单位':'匀强段解析推进 · 入出场逐个求根 · 归一化单位';
    }
    body(s,m.position,.09,'coral');vector(s,m.position,{x:q.x+q.vx*.2,y:q.y+q.vy*.2},'white');return s;
}
export function drivenScene(m:DrivenMotionModel):ExperimentScene{
    const s=scene('','','',m.kind==='impact-oscillator'?[-3.3,3.3,-2.1,2.1]:[-2.8,2.8,-1,3.9]),q=m.state;
    if(m.kind==='impact-oscillator'){
        support(s,{x:-2.8,y:-.3},{x:-2.8,y:.9});spring(s,{x:-2.8,y:.15},{x:q.x-.26,y:.15},'purple');railCart(s,q.x,0,'coral');
        support(s,{x:m.n('stop',.6)+.27,y:-.2},{x:m.n('stop',.6)+.27,y:.8});rail(s,[{x:-3,y:-.22},{x:3,y:-.22}],'white');
        s.formula='m ẍ = −kx − c ẋ + F cos(ωt) · 限位碰撞记录冲量与热';
    }else{
        mountedPivot(s,{x:0,y:1.6});path(s,[{x:0,y:1.6},m.position],'white',2.5);body(s,m.position,.16,'amber');
        circle(s,{x:0,y:1.6},1.8,'muted',.15);s.formula='l²θ̈ + 2l l̇θ̇ + gl sinθ = 0 · 驱动功率 = −T l̇';
        label(s,`摆长 ${m.length().l.toFixed(3)} m · T ${q.tension.toFixed(2)} N`,{x:0,y:3.3},'amber',0,0);
    }return s;
}
export function finishMotionScene(s:ExperimentScene,m:MotionScenario,v:Readonly<ParameterValues>):ExperimentScene{
    const cartFrame=m instanceof RelativeMotionModel&&m.kind==='cart-toss'&&v.frame==='cart';
    let inquiryPoint=(p:{x:number;y:number})=>p;
    if(v.showHistory!==false&&m.trail.length>1)path(s,cartFrame?m.history.map(p=>({x:p.x-brakingCart(p.t,m.n('cart',2),m.n('brake',0)).x,y:p.y})):m.trail,'coral',2,.65,true,true);
    if(v.showForces===true)forceOverlay(s,m.forces());
    if(!(m instanceof RelativeMotionModel&&m.kind==='river-crossing'))s.handles=[...(s.handles??[]),{id:'inspect',at:m.position,ink:'coral'}];
    if(cartFrame){const origin={x:m.state.cartX,y:0};for(const shape of s.shapes)if(!shape.history)shape.points=shape.points.map(p=>relativePoint(p,origin));
        inquiryPoint=p=>relativePoint(p,origin);
        s.labels=s.labels.map(l=>({...l,at:relativePoint(l.at,origin)}));s.handles=s.handles?.map(h=>({...h,at:relativePoint(h.at,origin)}));s.bounds=[-2.8,2.8,-1.5,2.5];
        s.formula+=' · 车体系轨迹；能量/速率读数仍对地';}
    if(m instanceof InductionMotionModel&&m.kind==='induction-rod'&&v.drive==='incline'){
        const angle=-Math.PI/12,rotate=(p:{x:number;y:number})=>({x:-2.5+(p.x+2.5)*Math.cos(angle)-p.y*Math.sin(angle),y:(p.x+2.5)*Math.sin(angle)+p.y*Math.cos(angle)});
        inquiryPoint=rotate;
        for(const shape of s.shapes)shape.points=shape.points.map(rotate);s.labels=s.labels.map(l=>({...l,at:rotate(l.at)}));
        s.handles=s.handles?.map(h=>({...h,at:rotate(h.at)}));s.bounds=[-3.9,5.2,-3.2,2];s.formula+=' · 15° 斜轨，重力势能计入账本';
    }
    const normalized=m instanceof FieldSequenceModel,river=m instanceof RelativeMotionModel&&m.kind==='river-crossing';
    const start=Math.max(0,m.elapsed-12),energyScale=Math.max(10,Math.abs(m.energy0)*2),auxScale=m instanceof InductionMotionModel?5:30;
    s.detail=signalLanes([
        {label:normalized?'归一化速率':'速率 m/s',ink:'coral',points:m.history.map(p=>({x:p.t,y:p.v})),current:m.speed,minimum:0,maximum:12},
        {label:river?'对岸漂移 m':normalized?'归一化能量':'功/能 J',ink:'purple',points:m.history.map(p=>({x:p.t,y:river?p.aux:p.energy})),current:river?m.auxiliary:m.energy(),minimum:river?-5:-energyScale,maximum:river?5:energyScale},
        {label:m instanceof InductionMotionModel?'电流 A':'关联量',ink:'amber',points:m.history.map(p=>({x:p.t,y:p.aux})),current:m.auxiliary,minimum:-auxScale,maximum:auxScale},
    ],[start,start+12],m.elapsed,'同一时刻的真实模型采样');
    const unit=m instanceof FieldSequenceModel?'τ':'s';
    s.detail.caption=`${m.time.toFixed(2)} ${unit} · 第 ${m.trial} 轮 · ${m.phase}`;
    s.note=`第 ${m.trial} 轮 · ${m.phase} · ${m.events[m.events.length-1]?.label??'释放初态'}`;
    s.readouts=[{label:'当前阶段',value:m.phase},{label:'模拟时间',value:`${m.time.toFixed(2)} ${unit}`},{label:'能量平衡误差',value:`${(m.balanceError*100).toFixed(4)} %`},
        {label:'外部累计功',value:`${m.work.toFixed(3)} ${normalized?'e*':'J'}`},{label:'累计耗散热',value:`${m.heat.toFixed(3)} ${normalized?'e*':'J'}`}];
    if(river)s.readouts=[{label:'当前阶段',value:m.phase},{label:'模拟时间',value:`${m.time.toFixed(2)} s`},
        {label:'对岸漂移',value:`${m.auxiliary.toFixed(3)} m`},{label:'对岸速度',value:`${m.state.vy.toFixed(3)} m/s`},
        {label:'模型条件',value:'给定船速和均匀水流，未求水动力'}];
    appendMotionInvestigation(s,m as MotionScenario&{kind:string},v,inquiryPoint);return s;
}
