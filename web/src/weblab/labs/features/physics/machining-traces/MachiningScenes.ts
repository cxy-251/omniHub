import { body,circle,label,path,rail,rod,rotor,scene,support,block,type ExperimentScene,type Point } from '../../../animation/ExperimentScene';
import { sampleCurve,TAU } from '../../../animation/CurveSampling';
import type { StudioContext } from '../../../templates/ParametricStudioSpec';
import { cutterLocus,inversorPose,reuleauxPose,trammelPose } from './MachiningGeometry';
import { machineSignals } from './MachiningObservations';

const origin={x:0,y:0};
const cutterCache=new Map<number,{locus:Point[];centers:Point[]}>();
export function cutterScene(c:StudioContext):ExperimentScene{
    const w=Number(c.values.width),t=c.time*0.6,p=reuleauxPose(w,t),r=w/2;
    const s=scene('圆角方孔旋刀','h(n) + h(−n) = w · cₓ = [h(−x)−h(x)]/2',
        '理想恒宽导向运动学；中心必须平移。扫掠轮廓保留真实圆角，不宣称切出严格方孔。',[-2.65,2.65,-2.65,2.65]);
    let cached=cutterCache.get(w);
    if(!cached){cached={locus:cutterLocus(w),centers:sampleCurve(q=>reuleauxPose(w,q,false).center,360)};
        if(cutterCache.size>=24)cutterCache.clear();cutterCache.set(w,cached);}
    const square=[{x:-r,y:-r},{x:r,y:-r},{x:r,y:r},{x:-r,y:r},{x:-r,y:-r}];
    rail(s,square,'white');
    if(c.values.showHistory){path(s,cached.locus,'cyan',2.7,0.85,false,true);path(s,cached.centers,'purple',1.3,0.7);}
    if(c.values.showGuides)for(let i=0;i<12;i++){
        const q=reuleauxPose(w,i*TAU/12);path(s,[...q.boundary,q.boundary[0]],'purple',0.8,0.10);
    }
    s.shapes.push({kind:'plate',points:p.boundary,ink:'cyan'});
    p.vertices.forEach((v,i)=>{
        rod(s,{x:p.center.x+(v.x-p.center.x)*0.28,y:p.center.y+(v.y-p.center.y)*0.28},v,'muted');
        body(s,v,0.045,['amber','coral','purple'][i] as 'amber'|'coral'|'purple');
        if(c.values.showHistory)path(s,sampleCurve(q=>reuleauxPose(w,q,false).vertices[i],110,t-0.8,t),['amber','coral','purple'][i] as 'amber'|'coral'|'purple',2.5,0.95,true,true);
    });
    rotor(s,p.center,w*0.065,t,'white');body(s,origin,0.025,'purple');
    s.detail=machineSignals(`cutter:${w}`,t,[{label:'中心 x',ink:'purple',sample:q=>reuleauxPose(w,q,false).center.x},
        {label:'中心 y',ink:'amber',sample:q=>reuleauxPose(w,q,false).center.y}],'刀具一圈 · 浮动中心的两个分量');
    s.readouts=[{label:'刀具宽度',value:w.toFixed(2)},{label:'横向宽差',value:Math.abs(p.widthX-w).toExponential(1)},
        {label:'纵向宽差',value:Math.abs(p.widthY-w).toExponential(1)},{label:'中心偏移',value:Math.hypot(p.center.x,p.center.y).toFixed(4)},
        {label:'模型',value:'恒宽约束 · 非切削力仿真'}];return s;
}
export function trammelScene(c:StudioContext):ExperimentScene{
    const a=2.8,b=a*Number(c.values.ratio),t=c.time*.65,p=trammelPose(a,b,t);
    const s=scene('双滑块椭圆规','x = a cos θ · y = b sin θ · |BP| = a · |AP| = b',
        '两个滑块被约束在固定正交导轨，杆长不变。橙色外伸描绘点生成椭圆，不是事后贴上的轨迹。',[-3.6,3.6,-3.1,3.1]);
    rail(s,[{x:-2.65,y:0},{x:2.65,y:0}]);rail(s,[{x:0,y:-2.65},{x:0,y:2.65}]);
    for(const q of [{x:-2.65,y:0},{x:2.65,y:0},{x:0,y:-2.65},{x:0,y:2.65}])body(s,q,0.055,'white');
    const fn=(q:number)=>trammelPose(a,b,q).pen;
    if(c.values.showHistory){path(s,sampleCurve(fn),'cyan',1.6,0.58,false,true);path(s,sampleCurve(fn,180,t-1.8,t),'amber',3,1,true,true);}
    block(s,p.horizontal,0.36,0.28,'cyan');block(s,p.vertical,0.28,0.36,'purple');
    rod(s,p.vertical,p.pen);body(s,p.horizontal,0.075,'cyan');body(s,p.vertical,0.075,'purple');body(s,p.pen,0.11,'coral');
    if(c.values.showGuides){path(s,[{x:p.pen.x,y:0},p.pen,{x:0,y:p.pen.y}],'muted',1,0.4);label(s,'a',{x:a/2,y:0},'muted',0,18);}
    s.detail=machineSignals(`trammel:${b}`,t,[{label:'描点 x',ink:'cyan',sample:q=>fn(q).x},
        {label:'描点 y',ink:'coral',sample:q=>fn(q).y}],'同一杆角 θ · x / y 相差四分之一圈');
    const length=(u:Point,v:Point)=>Math.hypot(u.x-v.x,u.y-v.y);
    s.readouts=[{label:'长 / 短半轴',value:`${a.toFixed(2)} / ${b.toFixed(2)}`},{label:'椭圆方程残差',value:Math.abs(p.pen.x**2/a**2+p.pen.y**2/b**2-1).toExponential(1)},
        {label:'杆 BP 误差',value:Math.abs(length(p.vertical,p.pen)-a).toExponential(1)},
        {label:'杆 AP 误差',value:Math.abs(length(p.horizontal,p.pen)-b).toExponential(1)},{label:'模型',value:'外伸描绘点 · 理想运动学'}];return s;
}
export function inversorScene(c:StudioContext):ExperimentScene{
    const arc=Number(c.values.arc),t=c.time*.65,p=inversorPose(t,arc),o=origin,drive={x:1,y:0};
    const s=scene('只有连杆，没有滑轨','OP · OQ = L² − r² · Qₓ = (L² − r²) / 2',
        'Peaucellier 反演连杆。短曲柄往复驱动圆弧，橙点沿严格直线往返；这是理想几何约束，不求解驱动力。',[-.8,4.1,-3.7,3.7]);
    support(s,{x:-.35,y:-.24},{x:1.35,y:-.24});rod(s,{x:0,y:-.24},o);rod(s,{x:1,y:-.24},drive);
    if(c.values.showGuides){circle(s,drive,1,'purple',.35);path(s,[{x:p.k/2,y:-3.2},{x:p.k/2,y:3.2}],'muted',1.2,.5);path(s,[o,p.output],'muted',1,.5);}
    if(c.values.showHistory)path(s,sampleCurve(q=>inversorPose(q,arc).output,240,t-TAU,t),'coral',3,.9,true,true);
    rod(s,o,p.a);rod(s,o,p.b);rod(s,p.a,p.input,'amber');rod(s,p.input,p.b,'amber');rod(s,p.b,p.output,'cyan');rod(s,p.output,p.a,'cyan');rod(s,drive,p.input,'purple');
    [o,drive,p.a,p.b].forEach(q=>body(s,q,.08,'white'));body(s,p.input,.09,'amber');body(s,p.output,.12,'coral');
    s.detail=machineSignals(`inversor:${arc}`,t,[{label:'OP',ink:'amber',sample:q=>{const v=inversorPose(q,arc).input;return Math.hypot(v.x,v.y);}},
        {label:'OQ',ink:'coral',sample:q=>{const v=inversorPose(q,arc).output;return Math.hypot(v.x,v.y);}}],'同一驱动周期 · 两个距离此消彼长，乘积固定');
    const d=(q:Point)=>Math.hypot(q.x,q.y);
    const rodErrors=[Math.abs(d(p.a)-p.long),Math.abs(d(p.b)-p.long),...[p.a,p.b].flatMap(v=>[p.input,p.output].map(q=>Math.abs(Math.hypot(v.x-q.x,v.y-q.y)-p.side)))];
    s.readouts=[{label:'输出横坐标',value:p.output.x.toFixed(6)},{label:'直线误差',value:Math.abs(p.output.x-p.k/2).toExponential(1)},
        {label:'反演乘积误差',value:Math.abs(d(p.input)*d(p.output)-p.k).toExponential(1)},
        {label:'最大杆长误差',value:Math.max(...rodErrors).toExponential(1)},{label:'输出高度',value:p.output.y.toFixed(3)}];return s;
}
