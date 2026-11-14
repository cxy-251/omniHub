import { block, body, circle, fixed, label, mix, path, polar, polygon, rail, rod, rotor, scene, spring, support, vector, type ExperimentScene, type Point } from '../../../animation/ExperimentScene';
import { signalLanes } from '../../../ui/experiment/SignalLanes';
import type { SliderCrankViewState } from './SliderCrankTypes';
import {mechanismTracePoint,fourBarCamera} from './LinkageKinematics';
import {appendLinkageInvestigation} from './LinkageInquiry';

const tau=Math.PI*2, origin={x:0,y:0};
export function focalEllipse(center: Point, a: number, eccentricity: number, rotation: number): Point[] {
    return Array.from({length:361},(_,i)=>{
        const phase=i*tau/360, radius=a*(1-eccentricity*eccentricity)/(1+eccentricity*Math.cos(phase));
        return polar(center,radius,phase+rotation);
    });
}
const outlines=(s:ExperimentScene,points:Point[],ink:'cyan'|'amber'|'purple'):void=>{
    polygon(s,points,ink,0.14);path(s,points,ink,3,1,false,true);
};
const pivot=(s:ExperimentScene,p:Point):void=>{
    support(s,{x:p.x-0.26,y:p.y-0.35},{x:p.x+0.26,y:p.y-0.35});rod(s,{x:p.x,y:p.y-0.35},p,'muted');body(s,p,0.09,'white');
};
const guide=(s:ExperimentScene,left:number,right:number,y=0):void=>{
    rail(s,[{x:left,y:y-0.25},{x:right,y:y-0.25}]);path(s,[{x:left,y:y+0.25},{x:right,y:y+0.25}],'muted',2,0.5);
};
/** Complete-cycle bounds reserve every reachable configuration, including the fixed mounting points. */
export function mechanismExhibit(state:SliderCrankViewState):ExperimentScene {
    const q=state.sample;
    const s=scene(state.mechanism,'预设电机 → 刚性闭环 → 位置 / 速度 / 加速度',
        '电机提供预设运动；连杆约束、行程和导数由同一模型求解，不宣称模拟接触力与驱动扭矩。');
    let trace:Point={x:0,y:0};
    switch(q.mechanism){
        case 'slider-crank':{
            s.bounds=[-q.crankRadius-0.6,q.rodLength+q.crankRadius+0.6,-q.crankRadius-0.8,q.crankRadius+0.8];
            guide(s,q.rodLength-q.crankRadius-0.5,q.rodLength+q.crankRadius+0.5);
            rotor(s,q.crankCenter,q.crankRadius,q.inputAngle,'purple','ring');pivot(s,q.crankCenter);
            block(s,q.sliderPin,0.55,0.46,'cyan');rod(s,q.crankCenter,q.crankPin,'amber');rod(s,q.crankPin,q.sliderPin,'white');
            body(s,q.crankPin,0.1,'amber');body(s,q.sliderPin,0.09,'cyan');trace=q.sliderPin;
            s.formula='x = r cos θ + √(L² − r² sin²θ)';break;
        }
        case 'four-bar':{
            s.bounds=fourBarCamera(q);
            pivot(s,q.fixedInput);pivot(s,q.fixedOutput);path(s,[q.fixedInput,q.fixedOutput],'muted',2,0.6);
            polygon(s,[q.crankPin,q.couplerPin,q.couplerPoint],'cyan',0.12);
            rod(s,q.fixedInput,q.crankPin,'amber');rod(s,q.crankPin,q.couplerPin,'white');rod(s,q.fixedOutput,q.couplerPin,'cyan');
            rod(s,mix(q.crankPin,q.couplerPin,0.55),q.couplerPoint,'cyan');
            [q.crankPin,q.couplerPin,q.couplerPoint].forEach((p,i)=>body(s,p,0.09,i===2?'amber':'cyan'));
            trace=q.couplerPoint;s.formula='三杆长度固定 · 两圆交点解闭环';break;
        }
        case 'geneva':{
            const r=q.wheelRadius;s.bounds=[-q.driverRadius-0.5,q.centerDistance+r+0.5,-r-0.6,r+0.6];
            rotor(s,q.wheelCenter,r,Math.PI-q.output,'cyan');
            for(let i=0;i<q.slotCount;i++){
                const a=Math.PI-q.output+i*tau/q.slotCount;
                path(s,[polar(q.wheelCenter,r*0.18,a),polar(q.wheelCenter,r*0.99,a)],'grid',11,1);
                path(s,[polar(q.wheelCenter,r*0.19,a),polar(q.wheelCenter,r*0.96,a)],'white',1,0.35);
            }
            rotor(s,q.driverCenter,q.driverRadius,q.inputAngle,'purple','ring');rod(s,q.driverCenter,q.driverPin,'amber');
            pivot(s,q.driverCenter);body(s,q.wheelCenter,0.1,'white');body(s,q.driverPin,0.09,q.engaged?'amber':'purple');
            label(s,q.engaged?'销槽啮合':'锁止停歇',{x:q.wheelCenter.x,y:-r-0.32},q.engaged?'amber':'muted',0,0);
            trace=q.driverPin;s.formula=`${q.slotCount} 槽分度 · 连续输入 → 分度 / 停歇`;break;
        }
        case 'scotch-yoke':{
            const r=q.crankRadius;s.bounds=[-r*2.5,r*2.5,-r*1.65-0.4,r*1.65+0.4];
            guide(s,-r*2.2,r*2.2);rotor(s,q.crankCenter,r,q.inputAngle,'purple','ring');
            block(s,q.sliderPin,r*0.5,q.slotHalfHeight*2.2,'cyan');
            path(s,[{x:q.sliderPin.x,y:-q.slotHalfHeight},{x:q.sliderPin.x,y:q.slotHalfHeight}],'grid',12);
            rod(s,q.crankCenter,q.crankPin,'amber');pivot(s,q.crankCenter);body(s,q.crankPin,0.1,'amber');
            trace=q.sliderPin;s.formula='x = r cos θ · v = −rω sin θ';break;
        }
        case 'quick-return':{
            const r=q.crankRadius,vertical=Math.max(Math.max(r,q.leverLength*r/q.pivotDistance)+.65,q.sliderPin.y+.5);
            s.bounds=[Math.min(-r,q.pivotDistance-q.leverLength)-.4,Math.max(q.pivotDistance,state.outputMaximum+.45)+.3,-vertical,vertical];
            guide(s,state.outputMinimum-.45,state.outputMaximum+.45,q.sliderPin.y);
            rotor(s,q.driverCenter,r,q.inputAngle,'purple','ring');pivot(s,q.driverCenter);pivot(s,q.leverPivot);
            rod(s,q.leverPivot,q.leverPoint,'cyan');path(s,[q.leverPivot,q.leverPoint],'grid',4);
            rod(s,q.driverCenter,q.crankPin,'amber');rod(s,q.leverPoint,q.sliderPin,'white');block(s,q.sliderPin,0.5,0.42,'cyan');
            body(s,q.crankPin,0.1,'amber');body(s,q.leverPoint,0.09,'cyan');trace=q.sliderPin;
            s.formula=`去程 / 回程时间比 = ${fixed(q.quickReturnRatio,3)}`;break;
        }
        case 'ratchet':{
            const r=q.wheelRadius,crankRadius=Math.hypot(q.crankPin.x-q.driverCenter.x,q.crankPin.y-q.driverCenter.y);
            s.bounds=[-crankRadius-0.5,q.wheelCenter.x+r*1.6,-r*1.5,r*1.8];
            const points=Array.from({length:q.toothCount*3+1},(_,i)=>polar(q.wheelCenter,r*(i%3===1?0.8:1),q.output+i*tau/(q.toothCount*3)));
            outlines(s,points,'cyan');rotor(s,q.wheelCenter,r*0.57,q.output,'cyan');
            rotor(s,q.driverCenter,crankRadius,q.inputAngle,'purple','ring');rod(s,q.driverCenter,q.crankPin,'amber');
            path(s,[q.crankPin,q.pawlTip],q.engaged?'amber':'muted',2,.65);
            const tip=polar(q.wheelCenter,r*0.96,Math.PI/2-0.28),fixed=polar(q.wheelCenter,r*1.42,Math.PI/2-0.28);
            rod(s,fixed,tip,'white');body(s,fixed,0.07,'white');body(s,q.pawlTip,0.06,'amber');pivot(s,q.driverCenter);
            trace=q.crankPin;s.formula=`${q.toothCount} 齿棘轮 · 预设啮合 / 单向分度`;break;
        }
        case 'cam-follower':{
            const r=q.baseRadius,top=r+q.lift+0.95;s.bounds=[-r-q.lift-0.6,r+q.lift+0.6,-r-q.lift-0.5,top+0.2];
            const profile=[...q.profile,q.profile[0]];outlines(s,profile,'amber');
            // This model is a radial point follower. A roller centered at the contact would penetrate the cam.
            rod(s,q.followerPoint,{x:0,y:q.followerPoint.y+0.85},'cyan');block(s,{x:0,y:top-0.15},0.65,0.22,'cyan');
            spring(s,{x:0,y:q.followerPoint.y+0.12},{x:0,y:top-0.28},'purple');
            body(s,q.followerPoint,0.035,'white');pivot(s,q.camCenter);rod(s,q.camCenter,polar(q.camCenter,r*0.55,q.inputAngle),'amber');
            label(s,({'RISE':'上升','RETURN':'回程','HIGH DWELL':'高位停歇','LOW DWELL':'低位停歇'} as Record<string,string>)[q.motionPhase],{x:-r*0.7,y:-r-q.lift-0.3},'muted',0,0);
            trace=q.followerPoint;s.formula='径向尖顶从动件 · 升程来自同一轮廓';break;
        }
        case 'elliptic-gears':{
            const a=q.semiMajor,span=a*(1+q.eccentricity);s.bounds=[-span-0.35,q.outputCenter.x+span+0.35,-span-0.4,span+0.4];
            // Ellipses rotate around their FOCI, not their geometric centers. Their pitch radii sum to 2a.
            outlines(s,focalEllipse(q.inputCenter,a,q.eccentricity,q.inputAngle),'amber');
            outlines(s,focalEllipse(q.outputCenter,a,q.eccentricity,q.output),'cyan');
            path(s,[q.inputCenter,q.outputCenter],'muted',1.3,0.5);
            const contact={x:q.inputCenter.x+q.inputPitchRadius,y:0};body(s,contact,0.075,'white');
            rod(s,q.inputCenter,polar(q.inputCenter,a*0.52,q.inputAngle),'amber');
            rod(s,q.outputCenter,polar(q.outputCenter,a*0.52,q.output),'cyan');pivot(s,q.inputCenter);pivot(s,q.outputCenter);
            trace=polar(q.outputCenter,a*0.52,q.output);s.formula='焦点节曲线 · r₁+r₂=2a · ω₂/ω₁=−r₁/r₂';break;
        }
    }
    trace=mechanismTracePoint(q);
    if(state.showTrace){const rotation=state.traceRotation??0,center=q.mechanism==='geneva'||q.mechanism==='ratchet'?q.wheelCenter:origin,cos=Math.cos(rotation),sin=Math.sin(rotation);
        path(s,state.cycleSamples.map(p=>({x:center.x+(p.tracePoint.x-center.x)*cos-(p.tracePoint.y-center.y)*sin,y:center.y+(p.tracePoint.x-center.x)*sin+(p.tracePoint.y-center.y)*cos})),'cyan',1.8,0.45,true,true);}
    body(s,trace,0.065,'coral');
    if(!state.investigation&&state.showKinematics && ['slider-crank','scotch-yoke','quick-return','cam-follower'].includes(q.mechanism)){
        const normalized=state.maximumVelocity>1e-8?q.outputVelocity/state.maximumVelocity:0;
        const vertical=q.mechanism==='cam-follower';
        vector(s,trace,{x:trace.x+(vertical?0:normalized*0.7),y:trace.y+(vertical?normalized*0.7:0)},'cyan');
    }
    const phase=q.inputAngle,cycle=state.cycleSamples;
    const sampleIndex=Math.min(cycle.length-2,Math.floor(phase/tau*(cycle.length-1)));
    const fraction=(phase-cycle[sampleIndex].angle)/(cycle[sampleIndex+1].angle-cycle[sampleIndex].angle);
    const comparison=cycle[sampleIndex].output+(cycle[sampleIndex+1].output-cycle[sampleIndex].output)*fraction;
    const period=cycle[cycle.length-1].output-cycle[0].output;
    const localOutput=Math.abs(period)>1e-8?q.output-Math.round((q.output-comparison)/period)*period:q.output;
    if(state.showPlot){
        const min=state.outputMinimum,max=state.outputMaximum,pad=Math.max(0.1,(max-min)*0.12);
        s.detail=signalLanes([{label:'输出',ink:'cyan',points:cycle.map(p=>({x:p.angle,y:p.output})),current:localOutput,minimum:min-pad,maximum:max+pad},
            ...(state.showKinematics?[
                {label:'速度',ink:'purple' as const,points:cycle.map(p=>({x:p.angle,y:p.velocity})),current:q.outputVelocity,minimum:-state.maximumVelocity*1.1,maximum:state.maximumVelocity*1.1},
                {label:'加速',ink:'amber' as const,points:cycle.map(p=>({x:p.angle,y:p.acceleration})),current:q.mechanism==='geneva'&&q.accelerationDefined===false?NaN:q.outputAcceleration,minimum:-state.maximumAcceleration*1.1,maximum:state.maximumAcceleration*1.1},
            ]:[])],[0,tau],phase,'一圈输入角 θ · 各行独立刻度');
    }else s.detail=scene('Plot hidden','','',[-1,1,-1,1]);
    s.readouts=[{label:'Input',value:`${state.rpm} rpm`},{label:'Output',value:fixed(q.output,4)},
        {label:'Velocity',value:fixed(q.outputVelocity,4)},{label:'Acceleration',value:q.mechanism==='geneva'&&q.accelerationDefined===false?'边界两侧不同，无唯一值':fixed(q.outputAcceleration,3)},
        {label:'Model',value:'预设电机 · 非受力仿真'}];s.note+=' 青色整圈路径为同构型解析参考，不是未发生的历史；间歇机构只覆盖本次输入圈的实际分度。';if(state.investigation)appendLinkageInvestigation(s,state.investigation,state.showKinematics);return s;
}
