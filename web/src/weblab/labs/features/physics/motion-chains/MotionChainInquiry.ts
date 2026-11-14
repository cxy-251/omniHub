import {circle,label,vector,type ExperimentScene,type Point} from '../../../animation/ExperimentScene';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import type {SimulationExhibitSpec} from '../../../templates/SimulationExhibitSpec';
import {observe} from '../../../ui/experiment/ObservationFocus';
import {CHAIN_GRAVITY as g,MotionChainModel,type MotionChainKind} from './MotionChainModel';
const guides:Record<MotionChainKind,{formula:string;description:string;target:string}>={
    'belt-spring':{formula:'K+U+E弹+Q−W电机=E初；运动由带面摩擦和重力真实驱动',description:'带面是外部电机，不是孤立系统。摩擦方向由带面与质点的相对速度决定；同一斜面下行、压簧和反弹分别对应真实阶段。轨迹不按固定短循环重播。',target:'从带面真实进入弹簧区'},
    'sliding-board':{formula:'s共速=u₀²/[2μg(1+1/M)]；Δx相对=已滑路程',description:'同一摩擦冲量作用于滑块和木板。比较共速所需相对行程与初态到板边的真实行程，不能用滑块对地位移代替板上滑程。',target:'在板上共速，核对相对行程'},
    'loop-release':{formula:'v₀²<2gR：返回；2gR<v₀²<5gR：离轨；v₀²≥5gR：整圈',description:'支持力只允许向内。离轨瞬间由固定步内求根定位，速度连续、N=0；低速返回与高速过顶各有真实事件，不靠位置截图猜结局。',target:'找到 N=0 的真实离轨事件'},
    'projectile-catch':{formula:'v⁺=(v⁻·t)t；Q接轨=½(v⁻·n)²；t,n 为实际轨道切法向',description:'抛物线与带实体半径偏置的轨道在固定物理步内求交；在同一接触时刻分解速度，保留切向、消去法向，余下步长沿轨道推进。接轨损失不会补速。',target:'核对接轨前后切向和法向速度'},
};
const number=(label:string,x:number,unit='')=>({label,value:Number.isFinite(x)?x.toFixed(6)+unit:'当前无有限值'});
export function chainEvents(m:MotionChainModel){return m.events.filter(e=>e.trial===m.trial);}
export function chainMeasurements(m:MotionChainModel){switch(m.kind){
    case'belt-spring':return[number('外部电机累计功',m.work,' J'),number('弹簧实际储能',m.springEnergy,' J'),number('完整能量账本残差',m.energy().total+m.heat-m.work-m.initialEnergy,' J')];
    case'sliding-board':return[number('解析共速相对行程',m.n('launch',4.5)**2/(2*m.n('friction',.25)*g*(1+1/m.boardMass)),' m'),number('实际板上相对行程',m.x-m.boardX+m.n('travel',3.1)/2-.35,' m'),number('瞬时相对速度',m.vx-m.boardV,' m/s')];
    case'loop-release':return[number('低速返回界值',Math.sqrt(2*g*1.7),' m/s'),number('整圈底速界值',Math.sqrt(5*g*1.7),' m/s'),number('当前约束支持力每质量',m.phase==='脱离后飞行'||m.detach?0:m.normal,' N/kg')];
    case'projectile-catch':{const a=m.rail.a,b=m.rail.b,l=Math.hypot(b.x-a.x,b.y-a.y),tx=(b.x-a.x)/l,ty=(b.y-a.y)/l,e=chainEvents(m).find(e=>e.label.startsWith('接轨：'));
        return e?[number('接触切向速度变化',(e.after.vx-e.before.vx)*tx+(e.after.vy-e.before.vy)*ty,' m/s'),number('接触后法向速度',-e.after.vx*ty+e.after.vy*tx,' m/s'),number('实际接触热',m.impactLoss,' J')]:[{label:'接轨前后核对',value:'尚无接轨事件，不补零值'}];}
}}
export function appendChainInvestigation(s:ExperimentScene,m:MotionChainModel,v:Readonly<ParameterValues>):void{if(v.showInquiry===false)return;const d=guides[m.kind],rows=chainMeasurements(m),start=s.shapes.length;circle(s,m.position,.21,'white',.55);
    s.readouts.push(...rows);observe(s,{id:`chain-object:${m.kind}`,label:d.target,at:m.position,formula:d.formula,description:d.description,readoutLabels:rows.map(r=>r.label)},s.shapes.slice(start));
    const events=chainEvents(m),i=Number(v.inspectEvent??-1),e=events[i<0?events.length-1:Math.round(i)];
    if(!e){s.readouts.push({label:'检查事件',value:'该序号尚无事件；不补前后态'});return;}
    const print=(state:Record<string,number>)=>['vx','vy','boardV','normal'].filter(k=>Number.isFinite(state[k])).map(k=>`${k}=${state[k].toFixed(5)}`).join(' / ')||'未记录，不代表零';
    s.readouts.push({label:'检查事件',value:`t=${e.time.toFixed(6)}：${e.label}；前 ${print(e.before)}；后 ${print(e.after)}`});
    const at:Point={x:e.after.x,y:e.after.y};if(![at.x,at.y].every(Number.isFinite))return;const begin=s.shapes.length;circle(s,at,.12,'purple',.8);label(s,'事件快照',at,'purple',12,18);
    if(m.kind==='projectile-catch'&&e.label.startsWith('接轨：')){vector(s,at,{x:at.x+e.before.vx*.16,y:at.y+e.before.vy*.16},'muted');vector(s,at,{x:at.x+e.after.vx*.16,y:at.y+e.after.vy*.16},'purple');}
    observe(s,{id:'chain-event',label:'真实事件时刻的记录快照',at,formula:d.formula,description:`${e.label}，t=${e.time.toFixed(6)} s。紫色空心点/箭头是同一记录，不是当前球；检查序号不推进物理状态，时间回看使用已记录的时间轴。前态缺失不代表静止。`,readoutLabels:['检查事件']},s.shapes.slice(begin));
}
export function chainInquiryTask(kind:MotionChainKind):NonNullable<SimulationExhibitSpec['tasks']>{const d=guides[kind];return[{id:`chain-inquiry:${kind}`,label:d.target,description:d.description,sample:({model})=>{
    const m=model as MotionChainModel,events=chainEvents(m);let pass=false;
    if(kind==='belt-spring')pass=events.some(e=>e.label.includes('弹簧储能'))&&m.heat>0&&Math.abs(m.balanceError)<.002;
    if(kind==='sliding-board')pass=events.some(e=>e.label==='共同匀速')&&!events.some(e=>e.label.startsWith('失去支撑'))&&Math.abs(m.vx+m.boardMass*m.boardV-m.initialMomentum)<1e-7;
    if(kind==='loop-release')pass=events.some(e=>e.label.startsWith('N = 0')&&e.after.normal===0&&e.before.vx===e.after.vx&&e.before.vy===e.after.vy);
    if(kind==='projectile-catch'){const e=events.find(e=>e.label.startsWith('接轨：'));if(e){const r=chainMeasurements(m);pass=r.length===3&&Math.abs(Number.parseFloat(r[0].value))<1e-7&&Math.abs(Number.parseFloat(r[1].value))<1e-7&&m.impactLoss>0;}}
    return{status:pass?'passed':'running',progress:pass?1:0,summary:pass?'本轮真实事件满足构造与守恒核对':m.phase};}}];}
