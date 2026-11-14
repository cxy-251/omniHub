import {body,path,scene,type Point,type ExperimentScene} from '../../../animation/ExperimentScene';
import type {StudioContext} from '../../../templates/ParametricStudioSpec';
import {confocalOrbit,ensemblePoint} from './BilliardEnsemble';
import {segmentedCurve} from '../../../ui/experiment/GeometryLayers';
import {observationCloud} from '../../../ui/experiment/ObservationPlots';

type Bundle=ReturnType<typeof build>;
let cached:{key:string;value:Bundle}|undefined;
function build(a:number,b:number,lambda:number,count:number){
    const gap=lambda>b*b?Math.acos(Math.sqrt(Math.min(1,(lambda-b*b)/(a*a-b*b))))*.8:Math.PI;
    return Array.from({length:count},(_,i)=>confocalOrbit(a,b,lambda,Math.PI/2+(i/(count-1)-.5)*gap*1.8,128));
}
export function billiardEnsembleScene(c:StudioContext):ExperimentScene{
    const a=2.6,b=a*Math.sqrt(1-Number(c.values.eccentricity)**2),branch=String(c.values.causticBranch??'ellipse'),fraction=Number(c.values.caustic),
        lambda=branch==='critical'?b*b:branch==='hyperbola'?b*b+(a*a-b*b)*fraction:b*b*fraction,count=Number(c.values.orbits??6),key=`${a}/${b}/${lambda}/${count}`;
    let bundle:Bundle;if(c.session)bundle=c.session.memo('confocal-bundle',key,()=>build(a,b,lambda,count));
    else {if(cached?.key!==key)cached={key,value:build(a,b,lambda,count)};bundle=cached.value;}
    const selected=Math.min(count-1,Number(c.values.selectedOrbit??0)),s=scene('椭圆里的反射织网','每段求交、法线反射 · λ=a²vᵧ²+b²vₓ²−(xvᵧ−yvₓ)²',
        '各色探针代表独立初值，不相互碰撞；按弧长持续推进，逐段求解新碰撞；淡线含轨道预演，历史有界保存。',[-3.4,3.4,-3.4,3.4]);
    path(s,Array.from({length:361},(_,i)=>({x:a*Math.cos(i*Math.PI/180),y:b*Math.sin(i*Math.PI/180)})),'white',2,.75);
    bundle.forEach((orbit,i)=>{
        path(s,orbit.points,i===selected?'cyan':'purple',i===selected?1.2:.7,i===selected?.35:.09);
        const distance=c.time*1.8+i*.7,p=ensemblePoint(orbit,distance),d=distance;
        let k=1;while(k<orbit.lengths.length-1&&orbit.lengths[k]<d)k++;
        path(s,[orbit.points[k-1],p],i===selected?'amber':'cyan',i===selected?3:1.7,i===selected?1:.55,false,i===selected);
        body(s,p,i===selected?.075:.035,i===selected?'amber':'cyan');
    });
    if(branch==='ellipse')path(s,Array.from({length:361},(_,i)=>({x:Math.sqrt(a*a-lambda)*Math.cos(i*Math.PI/180),y:Math.sqrt(b*b-lambda)*Math.sin(i*Math.PI/180)})),'coral',2.3,.85);
    else if(branch==='hyperbola')for(const sign of [-1,1])for(const curve of segmentedCurve(t=>({x:sign*Math.sqrt(a*a-lambda)*Math.cosh(t),y:Math.sqrt(lambda-b*b)*Math.sinh(t)}),-3,3,400,6,.5))path(s,curve,'coral',2.3,.85);
    else path(s,[{x:-Math.sqrt(a*a-b*b),y:0},{x:Math.sqrt(a*a-b*b),y:0}],'coral',2.5,.9);
    const focus=Math.sqrt(a*a-b*b);if(c.values.showGuides)for(const x of [-focus,focus])body(s,{x,y:0},.04,'coral');
    const section=(orbit:Bundle[number]):Point[]=>orbit.points.slice(0,-1).map((p,i)=>{const q=orbit.points[i+1],dx=q.x-p.x,dy=q.y-p.y,nx=p.x/(a*a),ny=p.y/(b*b);return{x:Math.atan2(p.y/b,p.x/a)/Math.PI,y:(-ny*dx+nx*dy)/(Math.hypot(nx,ny)*Math.hypot(dx,dy))};});
    s.detail=observationCloud('同一批轨道的碰撞截面',[-1.05,1.05,-1.05,1.05],'边界参数 / π','单位速度切向分量',bundle.map((q,i)=>({points:section(q),ink:i===selected?'amber':'purple',opacity:i===selected?1:.3})));
    s.detail.caption='选中轨道为金色；空间交织不代表相互碰撞或混沌';
    const q=bundle[selected];s.readouts=[{label:'轨道 λ 最大误差',value:Math.max(...bundle.flatMap(q=>q.parameters.map(v=>Math.abs(v-lambda)))).toExponential(2)},
        {label:'焦散参数 λ',value:lambda.toFixed(4)},{label:'焦散类型',value:branch==='ellipse'?'椭圆':branch==='hyperbola'?'双曲线':'退化焦点轨道'},
        {label:'独立轨道数',value:String(count)},{label:'四次返回缺口',value:Math.hypot(q.points[4].x-q.points[0].x,q.points[4].y-q.points[0].y).toExponential(2)}];return s;
}
