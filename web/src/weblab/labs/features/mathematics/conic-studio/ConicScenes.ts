import { body,distance,fixed,label,path,polygon,rail,scene,type ExperimentScene,type SceneShape } from '../../../animation/ExperimentScene';
import { sampleCurve } from '../../../animation/CurveSampling';
import { phasePortrait } from '../../../animation/ScientificPlots';
import type { StudioContext } from '../../../templates/ParametricStudioSpec';
import { firstReflectionEnd,hyperbolaPoint,mirrorRay,parabolaPoint,unit,tiltedParabolaPath } from './ConicGeometry';
import { pointAlongPath,rightAngleMark,angleMark } from '../../../ui/experiment/GeometryMeasurements';
import { quantityBars } from '../../../ui/experiment/RelationDiagrams';
import {conicProbeValue,conicProbeBranch} from '../analysis/ConicProbe';
import {observe} from '../../../ui/experiment/ObservationFocus';
import {mirrorProbeAngle,mirrorAxisCrossing} from '../analysis/OpticInquiry';

export function parabolaScene(c:StudioContext):ExperimentScene{
    const focal=Number(c.values.focal),x=conicProbeValue(c,2.4,.9),p=parabolaPoint(focal,x),tilt=Number(c.values.sourceTilt??0);
    const s=scene('离一个点和一条线，同样远','y = x² / 4f · |PF| = dist(P, y=−f)',
        '焦点与准线在当前参数下固定。淡线是焦点—准线上点的垂直平分线，它们包络出抛物线；反射线由法向量计算。',[-3.2,3.2,-1.65,3.65]);
    rail(s,[{x:-2.9,y:-focal},{x:2.9,y:-focal}]);
    const directrix=s.shapes[s.shapes.length-1];
    path(s,sampleCurve(u=>parabolaPoint(focal,u).point,520,-2.8,2.8),'cyan',2.8,.85,false,true);
    if(c.values.showGuides)for(let i=0;i<=36;i++){
        const u=-2.8+i*5.6/36,slope=u/(2*focal);
        path(s,[{x:-3,y:-3*slope-u*u/(4*focal)},{x:3,y:3*slope-u*u/(4*focal)}],'purple',.8,.13);
    }
    path(s,[p.focus,p.point,p.foot],'purple',2.4,.9,false,true);
    const equalLegs=s.shapes[s.shapes.length-1];
    const slope=x/(2*focal);path(s,[{x:x-.9,y:p.point.y-.9*slope},{x:x+.9,y:p.point.y+.9*slope}],'white',1.4,.7);
    const tangent=s.shapes[s.shapes.length-1];
    if(c.values.showHistory){const ray=tiltedParabolaPath(focal,x,tilt);path(s,tilt?[ray.source,p.point,ray.end]:[{x,y:3.3},p.point,p.focus],'amber',2.5,.95,false,true);
        if(c.values.probeAutomatic!==false)path(s,sampleCurve(t=>parabolaPoint(focal,2.4*Math.sin(t*.9)).point,110,c.time-.7,c.time),'coral',3,1,true,true);}
    body(s,p.focus,.09,'amber');body(s,p.foot,.06,'purple');body(s,p.point,.105,'coral');label(s,'F',p.focus,'amber',14,14);
    const target=unit({x:p.focus.x-p.point.x,y:p.focus.y-p.point.y});
    if(c.values.showGuides)rightAngleMark(s,p.foot,{x:1,y:0},{x:0,y:1},.14);
    if(c.values.showHistory&&tilt===0){const front=3.3,travelled=(c.time*2.4)%(front+focal);
        const packets=Array.from({length:15},(_,i)=>{const x=-2.4+4.8*i/14,q=parabolaPoint(focal,x);
            return pointAlongPath([{x,y:front},q.point,q.focus],travelled);});
        s.shapes.push({kind:'particle',points:packets,pixelRadius:1.8,ink:'white'});}
    s.detail=quantityBars([{label:'PF',value:distance(p.point,p.focus),ink:'purple'},
        {label:'准线距',value:p.point.y+focal,ink:'amber'},{label:'平面→F',value:3.3-p.point.y+distance(p.point,p.focus),ink:'cyan'}],
        [0,4.6],'前两行等距 · 第三行是每条固定光路的 H+f');
    s.readouts=[{label:'焦点距离',value:fixed(distance(p.point,p.focus))},{label:'准线距离',value:fixed(p.point.y+focal)},
        {label:'等距误差',value:Math.abs(distance(p.point,p.focus)-(p.point.y+focal)).toExponential(1)},
        {label:'反射方向误差',value:distance(p.reflected,target).toExponential(1)},{label:'模型时间',value:`${fixed(c.time,2)} s`}];
    if(tilt!==0){const rays=Array.from({length:15},(_,i)=>tiltedParabolaPath(focal,-2.4+4.8*i/14,tilt));
        for(const q of rays){path(s,[q.source,q.point,q.end],'amber',1,.32);const length=distance(q.source,q.point)+distance(q.point,q.end),pulse=pointAlongPath([q.source,q.point,q.end],(c.time*2.4)%length);body(s,pulse,.025,'white');}
        s.note='倾斜的平行束按同一法向反射；聚焦条件被改变，反射线通常不再通过 F。光线在下一次碰镜或示意传播长度截止。';
        s.detail=phasePortrait(rays.map((q,i)=>({x:-2.4+4.8*i/14,y:q.miss})),{x,y:tiltedParabolaPath(focal,x,tilt).miss},[-2.8,2.8,-.05,1.8],'镜面横坐标','到焦点的最短距离','amber');
        s.readouts[3]={label:'当前射线偏离焦点',value:tiltedParabolaPath(focal,x,tilt).miss.toFixed(5)};
    }
    observe(s,{id:'conic-probe',label:'同一点 P 的定义、切线与反射',at:p.point,description:'PF 等于到准线的垂距。由同一个点的梯度求切线，再按法线反射；倾斜入射会破坏聚焦，却不会破坏几何定义。',formula:'PF=dist(P,d) · y′=x/(2f)',readoutLabels:['焦点距离','准线距离','等距误差','反射方向误差','当前射线偏离焦点']},[equalLegs,tangent]);
    observe(s,{id:'parabola-focus',label:'固定焦点 F',at:p.focus,description:'轴向平行束从同一水平面出发，折到 F 的光程 H+f 相等。偏转整束后，各条线仍按真实法线反射，但通常不再汇聚到这里。',formula:'轴向入射：H−y+PF=H+f',readoutLabels:['等距误差','反射方向误差','当前射线偏离焦点']},[equalLegs,directrix]);
    observe(s,{id:'directrix-foot',label:'准线上的垂足 Q',at:p.foot,description:'Q 不随意跟着焦点漂移，它是 P 到固定准线 y=−f 的正交投影。FQ 的垂直平分线经过 P，正是当前切线。',formula:'Q=(x,−f) · PF=PQ',readoutLabels:['焦点距离','准线距离','等距误差']},[directrix,equalLegs,tangent]);return s;
}
export function hyperbolaScene(c:StudioContext):ExperimentScene{
    const eccentricity=Number(c.values.eccentricity),u=conicProbeValue(c,1.3,.8),right=hyperbolaPoint(eccentricity,u),sign=conicProbeBranch(c),p={...right,point:{x:sign*right.point.x,y:right.point.y}};
    const other={x:-p.point.x,y:p.point.y},s=scene('两段距离，差值保持不变','x²/a² − y²/b² = 1 · |PF₁| − |PF₂| = 2a',
        '橙点与青点在两支双曲线上连续往返。焦点固定；橙点到两焦点的距离差始终为 2a，青点对应相反的有符号差。',[-3.2,3.2,-3.2,3.2]);
    if(c.values.showGuides){path(s,[{x:-2.8,y:-2.8*p.b},{x:2.8,y:2.8*p.b}],'muted',1.1,.5);
        path(s,[{x:-2.8,y:2.8*p.b},{x:2.8,y:-2.8*p.b}],'muted',1.1,.5);
        polygon(s,[{x:-1,y:-p.b},{x:1,y:-p.b},{x:1,y:p.b},{x:-1,y:p.b}],'purple',.05);}
    for(const sign of [-1,1]){
        const fn=(t:number)=>{const q=hyperbolaPoint(eccentricity,t).point;return{x:sign*q.x,y:q.y};};
        path(s,sampleCurve(fn,480,-1.35,1.35),sign===1?'coral':'cyan',2.7,.9,false,true);
    }
    const leftLegs:SceneShape[]=[],rightLegs:SceneShape[]=[];
    for(const point of [p.point,other]){path(s,[p.left,point],'purple',1.7,.65);leftLegs.push(s.shapes[s.shapes.length-1]);path(s,[p.right,point],'amber',1.7,.65);rightLegs.push(s.shapes[s.shapes.length-1]);}
    body(s,p.left,.08,'purple');body(s,p.right,.08,'amber');body(s,p.point,.11,'coral');body(s,other,.095,'cyan');
    if(c.values.showHistory&&c.values.probeAutomatic!==false)path(s,sampleCurve(t=>{const q=hyperbolaPoint(eccentricity,1.3*Math.sin(t*.8)).point;return{x:sign*q.x,y:q.y};},120,c.time-.8,c.time),'amber',3,1,true,true);
    const d1=distance(p.point,p.left),d2=distance(p.point,p.right);
    const long=sign>0?d1:d2,short=sign>0?d2:d1;
    s.detail=quantityBars([{label:sign>0?'PF₁':'PF₂',value:long,ink:sign>0?'purple':'amber'},
        {label:sign>0?'PF₂':'PF₁',value:short,ink:sign>0?'amber':'purple'},
        {label:'短段+2a',value:short+2,ink:'white',segments:[{value:short,ink:sign>0?'amber':'purple'},{value:2,ink:'cyan'}]}],
        [0,eccentricity*Math.cosh(1.3)+1.1],'同一长度刻度 · 长段=短段+2a；左支交换长短');
    s.readouts=[{label:'紫色 / 金色距离',value:`${fixed(d1)} / ${fixed(d2)}`},{label:'距离差',value:fixed(d1-d2)},
        {label:'差值误差',value:Math.abs(d1-d2-sign*2).toExponential(1)},
        {label:'方程残差',value:Math.abs(p.point.x*p.point.x-p.point.y*p.point.y/(p.b*p.b)-1).toExponential(1)},
        {label:'模型时间',value:`${fixed(c.time,2)} s`}];
    s.formula=`x²/a²−y²/b²=1 · PF₁−PF₂=${sign>0?'2a':'−2a'}`;s.note+=sign<0?' · 当前观察左支，两个焦距的有符号差为负，绝对值仍为 2a':'';
    observe(s,{id:'conic-probe',label:'当前分支上的 P',at:p.point,description:`当前位于${sign>0?'右':'左'}支，两个焦距都为非负长度，但按 F₁、F₂ 的固定次序相减得到 ${sign*2}a。左右两支共享焦点和渐近线，不是另画一套图。`,formula:s.formula,readoutLabels:['距离差','差值误差','方程残差']},[leftLegs[0],rightLegs[0]]);
    observe(s,{id:'hyperbola-left-focus',label:'紫色焦点 F₁',at:p.left,description:'这一条是到同一个固定左焦点的真实欧氏距离；切换分支时，它可能由长段变成短段，但不会变成负长度。',formula:'c²=a²+b² · |PF₁−PF₂|=2a',readoutLabels:['紫色 / 金色距离','距离差']},leftLegs);
    observe(s,{id:'hyperbola-right-focus',label:'金色焦点 F₂',at:p.right,description:'焦点标号固定，因此不能通过交换两焦点的名字把左支的负距离差隐藏掉。副图只为比较绝对长度而交换长短段。',formula:'左支 PF₁−PF₂=−2a',readoutLabels:['紫色 / 金色距离','差值误差']},rightLegs);return s;
}
export function causticScene(c:StudioContext):ExperimentScene{
    const radius=2.15,aperture=Number(c.values.aperture)*Math.PI/180,angle=mirrorProbeAngle(c),p=mirrorRay(radius,angle);
    const s=scene('许多反射线，围出一道光的尖脊','vᵣ = vᵢ − 2(vᵢ·n)n · C = P + (R cosθ / 2)vᵣ',
        '平行光从左侧进入半圆凹面镜。展示首次反射，后续撞镜处截止；青色焦散来自反射线包络，不把圆镜画成理想单点聚焦。',[-3.05,2.65,-2.65,2.65]);
    const mirror=sampleCurve(t=>({x:radius*Math.cos(t),y:radius*Math.sin(t)}),240,-Math.PI/2,Math.PI/2);rail(s,mirror);
    if(c.values.showGuides)for(let i=0;i<=64;i++){
        const a=-aperture+2*aperture*i/64,q=mirrorRay(radius,a);
        path(s,[{x:-2.85,y:q.point.y},q.point],'purple',.8,.13);
        path(s,[q.point,firstReflectionEnd(radius,a,s.bounds)],'amber',.9,.17);
    }
    if(c.values.showHistory)path(s,sampleCurve(t=>mirrorRay(radius,t).caustic,600,-aperture,aperture),'cyan',3.8,1,false,true);
    path(s,[{x:-2.85,y:p.point.y},p.point],'purple',2,.95,false,true);
    path(s,[p.point,firstReflectionEnd(radius,angle,s.bounds)],'amber',2.2,1,false,true);
    const reflectedPath=s.shapes[s.shapes.length-1];
    body(s,p.point,.06,'amber');body(s,p.caustic,.085,'coral');
    if(c.values.showHistory){const rays=Array.from({length:23},(_,i)=>{const q=-aperture+2*aperture*i/22,r=mirrorRay(radius,q),end=firstReflectionEnd(radius,q,s.bounds);
        const points=[{x:-2.85,y:r.point.y},r.point,end],length=distance(points[0],points[1])+distance(points[1],points[2]);
        return pointAlongPath(points,(c.time*2.8)%length);});
        s.shapes.push({kind:'particle',points:rays,pixelRadius:1.6,ink:'white',opacity:.85});}
    if(c.values.showGuides){const n={x:-Math.cos(angle),y:-Math.sin(angle)};
        angleMark(s,p.point,{x:-1,y:0},n,.22,'purple');angleMark(s,p.point,n,p.reflected,.3,'amber');}
    s.detail=phasePortrait(sampleCurve(t=>({x:t,y:mirrorRay(radius,t).caustic.x}),240,-aperture,aperture),
        {x:angle,y:p.caustic.x},[-aperture-.1,aperture+.1,0,radius*.85],'镜面角 θ','焦散 Cₓ','cyan');
    s.detail.caption='不同镜面角，焦散位置不同 · 非理想单点聚焦';
    const derivative={x:1.5*radius*Math.sin(angle)*Math.cos(2*angle),y:3*radius*Math.sin(angle)**2*Math.cos(angle)},axis=mirrorAxisCrossing(radius,angle,s.bounds);
    const envelopeError=Math.abs(derivative.x*p.reflected.y-derivative.y*p.reflected.x);
    s.readouts=[{label:'镜面采光半角',value:`${fixed(Number(c.values.aperture),1)}°`},{label:'反射点参数角',value:`${fixed(angle*180/Math.PI,1)}°`},
        {label:'包络切向误差',value:envelopeError.toExponential(1)},{label:'当前聚集位置 x',value:fixed(p.caustic.x)},
        {label:'模型时间',value:`${fixed(c.time,2)} s`},{label:'支撑直线轴交点 x',value:axis.point.x.toFixed(5)},{label:'首次反射抵达该交点',value:axis.reachable?'能抵达':'不能，先截断'}];
    s.handles=[{id:'OpticProbe',at:p.point,ink:'amber'}];
    observe(s,{id:'mirror-probe',label:'同一镜面点的实际首次反射',at:p.point,formula:'v出=v入−2(v入·n)n',description:`反射支撑直线的轴交点 x=${axis.point.x.toFixed(5)}。${axis.reachable?'当前首次反射能够抵达它。':'此交点在本次允许传播长度之外；白脉冲先碰到镜面或窗口，不能沿延长线继续。'}固定此点不冻结其他光脉冲。`,readoutLabels:['反射点参数角','支撑直线轴交点 x','首次反射抵达该交点']},[reflectedPath]);
    observe(s,{id:'mirror-envelope',label:Math.abs(angle)<1e-10?'焦散真正的近轴尖点':'反射线族的包络点',at:p.caustic,formula:'Cₓ=R(3 cosθ/2−cos³θ) · Cᵧ=R sin³θ',description:Math.abs(angle)<1e-10?'θ=0 时包络参数导数为零，二三次局部关系形成尖点；圆镜只在近轴近似下聚焦到 R/2。':'包络点位于本次真实反射线上，但不同角度给出不同 C。圆镜不是抛物镜，不能把整束光硬合成一个理想焦点。',readoutLabels:['包络切向误差','当前聚集位置 x']},[reflectedPath]);return s;
}
