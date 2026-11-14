import { body,circle,distance,fixed,label,mix,path,polygon,scene,vector,type ExperimentScene,type Point } from '../../../animation/ExperimentScene';
import { sampleCurve,TAU } from '../../../animation/CurveSampling';
import { phasePortrait,signalPlot } from '../../../animation/ScientificPlots';
import type { StudioContext } from '../../../templates/ParametricStudioSpec';
import { ellipseAxes,ellipsePoint,ellipseSample,reflect } from './EllipseGeometry';
import { quantityBars } from '../../../ui/experiment/RelationDiagrams';
import { angleMark,pointAlongPath } from '../../../ui/experiment/GeometryMeasurements';
import { conicSignals } from '../conic-relations/ConicObservations';
import {observe} from '../../../ui/experiment/ObservationFocus';
import {ellipseProbeAngle,ellipseSectorAngle} from './EllipseInquiry';

const origin={x:0,y:0};
const curves=new Map<number,Point[]>();
function outline(e:number):Point[]{let points=curves.get(e);if(!points){const {a,b}=ellipseAxes(e);points=sampleCurve(t=>ellipsePoint(a,b,t));
    if(curves.size>64)curves.clear();curves.set(e,points);}return points;}
function base(c:StudioContext,title:string,formula:string,note:string){
    const e=Number(c.values.eccentricity),{a,b}=ellipseAxes(e),t=ellipseProbeAngle(c),p=ellipseSample(a,b,t);
    const s=scene(title,formula,note,[-3.3,3.3,-3.05,3.05]);
    if(c.values.showGuides){path(s,[{x:-3,y:0},{x:3,y:0}],'muted',1,.35);path(s,[{x:0,y:-2.8},{x:0,y:2.8}],'muted',1,.35);}
    polygon(s,outline(e),'cyan',.025);path(s,outline(e),'cyan',2.4,.8,false,true);
    if(c.values.showHistory)path(s,sampleCurve(q=>ellipsePoint(a,b,q),140,t-1.3,t),'amber',3.5,1,true,true);
    return {s,a,b,e,t,p};
}
function focusBodies(s:ExperimentScene,left:Point,right:Point):void{
    body(s,left,.09,'purple');body(s,right,.09,'amber');label(s,'F₁',left,'purple',-10,-22);label(s,'F₂',right,'amber',10,-22);
}
export function ellipseFociScene(c:StudioContext):ExperimentScene{
    const {s,a,b,e,t,p}=base(c,'一根定长绳，包住两个焦点','|PF₁| + |PF₂| = 2a · b² + c² = a²',
        '椭圆上的点始终由同一参数方程计算。两个焦点固定；绳段一长一短，总长不变。');
    const d1=distance(p.point,p.left),d2=distance(p.point,p.right);
    polygon(s,[p.left,p.point,p.right],'purple',.07);path(s,[p.left,p.point],'purple',3,1,false,true);const leftLeg=s.shapes[s.shapes.length-1];
    path(s,[p.right,p.point],'amber',3,1,false,true);const rightLeg=s.shapes[s.shapes.length-1];
    focusBodies(s,p.left,p.right);body(s,p.point,.115,'coral');label(s,'P',p.point,'coral',16,16);
    if(c.values.showGuides){path(s,[origin,{x:0,y:b},p.right],'muted',1.3,.55);body(s,origin,.035,'white');}
    s.detail=quantityBars([{label:'PF₁',value:d1,ink:'purple'},{label:'PF₂',value:d2,ink:'amber'},
        {label:'总长',value:d1+d2,ink:'white',segments:[{value:d1,ink:'purple'},{value:d2,ink:'amber'}]}],
        [0,2*a],'同一长度刻度 · 紫 + 金始终拼成 2a');
    s.readouts=[{label:'紫色距离',value:fixed(d1)},{label:'金色距离',value:fixed(d2)},
        {label:'总长误差',value:Math.abs(d1+d2-2*a).toExponential(1)},{label:'离心率 e',value:fixed(e,2)},
        {label:'半轴 a / b',value:`${fixed(a,2)} / ${fixed(b,2)}`}];
    observe(s,{id:'left-focus',label:'紫色焦距 PF₁',at:p.left,description:`当前长度 ${fixed(d1)}；点沿椭圆运动时，与另一段的和始终为 ${fixed(2*a)}。焦点本身不随运动。`,formula:'PF₁ + PF₂ = 2a',readoutLabels:['紫色距离','总长误差']},[leftLeg]);
    observe(s,{id:'right-focus',label:'金色焦距 PF₂',at:p.right,description:`当前长度 ${fixed(d2)}；较长的一段对应较短的另一段，总绳长保持不变。`,formula:'PF₂ = 2a − PF₁',readoutLabels:['金色距离','总长误差']},[rightLeg]);
    observe(s,{id:'ellipse-point',label:'受约束点 P',at:p.point,description:'P 来自真实椭圆参数方程，不是两个焦点的移动平均；两条绳段同时联系当前点。',formula:'x²/a² + y²/b² = 1',readoutLabels:['半轴 a / b','离心率 e']},[leftLeg,rightLeg]);
    return s;
}
export function ellipseParameterScene(c:StudioContext):ExperimentScene{
    const {s,a,b,e,t,p}=base(c,'把一个圆，压缩成椭圆','x = a cos θ · y = b sin θ · S = πab',
        'θ 是参数圆上的角，不是椭圆点的极角。竖向按 b/a 缩放；对应扇形面积也按 b/a 缩放。');
    const angle=ellipseSectorAngle(c),q={x:a*Math.cos(t),y:a*Math.sin(t)};
    circle(s,origin,a,'purple',.65);const circleShape=s.shapes[s.shapes.length-1];
    polygon(s,[origin,...sampleCurve(v=>({x:a*Math.cos(v),y:a*Math.sin(v)}),Math.max(2,Math.ceil(angle*40)),0,angle)],'purple',.035);const sourceSector=s.shapes[s.shapes.length-1];
    polygon(s,[origin,...sampleCurve(v=>ellipsePoint(a,b,v),Math.max(2,Math.ceil(angle*40)),0,angle)],'cyan',.13);
    const targetSector=s.shapes[s.shapes.length-1];path(s,[origin,q],'purple',1.4,.75);path(s,[q,p.point],'amber',2.4,1,false,true);const projection=s.shapes[s.shapes.length-1];
    if(c.values.showGuides){path(s,[{x:p.point.x,y:0},p.point,{x:0,y:p.point.y}],'muted',1,.55);
        path(s,sampleCurve(v=>({x:.45*Math.cos(v),y:.45*Math.sin(v)}),80,0,angle),'purple',1.5,.8);}
    body(s,q,.09,'purple');body(s,p.point,.115,'coral');body(s,origin,.04,'white');
    s.detail=conicSignals(`ellipse-map:${e}`,[0,TAU],angle,[
        {label:'圆点 y',ink:'purple',sample:q=>a*Math.sin(q),minimum:-a,maximum:a},
        {label:'椭圆 y',ink:'coral',sample:q=>b*Math.sin(q),minimum:-a,maximum:a}],
        '同一纵坐标刻度 · 椭圆振幅是圆的 b/a');
    s.readouts=[{label:'参数角 θ',value:`${fixed(angle*180/Math.PI,1)}°`},{label:'竖向缩放 b/a',value:fixed(b/a)},
        {label:'椭圆面积',value:fixed(Math.PI*a*b)},{label:'对应扇形面积',value:fixed(a*b*angle/2)},
        {label:'方程残差',value:Math.abs(p.point.x**2/a**2+p.point.y**2/b**2-1).toExponential(1)},
        {label:'参数圆扇形面积',value:fixed(a*a*angle/2)},{label:'面积倍率 b/a',value:fixed(b/a)}];
    observe(s,{id:'parameter-circle-point',label:'参数圆上的源点 Q',at:q,description:'Q 的角才是参数 θ；只把纵坐标乘 b/a 得到 P。这个线性变换保持横坐标和直线性，但一般不保持角度。',formula:'Q=(a cosθ,a sinθ) → P=(Qₓ,(b/a)Qᵧ)',readoutLabels:['观察点参数角','实际极角','竖向缩放 b/a']},[circleShape,projection]);
    observe(s,{id:'ellipse-point',label:'P 与两个对应扇形',at:p.point,description:'两个真实扇形使用同一个 θ；源圆面积 a²θ/2，椭圆面积 abθ/2，比值为 b/a。固定 θ=360° 可显示完整一圈，不把终点误作零扇形。',formula:'det diag(1,b/a)=b/a · S椭圆=(b/a)S圆',readoutLabels:['参数圆扇形面积','对应扇形面积','面积倍率 b/a']},[sourceSector,targetSector,projection]);return s;
}
export function ellipseReflectionScene(c:StudioContext):ExperimentScene{
    const {s,a,b,e,t,p}=base(c,'从一个焦点出发，向另一个汇聚','n ∝ (x/a², y/b²) · vᵣ = vᵢ − 2(vᵢ·n)n',
        '紫色入射线与金色反射线由切线法向计算；改变椭圆形状后，反射方向仍指向另一焦点。');
    if(c.values.showGuides){
        for(let i=0;i<32;i++){const q=ellipsePoint(a,b,i*TAU/32);path(s,[p.left,q,p.right],i%2?'purple':'amber',.8,.10);}
        path(s,[{x:p.point.x-p.tangent.x*1.05,y:p.point.y-p.tangent.y*1.05},{x:p.point.x+p.tangent.x*1.05,y:p.point.y+p.tangent.y*1.05}],'white',1.4,.8);
        vector(s,p.point,{x:p.point.x-p.normal.x*.8,y:p.point.y-p.normal.y*.8},'muted',.6);
    }
    path(s,[p.left,p.point],'purple',3.3,1,false,true);const incidentLeg=s.shapes[s.shapes.length-1];path(s,[p.point,p.right],'amber',3.3,1,false,true);const reflectedLeg=s.shapes[s.shapes.length-1];
    const d1=distance(p.left,p.point),d2=distance(p.right,p.point),incoming={x:(p.point.x-p.left.x)/d1,y:p.point.y/d1};
    const reflected=reflect(incoming,p.normal),outgoing={x:(p.right.x-p.point.x)/d2,y:-p.point.y/d2};
    // Each packet follows one FIXED reflection point. The orange probe is a separate moving measurement.
    const travelled=(c.time*2.4)%(2*a);
    const packets=Array.from({length:16},(_,i)=>pointAlongPath([p.left,ellipsePoint(a,b,(i+.35)*TAU/16),p.right],travelled));
    s.shapes.push({kind:'particle',points:packets,pixelRadius:2.1,ink:'white',opacity:.95});
    focusBodies(s,p.left,p.right);body(s,p.point,.1,'coral');
    const incidence=Math.acos(Math.min(1,Math.max(-1,incoming.x*p.normal.x+incoming.y*p.normal.y)));
    const reverseIncoming={x:-incoming.x,y:-incoming.y},inward={x:-p.normal.x,y:-p.normal.y};
    if(c.values.showGuides){angleMark(s,p.point,reverseIncoming,inward,.3,'purple');angleMark(s,p.point,inward,outgoing,.4,'amber');}
    const detail=scene('入射与反射局部','','固定切点的局部方向，不改变主相机。',[-1.25,1.25,-1.2,1.25]);
    path(detail,[{x:-1.1,y:0},{x:1.1,y:0}],'white',1.5,.8);path(detail,[{x:0,y:-1},{x:0,y:.7}],'muted',1,.45);
    const local=(v:Point):Point=>({x:v.x*p.tangent.x+v.y*p.tangent.y,y:v.x*p.normal.x+v.y*p.normal.y});
    const before=local(reverseIncoming),after=local(outgoing);
    vector(detail,{x:before.x,y:before.y},origin,'purple');vector(detail,origin,after,'amber');
    angleMark(detail,origin,before,{x:0,y:-1},.43,'purple');angleMark(detail,origin,{x:0,y:-1},after,.54,'amber');
    detail.caption='切点局部坐标 · 两弧相等，角度对法线';s.detail=detail;
    s.readouts=[{label:'入射 / 反射角',value:`${fixed(incidence*180/Math.PI,2)}°`},{label:'反射方向误差',value:Math.hypot(reflected.x-outgoing.x,reflected.y-outgoing.y).toExponential(1)},
        {label:'总光程',value:fixed(d1+d2)},{label:'切线与法线点积',value:Math.abs(p.tangent.x*p.normal.x+p.tangent.y*p.normal.y).toExponential(1)},
        {label:'模型',value:'几何光路 · 理想镜面'}];
    observe(s,{id:'left-focus',label:'出发焦点 F₁',at:p.left,description:'同一批白脉冲从 F₁ 出发，分别沿各自固定的两段真实光路前进。总路程均为 2a，所以到达 F₂ 的时间相同。',formula:'F₁P+PF₂=2a · 到达时间=2a/v',readoutLabels:['总光程','反射方向误差']},[incidentLeg,reflectedLeg]);
    observe(s,{id:'ellipse-point',label:'切点 P 的反射律',at:p.point,description:'先由椭圆梯度计算法线，再反射真实入射单位向量；点选或固定 P 不会把光子变成沿曲线滑动的探针。',formula:'v反=v入−2(v入·n)n',readoutLabels:['入射 / 反射角','反射方向误差','切线与法线点积']},[incidentLeg,reflectedLeg]);return s;
}
export function ellipseCurvatureScene(c:StudioContext):ExperimentScene{
    const {s,a,b,e,t,p}=base(c,'看见椭圆每一点的弯曲程度','ρ = (a²sin²θ + b²cos²θ)³ᐟ² / ab',
        '紫线是曲率中心的轨迹（渐屈线）。金色局部圆弧在当前点与椭圆二阶相切；半径不是固定值。');
    // Fixed geometry camera; a large osculating circle is shown by its local arc, never by zooming the whole scene.
    s.bounds=[-3.4,3.4,-3.4,3.4];
    if(c.values.showHistory)path(s,sampleCurve(q=>ellipseSample(a,b,q).center,480),'purple',2.5,.95,false,true);
    const direction=Math.atan2(p.point.y-p.center.y,p.point.x-p.center.x),half=Math.min(.85,.95/p.radius);
    if(c.values.showGuides)path(s,sampleCurve(q=>({x:p.center.x+p.radius*Math.cos(q),y:p.center.y+p.radius*Math.sin(q)}),240),'amber',1,.18);
    path(s,sampleCurve(q=>({x:p.center.x+p.radius*Math.cos(q),y:p.center.y+p.radius*Math.sin(q)}),100,direction-half,direction+half),'amber',4,1,false,true);
    const localCircle=s.shapes[s.shapes.length-1];
    if(c.values.showGuides){path(s,[p.center,p.point],'purple',1.6,.8);path(s,[{x:p.point.x-p.tangent.x*.65,y:p.point.y-p.tangent.y*.65},{x:p.point.x+p.tangent.x*.65,y:p.point.y+p.tangent.y*.65}],'white',1,.65);}
    body(s,p.center,.08,'purple');body(s,p.point,.11,'coral');label(s,'C',p.center,'purple',14,14);
    s.detail=conicSignals(`ellipse-curvature:${e}`,[0,TAU],((t%TAU)+TAU)%TAU,[
        {label:'半径 ρ',ink:'amber',sample:q=>ellipseSample(a,b,q).radius,minimum:0,maximum:a*a/b*1.05},
        {label:'曲率 κ',ink:'purple',sample:q=>1/ellipseSample(a,b,q).radius,minimum:0,maximum:a/(b*b)*1.05}],
        'ρ 与 κ=1/ρ · 独立刻度，峰谷互相对应');
    s.readouts=[{label:'曲率半径 ρ',value:fixed(p.radius)},{label:'曲率 κ = 1/ρ',value:fixed(1/p.radius)},
        {label:'最小 / 最大半径',value:`${fixed(b*b/a,2)} / ${fixed(a*a/b,2)}`},
        {label:'圆心距离误差',value:Math.abs(distance(p.center,p.point)-p.radius).toExponential(1)},{label:'离心率 e',value:fixed(e,2)}];
    observe(s,{id:'ellipse-point',label:'P 的二阶局部几何',at:p.point,description:'金弧与原椭圆在 P 处匹配切向和曲率，半径并非随意缩放的装饰圆。长轴端 ρ=b²/a 最小，短轴端 ρ=a²/b 最大。',formula:'ρ=|r′|³/|x′y″−y′x″| · κ=1/ρ',readoutLabels:['曲率半径 ρ','曲率 κ = 1/ρ','最小 / 最大半径']},[localCircle]);
    observe(s,{id:'curvature-center',label:'曲率中心 C',at:p.center,description:'C 沿法线位于距 P 为 ρ 的位置；所有 C 的轨迹是四尖渐屈线。它不是椭圆焦点，也不是固定圆心。',formula:'C=P−ρn · |CP|=ρ',readoutLabels:['圆心距离误差','曲率半径 ρ']},[localCircle]);return s;
}
