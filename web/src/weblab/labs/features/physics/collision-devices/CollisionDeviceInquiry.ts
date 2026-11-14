import type {ParameterValues} from '../../../parameters/ParameterSchema';
import type {SimulationExhibitSpec} from '../../../templates/SimulationExhibitSpec';
import {contactAudit} from '../../../animation/ContactKinematics';
import {appendContactSnapshot} from '../../../ui/experiment/ContactSnapshot';
import type {ExperimentScene} from '../../../animation/ExperimentScene';
import type {CollisionDeviceModel,CollisionDeviceKind} from './CollisionDeviceModel';
const signature:Record<CollisionDeviceKind,string>={'peg-array':'peg','rotating-paddle':'paddle','impact-pendulum':'pendulum','piston-chamber':'piston'};
export const contactNames:Readonly<Record<string,string>>={wall:'固定平壁',peg:'固定障碍',paddle:'电机拨片',pendulum:'摆锤',piston:'运动活塞',disc:'球—球'};
const explanations:Record<CollisionDeviceKind,{target:string;description:string}>={
    'peg-array':{target:'固定障碍不做功，斜碰撞只改法向速度',description:'观察一次实际固定圆柱接触：比较球的惯性切向速度和相对法向恢复系数，固定障碍速度为零。圆柱法向取真实圆心连线，不从颜色或画面闪光反推。'},
    'rotating-paddle':{target:'从同一接触读出电机做功',description:'拨片各点速度不同，碰撞在接触点相对速度上求解。核对该次 ΔK+Q 与外功；电机不是静止墙，球增速有明确能量来源。实时改电机转速保持当前角相位。'},
    'impact-pendulum':{target:'球的冲量同时改变摆锤角动量',description:'摆锤不是无限重墙。核对同一事件的相对法向恢复系数、球切向速度和 IΔω+J(r×n)=0；固定支点可提供外冲量，所以不声称整个系统线动量守恒。'},
    'piston-chamber':{target:'运动边界上反射，不是对地速度直接取反',description:'核对 v⁺ₓ=w−e(v⁻ₓ−w)，e=1 时即 2w−v⁻ₓ。每次接触的壁速来自真实余弦行程，功与耗散单独记录；冲量散点不冒充热力学压强。'},
};
export function inspectedDeviceContacts(m:CollisionDeviceModel,v:Readonly<ParameterValues>){return v.contactFilter==='all'?m.contacts:m.contacts.filter(c=>c.kind===signature[m.kind]);}
export function appendDeviceInvestigation(s:ExperimentScene,m:CollisionDeviceModel,v:Readonly<ParameterValues>):void{
    const contacts=inspectedDeviceContacts(m,v),index=Number(v.inspectContact??-1),contact=contacts[index<0?contacts.length-1:Math.round(index)];
    if(!contact){s.readouts.push({label:'接触观察',value:'所选接触尚无记录；不补碰前态或零值'});return;}
    const info=explanations[m.kind];appendContactSnapshot(s,contact.snapshot,'apparatus-contact',`${contactNames[contact.kind]}；${info.description}`);
    if(contact.angular){const a=contact.angular;s.readouts.push({label:'角动量冲量残差',value:(a.inertia*(a.after-a.before)+contact.impulse*a.cross).toExponential(3)});}
}
export function deviceInquiryTasks(kind:CollisionDeviceKind):NonNullable<SimulationExhibitSpec['tasks']>{const d=explanations[kind];return[{id:`device:${kind}`,label:d.target,description:d.description,sample:({model})=>{
    const m=model as CollisionDeviceModel,contacts=m.contacts.filter(c=>c.kind===signature[kind]);let pass=false;
    for(const c of contacts){const a=contactAudit(c.snapshot);if(Math.abs(a.restitutionResidual)>1e-8||Math.abs(a.tangentChange)>1e-8||Math.abs(a.energyResidual)>1e-7)continue;
        if(kind==='peg-array')pass=c.snapshot.work===0;
        if(kind==='rotating-paddle')pass=Math.abs(c.snapshot.work)>.001;
        if(kind==='impact-pendulum'&&c.angular){const q=c.angular;pass=Math.abs(q.after-q.before)>1e-6&&Math.abs(q.inertia*(q.after-q.before)+c.impulse*q.cross)<1e-8;}
        if(kind==='piston-chamber')pass=Math.abs(c.snapshot.after.x-(c.snapshot.counterpartBefore.x-c.snapshot.restitution*(c.snapshot.before.x-c.snapshot.counterpartBefore.x)))<1e-8;
        if(pass)break;
    }
    return{status:pass?'passed':'running',progress:pass?1:0,summary:pass?'已用同一真实接触前后态核对判据':`已记录 ${contacts.length} 次定义接触；等待满足的真实事件`};}}];}
