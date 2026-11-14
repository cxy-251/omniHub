import { body,circle,fixed,label,path,polygon,scene,type ExperimentScene,type Point } from '../../../animation/ExperimentScene';
import { sampleCurve,TAU } from '../../../animation/CurveSampling';
import { plotLine } from '../../../animation/PlotClipping';
import { phasePortrait } from '../../../animation/ScientificPlots';
import type { StudioContext } from '../../../templates/ParametricStudioSpec';
import { segmentedCurve } from '../../../ui/experiment/GeometryLayers';
import { ballCumulative,ballMass,ballSliceMass,derivativeChain,diskChordMass,diskCumulative,diskDensity,diskMass,midpointIntegral,polarDiskSum } from './CalculusGeometry';
import { analyticSignals } from '../analysis/MathObservations';
import { angleMark,rightAngleMark,dimensionSegment } from '../../../ui/experiment/GeometryMeasurements';
import { densityField } from './DensityField';
import {derivativeProbeX,integralSlicePosition,integralPolarProbe,absoluteCornerDetail} from './CalculusInquiry';
import {observe} from '../../../ui/experiment/ObservationFocus';

const origin={x:0,y:0},colors=['cyan','purple','amber','coral'] as const;
const axes=(s:ExperimentScene)=>{
    path(s,[{x:s.bounds[0]+.2,y:0},{x:s.bounds[1]-.2,y:0}],'muted',1,.35);
    path(s,[{x:0,y:s.bounds[2]+.2},{x:0,y:s.bounds[3]-.2}],'muted',1,.35);
};
export function derivativeScene(c:StudioContext,order:number):ExperimentScene{
    const weight=Number(c.values.weight),h=Number(c.values.differenceStep),x=derivativeProbeX(c);
    const family=String(c.values.functionFamily??'sine'),jet=(u:number)=>derivativeChain(u,weight,family);
    const before=(u:number)=>jet(u)[order-1],next=(u:number)=>jet(u)[order];
    const p={x,y:before(x)},q={x:x+h,y:before(x+h)},slope=next(x),hasQuotient=Number.isFinite(q.y)&&h>1e-12,finite=hasQuotient?(q.y-p.y)/h:NaN;
    const names=['f','f′','f″','f‴'],s=scene('连续求导关系',`${names[order]} = d${names[order-1]}/dx · f(x)=sin x+λx²`,
        `主图亮线为 ${names[order-1]}，金色切线斜率为 ${names[order]}。副图在当前 x 比较不同割线间隔的真实误差；零间隔使用解析极限，不把有限差商冒充导数。`,[-4,4,-3.7,8.5]);
    axes(s);
    const formulas:Record<string,string>={sine:'sin x+λx²',cubic:'0.05x³+λx',exponential:'0.25e^(0.6x)+λx²',absolute:'|x|'};s.formula=`${names[order]} = d${names[order-1]}/dx · f(x)=${formulas[family]??formulas.sine}`;
    for(const curve of segmentedCurve(u=>({x:u,y:before(u)}),-3.95,3.95,500,20,1))path(s,curve,colors[order-1],2.8,.95,false,true);
    for(const curve of segmentedCurve(u=>({x:u,y:next(u)}),-3.95,3.95,400,20,1))path(s,curve,colors[order],1.8,.48,false,true);
    if(!Number.isFinite(slope)||!Number.isFinite(p.y)){body(s,{x:0,y:0},.08,'coral');s.note='此处存在不可导点；不填入虚构的切线、二阶或三阶值。相位前进一步，观察两侧。';s.readouts=[{label:'解析导数',value:'不定义'},{label:'当前横坐标',value:fixed(x)},{label:'函数族',value:'绝对值'},{label:'原函数左右导数',value:'−1 / +1'},{label:'状态',value:'不可导点'}];
        s.detail=absoluteCornerDetail();
        observe(s,{id:'calculus-point',label:'不可导点 x=0',at:{x:0,y:0},description:'原函数 |x| 的左、右斜率分别为 −1、+1，不存在唯一导数；后续阶数在原点也没有合法值。副图零处留缺口，而不是连成一条竖线。',formula:'limₕ→0⁻ |h|/h=−1 ≠ 1=limₕ→0⁺ |h|/h',readoutLabels:['解析导数','原函数左右导数','状态']},[s.shapes[s.shapes.length-1]]);return s;}
    const tangent=plotLine(p,{x:1,y:slope},s.bounds);if(tangent)path(s,tangent,'amber',2.4,.95,false,true);
    const tangentShape=tangent?s.shapes[s.shapes.length-1]:undefined,secantStart=s.shapes.length;
    if(c.values.showGuides&&hasQuotient){path(s,[p,q],'white',2.3,.9);path(s,[p,{x:q.x,y:p.y},q],'purple',1.2,.6);
        body(s,q,.065,'white');label(s,'Δx',{x:x+h/2,y:p.y},'white',0,-18);
        rightAngleMark(s,{x:q.x,y:p.y},{x:-1,y:0},{x:0,y:q.y>=p.y?1:-1},.12);
        angleMark(s,p,{x:1,y:slope},{x:1,y:finite},.42,'white');}
    path(s,[p,{x,y:next(x)}],'muted',1,.4);body(s,p,.105,'coral');body(s,{x,y:next(x)},.075,colors[order]);
    label(s,names[order-1],{x:-2.85,y:before(-2.85)},colors[order-1],0,16);
    const secantShapes=s.shapes.slice(secantStart),error=(step:number)=>step>1e-8?(before(x+step)-before(x))/step-slope:0,limit=family==='absolute'?(order===1?2.1:2/.02):(order===1?1+2*weight:1)*.6;
    const errorPoints=sampleCurve(step=>({x:step,y:error(step)}),180,0,1.2);
    if(family==='absolute'&&order>1&&-x>0&&-x<1.2){const at=errorPoints.findIndex(p=>p.x>=-x);errorPoints.splice(at,0,{x:-x,y:NaN});}
    s.detail=phasePortrait(errorPoints,hasQuotient?{x:h,y:finite-slope}:null,
        [-.08,1.28,-limit*1.1,limit*1.1],'割线间隔 Δx','差商 − 解析导数','white');
    s.detail.caption='当前 x 的真实收敛曲线 · 纵轴整域固定';
    const meaning=Math.abs(slope)<1e-8?['驻点候选','拐点候选，需检查变号','f″ 的变化率为零'][order-1]
        :order===1?(slope>0?'f 当前递增':'f 当前递减'):order===2?(slope>0?'f 当前凹向上':'f 当前凹向下'):(slope>0?'f″ 当前增大':'f″ 当前减小');
    s.readouts=[{label:`解析 ${names[order]}`,value:fixed(slope,5)},{label:'实际割线斜率',value:hasQuotient?fixed(finite,5):'终点函数未定义'},
        {label:'割线与导数差',value:hasQuotient?Math.abs(finite-slope).toExponential(2):'不能构造这个差商'},{label:'几何含义',value:meaning},
        {label:'模型时间',value:`${fixed(c.time,2)} s`}];
    observe(s,{id:'calculus-point',label:`${names[order-1]} 上的当前点`,at:p,description:`亮线是 ${names[order-1]}，金线斜率由解析 ${names[order]} 给出。白色有限割线只在两个端点都有定义时出现；图上重合不等于已经取到极限。`,formula:`${names[order]}=limₕ→0 [${names[order-1]}(x+h)−${names[order-1]}(x)]/h`,readoutLabels:[`解析 ${names[order]}`,'实际割线斜率','割线与导数差','几何含义']},[...(tangentShape?[tangentShape]:[]),...secantShapes]);
    if(!hasQuotient)s.note+=' · 当前差商终点处函数未定义，白色端点和误差游标不显示';return s;
}
/** A circular band whose curved boundary always stays on the model circle. */
function diskBand(radius:number,low:number,high:number,vertical=false):Point[]{
    const points:Point[]=[];
    for(const sign of [-1,1])for(let i=0;i<=12;i++){
        const h=sign<0?low+(high-low)*i/12:high-(high-low)*i/12,u=sign*Math.sqrt(Math.max(0,radius*radius-h*h));
        points.push(vertical?{x:h,y:u}:{x:u,y:h});
    }return points;
}
/** Feature-owned affine change of variables. Fields already use physical coordinates. */
function stretchSection(s:ExperimentScene,aspect:number):void{
    if(aspect===1)return;
    for(const shape of s.shapes){
        if(shape.kind==='circle'){const center=shape.points[0],r=shape.radius!;shape.kind='path';shape.points=sampleCurve(t=>({x:center.x+r*Math.cos(t),y:(center.y+r*Math.sin(t))*aspect}),160);}
        else shape.points=shape.points.map(p=>({x:p.x,y:p.y*aspect}));
    }
    s.labels=s.labels.map(l=>({...l,at:{x:l.at.x,y:l.at.y*aspect}}));
    if(s.observations)s.observations=s.observations.map(o=>({...o,at:{x:o.at.x,y:o.at.y*aspect}}));
}
export function singleIntegralScene(c:StudioContext):ExperimentScene{
    const r=Number(c.values.radius),w=Number(c.values.density),aspect=Number(c.values.aspect??1),n=Number(c.values.partitions)*4,x=integralSlicePosition(c,r);
    const s=scene('一重积分：把圆盘压成竖条','M(x)=∫₋ᴿˣ g(u)du · g(x)=∫₋ʰʰ ρ(x,y)dy',
        '同一圆盘与径向密度 ρ=1+λ(x²+y²)/R²。先把每条竖弦上的密度积分成 g(x)，再沿 x 累加；λ=0 时就是面积，金色竖条与右图的被积函数对应。',[-3,3,-3,3]);
    s.field=densityField(r,w,undefined,aspect);
    const dx=(x+r)/n;
    for(let i=0;i<n;i++){const u=-r+(i+.5)*dx;polygon(s,diskBand(r,-r+i*dx,-r+(i+1)*dx,true),'cyan',.07+.12*diskDensity(r,w,u,0)/3+(i%2)*.02);
        if(dx>1e-12)observe(s,{id:`mass-strip:${i}`,label:`第 ${i+1}/${n} 条质量近似`,at:{x:u,y:0},description:`先沿整根弦积分密度，得 g(u)=${(aspect*diskChordMass(r,w,u)).toFixed(5)}；乘宽 Δx=${dx.toFixed(5)}，本条中点近似贡献 ${(aspect*diskChordMass(r,w,u)*dx).toFixed(6)}。色带是实际积分域，不是把中心密度当整条密度。`,formula:'ΔM≈g(uᵢ)Δx · g(u)=∫ρ(u,y)dy',readoutLabels:[`${n} 条中点近似`,'近似误差']},[s.shapes[s.shapes.length-1]]);}
    circle(s,origin,r,'cyan',.9);if(c.values.showGuides)axes(s);
    const h=Math.sqrt(Math.max(0,r*r-x*x));path(s,[{x,y:-h},{x,y:h}],'amber',3.2,1,false,true);body(s,{x,y:h},.08,'coral');
    const currentSlice=s.shapes[s.shapes.length-2];
    const exact=aspect*diskCumulative(r,w,x),estimate=aspect*midpointIntegral(u=>diskChordMass(r,w,u),-r,x,n),maxChord=aspect*2*r*(1+w)*1.15;
    s.detail=analyticSignals(`disk-strip:${r}:${w}:${aspect}`,[-r,r],x,[
        {label:'弦质量 g',ink:'amber',minimum:0,maximum:maxChord,sample:u=>aspect*diskChordMass(r,w,u)},
        {label:'累计量 M',ink:'cyan',minimum:0,maximum:aspect*diskMass(r,w)*1.05,sample:u=>aspect*diskCumulative(r,w,u)}],
        '同一 x · M′(x)=g(x)，两行独立刻度');
    s.readouts=[{label:'解析累计量 M(x)',value:fixed(exact,4)},{label:`${n} 条中点近似`,value:fixed(estimate,4)},
        {label:'近似误差',value:Math.abs(estimate-exact).toExponential(2)},
        {label:'完整圆盘总量',value:fixed(aspect*diskMass(r,w),4)},{label:'λ=0 时的含义',value:'积分值就是面积'}];
    observe(s,{id:'calculus-point',label:'当前竖弦与累计边界',at:{x,y:0},description:'截线中心可左右拖动。金线上的密度已经先被积分成 g(x)，它等于累计质量 M(x) 的导数；改变半轴比例后，真实弦积分乘同一个雅可比 η。',formula:'M′(x)=g(x) · g(x)=∫ρ(x,y)dy',readoutLabels:['解析累计量 M(x)','近似误差','完整圆盘总量','完整椭圆总量']},[currentSlice]);
    stretchSection(s,aspect);s.handles=[{id:'IntegralAspect',at:{x:0,y:r*aspect},ink:'purple'}];
    if(aspect!==1){s.title='一重积分：椭圆竖条累加';s.formula='x²/R²+y²/(ηR)²≤1 · ρ=1+λ[x²+(y/η)²]/R²';s.note='拖动顶部紫点伸缩第二方向；竖弦、密度与总量来自同一变量替换 y=ηv，面积因子为 η。';s.readouts[3].label='完整椭圆总量';}return s;
}
function polarCell(r0:number,r1:number,low:number,high:number):Point[]{
    const points:Point[]=[];for(let i=0;i<=4;i++){const a=low+(high-low)*i/4;points.push({x:r1*Math.cos(a),y:r1*Math.sin(a)});}
    for(let i=4;i>=0;i--){const a=low+(high-low)*i/4;points.push({x:r0*Math.cos(a),y:r0*Math.sin(a)});}return points;
}
export function doubleIntegralScene(c:StudioContext):ExperimentScene{
    const r=Number(c.values.radius),w=Number(c.values.density),aspect=Number(c.values.aspect??1),n=Number(c.values.partitions)/2,sectors=Number(c.values.partitions)*2;
    const probe=integralPolarProbe(c,r,n,sectors),index=probe.ring,j=probe.sector,dr=r/n,da=TAU/sectors;
    const s=scene('二重积分：面元带着权重累加','M=∬D ρ dA=∫₀²π∫₀ᴿ (1+λr²/R²)r dr dθ',
        '这里的积分域是平面圆盘，不用高度假装第二重积分。每块环扇形代表面积元，ρ 是密度，额外的 r 是极坐标面积因子；与一重竖条积分计算同一个总量。',[-3,3,-3,3]);
    s.field=densityField(r,w,undefined,aspect);
    for(let i=0;i<n;i++)for(let k=0;k<sectors;k++){
        const ink=i%2?'purple':'cyan',opacity=.08+.16*(1+w*((i+.5)/n)**2)/3;
        polygon(s,polarCell(i*dr,(i+1)*dr,k*da,(k+1)*da),ink,opacity);
    }
    circle(s,origin,r,'cyan',.9);
    if(c.values.showGuides){for(let i=1;i<n;i++)circle(s,origin,i*dr,'muted',.3);
        for(let k=0;k<sectors;k++)path(s,[origin,{x:r*Math.cos(k*da),y:r*Math.sin(k*da)}],'muted',.6,.18);}
    const cell=polarCell(index*dr,(index+1)*dr,j*da,(j+1)*da),p=probe.point;
    polygon(s,cell,'amber',.45);path(s,[...cell,cell[0]],'amber',2.2,1,false,true);path(s,[origin,p],'purple',1.4,.7);body(s,p,.095,'coral');
    const selectedCell=s.shapes.slice(-4),midRadius=(index+.5)*dr,midAngle=(j+.5)*da,midpoint={x:midRadius*Math.cos(midAngle),y:midRadius*Math.sin(midAngle)};
    body(s,midpoint,.028,'white');
    const estimate=aspect*polarDiskSum(r,w,n,sectors),exact=aspect*diskMass(r,w),density=diskDensity(r,w,p.x,p.y),area=aspect*(2*index+1)*dr*dr*da/2;
    s.detail=analyticSignals(`disk-radial:${r}:${w}:${aspect}`,[0,r],Math.hypot(p.x,p.y),[
        {label:'环密度',ink:'amber',minimum:0,maximum:aspect*TAU*r*(1+w)*1.05,sample:u=>aspect*TAU*u*(1+w*u*u/(r*r))},
        {label:'径向累计',ink:'cyan',minimum:0,maximum:exact*1.05,sample:u=>aspect*(Math.PI*u*u+w*Math.PI*u**4/(2*r*r))}],
        '同一径向位置 r · 环密度含雅可比 r');
    s.readouts=[{label:'圆盘解析总量',value:fixed(exact,4)},{label:`${n*sectors} 个面元近似`,value:fixed(estimate,4)},
        {label:'近似误差',value:Math.abs(estimate-exact).toExponential(2)},
        {label:'当前面元面积',value:fixed(area,5)},{label:'当前采样密度 ρ',value:fixed(density,3)},
        {label:'面元中点密度',value:fixed(diskDensity(r,w,midpoint.x,midpoint.y),4)},{label:'面元中点质量贡献',value:fixed(area*diskDensity(r,w,midpoint.x,midpoint.y),6)}];
    observe(s,{id:'calculus-point',label:'真实环扇面元与中点贡献',at:p,description:`第 ${index+1} 环、第 ${j+1} 扇，面积 η(r₁²−r₀²)Δθ/2=${area.toFixed(6)}。橙点的连续密度与白色中点采样分开；总和使用中点密度 × 面元面积，不把移动橙点当成离散中点。`,formula:'ΔMᵢⱼ≈ρ(r中,θ中)·η(r₁²−r₀²)Δθ/2',readoutLabels:['当前面元面积','面元中点密度','面元中点质量贡献','当前采样密度 ρ','近似误差']},selectedCell);
    stretchSection(s,aspect);s.handles=[{id:'IntegralAspect',at:{x:0,y:r*aspect},ink:'purple'}];
    if(aspect!==1){s.title='二重积分：椭圆面元与雅可比';s.formula='x=r cosθ · y=ηr sinθ · dA=ηr dr dθ';s.note='圆形参数域映为椭圆，实际面元多出 η；副图 r 是归一化坐标的半径，不是伸缩后的欧氏距离。';s.readouts[0].label='椭圆解析总量';}return s;
}
export function tripleIntegralScene(c:StudioContext):ExperimentScene{
    const r=Number(c.values.radius),w=Number(c.values.density),aspect=Number(c.values.aspect??1),n=Number(c.values.partitions)*2,z=integralSlicePosition(c,r),radius=Math.sqrt(Math.max(0,r*r-z*z));
    const s=scene('三重积分：截面累成球体','M=∭B ρ dV=∫₋ᴿᴿ M截面(z)dz · ρ=1+λ(x²+y²+z²)/R²',
        '主图明确是球的二维子午截面 (x,z)，小图是当前高度的圆盘 (x,y)，不是平面内的三重积分。先做每片上的二重积分，再沿 z 累加；λ=0 时得到球体积。',[-3,3,-3,3]);
    s.field=densityField(r,w);
    const dz=(z+r)/n;
    for(let i=0;i<n;i++){const h=-r+(i+.5)*dz;polygon(s,diskBand(r,-r+i*dz,-r+(i+1)*dz),'cyan',.08+.12*(1+w*h*h/(r*r))/3+(i%2)*.03);}
    circle(s,origin,r,'cyan',.9);if(c.values.showGuides)axes(s);
    path(s,[{x:-radius,y:z},{x:radius,y:z}],'amber',3.5,1,false,true);body(s,{x:radius,y:z},.08,'coral');
    const heightSlice=s.shapes[s.shapes.length-2];
    if(c.values.showGuides){path(s,[origin,{x:radius,y:0},{x:radius,y:z},origin],'white',1.2,.6);
        rightAngleMark(s,{x:radius,y:0},{x:-1,y:0},{x:0,y:z>=0?1:-1},.12);}
    label(s,'子午截面 (x,z)',{x:0,y:2.75},'muted',0,0);
    const detail=scene('真实截面圆盘','r截面=√(R²−z²)','截面与主图共用真实半径；取景不随切片缩放。',[-3,3,-3,3]);
    detail.field=densityField(r,w,z,aspect);circle(detail,origin,r,'muted',.35);
    if(radius>1e-8){polygon(detail,sampleCurve(a=>({x:radius*Math.cos(a),y:radius*Math.sin(a)}),180),'purple',.13);
        circle(detail,origin,radius,'amber',.9);path(detail,[origin,{x:radius,y:0}],'purple',2,.8);body(detail,{x:radius,y:0},.06,'coral');}
    if(radius>1e-8)dimensionSegment(detail,origin,{x:radius,y:0},`r=${fixed(radius,2)}`,'amber',-.2);
    detail.caption='真截面 (x,y) · r²+z²=R²，色阶 ρ∈[1,3]';stretchSection(detail,aspect);s.detail=detail;
    const exact=aspect*ballCumulative(r,w,z),estimate=aspect*midpointIntegral(h=>ballSliceMass(r,w,h),-r,z,n);
    s.readouts=[{label:'当前高度 z',value:fixed(z,3)},{label:'截面二重积分',value:fixed(aspect*ballSliceMass(r,w,z),4)},
        {label:'已累计三重积分',value:fixed(exact,4)},{label:'分层近似误差',value:Math.abs(estimate-exact).toExponential(2)},
        {label:'完整球体总量',value:fixed(aspect*ballMass(r,w),4)},{label:'截面中心密度',value:fixed(1+w*z*z/(r*r),4)}];
    observe(s,{id:'calculus-point',label:'当前高度的真实二维切片',at:{x:0,y:z},description:`主图是 (x,z) 子午截面，不是球体投影。z=${z.toFixed(4)}，右图是这个高度的 (x,y) 截面；截面中心密度 1+λz²/R²=${(1+w*z*z/(r*r)).toFixed(4)}，不能再当成 λ 不变的单位圆盘。`,formula:'M(z)=∫₋ᴿᶻ M截面(h)dh · M′(z)=M截面(z)',readoutLabels:['当前高度 z','截面二重积分','截面中心密度','已累计三重积分','分层近似误差']},[heightSlice]);
    if(aspect!==1){s.title='三重积分：椭球的二维切片';s.formula='x²+z²+(y/η)²≤R² · dV=η dx dv dz';s.note='仅伸缩 y 方向：主图 x,z 子午截面保持圆形，副图 x,y 截面是椭圆。密度为 1+λ[x²+(y/η)²+z²]/R²，体积与积分均乘 η。';detail.caption=`(x,y) 椭圆切片 · 半轴 r 与 ${aspect.toFixed(2)}r`;s.readouts[4].label='完整椭球总量';}return s;
}
