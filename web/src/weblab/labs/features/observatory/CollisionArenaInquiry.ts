import {BoundaryWeaveModel,type BoundaryWeaveState} from '../../animation/BoundaryWeaveModel';
import {diskEnergy,type Impact} from '../../animation/BilliardsWorld';
import {FixedStepClock} from '../../animation/FixedStepClock';
import {SimulationRecorder} from '../../animation/SimulationRecorder';
import {contactAudit} from '../../animation/ContactKinematics';
import {clonePlainData} from '../../parameters/PlainData';
import {scene,circle,type ExperimentScene,type Point} from '../../animation/ExperimentScene';
import {appendContactSnapshot} from '../../ui/experiment/ContactSnapshot';
import {exhibitPalette} from '../../ui/experiment/ExhibitLightField';
import type {TimelineState} from '../../ui/experiment/EventTimeline';
import type {ExperimentTask} from '../../animation/ExperimentTask';

export const arenaReferenceOptions=[{value:'free',label:'原场景自由碰撞'},{value:'exchange',label:'等质量正碰换速'},{value:'oblique',label:'等质量斜碰分流'},{value:'heavy',label:'轻球撞三倍重球'}] as const;
type Reference=typeof arenaReferenceOptions[number]['value'];
const colorNames=['橙色','青色','金色','紫色','绿色'];
export function arenaBallName(m:BoundaryWeaveModel,index:number):string{const b=m.world.disks[index];return b?colorNames[b.ink]+(m.world.disks.filter(p=>p.ink===b.ink).length>1?` · 同色第${m.world.disks.slice(0,index+1).filter(p=>p.ink===b.ink).length}颗`:''):'缺失球';}
export function arenaReference(id:Exclude<Reference,'free'>):BoundaryWeaveModel{
    if(!['exchange','oblique','heavy'].includes(id))throw new Error('Unknown collision reference');
    const m=new BoundaryWeaveModel(false,0,128,3),disks=m.world.disks.map(b=>({...b,vx:0,vy:0}));
    Object.assign(disks[0],{x:-1.2,y:id==='oblique'?.3:0,vx:2});Object.assign(disks[1],{x:id==='oblique'?0:1.2,y:0,vx:id==='exchange'?-1:0,mass:id==='heavy'?3:1});Object.assign(disks[2],{x:0,y:2.4});
    if(!m.restoreCondition({version:1,weaving:false,preset:0,disks,owners:m.threads.map(t=>t.owner)}))throw new Error('Invalid authored collision reference');return m;
}
interface ArenaCheckpoint {version:1;model:BoundaryWeaveState;initial:unknown;clock:ReturnType<FixedStepClock['capture']>;paused:boolean;speed:number;trails:boolean;selectedBall:number;contact:number|null;showContact:boolean;reference:Reference}
/** The old arena's real fixed-step state. Display choices never alter collision trajectories. */
export class CollisionArenaSession {
    readonly clock=new FixedStepClock(1/120,120);
    readonly recorder:SimulationRecorder;
    paused=false;speed=1.5;trails=true;selectedBall=0;contact:number|null=null;showContact=false;reference:Reference='free';
    private initial:unknown;private disposed=false;private eventSource:BoundaryWeaveModel|null=null;private eventImpact:Impact|null=null;private eventCount=-1;private eventCache:{time:number;label:string}[]=[];
    constructor(public model:BoundaryWeaveModel){if(model.weaving||model.world.disks.length<3||model.world.disks.length>18)throw new Error('Collision arena requires 3–18 real disks');this.initial=model.saveCondition();this.recorder=this.makeRecorder();}
    private recordedEvents():readonly{time:number;label:string}[]{const w=this.model.world;if(this.eventSource!==this.model||this.eventImpact!==w.lastImpact||this.eventCount!==w.collisions){this.eventSource=this.model;this.eventImpact=w.lastImpact;this.eventCount=w.collisions;const first=w.collisions-w.contactHistory.length+1;this.eventCache=w.contactHistory.map((p,i)=>({time:p.time,label:`第${first+i}次 · ${p.pair?'球间接触':'固定边界'}`}));}return this.eventCache;}
    private makeRecorder():SimulationRecorder{const owner=this;return new SimulationRecorder({get time(){return owner.model.world.time;},step:dt=>owner.model.advance(dt),capture:()=>owner.model.captureState(),restore:raw=>owner.model.restoreState(raw),get events(){return owner.recordedEvents();},get eventsRevision(){return owner.model.world.collisions;}},1/120,120,8*1024*1024);}
    update(dt:number):number{return this.disposed||this.paused?0:this.clock.advance(dt,this.speed,h=>this.recorder.advance(h));}
    replace(model:BoundaryWeaveModel):void{if(model.weaving||model.world.disks.length<3||model.world.disks.length>18)throw new Error('Invalid collision arena model');this.model=model;this.initial=model.saveCondition();this.reference='free';this.selectedBall=0;this.contact=null;this.clock.reset();this.recorder.reset();}
    reset():void{const m=new BoundaryWeaveModel(false,this.model.preset,this.model.threads.length,this.model.world.disks.length);if(!m.restoreCondition(this.initial))throw new Error('Stored collision initial state is invalid');const reference=this.reference;this.replace(m);this.reference=reference;}
    selectReference(id:string):void{if(!arenaReferenceOptions.some(o=>o.value===id))throw new Error('Unknown collision reference');this.replace(id==='free'?new BoundaryWeaveModel(false,this.model.preset,128,this.model.world.disks.length):arenaReference(id as Exclude<Reference,'free'>));this.reference=id as Reference;this.paused=true;}
    selectBall(index:number):void{if(!Number.isInteger(index)||index<0||index>=this.model.world.disks.length)throw new Error('Unknown collision disk');this.selectedBall=index;}
    pick(p:Point,tolerance:number):boolean{if(![p.x,p.y,tolerance].every(Number.isFinite)||tolerance<0)return false;let best=-1,distance=Infinity;this.model.world.disks.forEach((b,i)=>{const d=Math.hypot(p.x-b.x,p.y-b.y);if(d<=Math.max(b.radius,tolerance)&&d<distance){best=i;distance=d;}});if(best<0)return false;this.selectBall(best);return true;}
    selectContact(value:string):void{if(value==='latest'){this.contact=null;return;}const ordinal=Number(value);if(!Number.isInteger(ordinal)||!this.contacts.some(p=>p.ordinal===ordinal))throw new Error('Contact is outside retained history');this.contact=ordinal;}
    get contacts():{ordinal:number;impact:Impact}[]{const w=this.model.world;return w.contactHistory.map((impact,i)=>({ordinal:w.collisions-w.contactHistory.length+i+1,impact}));}
    get selectedContact():{ordinal:number;impact:Impact}|undefined{const w=this.model.world,ordinal=this.contact??w.collisions,index=ordinal-(w.collisions-w.contactHistory.length+1),impact=w.contactHistory[index];return impact?{ordinal,impact}:undefined;}
    get contactOptions():{value:string;label:string}[]{const all=this.contacts,recent=all.slice(-16),selected=all.find(p=>p.ordinal===this.contact);if(selected&&!recent.includes(selected))recent.unshift(selected);return[{value:'latest',label:'跟随最近接触'},...(this.contact!==null&&!selected?[{value:String(this.contact),label:`第${this.contact}次 · 当前无记录`}]:[]),...recent.map(({ordinal,impact:p})=>({value:String(ordinal),label:`第${ordinal}次 · ${p.time.toFixed(3)} s · ${p.pair?'球—球':'固定壁'}`}))];}
    seek(t:number):void{if(this.disposed)return;if(!Number.isFinite(t))throw new Error('Invalid collision seek time');const event=this.recorder.events.some(e=>Math.abs(e.time-t)<1e-9),target=event?Math.ceil(t/this.recorder.step-1e-7)*this.recorder.step:t;this.paused=true;this.clock.reset();this.recorder.seek(target);}
    get timeline():TimelineState{return{start:this.recorder.start,end:this.recorder.end,time:this.model.world.time,paused:this.paused,events:this.recorder.events,comparison:this.showContact,context:'真实硬球原格 1/120 s；完整状态含球、接触与尾迹；8 MiB 有限记录'};}
    capture():ArenaCheckpoint{return clonePlainData({version:1,model:this.model.captureState(),initial:this.initial,clock:this.clock.capture(),paused:this.paused,speed:this.speed,trails:this.trails,selectedBall:this.selectedBall,contact:this.contact,showContact:this.showContact,reference:this.reference},{characters:3145728,nodes:180000,depth:14});}
    restore(raw:unknown):void{
        const q=clonePlainData(raw,{characters:3145728,nodes:180000,depth:14}) as ArenaCheckpoint,bad=():never=>{throw new Error('Invalid complete collision arena checkpoint');};
        if(!q||q.version!==1||typeof q.paused!=='boolean'||typeof q.trails!=='boolean'||typeof q.showContact!=='boolean'||!Number.isFinite(q.speed)||q.speed<.25||q.speed>4||Math.abs(q.speed*4-Math.round(q.speed*4))>1e-8||!arenaReferenceOptions.some(o=>o.value===q.reference)||!q.model||q.model.weaving!==false||!Array.isArray(q.model.world?.disks)||q.model.world.disks.length<3||q.model.world.disks.length>18||!Number.isInteger(q.selectedBall)||q.selectedBall<0||q.selectedBall>=q.model.world.disks.length||q.contact!==null&&(!Number.isInteger(q.contact)||q.contact<1||q.contact>1e9))bad();
        const m=new BoundaryWeaveModel(false,q.model.preset,q.model.threads.length,q.model.world.disks.length);m.restoreState(q.model);const initial=new BoundaryWeaveModel(false,m.preset,m.threads.length,m.world.disks.length);if(!initial.restoreCondition(q.initial)||Math.abs(initial.world.initialEnergy-m.world.initialEnergy)>1e-9*Math.max(1,m.world.initialEnergy))bad();
        if(initial.world.disks.some((b,i)=>b.mass!==m.world.disks[i].mass||b.radius!==m.world.disks[i].radius||b.ink!==m.world.disks[i].ink))bad();
        if(q.reference!=='free'&&JSON.stringify(initial.world.disks)!==JSON.stringify(arenaReference(q.reference).world.disks))bad();const clock=new FixedStepClock(1/120,120);clock.restore(q.clock);
        this.model=m;this.initial=q.initial;this.paused=q.paused;this.speed=q.speed;this.trails=q.trails;this.selectedBall=q.selectedBall;this.contact=q.contact;this.showContact=q.showContact;this.reference=q.reference;this.clock.restore(q.clock);this.recorder.reset();
    }
    dispose():void{this.disposed=true;}
    activate():void{this.disposed=false;}
}
export function arenaBodyDescription(s:CollisionArenaSession):string{const w=s.model.world,b=w.disks[s.selectedBall],energy=diskEnergy([b]);return`${arenaBallName(s.model,s.selectedBall)} · t=${w.time.toFixed(4)} s；m=${b.mass.toFixed(3)} m₀，实际半径 ${b.radius.toFixed(3)} u。速度 (${b.vx.toFixed(5)}, ${b.vy.toFixed(5)}) u/s，速率 ${Math.hypot(b.vx,b.vy).toFixed(5)} u/s；K=${energy.toFixed(6)} m₀u²/s²，占初始总动能 ${(100*energy/w.initialEnergy).toFixed(2)}%。当前动能不反向归一化；固定壁可吸收动量但不做功，小球之间守恒双方总动量与总动能。点选只观察，不接管或重开运动。`;}
export function arenaContactDescription(s:CollisionArenaSession):string{
    const selected=s.selectedContact;if(!selected)return s.contact===null?'尚无真实接触。原生时间轴在运行后保留有限完整状态。':`第${s.contact}次不在当前已发生/保留的 128 条接触中；没有用最新一次冒充。`;
    const {ordinal,impact:p}=selected,q=p.snapshot;if(!q)return`第${ordinal}次 · ${p.time.toFixed(6)} s：旧记录没有双方完整速度，无法补零进行冲量审计。`;
    const a=contactAudit(q),w=s.model.world,both=p.pair&&p.subject!==undefined&&p.counterpart!==undefined,ma=q.mass,mb=both?w.disks[p.counterpart!].mass:0,dp=both?{x:ma*(q.after.x-q.before.x)+mb*(q.counterpartAfter.x-q.counterpartBefore.x),y:ma*(q.after.y-q.before.y)+mb*(q.counterpartAfter.y-q.counterpartBefore.y)}:{x:ma*(q.after.x-q.before.x)-q.impulse*q.normal.x,y:ma*(q.after.y-q.before.y)-q.impulse*q.normal.y};
    const outgoing=Math.hypot(q.after.x,q.after.y)*Math.hypot(q.counterpartAfter.x,q.counterpartAfter.y),angle=both&&ma===mb&&Math.hypot(q.counterpartBefore.x,q.counterpartBefore.y)<1e-9&&outgoing>1e-10?Math.acos(Math.max(-1,Math.min(1,(q.after.x*q.counterpartAfter.x+q.after.y*q.counterpartAfter.y)/outgoing)))*180/Math.PI:null;
    return`第${ordinal}次 · ${p.time.toFixed(6)} s · ${p.pair?'两球接触':'固定边界'}；当前模型 ${w.time.toFixed(4)} s，紫色空心快照不是当前球。法向相对速度 ${a.beforeNormal.toFixed(6)} → ${a.afterNormal.toFixed(6)} u/s；本球切向变化 ${a.tangentChange.toExponential(3)} u/s。${both?`质量 ${ma} : ${mb}；双方 Δp 残差`:'固定壁外冲量已计入；Δp−J外残差'} (${dp.x.toExponential(3)}, ${dp.y.toExponential(3)}) m₀u/s。ΔK本球=${a.subjectKChange.toFixed(6)}，ΔK对侧=${a.counterpartKChange.toFixed(6)}；完整动能账本残差 ${a.energyResidual.toExponential(3)} m₀u²/s²。${angle===null?'当前接触不满足“等质量、目标初静止且双方出射非零”的正交角判据。':`等质量静靶出射夹角 ${angle.toFixed(5)}°；两球动能一般不相等。`}历史按实际接触顺序取样，最多 128 条；具名列表显示最近 16 条及仍保留的选择，不冒称无限历史。`;
}
/** Overlay reuses the shared exact contact drawing. The supplied bounds must map to the old arena's camera. */
export function arenaInquiryScene(s:CollisionArenaSession,bounds:ExperimentScene['bounds']):ExperimentScene{
    const out=scene('真实碰撞调查','','',bounds),b=s.model.world.disks[s.selectedBall];circle(out,b,b.radius+.045,'white',.9);out.shapes[out.shapes.length-1].color=[...exhibitPalette[b.ink],220];
    const p=s.selectedContact;if(s.showContact&&p?.impact.snapshot){appendContactSnapshot(out,p.impact.snapshot,'arena-contact',arenaContactDescription(s),{speed:'u/s',energy:'m₀u²/s²'});out.labels=[];}return out;
}
export const collisionArenaTasks:readonly ExperimentTask<BoundaryWeaveModel>[]=[
    {id:'arena-oblique',label:'检验等质量斜碰的直角分流',description:'推荐等质量斜碰参考初态；必须真实碰撞、靶球碰前静止且双方出射非零，再核对两条出射速度的正交性。',sample:m=>{const e=m.world.contactHistory.find(p=>{const q=p.snapshot;return p.pair&&q&&p.subject!==undefined&&p.counterpart!==undefined&&m.world.disks[p.subject].mass===m.world.disks[p.counterpart].mass&&Math.hypot(q.counterpartBefore.x,q.counterpartBefore.y)<1e-9&&Math.hypot(q.after.x,q.after.y)*Math.hypot(q.counterpartAfter.x,q.counterpartAfter.y)>1e-6&&Math.abs(q.after.x*q.counterpartAfter.x+q.after.y*q.counterpartAfter.y)<1e-7;});return{status:e?'passed':'running',progress:e?1:0,summary:e?'真实静靶斜碰，双方非零出射且 v₁·v₂≈0':'等待满足真实质量与入射条件的接触'};}},
    {id:'arena-heavy',label:'验证轻重球不会均分动能',description:'推荐轻球撞三倍重球。真实球间接触中双方动能明显不同，而总动能、总动量账本仍闭合。',sample:m=>{const e=m.world.contactHistory.find(p=>{const q=p.snapshot;if(!p.pair||!q||p.subject===undefined||p.counterpart===undefined)return false;const ma=m.world.disks[p.subject].mass,mb=m.world.disks[p.counterpart].mass,ka=.5*ma*(q.after.x**2+q.after.y**2),kb=.5*mb*(q.counterpartAfter.x**2+q.counterpartAfter.y**2);return ma!==mb&&Math.abs(ka-kb)>.1*(ka+kb)&&Math.abs(contactAudit(q).energyResidual)<1e-8;});return{status:e?'passed':'running',progress:e?1:0,summary:e?'不同质量的真实出射动能不等，总账本闭合':'等待不同质量小球的实际接触'};}},
    {id:'arena-wall',label:'区分撞壁外冲量与零功',description:'实际撞圆壁或固定障碍，方向改变、速率保持；系统动量变化来自外冲量，不宣称闭合系统动量守恒。',sample:m=>{const e=m.world.contactHistory.find(p=>!p.pair&&p.snapshot&&p.snapshot.impulse>1e-6&&Math.abs(contactAudit(p.snapshot).energyResidual)<1e-8);return{status:e?'passed':'running',progress:e?1:0,summary:e?'固定壁真实反射：外冲量非零、动能收支闭合':'等待真实固定边界反射'};}},
];
