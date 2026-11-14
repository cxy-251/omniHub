import {circle,label,type ExperimentScene,type Point} from '../../../animation/ExperimentScene';
import {observe} from '../../../ui/experiment/ObservationFocus';
import type {ParameterSchema,ParameterValues,NumberParameter} from '../../../parameters/ParameterSchema';
import type {TrialAtlasSpec,TrialOutcome,TrialAxis} from '../../../animation/TrialAtlas';
import type {SimulationExhibitSpec} from '../../../templates/SimulationExhibitSpec';
import {MOTION_G as g,type MotionScenario,type MotionEvent} from './MotionScenario';
import {brakingCart} from './ReferenceFrame2D';
type Model=MotionScenario&{readonly kind:string};
type Investigation={formula:string;explanation:string;target:string;task:string;axes?:readonly[string,string];fixed?:ParameterValues;duration?:number};
/** Each entry declares its own physical question; no success is inferred from a common elapsed-time counter. */
export const motionInvestigations:Readonly<Record<string,Investigation>>={
    'magnetic-window':{formula:'r=v/|B|；纯磁段 K=K入；场界面不是实体反弹墙',explanation:'矩形或圆形只是磁场支持域，出场后按真实出口速度匀速。参考初速与积分速率独立比较，不把整个空间强制圆运动，也不要求穿出后仍沿原圆。',target:'核验有界磁场的真实出口',task:'采用单粒子模式，真实进入并离开磁区，再核对初速与当前速率和无电功账本。'},
    'cart-toss':{formula:'T=2u sinα/g；Δx=(V₀+u cosα)T−[x车(T)−x车(0)]',explanation:'先用实际制动的分段车位移算接收偏差，再与积分末态核对。球离车后不继续跟着车减速；车体系显示不改变对地能量账本。',target:'制动车仍能接到球',task:'开启制动后改变抛出角，使真实下降穿窗事件落在宽 1 m 的接收窗内。',axes:['angle','brake'],duration:3},
    'river-crossing':{formula:'v岸=(u cosα+v流,u sinα)；Δx=4.4(v流+u cosα)/(u sinα)',explanation:'航向、对水速度和对岸速度分别比较。抵消漂移要求 u≥v流；地图仍以实际到岸/观察边界事件分类，不把解析无限岸线结果当已到达。',target:'抵达正对岸',task:'让真实到岸漂移小于 0.08 m，比较预测航向与实际同刻位置。',axes:['angle','flow'],duration:10.1},
    'moving-wedge':{formula:'pₓ=v滑块+M V斜面=0；a沿坡=g sinα(M+1)/(M+sin²α)',explanation:'滑块与斜面的水平动量分别显示；支持力交换动量但不产生总水平外力，离开端点后按同一末态飞行。',target:'离开斜面后仍核对水平动量',task:'等到真实端点解除接触，核对包含斜面反冲的总水平动量。'},
    'peg-pendulum':{formula:'r新=2−d钉；v切向连续，ω新=v切向/r新；T=v²/r+g cosθ',explanation:'固定钉不动。缩短的是剩余运动半径；碰钉不是增速冲量。张力到零之后停止使用圆周约束，改用真实松绳段。',target:'核对一次真实碰钉换支点',task:'发生绳碰钉事件，并比较所记录的前后切向速度；不是只开启固定钉显示。',axes:['peg','angle'],duration:8.1},
    'string-rod':{formula:'刚杆过顶底速²>4gL；柔绳整圈底速²≥5gL；L=2',explanation:'相同初速并不代表同一约束。杆允许推力，绳要求非负张力；绳冲量后的过程未纳入模型，边界处明确结束。',target:'杆具过顶能量，绳先松弛',task:'把底速调到两临界值之间，实际出现 T=0；判据分开核验能量条件和真实松绳事件。'},
    'spring-carts':{formula:'pₓ=v红+M v金+v青；车间冲量与弹簧内力分开',explanation:'一次撞击后的弹簧压缩/伸长可以引起追碰；当前速度不是把入射能量平均分给三车。固定观察边界不是反弹墙。',target:'触发真实追碰',task:'发生至少两次车间接触，并核对无固定挡板时总水平动量。',axes:['launch','mass'],duration:9.1},
    'embedded-pendulum':{formula:'v合=0.25u/(M+0.25)；Q=0.125u²−(M+0.25)v合²/2',explanation:'嵌入只近似守恒水平动量，机械能损失明确记热；碰后摆动才用机械能守恒。预测角由碰后能量求得，不从绘制轨迹抄答案。',target:'分清碰撞损失与上摆储能',task:'实际完成嵌入，比较事件中的碰后速度、预测热量与随后的摆动能量。',axes:['launch','mass'],duration:5.1},
    'spring-recoil':{formula:'v红=−M v金；K红/K金=M；无挡板时质心静止',explanation:'弹簧到自然长后分离。质量越小速率越大，动能不是等分；只有实际开启固定挡板后，系统才受到水平外冲量。',target:'不等质量反冲仍保持质心',task:'关闭挡板、采用不等质量，实际分离后同时核对速度差和总动量。',axes:['mass','compression'],fixed:{wall:true},duration:9.1},
    'table-pulley':{formula:'启动：Mg>μ静g；运动：a=g(M−μ动)/(1+M)，μ静=1.15μ动',explanation:'启动门槛用静摩擦，启动后用动摩擦；不能把同一个 μ 从静止套到全程。静止时张力等于悬挂物重力，而不是零。',target:'用静摩擦真正保持静止',task:'调整悬挂质量和摩擦，等真实模型判定无法启动；不将暂停按钮当物理静止。',axes:['mass','friction'],duration:10.1},
    'moving-pulley':{formula:'Δq自由端=2Δy负载；给定力时 a端=4F/M−2g',explanation:'位移倍速来自同一绳长约束。给定端速和给定端力是两种不同驱动；地图明确固定为给定力，点击格时也恢复这个驱动条件。',target:'用真实位移核对二倍关系',task:'自由端至少移动 0.3 m，比较负载实际位移，不把初始偏移量算成运动。',axes:['force','mass'],fixed:{drive:'force'},duration:5.1},
    'rope-release':{formula:'落地前两端等速；落地后 T=0，v滑块并非立刻为零',explanation:'落地瞬间悬挂物的动能耗散，台面物块仍按原速度继续，再受动摩擦制动；张力不能跨松绳阶段继续画出。',target:'观察落地后仍有速度的松绳段',task:'真实落地事件中台面速度为正，随后张力为零；即使后来滑块停下，事件证据仍保留。',axes:['mass','friction'],duration:10.1},
    'electric-magnetic-chain':{formula:'ΔK=W电；F磁·v=0；每段入态来自上一段实际末态',explanation:'进入、离开、撞板、探测分别是实际事件。磁段只改变方向，不能把电场造成的能量增加归到磁场；采用归一化非相对论模型。',target:'穿过多场并到目标探测窗',task:'改变场强与场宽，使真实探测事件进入金色目标窗，而不是仅让预览线经过目标。',axes:['electric','width'],duration:8.1},
    'switched-field':{formula:'换向瞬间位置/速度连续；电场方向及加速度改变',explanation:'时间轴增加真实电源换向事件，前后速度取同一瞬间；场切换不是速度翻转。注入相位改变接下来各段运动。',target:'在场内经历真实电源换向',task:'让粒子在电场内遇到电源换向，比较事件前后速度相同、场方向相反。',axes:['phase','period'],duration:8.1},
    'induction-rod':{formula:'c=B²l²/R；τ=m/c；v终=F/c；v(t)=v终+(v₀−v终)e^(−t/τ)',explanation:'恒力装置的解析衰减与实际速度独立比较；给定匀速时外部功转为热，斜轨模式重力势能单独入账，不混用恒力公式。',target:'恒力下接近真正的终端速度',task:'采用恒力驱动，经过至少三个时间常数，核对速度达到终速的 95% 以上且能量账本闭合。',axes:['force','resistance'],fixed:{drive:'force'},duration:15.1},
    'induction-loop':{formula:'穿出阈值 v₀>2B²l² min(w,D)/(mR)；I=−Blv·d重叠/dx /R',explanation:'阈值来自两次边界阻尼段的真实路程；窄磁区也用 min(w,D)，而非误用整框宽。阈值以下是渐慢/观察阈值，不是有限时间精确停止。',target:'线框实际完全穿出有限磁区',task:'让初速超过当前几何与电路共同决定的阈值，实际通过两次磁通变化段并完整出场。',axes:['launch','magnetic'],duration:15.1},
    'two-conducting-rods':{formula:'p=mv₁+Mv₂；u=u₀e^[−c(1/m+1/M)t]；c=B²l²/R',explanation:'电流取决于相对速度而非某杆的绝对速度；两杆反向磁力交换动量，损失动能进入同一个焦耳热账本。',target:'相对速度衰减，动量仍不变',task:'初态两杆不同速，实际相对速度衰减到初值的 1/e 以下，同时核对总动量。'},
    'impact-oscillator':{formula:'m ẍ=−kx−c ẋ+F cosωt；碰撞 v⁺=−e v⁻',explanation:'驱动功、阻尼热、碰撞热分别由真实演化积累。每个驱动周期可对照同相位状态；出现复杂节律并不自动证明混沌。',target:'一个驱动周期后仍出现真实碰撞',task:'经过至少一个完整驱动周期并实际发生两次限位接触，检查碰撞前后恢复系数。',axes:['frequency','stop'],duration:12},
    'variable-length-swing':{formula:'l²θ̈+2l l̇θ̇+gl sinθ=0；P驱=−T l̇',explanation:'收放绳的相位改变外功符号；径向速度也计入动能。只在正摆长、非负张力的支持域运行，松绳就结束该模型。',target:'通过收放时机输入净能量',task:'经过两个驱动周期后累计外功为正，且张力条件仍成立；不把装饰性摆幅变化计为能量输入。',axes:['phase','amplitude'],duration:12},
};
const number=(label:string,value:number,unit='')=>({label,value:Number.isFinite(value)?`${value.toFixed(6)}${unit}`:'当前条件无有限值'});
export function motionMeasurements(m:Model){const q=m.state,n=(k:string,d:number)=>m.n(k,d),kind=m.kind,M=n('mass',1),u=n('launch',4),t=m.elapsed,a=n('angle',90)*Math.PI/180,c=n('magnetic',1)**2*n('length',.5)**2/n('resistance',.5);
    switch(kind){
        case'magnetic-window':return[number('初始条件圆半径',u/Math.abs(n('magnetic',2.2))),number('实际速率与入速差',Math.hypot(q.vx,q.vy)-u),number('纯磁段能量残差',m.energy()-m.energy0)];
        case'cart-toss':{const T=2*u*Math.sin(a)/g,cart=brakingCart(T,n('cart',2),n('brake',0)),drift=(n('cart',2)+u*Math.cos(a))*T-(cart.x+3.8);return[number('解析回窗时刻',T,' s'),number('解析接收偏差',drift,' m'),number('当前同刻偏差',q.x-q.cartX,' m')];}
        case'river-crossing':return[number('无限岸线预测用时',4.4/(u*Math.sin(a)),' s'),number('无限岸线预测漂移',4.4*(n('flow',.8)+u*Math.cos(a))/(u*Math.sin(a)),' m'),number('真实对岸横速度',q.vx,' m/s')];
        case'moving-wedge':return[number('滑块水平动量',q.vx),number('斜面水平动量',M*q.cartV),number('总水平动量',q.vx+M*q.cartV)];
        case'peg-pendulum':return[number('当前约束半径',q.peg?2-n('peg',1):2,' m'),number('当前张力每单位质量',q.tension,' N/kg'),number('绕钉整圈释放能量余量',2*g*(1-Math.cos(a))-5*g*(2-n('peg',1)),' m²/s²')];
        case'string-rod':return[number('杆过顶底速下界',Math.sqrt(8*g),' m/s'),number('绳整圈临界底速',Math.sqrt(10*g),' m/s'),number('当前柔绳张力每质量',q.tension,' N/kg')];
        case'spring-carts':return[number('实际接触次数',q.hits),number('总水平动量',q.v1+M*q.v2+q.v3),number('相对初始动量差',q.v1+M*q.v2+q.v3-u)];
        case'embedded-pendulum':{const v=.25*u/(M+.25),heat=.125*u*u-.5*(M+.25)*v*v;return[number('预测嵌入后速度',v,' m/s'),number('预测碰撞热',heat,' J'),number('预测最高摆角',Math.acos(1-v*v/(4*g))*180/Math.PI,'°')];}
        case'spring-recoil':return[number('两车总水平动量',q.v1+M*q.v2),number('两车质心位置',(q.x1+M*q.x2)/(1+M),' m'),number('反冲质量比 M',M)];
        case'table-pulley':case'rope-release':return[number('启动净力余量',g*(M-1.15*n('friction',.2)),' N'),number('绷紧滑动段解析加速度',g*(M-n('friction',.2))/(1+M),' m/s²'),number('当前绳张力',q.tension,' N')];
        case'moving-pulley':return[number('自由端实际位移',q.q-n('offset',0),' m'),number('负载实际位移',(q.q-n('offset',0))/2,' m'),number('二倍位移残差',(q.q-n('offset',0))-2*(m.position.y-(.3+n('offset',0)/2)),' m')];
        case'electric-magnetic-chain':case'switched-field':return[number('实际电场累计功',m.work,' e*'),number('实际动能变化',m.energy()-m.energy0,' e*'),number('做功动能残差',m.energy()-m.energy0-m.work,' e*')];
        case'induction-rod':{const F=m.values.drive==='incline'?M*g*Math.sin(Math.PI/12):n('force',.3),v0=m.values.drive==='uniform'?u:0;return m.values.drive==='uniform'?[number('瞬时外部维持功率',c*q.v*q.v,' W'),number('实际焦耳热',m.heat,' J'),number('驱动时刻',t,' s')]:[number('当前驱动终端速度',F/c,' m/s'),number('解析速度残差',q.v-(F/c+(v0-F/c)*Math.exp(-c*t/M)),' m/s'),number('实际经过时间常数',t*c/M)];}
        case'induction-loop':return[number('完全穿出初速下界',2*c*Math.min(n('width',1.2),n('fieldWidth',2))/M,' m/s'),number('实际重叠磁通',q.flux,' Wb'),number('当前实际感应电流',q.current,' A')];
        case'two-conducting-rods':{const other=n('otherMass',.4),u0=u-n('other',.1);return[number('两杆总动量差',M*q.v+other*q.v2-M*u-other*n('other',.1)),number('解析相对速度残差',q.v-q.v2-u0*Math.exp(-c*(1/M+1/other)*t),' m/s'),number('真实焦耳热',m.heat,' J')];}
        case'impact-oscillator':return[number('当前驱动相位',((t*n('frequency',2.6)%(2*Math.PI))+2*Math.PI)%(2*Math.PI),' rad'),number('真实限位接触数',q.hits),number('真实完整驱动周期',q.cycles)];
        case'variable-length-swing':return[number('累计收放绳外功',m.work,' J'),number('当前张力每单位质量',q.tension,' N/kg'),number('真实完整收放周期',q.cycles)];
        default:return[];
    }
}
export function currentMotionEvents(m:Model):MotionEvent[]{return m.events.filter(e=>e.trial===m.trial);}
export function inspectedMotionEvent(m:Model,index:number):MotionEvent|undefined{const events=currentMotionEvents(m);return events[index<0?events.length-1:Math.round(index)];}
function eventSummary(e:MotionEvent|undefined){if(!e)return'所选事件尚未记录，不补零值或虚构前态';const names:Record<string,string>={vx:'vx',vy:'vy',v:'v',v1:'v红',v2:'v金',v3:'v青',w:'角速度',theta:'角度',tension:'张力/质量',ey:'电场'};
    const rows=(data:Record<string,number>)=>Object.entries(names).filter(([k])=>Number.isFinite(data[k])).map(([k,name])=>`${name}=${data[k].toFixed(5)}`).join('，')||'该事件未记录这些量';
    return`t=${e.time.toFixed(6)}，${e.label}；前：${rows(e.before)}；后：${rows(e.after)}。前态缺失不表示静止。`;}
export function appendMotionInvestigation(s:ExperimentScene,m:Model,v:Readonly<ParameterValues>,display:(p:Point)=>Point=p=>p):void{
    const inquiry=motionInvestigations[m.kind];if(!inquiry||v.showInquiry===false)return;const at=display(m.position),start=s.shapes.length;circle(s,at,.205,'white',.55);
    const measurements=motionMeasurements(m);s.readouts.push(...measurements);
    observe(s,{id:`motion-object:${m.kind}`,label:inquiry.target,at,formula:inquiry.formula,description:inquiry.explanation,readoutLabels:measurements.map(r=>r.label)},s.shapes.slice(start));
    const event=inspectedMotionEvent(m,Number(v.inspectEvent??-1));s.readouts.push({label:'所选事件前后态',value:eventSummary(event)});
    if(event){const q=event.after,p=m.kind.startsWith('spring-')?{x:q.x1,y:0}:m.kind==='embedded-pendulum'&&event.label.includes('嵌入')?{x:0,y:-.5}:{x:q.x,y:q.y};
        if([p.x,p.y].every(Number.isFinite)){const at=display(p),begin=s.shapes.length;circle(s,at,.12,'purple',.8);label(s,'事件快照',at,'purple',12,18);
            observe(s,{id:'motion-event',label:'记录的离散事件，不是当前点',at,formula:inquiry.formula,description:eventSummary(event)+' 空心紫环只标该记录位置；改变检查序号不寻址模型，真实状态回看使用时间轴。',readoutLabels:['所选事件前后态']},s.shapes.slice(begin));}}
}
function taskPassed(m:Model):boolean{const q=m.state,n=(k:string,d:number)=>m.n(k,d),events=currentMotionEvents(m),M=n('mass',1),u=n('launch',4),c=n('magnetic',1)**2*n('length',.5)**2/n('resistance',.5);
    switch(m.kind){
        case'magnetic-window':return events.some(e=>e.label==='有界磁场 → 自由区')&&Math.abs(Math.hypot(q.vx,q.vy)-u)<1e-7&&Math.abs(m.balanceError)<1e-7;
        case'cart-toss':return n('brake',0)>0&&events.some(e=>e.label==='球回到接收窗');
        case'river-crossing':return events.some(e=>e.label==='抵达正对岸');
        case'moving-wedge':return events.some(e=>e.label.includes('接触解除'))&&Math.abs(q.vx+M*q.cartV)<1e-6;
        case'peg-pendulum':return events.some(e=>e.label==='绳碰钉，支点改变'&&Number.isFinite(e.before.vx)&&Math.abs(e.before.vx-e.after.vx)<1e-7);
        case'string-rod':return u*u>8*g&&u*u<10*g&&events.some(e=>e.label.startsWith('T = 0'));
        case'spring-carts':return q.hits>=2&&Math.abs(q.v1+M*q.v2+q.v3-u)<1e-6;
        case'embedded-pendulum':{const e=events.find(e=>e.label==='完全非弹性嵌入');return!!e&&Math.abs(e.after.vx-.25*e.before.vx/(M+.25))<1e-7&&m.heat>0;}
        case'spring-recoil':return m.values.wall!==true&&Math.abs(M-1)>.05&&q.separated===1&&Math.abs(q.v1+M*q.v2)<1e-7&&Math.abs(Math.abs(q.v1)-Math.abs(q.v2))>.01;
        case'table-pulley':return events.some(e=>e.label==='静摩擦足够，不能启动')&&Math.abs(q.v)<1e-10;
        case'moving-pulley':return Math.abs(q.q-n('offset',0))>=.3&&Math.abs((q.q-n('offset',0))-2*(m.position.y-(.3+n('offset',0)/2)))<1e-10;
        case'rope-release':return events.some(e=>e.label.startsWith('落地：')&&e.after.v>0)&&q.slack===1&&q.tension===0;
        case'electric-magnetic-chain':return events.some(e=>e.label==='到达目标探测窗');
        case'switched-field':return events.some(e=>e.label.startsWith('电源换向：')&&e.before.vx===e.after.vx&&e.before.vy===e.after.vy&&e.before.ey===-e.after.ey);
        case'induction-rod':return m.values.drive==='force'&&m.elapsed*c/M>=3&&q.v>=.95*n('force',.3)/c&&Math.abs(m.balanceError)<1e-6;
        case'induction-loop':return events.some(e=>e.label==='线框完整穿出')&&u>2*c*Math.min(n('width',1.2),n('fieldWidth',2))/M;
        case'two-conducting-rods':return Math.abs(u-n('other',.1))>.05&&Math.abs(q.v-q.v2)<=Math.abs(u-n('other',.1))/Math.E&&Math.abs(M*q.v+n('otherMass',.4)*q.v2-M*u-n('otherMass',.4)*n('other',.1))<1e-7;
        case'impact-oscillator':return q.cycles>=1&&q.hits>=2;
        case'variable-length-swing':return q.cycles>=2&&m.work>.01&&q.tension>=0;
        default:return false;
    }
}
export function motionInvestigationTask(kind:string):NonNullable<SimulationExhibitSpec['tasks']>{const d=motionInvestigations[kind];return d?[{id:`inquiry:${kind}`,label:d.target,description:d.task,sample:({model})=>{const m=model as Model,pass=taskPassed(m);return{status:pass?'passed':'running',progress:pass?1:0,summary:pass?'实际构型或本轮事件满足判据':`${m.phase}；目标按当前轮真实状态及事件检验`};}}]:[];}
function axis(schema:ParameterSchema,key:string):TrialAxis{const d=schema.find(d=>d.key===key) as NumberParameter;if(!d||d.kind!=='number')throw new Error(`No numeric inquiry axis ${key}`);
    const step=d.step??.1,intervals=Math.round((d.maximum-d.minimum)/step),samples=Math.min(9,intervals+1),stride=Math.max(1,Math.floor(intervals/(samples-1)));
    return{key,label:d.label+(d.unit?` / ${d.unit.trim()}`:''),minimum:d.minimum,maximum:Number((d.minimum+step*stride*(samples-1)).toFixed(12)),samples};}
export function motionOutcome(m:Model):TrialOutcome|null{const q=m.state,events=currentMotionEvents(m),labels=events.map(e=>e.label),done=m.finished,has=(word:string)=>labels.some(l=>l.includes(word));
    switch(m.kind){
        case'cart-toss':return done?{kind:has('回到接收窗')?0:1,label:has('回到接收窗')?'真实回窗':'真实错窗/到边界',measure:q.aux??q.x-q.cartX}:null;
        case'river-crossing':return done?{kind:has('正对岸')?0:has('无法抵达')?2:1,label:has('正对岸')?'到正对岸':has('无法抵达')?'先到观察边界':'到岸但有漂移',measure:q.x+2}:null;
        case'peg-pendulum':return done?{kind:has('松绳')||has('T = 0')?1:has('绕钉一周')?0:2,label:has('松绳')||has('T = 0')?'张力失效':has('绕钉一周')?'真实绕钉整圈':'8 s 内保持约束摆动'}:null;
        case'table-pulley':return done?{kind:has('不能启动')?0:1,label:has('不能启动')?'静摩擦保持静止':'实际启动'}:null;
        case'rope-release':return done?{kind:q.slack?1:0,label:q.slack?'落地后松绳':'未进入松绳段'}:null;
        case'moving-pulley':return done?{kind:q.q>=m.n('offset',0)?0:1,label:q.q>=m.n('offset',0)?'给定力使负载上升':'给定力使负载下降',measure:q.q}:null;
        case'electric-magnetic-chain':case'switched-field':return done?{kind:has('目标探测窗')?0:has('偏转极板')?1:2,label:has('目标探测窗')?'目标窗命中':has('偏转极板')?'极板吸收':'其他落点/观察边界'}:null;
        case'induction-loop':return done?{kind:has('完整穿出')?0:has('观察阈值')?1:2,label:has('完整穿出')?'实际完整穿出':has('观察阈值')?'低于观察速率阈值':'15 s 观察结束'}:null;
        case'spring-carts':return done?{kind:q.hits>=2?0:q.hits?1:2,label:q.hits>=2?'发生追碰':q.hits?'单次碰撞':'本窗无接触',measure:q.hits}:null;
        case'embedded-pendulum':{if(!done)return null;const angle=Math.max(0,...m.history.map(h=>h.aux))*180/Math.PI;return{kind:angle>=30?0:angle>=15?1:2,label:angle>=30?'采样最高角 ≥30°':angle>=15?'采样最高角 15–30°':'采样最高角 <15°',measure:angle};}
        case'spring-recoil':return done?{kind:has('外冲量')?1:0,label:has('外冲量')?'实际碰到固定挡板':'本窗未受挡板冲量'}:null;
        case'induction-rod':return done?{kind:has('轨道终点')?0:1,label:has('轨道终点')?'15 s 内到轨道末端':'15 s 内未到末端',measure:q.v}:null;
        case'two-conducting-rods':return done?{kind:has('机械接触')?1:0,label:has('机械接触')?'到机械接触前边界':'完成规定观察窗',measure:q.v-q.v2}:null;
        case'impact-oscillator':return m.elapsed>=12?{kind:q.hits===0?0:q.hits<8?1:2,label:q.hits===0?'12 s 无接触':q.hits<8?'12 s 内 1–7 次接触':'12 s 内 ≥8 次接触',measure:q.hits}:null;
        case'variable-length-swing':return m.finished||m.elapsed>=12?{kind:has('张力条件失效')?2:m.work>=0?0:1,label:has('张力条件失效')?'张力支持域失效':m.work>=0?'12 s 净驱动功非负':'12 s 净驱动功负',measure:m.work}:null;
        default:return null;
    }
}
export function motionInvestigationAtlas(kind:string,schema:ParameterSchema,create:(v:Readonly<ParameterValues>)=>MotionScenario):TrialAtlasSpec|undefined{const d=motionInvestigations[kind];if(!d?.axes)return;
    const held=Object.entries(d.fixed??{}).map(([key,value])=>{const p=schema.find(p=>p.key===key);return`${p?.label??key}=${p?.kind==='select'?p.options.find(o=>o.value===value)?.label??value:typeof value==='boolean'?value?'开启':'关闭':value}`;}).join('，');
    return{id:`motion-inquiry:${kind}`,version:1,x:axis(schema,d.axes[0]),y:axis(schema,d.axes[1]),duration:d.duration??10.1,fixedValues:{repeat:false,...d.fixed},
        description:`${d.duration??10.1} ${kind.includes('field')||kind==='electric-magnetic-chain'?'τ':'s'} 有限观察窗；${held?'固定 '+held+'；':''}关闭重复释放；其他条件保持当前值`,
        create:v=>create(v),outcome:source=>motionOutcome(source as Model)};
}
