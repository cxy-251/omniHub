import type {ExperimentScene} from '../../../animation/ExperimentScene';
import type {ExperimentTask} from '../../../animation/ExperimentTask';
import type {ContactSnapshotData} from '../../../animation/ContactKinematics';
import {appendContactSnapshot} from '../../../ui/experiment/ContactSnapshot';
import {observe} from '../../../ui/experiment/ObservationFocus';
import type {BilliardInspection,ChaoticBilliardsViewState as State} from './ChaoticBilliardsTypes';

export function billiardInspections(s:State,role:'primary'|'nearby'=s.inspectedParticle??'primary'):BilliardInspection[]{
    const contacts=role==='primary'?s.primaryContacts:s.nearbyContacts,count=role==='primary'?s.snapshot.primaryCollisionCount:s.snapshot.nearbyCollisionCount;
    return contacts.map((contact,i)=>{const ordinal=count-contacts.length+i+1;return{id:role+':'+ordinal,role,ordinal,contact,next:contacts[i+1]??null};});
}
export function selectedBilliardInspection(s:State):BilliardInspection|null{const role=s.inspectedParticle??'primary',h=role==='primary'?s.primaryContacts:s.nearbyContacts,count=role==='primary'?s.snapshot.primaryCollisionCount:s.snapshot.nearbyCollisionCount,first=count-h.length+1;
    const ordinal=s.selectedContactId?.startsWith(role+':')?Number(s.selectedContactId.slice(role.length+1)):s.selectedContactId?NaN:count,index=ordinal-first;if(!Number.isInteger(index)||index<0||index>=h.length)return null;return{id:role+':'+ordinal,role,ordinal,contact:h[index],next:h[index+1]??null};}
export function billiardInspectionOptions(s:State){const entries=billiardInspections(s),last=entries.slice(-16),selected=entries.find(e=>e.id===s.selectedContactId);if(selected&&!last.includes(selected))last.unshift(selected);
    return[{value:'',label:'检查最新一次反射'},...last.reverse().map(e=>({value:e.id,label:`${e.role==='primary'?'青球':'金球'} · 第 ${e.ordinal} 次 · ${e.contact.time.toFixed(4)} s`}))];
}
/** Unit-mass audit; the ideal point billiard has no authored mass and its length remains u. */
export function billiardContactData(e:BilliardInspection):ContactSnapshotData{
    const c=e.contact,n={x:-c.normal.x,y:-c.normal.y};return{point:c.point,normal:n,before:c.incoming,after:c.outgoing,counterpartBefore:{x:0,y:0},counterpartAfter:{x:0,y:0},mass:1,
        impulse:(c.outgoing.x-c.incoming.x)*n.x+(c.outgoing.y-c.incoming.y)*n.y,restitution:1,kineticBefore:.5*(c.incoming.x**2+c.incoming.y**2),kineticAfter:.5*(c.outgoing.x**2+c.outgoing.y**2),heat:0,work:0,time:c.time,exactTime:true};
}
export function appendBilliardInquiry(out:ExperimentScene,s:State):void{
    for(const role of ['primary','nearby'] as const){if(role==='nearby'&&!s.showNearby)continue;const particle=s.snapshot[role],L=particle.x*particle.vy-particle.y*particle.vx,reference=s.referenceAngularMomentum?.[role],radius=Math.hypot(particle.x,particle.y),radial=radius>1e-12?(particle.x*particle.vx+particle.y*particle.vy)/radius:null;
        observe(out,{id:'billiard-current:'+role,label:role==='primary'?'青色主质点':'金色近邻质点',at:particle,formula:'L/m=xvᵧ−yvₓ；η=vₜ/|v|；圆中 ℓ=2R√(1−η²)',description:`当前 L/m=${L.toFixed(9)} u²/s；${reference===undefined?'缺少该初态的角动量参照，不补零。':`初态 L/m=${reference.toFixed(9)}，当前差 ${(L-reference).toExponential(4)}。`}${s.parameters.boundary==='circle'?'圆心径向冲量不改变理想角动量；代码接触内推 1e−9 u 会产生可测微小位置误差，不把残差写成精确零。':'体育场圆弧中心不全是原点，反射可以改变关于原点的角动量；不套用圆的弦长/相位守恒。'}${radial===null?'当前位于原点，径向方向未定义。':`当前径向速度分量 ${radial.toFixed(6)} u/s。`}显示球半径仅是状态标记，不参与点台球接触；当前球与紫色旧接触快照不是同一时刻。`,readoutLabels:['Speed','Time','Collisions']},out.shapes.filter(sh=>sh.kind==='body'&&sh.points[0]===particle));
    }
    const selected=s.inspectedContact;if(!selected||!s.showNormals)return;const c=selected.contact,eta=c.section.y,arc=s.parameters.radius,chord=2*arc*Math.sqrt(Math.max(0,1-eta*eta)),next=selected.next,
        circle=s.parameters.boundary==='circle'?`圆形预测下一弦长 ${chord.toFixed(9)} u / 飞行时间 ${(chord/s.parameters.particleSpeed).toFixed(9)} s；${next?`实际下一弦长 ${Math.hypot(next.point.x-c.point.x,next.point.y-c.point.y).toFixed(9)} u / 时间 ${(next.time-c.time).toFixed(9)} s。`:'后一次真实接触尚不在记录中，不把预测算成已发生。'}`:'体育场只检查当次镜面律；不沿用圆形的恒定弦长预测。';
    appendContactSnapshot(out,billiardContactData(selected),'billiard-reflection:'+selected.id,`${selected.role==='primary'?'青球':'金球'}第 ${selected.ordinal} 次；按单位质量核对，未给点模型编造 kg 质量。截面 (s/L,η)=(${c.section.x.toFixed(6)},${eta.toFixed(6)})。${circle}`,{speed:'u/s',energy:'u²/s²（单位质量）'});
    if(out.detail)out.detail.shapes.push({kind:'particle',points:[c.section],pixelRadius:4,ink:'purple'});
}
export const billiardTasks:readonly ExperimentTask<State>[]=[
    {id:'billiard-circle-chords',label:'用真实圆形碰撞检验固定弦长',description:'切圆形，积累至少 12 次真实反射，逐次比较下一弦长/时间及切向速度占比；不是只显示一条水平参考线。',sample:s=>{const h=s.primaryContacts,r=s.parameters.radius,v=s.parameters.particleSpeed;if(s.parameters.boundary!=='circle'||h.length<12)return{status:'running',progress:Math.min(1,h.length/12),summary:'需要圆形边界的至少 12 次真实反射'};let error=0;for(let i=1;i<h.length;i++){const predicted=2*r*Math.sqrt(Math.max(0,1-h[i-1].section.y**2));error=Math.max(error,Math.abs(predicted-Math.hypot(h[i].point.x-h[i-1].point.x,h[i].point.y-h[i-1].point.y))/r,Math.abs(predicted/v-(h[i].time-h[i-1].time))*v/r,Math.abs(h[i].section.y-h[0].section.y));}const pass=error<2e-6;return{status:pass?'passed':'running',progress:pass?1:0,summary:`逐接触归一化最大残差 ${error.toExponential(5)}`};}},
    {id:'billiard-stadium-angular-impulse',label:'找到圆形守恒在体育场中的失效',description:'在真实体育场反射中找到关于原点的非零单位质量角冲量，绝对值超过 0.05 u²/s；显示性转向不算。',sample:s=>{let change=0;for(const c of s.primaryContacts)change=Math.max(change,Math.abs(c.point.x*(c.outgoing.y-c.incoming.y)-c.point.y*(c.outgoing.x-c.incoming.x)));const pass=s.parameters.boundary==='stadium'&&change>.05;return{status:pass?'passed':'running',progress:pass?1:0,summary:`已记录的最大 |ΔL/m|=${change.toFixed(7)} u²/s`};}},
];
