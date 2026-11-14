import {circle,vector,type ExperimentScene,type Ink,type Point} from '../../../animation/ExperimentScene';
import {observe} from '../../../ui/experiment/ObservationFocus';
import {signalLanes} from '../../../ui/experiment/SignalLanes';
import type {ExperimentTask} from '../../../animation/ExperimentTask';
import type {PlanarThreeBodyViewState as State} from './RestrictedThreeBodyTypes';
const inks:readonly Ink[]=['cyan','amber','purple'],names=['青色','金色','紫色'];
/** Feature-owned normalized-unit mechanics. The renderer never derives forces from an orbit image. */
export function appendThreeBodyInquiry(out:ExperimentScene,s:State):void{
    const q=s.investigation,p=s.parameters;if(!q||!p)return;const selected=s.selectedBody??0,b=s.snapshot.bodies[selected],a=s.accelerations[selected],
        rows=[{label:'所选质量体的局部能量 / 输入功率',value:`${names[selected]}：${q.localEnergy[selected].toFixed(6)} / ${q.localPower[selected].toFixed(6)}`},
            {label:'所选质量体的合力',value:`(${(b.mass*a.x).toFixed(6)}, ${(b.mass*a.y).toFixed(6)})`},
            {label:'真实维里项 W / 势能 U',value:`${q.virial.toFixed(6)} / ${q.potential.toFixed(6)}`},
            {label:'质心惯量加速 I″ / 2',value:(2*q.kineticCM+q.virial).toFixed(6)}];out.readouts.push(...rows);
    const numerical=s.numerics&&s.numerics.attempts>0?`本步尝试 ${s.numerics.attempts} 次、受纳最小 RK4 步 ${s.numerics.minimumInternalStep.toExponential(4)} s，局部步长对照估计 ${s.numerics.maximumLocalEstimate.toExponential(3)}，不是严格全局误差界。`:'尚未推进，没有本步局部误差估计。';
    for(let i=0;i<3;i++){const at=s.snapshot.bodies[i],begin=out.shapes.length;circle(out,at,.13*Math.cbrt(at.mass),'white',i===selected? .65:.2);
        observe(out,{id:'three-body:'+i,label:names[i]+'质量体的真实引力与能量',at,formula:'Fᵢⱼ=Gmᵢmⱼ(rⱼ−rᵢ)/(r²+ε²)³ᐟ²；Eᵢ=Kᵢ+½ΣUᵢⱼ',
            description:`三个质量都参与运动，不是固定双星加无质量试探粒子。当前 ε=${p.softening.toFixed(3)} u；球外观半径不是碰撞半径。局部能量采用每对势能各分一半的明确约定，并非唯一归属，ΣEᵢ 等于真实总能量；dEᵢ/dt=½ΣFᵢⱼ·(vᵢ+vⱼ)，对侧相反，不是均分动能。质量单位 m₀、长度 u、时间 s，未转换成 SI 的 N/J。箭头本帧共同比例，原镜头内整体限制，不改变状态。外步 1/600 s；${numerical}`,readoutLabels:rows.slice(0,2).map(r=>r.label)},[...out.shapes.slice(begin),...out.shapes.filter(sh=>sh.kind==='body'&&sh.points[0]===at)]);
    }
    for(const pair of q.pairs){const a=s.snapshot.bodies[pair.left],b=s.snapshot.bodies[pair.right],at={x:(a.x+b.x)/2,y:(a.y+b.y)/2},begin=out.shapes.length;circle(out,at,.045,'purple',.65);
        observe(out,{id:`three-pair:${pair.left}-${pair.right}`,label:`${names[pair.left]}与${names[pair.right]}的两两贡献`,at,formula:'Uᵢⱼ=−Gmᵢmⱼ/√(r²+ε²)；Wᵢⱼ=−Gmᵢmⱼr²/(r²+ε²)³ᐟ²',
            description:`实际距离 ${pair.distance.toFixed(7)} u；左侧受力 (${pair.forceOnLeft.x.toFixed(7)},${pair.forceOnLeft.y.toFixed(7)})，右侧相反。按上述半势能约定流入${names[pair.left]}的功率 ${pair.localEnergyPower.toFixed(7)}，流入${names[pair.right]}相反。势能 ${pair.potential.toFixed(7)}，维里项 ${pair.virial.toFixed(7)}；ε>0 时两者不同，不把牛顿 1/r 的 W=U 直接套到软化模型。质心惯量满足 I″=4K质心+2W，瞬时量不要求为零，也不冒称已经达到时间平均的维里平衡。`,readoutLabels:rows.slice(2).map(r=>r.label)},out.shapes.slice(begin));
    }
    if(s.showForces){const forces:{force:Point;ink:Ink}[]=q.pairs.filter(pair=>pair.left===selected||pair.right===selected).map(pair=>{const sign=pair.left===selected?1:-1,other=pair.left===selected?pair.right:pair.left;return{force:{x:sign*pair.forceOnLeft.x,y:sign*pair.forceOnLeft.y},ink:inks[other]};});forces.push({force:{x:b.mass*a.x,y:b.mass*a.y},ink:'white'});
        const max=Math.max(1e-12,...forces.map(f=>Math.hypot(f.force.x,f.force.y)));let scale=Math.min(.2,.35*(out.bounds[1]-out.bounds[0])/2/max);
        const inside=b.x>out.bounds[0]+.1&&b.x<out.bounds[1]-.1&&b.y>out.bounds[2]+.1&&b.y<out.bounds[3]-.1;
        if(inside){for(const f of forces)for(const k of ['x','y'] as const){const value=f.force[k],lo=k==='x'?out.bounds[0]:out.bounds[2],hi=k==='x'?out.bounds[1]:out.bounds[3];if(Math.abs(value)>1e-12)scale=Math.max(0,Math.min(scale,((value>0?hi-.1:lo+.1)-b[k])/value));}
            for(const f of forces)if(Math.hypot(f.force.x,f.force.y)>1e-10)vector(out,b,{x:b.x+scale*f.force.x,y:b.y+scale*f.force.y},f.ink);}
    }
    const history=s.history??[],left=Math.max(0,s.snapshot.elapsedTime-48);
    if(s.observation==='energy'){const scale=s.energyScale??NaN,range=s.energyRange??.2,initial=s.initialLocalEnergy;if(!(scale>0)||initial?.length!==3)return;out.detail=signalLanes(inks.map((ink,i)=>({label:names[i]+' ΔE',ink,points:history.map(h=>({x:h.time,y:h.energy[i]-initial[i]})),current:q.localEnergy[i]-initial[i],minimum:-range*scale,maximum:range*scale,overflow:'mark' as const})),[left,left+48],s.snapshot.elapsedTime,`自初态变化 / 同一固定 ±${range.toFixed(1)}E*；越界断段`);}
    if(s.observation==='distance'){const scale=s.distanceScale??NaN,range=s.distanceRange??2;if(!(scale>0))return;out.detail=signalLanes(q.pairs.map((pair,i)=>({label:names[pair.left]+'·'+names[pair.right]+' r',ink:inks[i],points:history.map(h=>({x:h.time,y:h.distance[i]})),current:pair.distance,minimum:0,maximum:range*scale,overflow:'mark' as const})),[left,left+48],s.snapshot.elapsedTime,`三对真实距离 / 同一固定 0–${range}r*；越界断段`);}
}
export const threeBodyTasks:readonly ExperimentTask<State>[]=[
    {id:'three-local-energy-reversal',label:'看清真实能量交换的反向',description:'同一次真实记录中，选中质量体的局部能量输入功率既超过 +0.02 又低于 −0.02；推荐八字初态，切图本身不算。',sample:s=>{const h=s.history??[],index=s.selectedBody??0,positive=h.some(p=>p.power[index]>.02),negative=h.some(p=>p.power[index]<-.02),pass=positive&&negative;return{status:pass?'passed':'running',progress:pass?1:(positive||negative)? .5:0,summary:`${names[index]}真实功率：正向${positive?'已有':'未到'} / 反向${negative?'已有':'未到'}`};}},
    {id:'three-equilateral-shape',label:'检验旋转三角的形状，而非伪造匀速',description:'选择旋转三角，在超过 2 s 的实际演化后，三边相对差小于 0.001 才通过；软化模型不强称原牛顿初速给出精确恒半径。',sample:s=>{const d=s.investigation?.pairs.map(p=>p.distance)??[],spread=d.length===3&&Math.max(...d)>0?(Math.max(...d)-Math.min(...d))/Math.max(...d):null,pass=s.preset==='rotating-triangle'&&s.snapshot.elapsedTime>2&&spread!==null&&spread<.001;return{status:pass?'passed':spread===null?'unsupported':'running',progress:pass?1:0,summary:spread===null?'缺少有效三角形':'真实三边相对差 '+spread.toExponential(5)};}},
];
