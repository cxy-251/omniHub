import {circle,label,path,vector,type ExperimentScene,type Point} from '../../../animation/ExperimentScene';
import type {ContactSnapshotData} from '../../../animation/ContactKinematics';
import type {ParameterSchema,ParameterValues} from '../../../parameters/ParameterSchema';
import type {SimulationExhibitSpec} from '../../../templates/SimulationExhibitSpec';
import {observe} from '../../../ui/experiment/ObservationFocus';
import {appendContactSnapshot} from '../../../ui/experiment/ContactSnapshot';
import {phasePortrait} from '../../../animation/ScientificPlots';
import {chainMode,coupledOscillators,drivenNaturalFrequencies,drivenOscillator,wavePendulum} from './OscillationAnalysis';
import {ballisticPosition,inspectedBallisticShot,circularTrackState,descentAtTime,descentSample} from './TrackAnalysis';
import {classicKinematics} from './MechanicsKinematics';
import {pendulumEnergy,type MechanicsFamilyId,type MechanicsModel,type CradleTransfer} from './MechanicsModel';
const tau=2*Math.PI,row=(label:string,value:number,unit='')=>({label,value:Number.isFinite(value)?value.toFixed(6)+unit:'该边界无唯一有限值'}),clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
export function mechanicsInquirySchema(family:MechanicsFamilyId,variant:number):ParameterSchema{
    if(family==='collision-machines')return[{kind:'number',key:'inspectContact',label:'检查真实接触',defaultValue:-1,minimum:-1,maximum:127,step:1,decimals:0}];
    if(family==='oscillator-fields'){const count=[11,2,9,6][variant];return[{kind:'select',key:'inspectBody',label:['检查一个摆','检查一侧振子','检查一个质点','检查一行响应'][variant],defaultValue:variant===2?'4':'0',options:Array.from({length:count},(_,i)=>({value:String(i),label:variant===1?i===0?'左侧青色':'右侧橙色':variant===3?`固有频率 ${drivenNaturalFrequencies[i]} rad/s`:variant===0?`摆长 ${(1.5+.085*i).toFixed(3)} m`:`固定端之间第 ${i+1} 个质点`}))},...(variant===0?[{kind:'toggle' as const,key:'showLocalPhase',label:'副图检查所选摆相图',defaultValue:false}]:[])];}
    return[{kind:'toggle',key:'showReference',label:'固定条件探针',defaultValue:false},{kind:'number',key:'probe',label:family==='mechanical-linkages'?'参考输入角':'参考行程比例',defaultValue:family==='mechanical-linkages'?90:.5,minimum:0,maximum:family==='mechanical-linkages'?360:1,step:family==='mechanical-linkages'?1:.01,decimals:family==='mechanical-linkages'?0:2,unit:family==='mechanical-linkages'?'°':''},
        ...(family==='kinetic-tracks'&&variant===3?[{kind:'select' as const,key:'inspectShot',label:'检查在途小球',defaultValue:'0',options:[{value:'0',label:'最新发射'},{value:'1',label:'上一颗 · 可看下降'},{value:'2',label:'更早一颗 · 若仍在途'}]}]:[]),
        ...(family==='mechanical-linkages'&&variant===2?[{kind:'number' as const,key:'couplerAlong',label:'描点沿连杆比例',defaultValue:.55,minimum:0,maximum:1,step:.01,decimals:2},
            {kind:'number' as const,key:'couplerNormal',label:'描点法向偏置 / 杆长',defaultValue:.22,minimum:-.4,maximum:.4,step:.01,decimals:2}]:[])];
}
export interface MechanicsContactRecord {time:number;label:string;snapshot?:ContactSnapshotData;transfer?:CradleTransfer}
export function mechanicsContactRecords(m:MechanicsModel):MechanicsContactRecord[]{
    if(m.family!=='collision-machines')return[];
    if(m.variant===0)return m.transfers.map(e=>({time:e.time,label:e.from===0?'左端传至右端':'右端传至左端',transfer:e}));
    if(m.gas)return m.gas.contactHistory.map(e=>({time:e.time,label:e.pair?'圆盘间弹性接触':'固定壁反射',...(e.snapshot?{snapshot:e.snapshot}:{})}));
    return m.contacts.map(e=>{const pair=e.indices.length===2,n=pair?-1:-Math.sign(e.before[0]),mass=e.masses[0],before={x:e.before[0],y:0},after={x:e.after[0],y:0};
        return{time:e.time,label:pair?'两车交换冲量':'固定壁提供外冲量',snapshot:{point:{x:e.x,y:-.32},normal:{x:n,y:0},before,after,counterpartBefore:{x:pair?e.before[1]:0,y:0},counterpartAfter:{x:pair?e.after[1]:0,y:0},mass,impulse:mass*(after.x-before.x)*n,restitution:1,
            kineticBefore:e.before.reduce((a,v,i)=>a+.5*e.masses[i]*v*v,0),kineticAfter:e.after.reduce((a,v,i)=>a+.5*e.masses[i]*v*v,0),heat:0,work:0,time:e.time,exactTime:true}};
    });
}
function source(s:ExperimentScene,id:string,at:Point,formula:string,description:string,rows:ReturnType<typeof row>[]){const start=s.shapes.length;circle(s,at,.205,'white',.62);s.readouts.push(...rows);observe(s,{id,label:'检查真实源对象',at,formula,description,readoutLabels:rows.map(r=>r.label)},s.shapes.slice(start));}
function contactInquiry(s:ExperimentScene,m:MechanicsModel,v:Readonly<ParameterValues>){
    if(m.variant>0){const objects=m.gas?m.gas.disks.map(b=>({at:{x:b.x,y:b.y},vx:b.vx,vy:b.vy,mass:b.mass,radius:b.radius})):m.bodies.map(b=>({at:{x:b.x,y:-.32},vx:b.v,vy:0,mass:b.mass,radius:b.radius}));
        for(const [i,b]of objects.entries()){const start=s.shapes.length;circle(s,b.at,b.radius+.045,'white',.45);observe(s,{id:`classic-moving-body:${i}`,label:'当前运动物体，不是历史接触标记',at:b.at,formula:'K=½m(vx²+vy²)；碰撞只交换接触法向冲量',description:`真实当前速度 (${b.vx.toFixed(6)},${b.vy.toFixed(6)}) m/s，质量 ${b.mass.toFixed(4)} kg。颜色只追踪个体，不表示碰后均分能量；历史接触的空心紫环另行具名选择。`,readoutLabels:['Energy']},s.shapes.slice(start));}}
    const all=mechanicsContactRecords(m),i=Number(v.inspectContact??-1),e=all[i<0?all.length-1:Math.round(i)];
    if(e?.snapshot){appendContactSnapshot(s,e.snapshot,'classic-contact','两车与圆盘接触核对双方总动量；固定壁是外部冲量源，不要求腔内总动量守恒。');return;}
    if(e?.transfer){const q=e.transfer,a={x:(q.from-2)*.5,y:-.5},b={x:(q.to-2)*.5,y:-.5},start=s.shapes.length;
        circle(s,a,.29,'purple',.7);circle(s,b,.29,'purple',.7);vector(s,a,{x:a.x+q.velocity*.13,y:a.y},'muted');vector(s,b,{x:b.x+q.velocity*.13,y:b.y},'amber');
        const rows=[row('传递时刻',q.time,' s'),row('端球入射 / 出射速率',Math.abs(q.velocity),' m/s'),row('理想链瞬时传递动能差（约定）',0),row('积分机械能残差',pendulumEnergy(m.theta,m.omega,9.81,2.3)-m.energy0)];s.readouts.push(...rows);
        observe(s,{id:'cradle-transfer',label:'一次理想端点传递，不是五球柔性接触求解',at:b,formula:'等质量理想瞬时链：v出=v入；每球质量 1 kg',description:`t=${q.time.toFixed(6)} s，左/右固定支点没有移动。过最低点由 RK4 子步内求根，碰后沿新端球继续推进余步；不按每帧能量回标速度。该模型将内部冲量传播理想化为瞬时交换，不显示虚假的中间接触时刻或刚度波。`,readoutLabels:rows.map(r=>r.label)},s.shapes.slice(start));return;}
    s.readouts.push({label:'所选接触',value:'尚未记录；旧 v1 未存双方前后态时也不补零'});
    if(m.variant===0)source(s,'cradle-current',{x:(m.activeEnd-2)*.5+2.3*Math.sin(m.theta),y:1.8-2.3*Math.cos(m.theta)},'L²ω²/2+gL(1−cosθ)=E₀','只核对真实积分和已发生传递。固定支点不会随运动改变。',[row('积分机械能残差',pendulumEnergy(m.theta,m.omega,9.81,2.3)-m.energy0)]);
}
function oscillatorInquiry(s:ExperimentScene,m:MechanicsModel,v:Readonly<ParameterValues>){const t=m.time,p=m.parameter,index=clamp(Math.round(Number(v.inspectBody??0)),0,[10,1,8,5][m.variant]);
    if(m.variant===0){const q=wavePendulum(index,t,p),pivot={x:-4+.8*index,y:1.6},at={x:pivot.x+q.length*Math.sin(q.theta),y:pivot.y-q.length*Math.cos(q.theta)},residual=p/q.length*(Math.sin(q.theta)-q.theta),energy=.5*q.length*q.length*q.omega*q.omega+.5*p*q.length*q.theta*q.theta;
        const rows=[row('所选摆角',q.theta,' rad'),row('所选摆角速度',q.omega,' rad/s'),row('相对首摆累积相位差',(q.frequency-wavePendulum(0,0,p).frequency)*t,' rad'),row('线性近似相对非线性加速度差',residual,' rad/s²'),row('线性模型能量',energy,' J')];
        source(s,'oscillator-selected',at,'θ=0.28cos(√(g/L)t)；θ̈+gθ/L=0','同一固定支点下比较相位；这是小角度线性摆波，并非非线性真摆的精确回归。所列加速度差来自 sinθ−θ，未把近似误差伪造为零。',rows);
        if(v.showLocalPhase){s.detail=phasePortrait(Array.from({length:181},(_,i)=>{const a=tau*i/180;return{x:.28*Math.cos(a),y:-.28*q.frequency*Math.sin(a)};}),{x:q.theta,y:q.omega},[-.34,.34,-1,1],'θ / rad','ω / rad/s','amber');s.detail.caption=`所选摆长 ${q.length.toFixed(3)} m · 线性相图`;}
    }else if(m.variant===1){const q=coupledOscillators(t,p),x=index===0?q.x1:q.x2,speed=index===0?q.v1:q.v2,other=index===0?q.x2:q.x1,force=-3*x+p*(other-x),modalPlus=(q.x1+q.x2)/2,modalMinus=(q.x1-q.x2)/2;
        source(s,'oscillator-selected',{x:(index===0?-1.6:1.6)+x,y:.8},'x₁=q₊+q₋；x₂=q₊−q₋；F₁=−3x₁+k꜀(x₂−x₁)','局部能量采用两端平分耦合弹簧势能的明确约定；能量流可为负，不把拍频包络当某一个质点的精确全能量。',[row('同相模位移 q+',modalPlus,' m'),row('反相模位移 q−',modalMinus,' m'),row('所选质量加速度',force,' m/s²'),row('所选端能量流入功率',index===0?q.transferToFirst:-q.transferToFirst,' W'),row('所选质量瞬时速度',speed,' m/s')]);
    }else if(m.variant===2){const q=chainMode(t,Math.round(p)),i=index+1,force=12*(q.displacements[i-1]-2*q.displacements[i]+q.displacements[i+1]),acceleration=-q.frequency*q.frequency*q.displacements[i],node=Math.abs(q.basis[i])<1e-10;
        source(s,'oscillator-selected',{x:-4.4+.88*i,y:q.displacements[i]},'12(yᵢ₋₁−2yᵢ+yᵢ₊₁)=ÿᵢ；ωⱼ=2√12 sin(jπ/20)',node?'所选质量是该模态的真实节点；保持静止来自两侧弹簧力抵消，不是取消动画更新。':'检查局部离散受力而非仅看全局振型；端点固定，质量为 1 kg，弹簧常量 12 N/m。',[row('所选振型系数',q.basis[i]),row('所选位移',q.displacements[i],' m'),row('所选速度',q.velocities[i],' m/s'),row('两侧合力',force,' N'),row('离散受力方程残差',force-acceleration,' N')]);
    }else{const natural=drivenNaturalFrequencies[index],q=drivenOscillator(t,p,natural),acceleration=-p*p*q.displacement,energyRate=q.velocity*(acceleration+natural*natural*q.displacement),at={x:.8+q.displacement,y:1.7-.67*index};
        source(s,'oscillator-selected',at,'ẍ+0.4ẋ+ω₀²x=0.6cosωt；dE/dt=Fv−0.4v²','这里直接展示已建立的稳态解，不声称含启动瞬态。峰值驱动频率 √(ω₀²−c²/2) 与固有频率略不同；瞬时外功可以为负，周期平均供能仍补偿阻尼。',[row('所选稳态振幅',q.amplitude,' m'),row('所选瞬时输入功率',q.inputPower,' W'),row('所选瞬时阻尼功率',q.dissipation,' W'),row('瞬时功率账本残差',q.inputPower-q.dissipation-energyRate,' W'),row('所选振幅峰驱动频率',Math.sqrt(natural*natural-.08),' rad/s')]);
    }
}
export function trackReference(m:MechanicsModel,v:Readonly<ParameterValues>){const f=clamp(Number(v.probe??.5),0,1),g=m.parameter;
    if(m.variant<2){const theta=m.variant===0?(2*f-1)*1.15:(2*f-1)*Math.PI,r=2.2,speed=Math.sqrt(Math.max(0,2*(m.energy0-g*r*(1-Math.cos(theta))))),q=circularTrackState(theta,speed/r,g);return{point:q.position,velocity:q.velocity,rows:[row('参考角',theta,' rad'),row('参考速率',speed,' m/s'),row('参考支持力每质量',q.reactionPerMass,' N/kg')],formula:'v²=2[E₀−gr(1−cosθ)]；N/m=v²/r+gcosθ',description:'空心紫环为能量条件探针，不是当前球。参考箭头采用正向切线分支；双侧刚性约束允许有符号反力，不能把此页当会自动离轨的柔绳模型。'};}
    if(m.variant===2){const base=descentSample(g,0),elapsed=f*base.straightTime,q=descentSample(g,elapsed),p=q.cycloid,offset={x:-Math.PI*1.2/2,y:1.5},finished=elapsed>=q.cycloidTime;return{point:{x:offset.x+p.x,y:offset.y+p.y},velocity:finished?{x:0,y:0}:q.cycloidVelocity,rows:[row('参考同次释放时刻',elapsed,' s'),row('摆线到达时刻',q.cycloidTime,' s'),row('直线到达时刻',q.straightTime,' s')],formula:'T摆=π√(r/g)；T直=√[2(s²+h²)/(gh)]',description:'同起点同终点，球为无滚动转动能的无摩擦质点。到达后由收集器捕获，端前速度和捕获后零速度分开；重复释放不是闭合保守轨道。'};}
    const flight=14/g,age=f*flight,q=ballisticPosition(age,g);return{point:{x:-3.8*flight/2+q.x,y:-1.4+q.y},velocity:{x:3.8,y:7-g*age},rows:[row('参考飞行时刻',age,' s'),row('参考竖直速度',7-g*age,' m/s'),row('参考机械能残差',.5*((7-g*age)**2+3.8**2)+g*q.y-.5*(49+3.8**2),' J')],formula:'vᵧ²=vᵧ₀²−2gΔy；vₓ=3.8 m/s',description:'固定参考与实际多次发射分开。水平和竖直箭头不是两颗独立小球，也不把发射器重复输入能量当封闭系统。'};
}
function trackInquiry(s:ExperimentScene,m:MechanicsModel,v:Readonly<ParameterValues>){const g=m.parameter;
    if(m.variant<2){const q=circularTrackState(m.theta,m.omega,g);source(s,'track-current',q.position,'a=g切向+(N/m)n；N/m=rω²+gcosθ','实际球由原 RK4 方程推进；世界圆心、轨道和主相机固定。法向反力与重力的法向分量分开。',[row('当前角',m.theta,' rad'),row('切向重力加速度',-g*Math.sin(m.theta),' m/s²'),row('积分机械能残差',q.kinetic+q.potential-m.energy0,' J')]);}
    else if(m.variant===2){const q=descentAtTime(g,m.time),p=q.cycloid;source(s,'track-current',{x:-Math.PI*1.2/2+p.x,y:1.5+p.y},'v²=2gΔh；T摆<T直','当前到达后的球保持收集器位置，再次释放由页面明确循环；捕获会移除该次末端动能。',[row('同次释放真实年龄',q.elapsed,' s'),row('摆线捕获后速率',q.elapsed>=q.cycloidTime?0:Math.hypot(...Object.values(descentSample(g,q.elapsed).cycloidVelocity)),' m/s'),row('两路到达时间差',q.straightTime-q.cycloidTime,' s')]);}
    else{const shot=inspectedBallisticShot(m.time,g,Number(v.inspectShot??0)),q=shot.point;source(s,'track-current',{x:-3.8*7/g+q.x,y:-1.4+q.y},'v=(3.8,7−gt)；a=(0,−g)','检查所选真实在途球的飞行年龄，不能把全局时间代入该次抛物线。最新发射尚未下降时可切上一颗；更早的一颗尚未发射或已落地则检查最早的实际在途球。',[row('当前飞行年龄',shot.age,' s'),row('当前竖直速度',7-g*shot.age,' m/s'),row('当前动能势能残差',.5*(3.8**2+(7-g*shot.age)**2)+g*q.y-.5*(3.8**2+49),' J')]);}
    if(v.showReference){const q=trackReference(m,v),start=s.shapes.length;circle(s,q.point,.14,'purple',.9);vector(s,q.point,{x:q.point.x+.08*q.velocity.x,y:q.point.y+.08*q.velocity.y},'purple',.7);label(s,'固定条件',q.point,'purple',10,18);s.readouts.push(...q.rows);
        observe(s,{id:'track-reference',label:'固定条件探针',at:q.point,formula:q.formula,description:q.description,readoutLabels:q.rows.map(r=>r.label)},s.shapes.slice(start));s.handles=[...(s.handles??[]),{id:'TrackReference',at:q.point,ink:'purple'}];}
}
function linkageInquiry(s:ExperimentScene,m:MechanicsModel,v:Readonly<ParameterValues>){const omega=m.variant===0?1:m.parameter,angle=m.time*omega,along=Number(v.couplerAlong??.55),normal=Number(v.couplerNormal??.22),q=classicKinematics(m.variant,angle,m.parameter,along,normal),rows=[row('真实输入角',((angle%tau)+tau)%tau,' rad'),row('从动点速率',Math.hypot(q.velocity.x,q.velocity.y),' m/s'),row('从动点加速度',q.acceleration?Math.hypot(q.acceleration.x,q.acceleration.y):NaN,' m/s²'),row('几何闭环残差',q.closure,' m')];
    const descriptions=['有限连杆导致非正弦行程；白杆长度保持不变，匀速输入不等于匀速滑块。','槽内销的竖直运动被滑槽容纳；输出只有水平分量，完整行程为 2.4 m。','描点坐标 P=B+α(C−B)+βR₉₀(C−B)；α/β 改变同一刚性连杆上的定点，不改变四杆长度。','真实尖顶径向凸轮采用升/停/回/停四段。连接处位移和速度连续、加速度不唯一；曲线留缺口，不以有限差分平均值冒充唯一加速度。'];
    source(s,'linkage-output',q.point,'v=Pθ·ω；a=Pθθ·ω²；输入为规定匀速转动',descriptions[m.variant]+' 不计算电机转矩、质量惯性或失去接触后的动力学。当前阶段：'+q.phase,rows);
    vector(s,q.point,{x:q.point.x+.16*q.velocity.x,y:q.point.y+.16*q.velocity.y},'cyan',.8);
    if(v.showReference){const a=Number(v.probe??90)*Math.PI/180,r=classicKinematics(m.variant,a,m.parameter,along,normal),start=s.shapes.length;circle(s,r.point,.16,'purple',.9);path(s,[r.input,r.point],'purple',1,.45);label(s,'固定输入角',r.point,'purple',10,18);
        const rows=[row('参考输入角',a,' rad'),row('参考输出 x',r.point.x,' m'),row('参考输出 y',r.point.y,' m')];s.readouts.push(...rows);observe(s,{id:'linkage-reference',label:'同一几何条件的固定角参考',at:r.point,formula:'同一 ω、杆长、描点坐标；只比较输入角',description:'空心紫环不会移动实际机构或改变运行时刻。四杆的该参考描点可直接拖动，沿杆/法向参数和完整轨迹同步更新。',readoutLabels:rows.map(r=>r.label)},s.shapes.slice(start));
        if(m.variant===2)s.handles=[...(s.handles??[]),{id:'CouplerReference',at:r.point,ink:'purple'}];}
}
export function appendMechanicsInquiry(s:ExperimentScene,m:MechanicsModel,v:Readonly<ParameterValues>):void{if(m.family==='collision-machines')contactInquiry(s,m,v);else if(m.family==='oscillator-fields')oscillatorInquiry(s,m,v);else if(m.family==='kinetic-tracks')trackInquiry(s,m,v);else linkageInquiry(s,m,v);}
export function mechanicsInquiryDrag(family:MechanicsFamilyId,variant:number,id:string,p:Point,v:Readonly<ParameterValues>):ParameterValues{
    if(![p.x,p.y].every(Number.isFinite))return{};
    if(id==='TrackReference'&&family==='kinetic-tracks'){
        const g=Number(v.physical),probe=variant<2?(Math.atan2(p.x,1.1-p.y)/(variant===0?2.3:tau)+.5):variant===3?(p.x/(3.8*14/g)+.5):(()=>{let best=Infinity,f=0;const m={variant,parameter:g} as MechanicsModel;for(let i=0;i<=200;i++){const q=trackReference(m,{probe:i/200}).point,d=(q.x-p.x)**2+(q.y-p.y)**2;if(d<best){best=d;f=i/200;}}return f;})();return{probe:clamp(probe,0,1)};
    }
    if(id==='CouplerReference'&&family==='mechanical-linkages'&&variant===2){const a=Number(v.probe)*Math.PI/180,q=classicKinematics(2,a,Number(v.physical),0,0),end=classicKinematics(2,a,Number(v.physical),1,0),u={x:end.point.x-q.point.x,y:end.point.y-q.point.y},d={x:p.x-q.point.x,y:p.y-q.point.y},L2=u.x*u.x+u.y*u.y;return{couplerAlong:clamp((d.x*u.x+d.y*u.y)/L2,0,1),couplerNormal:clamp((d.y*u.x-d.x*u.y)/L2,-.4,.4)};}
    return{};
}
export function mechanicsInquiryTasks(family:MechanicsFamilyId,variant:number):NonNullable<SimulationExhibitSpec['tasks']>{
    const names:Record<MechanicsFamilyId,readonly string[]>={'kinetic-tracks':['动势能在同一球上交换','经过上半圈仍保持支持力','摆线已到、直线仍在途中','下降段水平速度仍不变'],'oscillator-fields':['相邻节律逐渐分离','能量实际转到另一端','节点静止而其他质点振动','观察驱动短时吸收能量'],'collision-machines':['完成真实端点传递','核对真实两车碰撞','不等质量不均分动能','球间与固定壁两类接触'],'mechanical-linkages':['看见有限连杆的非正弦行程','行程端速度为零但加速度非零','改变连杆定点而保持闭环','真实停歇段没有从动速度']};
    return[{id:`classic-inquiry:${family}:${variant}`,label:names[family][variant],description:family==='oscillator-fields'&&variant===2?'将模式设为 2，检查中央质点，观察其他质点仍在振动。':family==='mechanical-linkages'&&variant===2?'改变沿杆或法向描点坐标，实际运行并核对四杆长度。':family==='kinetic-tracks'&&variant===3?'选择上一颗在途小球，在真实下降段比较水平与竖直速度。':'按页面真实源对象和当前状态判定；暂停、显示开关或仅经过时间不等于达成。',sample:({model,values})=>{const m=(model as unknown as {model:MechanicsModel}).model,t=m.time,p=m.parameter;let passed=false;
        if(family==='collision-machines'){const all=mechanicsContactRecords(m);passed=variant===0?m.transfers.length>0&&Math.abs(pendulumEnergy(m.theta,m.omega,9.81,2.3)-m.energy0)<1e-5:variant===3?all.some(e=>e.label.includes('圆盘间'))&&all.some(e=>e.label.includes('固定壁')):all.some(e=>e.snapshot&&e.label.includes('两车')&&(variant===1||Math.abs(p-1)>.1));}
        else if(family==='oscillator-fields'){if(variant===0){const a=wavePendulum(0,t,p),b=wavePendulum(10,t,p);passed=Math.abs((a.frequency-b.frequency)*t)>Math.PI/2&&Math.abs(a.theta-b.theta)>.15;}
            else if(variant===1){const q=coupledOscillators(t,p);passed=q.e2>.8*q.energy;}
            else if(variant===2){const q=chainMode(t,Math.round(p));passed=Math.round(p)===2&&Number(values.inspectBody)===4&&Math.abs(q.displacements[5])+Math.abs(q.velocities[5])<1e-10&&q.kinetic+q.potential>1;}
            else{const q=drivenOscillator(t,p,drivenNaturalFrequencies[clamp(Number(values.inspectBody),0,5)]);passed=q.inputPower<-.01&&q.meanPower>0;}}
        else if(family==='kinetic-tracks'){if(variant<2){const q=circularTrackState(m.theta,m.omega,p);passed=variant===0?q.kinetic/m.energy0>.4&&q.kinetic/m.energy0<.6:Math.cos(m.theta)<-.2&&q.reactionPerMass>0;}
            else if(variant===2){const q=descentAtTime(p,t);passed=q.elapsed>q.cycloidTime&&q.elapsed<q.straightTime;}
            else{const q=inspectedBallisticShot(t,p,Number(values.inspectShot??0));passed=7-p*q.age< -2&&Math.abs(.5*(3.8**2+(7-p*q.age)**2)+p*q.point.y-.5*(49+3.8**2))<1e-8;}}
        else{const angle=t*(variant===0?1:p),q=classicKinematics(variant,angle,p,Number(values.couplerAlong??.55),Number(values.couplerNormal??.22));passed=variant===0?Math.abs(Math.cos(angle))<.08&&q.closure<1e-8&&Math.abs(q.point.x-(.9*p/2+.9*Math.cos(angle)))>.05:variant===1?Math.abs(q.velocity.x)<.08&&!!q.acceleration&&Math.abs(q.acceleration.x)>.1:variant===2?(Math.abs(Number(values.couplerAlong)-.55)>.03||Math.abs(Number(values.couplerNormal)-.22)>.03)&&q.closure<1e-8&&Math.hypot(q.velocity.x,q.velocity.y)>.05:q.phase.includes('停歇')&&Math.abs(q.velocity.y)<1e-10;}
        return{status:passed?'passed':'running',progress:passed?1:0,summary:passed?'真实状态满足该特征判据':'检查所选对象；按当前物理状态检验，不按显示开关计完成'};
    }}];
}
