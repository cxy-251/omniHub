import { body,circle,distance,fixed,label,path,polygon,scene,vector,type ExperimentScene,type Ink } from '../../../animation/ExperimentScene';
import { sampleCurve,TAU } from '../../../animation/CurveSampling';
import type { StudioContext } from '../../../templates/ParametricStudioSpec';
import { bernsteinWeights,bezierConstruction,bezierControls,bezierHull,joinedBezier,bezierSecondDerivative } from './BezierGeometry';
import { superformulaCurve,superformulaExponents } from './SuperformulaGeometry';
import { annularPartition } from '../../../ui/experiment/AnnularPartition';
import { analyticSignals } from '../analysis/MathObservations';
import { curveDocumentFromPaths } from '../analysis/CurveDocument';
import {bezierProgress,curvePhase,curveProgress} from '../analysis/CurveInquiry';
import {observe} from '../../../ui/experiment/ObservationFocus';

export function bezierScene(c:StudioContext):ExperimentScene{
    const control=c.values.customControls===true?Array.from({length:4},(_,i)=>({x:Number(c.values[`control${i}x`]),y:Number(c.values[`control${i}y`])})):bezierControls(String(c.values.profile),Number(c.values.bend)),t=bezierProgress(c),p=bezierConstruction(control,t);
    const s=scene('反复连线、取比例，生成贝塞尔曲线','B(t) = (1−t)³P₀ + 3(1−t)²tP₁ + 3(1−t)t²P₂ + t³P₃',
        '四个控制点不随时间移动。每层按同一个 t 插值，最后的橙点就是曲线点；t 连续往返，末端不跳回起点。',[-3.5,3.5,-3.2,3.2]);
    const hull=bezierHull(control);if(c.values.showGuides){polygon(s,hull,'cyan',.055);path(s,[...hull,hull[0]],'muted',1,.4);}
    const document=curveDocumentFromPaths([{id:'bezier-main',points:sampleCurve(u=>bezierConstruction(control,u).point,480,0,1)}]);
    path(s,control,'muted',1.5,.55);path(s,document.strokes[0].points,'cyan',2.5,.9,false,true);
    if(c.values.showGuides&&c.values.bezierConstructionMode!=='weighted'){path(s,p.first,'purple',1.8,.8);path(s,p.second,'amber',2.3,.9);
        p.first.forEach(q=>body(s,q,.055,'purple'));p.second.forEach(q=>body(s,q,.065,'amber'));}
    const inks:Ink[]=['cyan','purple','amber','white'];
    let sum={x:0,y:0};control.forEach((q,i)=>{const contribution={x:p.weights[i]*q.x,y:p.weights[i]*q.y},next={x:sum.x+contribution.x,y:sum.y+contribution.y},owned=[];
        if(c.values.bezierConstructionMode==='weighted'){vector(s,sum,next,inks[i]);owned.push(s.shapes[s.shapes.length-1]);}sum=next;
        body(s,q,i===0||i===3?.065:.085,inks[i]);owned.push(s.shapes[s.shapes.length-1]);label(s,`P${i}`,q,inks[i],i<2?-16:16,i%2?18:-18);
        observe(s,{id:`bezier-control:${i}`,label:`P${i} 的真实权重与贡献`,at:q,formula:`b${i}(t)P${i}`,description:`t=${t.toFixed(4)}；权重 ${p.weights[i].toFixed(6)}，向量贡献 (${contribution.x.toFixed(5)},${contribution.y.toFixed(5)})。权重非负才支持凸包结论，不是把各控制点直接当作等权平均。`,readoutLabels:['插值比例 t','四项权重和']},owned);});
    body(s,p.point,.11,'coral');
    s.handles=[...control.map((at,i)=>({id:`bezier:${i}`,at,ink:'amber' as const})),{id:'CurveProbe',at:p.point,ink:'coral'}];
    const join=String(c.values.joinMode??'none');if(join!=='none'){
        const next=joinedBezier(control,join),points=[...control,...next.control];
        s.bounds=[Math.min(-3.5,...points.map(p=>p.x))-.3,Math.max(3.5,...points.map(p=>p.x))+.3,Math.min(-3.2,...points.map(p=>p.y))-.3,Math.max(3.2,...points.map(p=>p.y))+.3];
        path(s,sampleCurve(u=>bezierConstruction(next.control,u).point,300,0,1),'purple',2.6,.9,false,true);path(s,next.control,'purple',1,.4);
        const start=control[3],a=bezierConstruction(control,1).derivative,b=bezierConstruction(next.control,0).derivative;
        vector(s,start,{x:start.x+a.x*.15,y:start.y+a.y*.15},'cyan');vector(s,start,{x:start.x+b.x*.15,y:start.y+b.y*.15},'purple');
        s.note+=` · ${join.toUpperCase()} 接合：导数差 ${next.derivativeError.toFixed(4)}，切向叉积 ${next.tangentCross.toExponential(1)}`;
    }
    const dx=p.derivative.x,dy=p.derivative.y,second=bezierSecondDerivative(control,t),speed=Math.hypot(dx,dy),kappa=speed>1e-10?(dx*second.y-dy*second.x)/speed**3:null;
    if(c.values.showGuides&&kappa!==null&&Math.abs(kappa)>1e-3){const r=1/kappa;circle(s,{x:p.point.x-dy/speed*r,y:p.point.y+dx/speed*r},Math.abs(r),'purple',.17);}
    const d=Math.hypot(p.derivative.x,p.derivative.y);
    if(c.values.showGuides&&d>1e-8)vector(s,p.point,{x:p.point.x+p.derivative.x*.65/d,y:p.point.y+p.derivative.y*.65/d},'coral',.65);
    if(c.values.showHistory)path(s,sampleCurve(v=>bezierConstruction(control,v).point,120,Math.max(0,t-.22),t),'amber',3.5,1,true,true);
    const detail=scene('非负权重与凸包','Σ bᵢ(t)=1','环段长度按原始权重，不逐帧另做归一化。',[-2.2,2.2,-1.6,1.6]);
    annularPartition({x:0,y:0},1,.17,p.weights.map((value,i)=>({value,ink:inks[i]})),1).forEach(cell=>{if(cell.points.length)polygon(detail,cell.points,cell.ink,.9);});
    for(let i=0;i<4;i++)label(detail,`P${i} ${fixed(p.weights[i],2)}`,{x:i%2?1.3:-1.3,y:i<2?1.05:-1.05},inks[i],0,0,true);
    detail.caption='四色 Bernstein 权重 · 总量 1，曲线留在控制点凸包';s.detail=detail;
    s.readouts=[{label:'插值比例 t',value:fixed(t,3)},{label:'递归 / 公式误差',value:distance(p.point,p.direct).toExponential(1)},
        {label:'四项权重和',value:fixed(p.weights.reduce((a,b)=>a+b),6)},{label:'切向量长度',value:fixed(d)},
        {label:'模型时间',value:`${fixed(c.time,2)} s`},{label:'有向曲率 κ',value:kappa===null?'零速点未定义':kappa.toFixed(6)}];
    observe(s,{id:'bezier-point',label:'两种构造落到同一个 B(t)',at:p.point,formula:'B=ΣbᵢPᵢ · B′=3(Q₁−Q₀)',description:kappa===null?'这里实际一阶导数为零，没有常规有向曲率，不用小分母制造巨大密切圆。':'递归取点与四个权重向量之和由同一个 t 独立求得；一、二阶导数均为解析值，曲率不依赖帧率或折线差分。',readoutLabels:['递归 / 公式误差','切向量长度','有向曲率 κ']},[]);return s;
}
export function superformulaScene(c:StudioContext):ExperimentScene{
    const style=String(c.values.style),m=Number(c.values.symmetry),n1=Number(c.values.sharpness),curve=superformulaCurve(style,m,n1),phase=curvePhase(c,.75),fraction=curveProgress(c,.75);
    const theta=fraction===1?TAU:curve.table.parameter(fraction),pen=curve.point(theta),[n2,n3]=superformulaExponents(style);
    const s=scene('一条超公式，展开不同的自然轮廓','r(φ) = C(|cos(mφ/4)|ⁿ² + |sin(mφ/4)|ⁿ³)⁻¹ᐟⁿ¹',
        '轮廓来自 Gielis 超公式，不是图片描边。m 取偶数以保持单周闭合；每组参数统一归一化，播放时形状和相机均固定。',[-3.1,3.1,-3.1,3.1]);
    if(c.values.showGuides){circle(s,{x:0,y:0},2.4,'muted',.25);
        for(const factor of [.72,1.4])path(s,superformulaCurve(style,m,Math.max(.25,Math.min(2.5,n1*factor))).outline,'purple',1,.2);
        path(s,[{x:-2.7,y:0},{x:2.7,y:0}],'muted',.8,.22);path(s,[{x:0,y:-2.7},{x:0,y:2.7}],'muted',.8,.22);}
    polygon(s,curve.outline,'cyan',.055);path(s,curve.outline,'cyan',2.7,.9,false,true);
    if(c.values.showHistory)path(s,sampleCurve(q=>curve.point(curve.table.parameter(q/TAU)),150,phase-.7,phase),'amber',3.5,1,true,true);
    vector(s,{x:0,y:0},pen,'purple',.75);body(s,{x:0,y:0},.035,'white');body(s,pen,.1,'coral');
    const angle=(u:number)=>u>=1?TAU:curve.table.parameter(u);
    s.detail=analyticSignals(`superformula:${style}:${m}:${n1}`,[0,1],fraction,[
        {label:'实际半径',ink:'cyan',minimum:0,maximum:2.5,sample:u=>Math.hypot(curve.point(angle(u)).x,curve.point(angle(u)).y)},
        {label:'极角 φ',ink:'purple',minimum:0,maximum:TAU,sample:angle}],
        '同一弧长分数 s/L · 等速描线不等于等角速度');
    s.readouts=[{label:'对称参数 m',value:String(m)},{label:'形状指数 n₁',value:fixed(n1,2)},
        {label:'n₂ / n₃',value:`${fixed(n2,1)} / ${fixed(n3,1)}`},{label:'当前归一化半径',value:fixed(Math.hypot(pen.x,pen.y))},
        {label:'模型时间',value:`${fixed(c.time,2)} s`},{label:'弧长分数 s/L',value:fraction.toFixed(5)},{label:'极角分数 φ/2π',value:(theta/TAU).toFixed(5)}];
    s.handles=[{id:'CurveProbe',at:pen,ink:'coral'}];
    observe(s,{id:'superformula-probe',label:'真实公式参数与等弧长反查',at:pen,formula:'r=C(|cos(mφ/4)|ⁿ²+|sin(mφ/4)|ⁿ³)⁻¹ᐟⁿ¹',description:`全构型统一缩放 C=${curve.scale.toFixed(6)}；当前 s/L=${fraction.toFixed(5)} 对应 φ/2π=${(theta/TAU).toFixed(5)}。拖动按该弧长表正向查询进度，再由原公式计算点，不沿截图插值。`,readoutLabels:['弧长分数 s/L','极角分数 φ/2π','当前归一化半径']},[]);return s;
}
