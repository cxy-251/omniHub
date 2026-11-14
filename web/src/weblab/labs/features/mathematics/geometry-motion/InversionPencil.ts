import {body,circle,path,scene,type Point} from '../../../animation/ExperimentScene';
import {plotLine} from '../../../animation/PlotClipping';
import {segmentedCurve,curveFamily} from '../../../ui/experiment/GeometryLayers';
import {quantityBars} from '../../../ui/experiment/RelationDiagrams';
import {observe} from '../../../ui/experiment/ObservationFocus';

/** Circle/line degeneracy is analytic. Sampling never joins across the inversion pole. */
export function inversionPencil(center:Point,R:number,time:number,guides:boolean){
    const rho=.66*R,D=center.x*center.x+center.y*center.y-rho*rho,s=scene('拖动整圆，观察反演与直线退化','圆经过 O ⇔ 反演像为直线 · OP·OP′=R²','金色控制柄移动源圆；所有淡青线由同一反演计算。极点处没有有限像。',[-2.4,4.6,-2.6,2.6]);
    circle(s,{x:0,y:0},R,'purple',.5);body(s,{x:0,y:0},.035,'white');
    const source=(radius:number)=>Array.from({length:361},(_,i)=>({x:center.x+radius*Math.cos(i*Math.PI/180),y:center.y+radius*Math.sin(i*Math.PI/180)}));
    const inverse=(p:Point):Point|null=>{const d=p.x*p.x+p.y*p.y;return d>1e-12?{x:R*R*p.x/d,y:R*R*p.y/d}:null;};
    if(guides)for(const radius of [.36,.5,.8,.95].map(q=>R*q)){
        path(s,source(radius),'amber',.8,.18);curveFamily(s,segmentedCurve(t=>inverse({x:center.x+radius*Math.cos(t),y:center.y+radius*Math.sin(t)}),0,2*Math.PI,600,16,.5));
    }
    const authoredStart=s.shapes.length;path(s,source(rho),'amber',2.1,.9);
    if(Math.abs(D)<1e-7){const norm=center.x*center.x+center.y*center.y,line=plotLine({x:center.x*R*R/(2*norm),y:center.y*R*R/(2*norm)},{x:-center.y,y:center.x},s.bounds);if(line)path(s,line,'cyan',2.6);}
    else for(const curve of segmentedCurve(t=>inverse({x:center.x+rho*Math.cos(t),y:center.y+rho*Math.sin(t)}),0,2*Math.PI,960,20,.5))path(s,curve,'cyan',2.6,.95);
    const p={x:center.x+rho*Math.cos(time*.6),y:center.y+rho*Math.sin(time*.6)},q=inverse(p),distance=Math.hypot(p.x,p.y);
    body(s,p,.065,'amber');if(q){path(s,[p,q],'purple',1,.45);body(s,q,.055,'cyan');}
    s.handles=[{id:'circle-probe',at:center,ink:'amber'}];
    s.detail=quantityBars([...(q?[{label:'OP·OP′',value:distance*Math.hypot(q.x,q.y),ink:'cyan' as const}]:[]),{label:'R²',value:R*R,ink:'purple'}],[0,R*R*1.1],q?'真实距离乘积 · 同一平方长度刻度':'源点在极点，距离乘积不定义；不画零值条');
    observe(s,{id:'inversion-source-circle',label:'源圆与整族反演',at:center,description:`圆心幂差 D=|C|²−ρ²=${D.toFixed(5)}。D≠0 时像圆心 C′=R²C/D、像半径 ρ′=R²ρ/|D|；D=0 时像为直线，不跨极点连线。`,formula:'D≠0: C′=R²C/D · ρ′=R²ρ/|D|',readoutLabels:['圆心幂差','反演类型']},s.shapes.slice(authoredStart));
    observe(s,{id:'inversion-moving-point',label:'P 与反演像',at:p,description:q?'当前源点与像点在同一射线上；距离乘积等于 R²。':'源点到达 O：反演无定义，不构造零点或连接跨极点的路径。',formula:'P′=R²P/|P|² · P≠O',readoutLabels:['点乘积误差']},s.shapes.slice(authoredStart));
    s.readouts=[{label:'圆心幂差',value:D.toFixed(5)},{label:'反演类型',value:Math.abs(D)<1e-7?'直线':'圆'},{label:'点乘积误差',value:q?Math.abs(distance*Math.hypot(q.x,q.y)-R*R).toExponential(1):'无有限像'}];return s;
}
