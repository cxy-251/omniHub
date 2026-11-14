import { body,circle,distance,fixed,label,path,polygon,scene,vector,type ExperimentScene,type Point } from '../../../animation/ExperimentScene';
import { sampleCurve,TAU } from '../../../animation/CurveSampling';
import { constructionAxes,constructionLine,clippedCurve } from '../../../animation/PlotConstruction';
import { phasePortrait,signalPlot } from '../../../animation/ScientificPlots';
import type { StudioContext } from '../../../templates/ParametricStudioSpec';
import {conicProbeValue,conicProbeBranch} from '../analysis/ConicProbe';
import { billiardEnsembleScene } from './BilliardEnsembleScene';
import { ellipseAxes } from '../ellipse-studio/EllipseGeometry';
import { conicPolar,conjugateDiameters,ellipseBilliard,hyperbolicCoordinates,involute,parabolaCurvature,parabolaSegment,parabolicTriangles,signedPolygonArea } from './AdvancedGeometry';
import { rightAngleMark,dimensionSegment } from '../../../ui/experiment/GeometryMeasurements';
import { quantityBars } from '../../../ui/experiment/RelationDiagrams';
import { observationCloud } from '../../../ui/experiment/ObservationPlots';
import { conicSignals } from '../conic-relations/ConicObservations';
import {observe} from '../../../ui/experiment/ObservationFocus';
import {ellipseProbeAngle} from '../ellipse-studio/EllipseInquiry';
import {conjugateOffset,unwindingAngle} from './AdvancedInquiry';

const O={x:0,y:0};
const inside=(s:ExperimentScene,p:Point):boolean=>p.x>=s.bounds[0]&&p.x<=s.bounds[1]&&p.y>=s.bounds[2]&&p.y<=s.bounds[3];
const ellipse=(s:ExperimentScene,a:number,b:number)=>path(s,sampleCurve(t=>({x:a*Math.cos(t),y:b*Math.sin(t)}),320),'cyan',2.4,.9,false,true);
function hyperbola(s:ExperimentScene,b:number):void{
    for(const sign of [-1,1])clippedCurve(s,sampleCurve(t=>({x:sign*Math.cosh(t),y:b*Math.sinh(t)}),240,-2,2),'cyan',2.3,sign===1?.95:.35,true);
    constructionLine(s,O,{x:1,y:b},'purple',.55);constructionLine(s,O,{x:1,y:-b},'purple',.55);
}
export function polePoint(c:StudioContext):Point{return c.values.automatic?
    {x:3*Math.cos(.7*c.time),y:1.15*Math.sin(.7*c.time)}:{x:Number(c.values.poleX),y:Number(c.values.poleY)};}
export function polarScene(c:StudioContext,circular=false):ExperimentScene{
    const {a,b}=circular?{a:2,b:2}:ellipseAxes(Number(c.values.eccentricity)),P=polePoint(c),q=conicPolar(a,b,P);
    const s=scene('极点、极线与切点弦',circular?'Pₓx+Pᵧy=R² · OP·OP′=R²':'Pₓx/a²+Pᵧy/b²=1 · 极线联系点与切线',
        '拖动金点 P，自动巡游会关闭。圆外有两条实切线，边界上合为一条，内部没有实切线；极线仍然存在。',[-3.4,3.4,-3.4,3.4]);
    constructionAxes(s);ellipse(s,a,b);
    if(c.values.showHistory&&c.values.automatic)for(let i=1;i<=16;i++){
        const t=.7*c.time-i*.055,Q={x:3*Math.cos(t),y:1.15*Math.sin(t)},k=conicPolar(a,b,Q);
        if(k.foot)constructionLine(s,k.foot,k.direction,'purple',.07,1);
    }
    let visible=false;
    if(q.foot){visible=constructionLine(s,q.foot,q.direction,'purple',1,2.8);
        if(c.values.showGuides){clippedCurve(s,[O,q.foot],'muted',1.2,.6);if(Math.hypot(q.foot.x,q.foot.y)<3)body(s,q.foot,.05,'white');}}
    const constructionStart=s.shapes.length;
    for(const p of q.contacts){path(s,[P,p],'white',1.8,.8,false,true);body(s,p,.075,'coral');}
    if(q.contacts.length===2)path(s,q.contacts,'purple',3,.9,false,true);
    body(s,P,.11,'amber');const poleConstruction=s.shapes.slice(constructionStart);label(s,'拖动 P',P,'amber',18,18);body(s,O,.04,'white');
    if(q.q>1e-12){const reciprocal={x:P.x/q.q,y:P.y/q.q};
        if(c.values.showGuides){clippedCurve(s,[O,P],'muted',1.2,.4);if(inside(s,reciprocal)){body(s,reciprocal,.055,'white');label(s,'P*',reciprocal,'white',-16,-16);}}}
    if(!q.foot){s.formula='P=O ⇒ 极线在无穷远 · 无有限反演点';
        s.note='P 位于中心：其射影极线在无穷远，当前欧氏画布没有有限极线。拖动金点离开中心即可继续。';
        label(s,'极线在无穷远',{x:0,y:2.9},'purple');}
    else if(!visible){s.note+=' 当前极线在固定视窗之外；不移动相机或伪造线的位置。';
        label(s,'极线在画外',{x:0,y:2.9},'purple');}
    s.handles=[{id:'pole',at:P,ink:'amber'}];
    const d=scene('归一化为单位圆','X=x/a · Y=y/b','同一个仿射变换同时作用在曲线、点和极线上。',[-2,2,-2,2]);
    circle(d,O,1,'cyan');const pp={x:P.x/a,y:P.y/b},qq=conicPolar(1,1,pp);
    if(qq.foot)constructionLine(d,qq.foot,qq.direction,'purple',.9,2);body(d,pp,.07,'amber');
    for(const p of qq.contacts){path(d,[pp,p],'white',1,.65);body(d,p,.045,'coral');rightAngleMark(d,p,p,{x:pp.x-p.x,y:pp.y-p.y},.09);}
    if(qq.q>1e-12){const reciprocal={x:pp.x/qq.q,y:pp.y/qq.q};clippedCurve(d,[O,pp],'amber',1.2,.5);if(inside(d,reciprocal)){body(d,reciprocal,.055,'white');
        label(d,'P*',reciprocal,'white',12,-15);}}
    d.caption=qq.foot?'单位圆坐标 · OP·OP*=1 / P* 在极线上':'P=O · 单位圆中心也无有限极线';s.detail=d;
    s.readouts=[{label:'二次型值 q(P)',value:fixed(q.q)},{label:'实切线条数',value:String(q.contacts.length)},
        {label:'极线方程残差',value:q.foot?Math.abs(q.normal.x*q.foot.x+q.normal.y*q.foot.y-1).toExponential(1):'无有限极线'},
        {label:'切点约束误差',value:q.contacts.length?Math.max(...q.contacts.map(p=>Math.abs(p.x*p.x/(a*a)+p.y*p.y/(b*b)-1))).toExponential(1):'无实切点'},
        {label:'当前状态',value:c.values.automatic?'自动巡游':'手动构型'}];
    observe(s,{id:'polar-source',label:'极点 P 与实切线分支',at:P,formula:s.formula,description:`二次型 q(P)=${q.q.toFixed(5)}；q<1、=1、>1 分别有 0、1、2 条实切线。极线不是每次都等于切点弦；中心无有限极线。`,readoutLabels:['二次型值 q(P)','实切线条数','极线方程残差']},poleConstruction);return s;
}
export function conjugateScene(c:StudioContext):ExperimentScene{
    const {a,b}=ellipseAxes(Number(c.values.eccentricity)),t=ellipseProbeAngle(c),offset=conjugateOffset(c),q=conjugateDiameters(a,b,t,offset);
    const s=scene('共轭直径与平行弦','P=(a cosθ,b sinθ) · Q=(−a sinθ,b cosθ) · det(P,Q)=ab',
        '所有平行于 OQ 的弦，其中点都在 OP 上。圆上的垂直直径经仿射压缩成为共轭直径；在椭圆上通常不垂直。',[-3.4,3.4,-3.4,3.4]);
    constructionAxes(s);ellipse(s,a,b);
    if(c.values.showGuides)for(let k=-.84;k<.9;k+=.14){const r=conjugateDiameters(a,b,t,k);path(s,[r.first,r.second],'purple',1.2,.34);body(s,r.midpoint,.025,'amber');}
    polygon(s,q.parallelogram,'cyan',.08);path(s,[...q.parallelogram,q.parallelogram[0]],'muted',1.2,.4);
    const diameterStart=s.shapes.length;path(s,[{x:-q.p.x,y:-q.p.y},q.p],'coral',2.6,.95,false,true);
    path(s,[{x:-q.q.x,y:-q.q.y},q.q],'amber',2.6,.95,false,true);const diameters=s.shapes.slice(diameterStart);
    path(s,[q.first,q.second],'purple',3,1,false,true);const chord=s.shapes[s.shapes.length-1];body(s,q.midpoint,.085,'white');
    body(s,q.p,.1,'coral');body(s,q.q,.085,'amber');label(s,'P',q.p,'coral');label(s,'Q',q.q,'amber');
    const d=scene('仿射前：单位圆上的直角','(cosθ,sinθ) ⟂ (−sinθ,cosθ)','椭圆中的共轭关系是这个构造的仿射像。',[-1.3,1.3,-1.3,1.3]);
    circle(d,O,1,'cyan');const p={x:Math.cos(t),y:Math.sin(t)},r={x:-p.y,y:p.x};
    path(d,[{x:-p.x,y:-p.y},p],'coral',2);path(d,[{x:-r.x,y:-r.y},r],'amber',2);body(d,p,.06,'coral');
    rightAngleMark(d,O,p,r,.18);d.caption='归一化前后 · 直角变共轭，行列式仍为 ab';s.detail=d;
    const m={x:(q.first.x+q.second.x)/2,y:(q.first.y+q.second.y)/2};
    s.readouts=[{label:'弦中点到 OP 误差',value:Math.abs(m.x*q.p.y-m.y*q.p.x).toExponential(1)},
        {label:'直径向量点积',value:fixed(q.p.x*q.q.x+q.p.y*q.q.y)},
        {label:'平行四边形面积',value:fixed(Math.abs(signedPolygonArea(q.parallelogram)))},{label:'半轴乘积 ab',value:fixed(a*b)},
        {label:'中点构造误差',value:distance(m,q.midpoint).toExponential(1)},
        {label:'弦端点距离',value:distance(q.first,q.second).toFixed(5)},{label:'有向中点位置 k',value:offset.toFixed(4)}];
    s.handles=[{id:'EllipseProbe',at:q.p,ink:'coral'},...(Math.abs(offset)<.999?[{id:'ConjugateMidpoint',at:q.midpoint,ink:'white' as const}]:[])];
    observe(s,{id:'conjugate-source',label:'共轭直径 P 与 Q',at:q.p,formula:'Pᵀdiag(a⁻²,b⁻²)Q=0 · det(P,Q)=ab',description:'欧氏点积可以非零；在椭圆二次型下才正交。将圆压缩成椭圆会改变角度，不改变这组仿射共轭关系。',readoutLabels:['直径向量点积','半轴乘积 ab','平行四边形面积']},diameters);
    observe(s,{id:'conjugate-chord',label:'平行弦中点 M=kP',at:q.midpoint,formula:'A,B=kP±√(1−k²)Q',description:`k=${offset.toFixed(4)}；|k|=1 时根号为零，弦缩成切点，不保留假的正弦长。白中点可直接沿 OP 拖动。`,readoutLabels:['弦端点距离','弦中点到 OP 误差','有向中点位置 k']},[chord]);return s;
}
export function billiardScene(c:StudioContext):ExperimentScene{
    if(c.values.ensemble!==false)return billiardEnsembleScene(c);
    const {a,b}=ellipseAxes(Number(c.values.eccentricity)),lambda=b*b*Number(c.values.caustic),t=.7*c.time,q=ellipseBilliard(a,b,lambda,t,48);
    const s=scene('共焦焦散与椭圆台球','x²/(a²−λ)+y²/(b²−λ)=1 · 反射前后 λ 不变',
        '起点沿外椭圆巡游，每次重新计算 48 次真实反射，展示同一焦散对应的轨道族；这不是单球的飞行时间动画，也不宣称它是混沌。',[-3.4,3.4,-3.4,3.4]);
    ellipse(s,a,b);path(s,q.points,'cyan',1.15,.3,false,true,.035);
    path(s,q.points.slice(0,5),'amber',2.6,.9,false,true,.13);
    path(s,sampleCurve(theta=>({x:q.aa*Math.cos(theta),y:q.bb*Math.sin(theta)}),280),'purple',2.8,1,false,true);
    const focus=Math.sqrt(a*a-b*b);if(c.values.showGuides){body(s,{x:-focus,y:0},.055,'purple');body(s,{x:focus,y:0},.055,'purple');}
    body(s,q.points[0],.11,'coral');for(const p of q.points.slice(1,5))body(s,p,.045,'amber');
    const contacts=q.points.slice(0,4).map((p,i)=>{const next=q.points[i+1],v={x:next.x-p.x,y:next.y-p.y};
        const u=-(p.x*v.x/(q.aa*q.aa)+p.y*v.y/(q.bb*q.bb))/(v.x*v.x/(q.aa*q.aa)+v.y*v.y/(q.bb*q.bb));
        return{x:p.x+u*v.x,y:p.y+u*v.y};});
    s.shapes.push({kind:'particle',points:contacts,pixelRadius:2,ink:'white'});
    label(s,'共享焦散', {x:0,y:q.bb},'purple',-24,18);
    const section=q.points.slice(0,-1).map((p,i)=>{const next=q.points[i+1],dx=next.x-p.x,dy=next.y-p.y,length=Math.hypot(dx,dy);
        const normal={x:p.x/(a*a),y:p.y/(b*b)},norm=Math.hypot(normal.x,normal.y);
        return{x:Math.atan2(p.y/b,p.x/a)/Math.PI,y:(-normal.y*dx+normal.x*dy)/(norm*length)};});
    s.detail=observationCloud('同一焦散的 48 次反射截面',[-1.05,1.05,-1.05,1.05],'边界参数 / π','切向分量',
        [{points:section,ink:'purple',highlightLast:true}]);s.detail.caption='48 次真实反射 · 位置 × 单位速度切向分量';
    s.readouts=[{label:'48 段 λ 最大误差',value:Math.max(...q.parameters.map(v=>Math.abs(v-lambda))).toExponential(2)},
        {label:'焦散参数 λ',value:fixed(lambda)},{label:'焦散半轴',value:`${fixed(q.aa,2)} / ${fixed(q.bb,2)}`},
        {label:'共焦关系误差',value:Math.abs(q.aa*q.aa-q.bb*q.bb-a*a+b*b).toExponential(1)},
        {label:'轨道边界误差',value:Math.max(...q.points.map(p=>Math.abs(p.x*p.x/(a*a)+p.y*p.y/(b*b)-1))).toExponential(1)}];return s;
}
export function parabolaAreaScene(c:StudioContext):ExperimentScene{
    const f=Number(c.values.focal),h=Number(c.values.halfChord),u=conicProbeValue(c,1,.7),depth=Number(c.values.depth),q=parabolaSegment(f,u,h);
    const s=scene('抛物弓形的穷竭求积','S弓形=(4/3)S首层三角形 · 每层新增面积为上一层的 1/4',
        '弦与抛物线之间的弓形不断细分。每层两个子三角形的总面积是上一层的四分之一；等比级数极限给出 4/3。',[-3.2,3.2,-1.8,3.8]);
    constructionAxes(s);clippedCurve(s,sampleCurve(x=>({x,y:x*x/(4*f)}),260,-2.9,2.9),'cyan',2.4,.9,true);
    polygon(s,[q.first,...sampleCurve(x=>({x,y:x*x/(4*f)}),100,u-h,u+h),q.second],'cyan',.08);
    const triangles=parabolicTriangles(f,u,h,depth);let approximation=0;
    for(let layer=0;layer<=depth;layer++)for(let index=0;index<2**layer;index++){
        const half=h/2**layer,center=u-h+(2*index+1)*half,part=parabolaSegment(f,center,half);
        const triangle=[part.first,part.apex,part.second],ink=(['amber','purple','cyan'] as const)[layer%3];
        approximation+=Math.abs(signedPolygonArea(triangle));polygon(s,triangle,ink,layer===0?.16:.13);
        const contribution=s.shapes[s.shapes.length-1];
        path(s,[...triangle,triangle[0]],ink,layer===0?2:1,layer===0?.95:.65);
        observe(s,{id:`parabola-fill:${layer}:${index}`,label:`第 ${layer+1} 层 · 第 ${index+1} 个三角形`,at:part.apex,
            description:`本三角形面积 ${Math.abs(signedPolygonArea(triangle)).toFixed(6)}。这一层有 ${2**layer} 个，合计首层的 4⁻${layer}；有限深度不能把剩余面积删掉。`,formula:'S层ₖ=S首层/4ᵏ · S极限=(4/3)S首层',readoutLabels:['首层三角形面积','剩余面积','已填三角形数']},[contribution,s.shapes[s.shapes.length-1]]);
    }
    path(s,[q.first,q.second],'white',2,.9);body(s,q.apex,.09,'coral');body(s,q.first,.055,'white');body(s,q.second,.055,'white');
    s.detail=quantityBars([{label:'首层',value:q.triangleArea,ink:'amber'},{label:'已填',value:approximation,ink:'cyan'},
        {label:'精确',value:q.area,ink:'white'}],[0,q.area*1.03],'同一面积刻度 · 每层增加上层的 1/4');
    s.readouts=[{label:'弓形精确面积',value:fixed(q.area,6)},{label:'首层三角形面积',value:fixed(q.triangleArea,6)},
        {label:'两者面积比',value:fixed(q.area/q.triangleArea,6)},{label:'已填三角形数',value:String(triangles.length)},
        {label:'剩余面积',value:(q.area-approximation).toExponential(3)}];
    observe(s,{id:'conic-probe',label:'首层顶点与弦方向',at:q.apex,description:'顶点处切线平行于弦，首层三角形不是任意挑的面积块。每次对两个剩余弓形重复这一构造，才产生严格的 1/4 层比。',formula:'S弓形=h³/(3f) · S首层=h³/(4f)',readoutLabels:['弓形精确面积','两者面积比','剩余面积']},s.shapes.filter(q=>q.objectIds?.includes('parabola-fill:0:0')));return s;
}
export function parabolaEvoluteScene(c:StudioContext):ExperimentScene{
    const f=Number(c.values.focal),t=.7*c.time,u=conicProbeValue(c,1.2,.7),q=parabolaCurvature(f,u);
    const s=scene('法线族包络出半立方抛物线','C=(−u³/4f², 2f+3u²/4f) · C 为曲率中心',
        '每一根法线经过对应的密切圆圆心。圆心描出带尖点的渐屈线；同一条曲线也是整族法线的包络。',[-3.2,3.2,-1.8,3.8]);
    constructionAxes(s);clippedCurve(s,sampleCurve(x=>({x,y:x*x/(4*f)}),280,-3,3),'cyan',2.3,.9,true);
    if(c.values.showGuides)for(let x=-1.2;x<=1.21;x+=.06){const r=parabolaCurvature(f,x);constructionLine(s,r.p,r.normal,'purple',.11,1);}
    path(s,sampleCurve(x=>parabolaCurvature(f,x).center,220,-1.2,1.2),'purple',3,1,false,true);
    constructionLine(s,q.p,q.normal,'amber',.8,2);path(s,[q.p,q.center],'amber',2.8,1,false,true);
    const normalSegment=s.shapes[s.shapes.length-1];
    const angle=Math.atan2(q.p.y-q.center.y,q.p.x-q.center.x);
    clippedCurve(s,sampleCurve(v=>({x:q.center.x+q.radius*Math.cos(v),y:q.center.y+q.radius*Math.sin(v)}),90,angle-.48,angle+.48),'amber',2.6,.9,true);
    const localArc=s.shapes[s.shapes.length-1];
    body(s,q.p,.095,'coral');body(s,q.center,.08,'purple');label(s,'C',q.center,'purple',18,18);
    s.detail=conicSignals(`parabola-evolute:${f}`,[-1.2,1.2],u,[
        {label:'Cₓ 三次',ink:'purple',sample:x=>parabolaCurvature(f,x).center.x,minimum:-(1.2**3)/(4*f*f)*1.1,maximum:1.2**3/(4*f*f)*1.1},
        {label:'Cᵧ 二次',ink:'cyan',sample:x=>parabolaCurvature(f,x).center.y,minimum:0,maximum:2*f+3*1.2**2/(4*f)+.2},
        {label:'半径 ρ',ink:'amber',sample:x=>parabolaCurvature(f,x).radius,minimum:0,maximum:parabolaCurvature(f,1.2).radius*1.05}],
        '同一曲线位置 u · 4(Cᵧ−2f)³=27f Cₓ²');
    s.readouts=[{label:'曲率中心 x',value:fixed(q.center.x)},{label:'曲率中心 y',value:fixed(q.center.y)},
        {label:'曲率半径 ρ',value:fixed(q.radius)},{label:'圆心距离误差',value:Math.abs(distance(q.p,q.center)-q.radius).toExponential(1)},
        {label:'包络尖点高度',value:fixed(2*f)}];
    observe(s,{id:'conic-probe',label:'原曲线上的 P',at:q.p,description:'先求 y′、y″，沿法线找到密切圆心 C。原曲线顶点 P=(0,0) 对应 C=(0,2f)，不是焦点 (0,f)。',formula:'C=P+((1+y′²)/y″)(−y′,1)',readoutLabels:['曲率半径 ρ','圆心距离误差']},[normalSegment,localArc]);
    observe(s,{id:'parabola-evolute-center',label:'法线包络点 C',at:q.center,description:'消去原参数得到半立方抛物线；尖点来自二次、三次幂的共同零点，不是路径采样突然断掉。',formula:'4(Cᵧ−2f)³=27fCₓ²',readoutLabels:['曲率中心 x','曲率中心 y','包络尖点高度']},[normalSegment,localArc]);return s;
}
export function hyperbolaProductScene(c:StudioContext):ExperimentScene{
    const b=Math.sqrt(Number(c.values.eccentricity)**2-1),u=conicProbeValue(c,.85,.8),sign=conicProbeBranch(c),q=hyperbolicCoordinates(1,b,u,sign);
    const s=scene('沿渐近线建立乘积坐标','U=x/a+y/b · V=x/a−y/b ⇒ UV=1',
        '固定渐近坐标轴，把原双曲线改写成 UV=1。主图网格通常是斜交的；小图按 U、V 正交坐标展示等面积矩形。',[-3.3,3.8,-4.2,4.2]);
    if(c.values.showGuides)for(let k=-3;k<3.1;k+=.5){constructionLine(s,{x:k/2,y:b*k/2},{x:1,y:-b},'muted',.16);constructionLine(s,{x:k/2,y:-b*k/2},{x:1,y:b},'muted',.16);}
    hyperbola(s,b);const A={x:q.U/2,y:b*q.U/2},B={x:q.V/2,y:-b*q.V/2};
    polygon(s,[O,A,q.p,B],'purple',.12);path(s,[O,A,q.p,B,O],'amber',2,.9,false,true);
    const obliqueBox=s.shapes[s.shapes.length-1];
    body(s,q.p,.1,'coral');body(s,O,.04,'white');label(s,'U 方向',{x:1.4,y:1.4*b},'purple');label(s,'V 方向',{x:1.4,y:-1.4*b},'purple');
    const d=scene('乘积坐标中的等面积矩形','UV=1','此处横纵轴是 U、V，不是原来的 x、y。',sign>0?[0,2.6,0,2.6]:[-2.6,0,-2.6,0]);constructionAxes(d);
    clippedCurve(d,sampleCurve(x=>({x:sign*x,y:sign/x}),220,.35,2.6),'cyan',2,.8,true);
    polygon(d,[O,{x:q.U,y:0},{x:q.U,y:q.V},{x:0,y:q.V}],'purple',.13);path(d,[{x:q.U,y:0},{x:q.U,y:q.V},{x:0,y:q.V}],'amber',2);body(d,{x:q.U,y:q.V},.065,'coral');s.detail=d;
    path(d,[O,{x:sign,y:0},{x:sign,y:sign},{x:0,y:sign},O],'white',1,.35);
    dimensionSegment(d,O,{x:q.U,y:0},`U=${fixed(q.U,2)}`,'amber',-.12);
    dimensionSegment(d,O,{x:0,y:q.V},`V=${fixed(q.V,2)}`,'purple',.12);
    d.caption=sign>0?'正交 U,V 坐标 · 金矩形面积 1 / 白单位方形':'左支：U<0,V<0 · 第三象限中面积仍为 1';
    s.readouts=[{label:'渐近坐标 U',value:fixed(q.U)},{label:'渐近坐标 V',value:fixed(q.V)},
        {label:'坐标乘积 UV',value:fixed(q.U*q.V,6)},{label:'主图平行四边形面积',value:fixed(Math.abs(signedPolygonArea([O,A,q.p,B])),6)},
        {label:'UV−1 误差',value:Math.abs(q.U*q.V-1).toExponential(1)}];s.note+=sign<0?' · 左支两个渐近坐标均为负；小图保留第三象限，不取绝对值搬位置':'';
    observe(s,{id:'conic-probe',label:'P 的两个渐近坐标',at:q.p,description:`U=${q.U.toFixed(4)}、V=${q.V.toFixed(4)}。两个坐标轴沿固定渐近线，主图平行四边形面积 ab/2；换到正交 U,V 图后矩形面积为 1，量纲和面积倍率不能混用。`,formula:'U=x/a+y/b · V=x/a−y/b · UV=1',readoutLabels:['渐近坐标 U','渐近坐标 V','坐标乘积 UV','UV−1 误差']},[obliqueBox]);return s;
}
export function hyperbolaSectorScene(c:StudioContext):ExperimentScene{
    const b=Math.sqrt(Number(c.values.eccentricity)**2-1),u=conicProbeValue(c,.85,.8),sign=conicProbeBranch(c),q=hyperbolicCoordinates(1,b,u,sign);
    const s=scene('双曲扇形把参数连接到对数','S有向扇形=ab·u/2 · U=eᵘ · ∫₁ᵁ dx/x=u',
        '参数 u 由双曲扇形的有向面积刻画，不是通常的平面角度。右图在 UV=1 下积分，所得 ln U 正好是同一个 u。',[-3.3,3.8,-4.2,4.2]);
    hyperbola(s,b);const sector=[O,...sampleCurve(t=>hyperbolicCoordinates(1,b,t,sign).p,160,0,u)],integral=sign*u;
    polygon(s,sector,integral>=0?'amber':'purple',.18);path(s,[O,{x:sign,y:0}],'white',1.5,.8);path(s,[O,q.p],'amber',2.8,1,false,true);body(s,q.p,.1,'coral');
    const sectorShapes=s.shapes.slice(-4);
    const d=scene('1/X 下的有向面积','∫ dX/X=ln|U|','积分路径保持在同一个分支，不跨 X=0。',sign>0?[0,2.6,0,2.6]:[-2.6,0,-2.6,0]);constructionAxes(d);
    clippedCurve(d,sampleCurve(x=>({x:sign*x,y:sign/x}),200,.35,2.6),'cyan',2,.9,true);
    const low=Math.min(sign,q.U),high=Math.max(sign,q.U),area=[{x:low,y:0},...sampleCurve(x=>({x,y:1/x}),100,low,high),{x:high,y:0}];
    polygon(d,area,integral>=0?'amber':'purple',.2);path(d,[{x:q.U,y:0},{x:q.U,y:q.V}],'amber',2);body(d,{x:q.U,y:q.V},.06,'coral');s.detail=d;
    vector(d,{x:sign,y:0},{x:q.U,y:0},integral>=0?'amber':'purple');body(d,{x:sign,y:sign},.035,'white');
    d.caption=sign>0?'从 1 积到 U · 箭头向左时 ln U < 0':'从 −1 积到 U · ln|U|=−u；符号不能只看箭头左右';
    s.readouts=[{label:'双曲参数 u',value:fixed(u)},{label:'解析有向扇形面积',value:fixed(q.sectorArea)},
        {label:'多边形面积近似',value:fixed(signedPolygonArea(sector))},
        {label:'近似面积误差',value:Math.abs(signedPolygonArea(sector)-q.sectorArea).toExponential(2)},
        {label:sign>0?'ln U − u':'ln|U| + u',value:Math.abs(Math.log(Math.abs(q.U))-sign*u).toExponential(1)},
        {label:'有向积分 ∫dX/X',value:fixed(integral)}];
    if(sign<0){s.formula='S有向扇形=−ab·u/2 · U=−e⁻ᵘ · ∫₋₁ᵁ dX/X=ln|U|=−u';s.note+=' · 左支由镜像得到，有向扇形与对数积分均保留符号；不对负数直接取实对数';}
    observe(s,{id:'conic-probe',label:'P 的有向扇形与同一对数积分',at:q.p,description:`从${sign>0?'右':'左'}顶点沿当前参数走到 P，解析有向面积 ${q.sectorArea.toFixed(5)}；小图从 ${sign} 积到 U，积分值 ${integral.toFixed(5)}。不跨过 1/X 的极点。`,formula:s.formula,readoutLabels:['解析有向扇形面积','有向积分 ∫dX/X','近似面积误差',sign>0?'ln U − u':'ln|U| + u']},sectorShapes);return s;
}
export function involuteScene(c:StudioContext):ExperimentScene{
    const r=Number(c.values.radius),t=unwindingAngle(c),q=involute(r,t);
    const s=scene('拉直的绳，生成圆的渐开线','P=r(cos t+t sin t, sin t−t cos t) · |CP|=rt',
        '圆心固定，绳子始终贴着圆的切线。放绳与收绳往返进行；笔尖走出渐开线，直绳长度等于已经展开的圆弧长。',[-4.5,1.8,-1.2,3.4]);
    constructionAxes(s);circle(s,O,r,'purple');path(s,sampleCurve(v=>involute(r,v).point,400,0,4.25),'cyan',2,.65,false,true);
    path(s,sampleCurve(v=>({x:r*Math.cos(v),y:r*Math.sin(v)}),150,0,t),'amber',4,.85,false,true);
    path(s,[q.contact,q.point],'amber',3,1,false,true);const ropeShape=s.shapes[s.shapes.length-1];if(c.values.showGuides){path(s,[O,q.contact],'white',1.4,.7);constructionLine(s,q.point,{x:Math.cos(t),y:Math.sin(t)},'muted',.4);}
    body(s,q.contact,.06,'purple');body(s,q.point,.105,'coral');body(s,O,.04,'white');
    if(c.values.showGuides)rightAngleMark(s,q.contact,{x:q.point.x-q.contact.x,y:q.point.y-q.contact.y},q.contact,.12);
    if(t>0){vector(s,q.point,{x:q.point.x+.32*Math.cos(t),y:q.point.y+.32*Math.sin(t)},'cyan');}
    else label(s,'零绳长 · 零速起点',q.point,'coral',16,-18);
    s.detail=conicSignals(`involute:${r}`,[0,4.25],t,[
        {label:'直绳 rt',ink:'amber',sample:v=>r*v,minimum:0,maximum:r*4.5},
        {label:'OP',ink:'cyan',sample:v=>r*Math.sqrt(1+v*v),minimum:0,maximum:r*4.5}],
        '同一展开角 t · OP²=r²+(rt)²，长度同刻度');
    const rope={x:q.point.x-q.contact.x,y:q.point.y-q.contact.y};
    s.readouts=[{label:'展开角 t',value:`${fixed(t)} rad`},{label:'直绳长度',value:fixed(distance(q.contact,q.point))},
        {label:'圆弧长 rt',value:fixed(q.length)},{label:'绳弧等长误差',value:Math.abs(distance(q.contact,q.point)-q.length).toExponential(1)},
        {label:'绳与半径点积',value:Math.abs(rope.x*q.contact.x+rope.y*q.contact.y).toExponential(1)},
        {label:'参数速度 |dP/dt|',value:(r*t).toFixed(5)},{label:'曲率 κ',value:t>0?(1/(r*t)).toFixed(5):'无有限值'}];
    s.handles=[{id:'UnwindContact',at:q.contact,ink:'purple'}];
    observe(s,{id:'involute-contact',label:'接触点 C 与真实放绳长度',at:q.contact,formula:'|CP|=rt · CP⊥OC',description:'直角发生在接触点 C，不在绳端 P。移动 C 改变同一个展开角；绳长、圆弧和笔尖必须同步求值。',readoutLabels:['直绳长度','圆弧长 rt','绳与半径点积']},[ropeShape]);
    observe(s,{id:'involute-tip',label:'绳端 P 的速度与奇异起点',at:q.point,formula:'dP/dt=rt(cos t,sin t) · κ=1/(rt), t>0',description:t>0?'绳端速度方向平行接触半径，垂直直绳；参数速度随展开角增大，不是沿轮廓任意均匀插值。':'t=0 时一阶速度为零，曲率没有有限值。仍保留实际重合点，不将起点偷偷改为非零角度。',readoutLabels:['参数速度 |dP/dt|','曲率 κ','绳弧等长误差']},[ropeShape]);return s;
}
