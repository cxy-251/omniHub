import {circle,label,vector,type ExperimentScene} from '../../../animation/ExperimentScene';
import {observe} from '../../../ui/experiment/ObservationFocus';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import type {SimulationExhibitSpec} from '../../../templates/SimulationExhibitSpec';
import {ChargedParticleModel,type ChargedParticleKind,type BeamEvent} from './ChargedParticleModel';
const speciesNames=['青束','金束','橙束'];
export function beamInspectionEvents(m:ChargedParticleModel,v:Readonly<ParameterValues>):BeamEvent[]{return m.events.filter(e=>e.epoch===m.epoch&&e.type!=='emission'&&(v.inspectSpecies==='all'||v.inspectSpecies===undefined||String(e.species)===v.inspectSpecies));}
/** Independent reference from this particle's real entry, not from a nominal zero-width source. */
export function beamEventPrediction(m:ChargedParticleModel,e:BeamEvent):number|null{
    if(e.type!=='detected')return null;
    const events=m.events.filter(q=>q.particleId===e.particleId&&q.type==='field'&&q.time<=e.time),entry=events.find(q=>m.kind==='electric-deflection'?q.after.ey!==0&&q.before.ey===0:q.label==='进入分析磁场');
    if(!entry)return null;const q=entry.after;
    if(m.kind==='electric-deflection'){const T=4/q.vx,a=e.charge*q.ey/e.mass;return q.y+q.vy*T+a*T*T/2+(q.vy+a*T)*3.6/q.vx;}
    if(m.kind==='magnetic-deflection'||m.kind==='mass-spectrometer')return q.y-2*q.vx/(e.charge*q.b/e.mass);
    return null;
}
export function appendBeamInquiry(s:ExperimentScene,m:ChargedParticleModel,v:Readonly<ParameterValues>):void{
    for(const p of m.particles){const start=s.shapes.length,f=m.fieldAt(p),a={x:p.charge/p.mass*p.vy*f.b,y:p.charge/p.mass*(f.ey-p.vx*f.b)};circle(s,p,.075,'white',.35);
        observe(s,{id:`beam-particle:${p.id}`,label:`${speciesNames[p.species]}真实在途状态`,at:{x:p.x,y:p.y},formula:'a=(q/m)(vᵧB,Eᵧ−vₓB)；ΔK=W电',description:`质量 ${p.mass.toFixed(3)}，飞行年龄 ${p.age.toFixed(6)}τ，速度 (${p.vx.toFixed(6)},${p.vy.toFixed(6)})，加速度 (${a.x.toFixed(6)},${a.y.toFixed(6)})。该球累计电功 ${p.work.toFixed(6)}；位置和速度不会在场边缘凭空跳变。源有 ±0.012 的有限横向位置宽度，角展宽另由控件给出。`,readoutLabels:[m.kind==='electric-deflection'?'电功—动能误差':'磁步动能相对误差']},s.shapes.slice(start));}
    const events=beamInspectionEvents(m,v),index=Number(v.inspectEvent??-1),e=events[index<0?events.length-1:Math.round(index)];
    if(!e){s.readouts.push({label:'具名跨场事件',value:'尚无本条件记录；缺失不表示零速度或已经命中'});return;}
    const at=e.point,start=s.shapes.length,scale=Math.min(.12,.75/Math.max(1,Math.hypot(e.before.vx,e.before.vy),Math.hypot(e.after.vx,e.after.vy)));
    circle(s,at,.11,'purple',.85);vector(s,{x:at.x-e.before.vx*scale,y:at.y-e.before.vy*scale},at,'muted',.8);
    if(e.after.active)vector(s,at,{x:at.x+e.after.vx*scale,y:at.y+e.after.vy*scale},'purple',.9);label(s,'事件快照',at,'purple',12,17);
    const prediction=beamEventPrediction(m,e),rows=[{label:'所选事件时刻',value:e.time.toFixed(6)+'τ · '+speciesNames[e.species]},
        {label:'同刻前 / 后 vx',value:e.before.vx.toFixed(6)+' / '+e.after.vx.toFixed(6)},
        {label:'同刻前 / 后 vy',value:e.before.vy.toFixed(6)+' / '+e.after.vy.toFixed(6)},
        {label:'场前 / 后 (Ey,B)',value:`(${e.before.ey.toFixed(4)},${e.before.b.toFixed(4)}) → (${e.after.ey.toFixed(4)},${e.after.b.toFixed(4)})`},
        {label:'该球累计电功动能残差',value:(e.before.energy-e.energy0-e.before.work).toExponential(3)},
        {label:'独立落点预测 / 实测差',value:prediction===null?'当前事件不适用，或入场已离开有界记录':prediction.toFixed(6)+' / '+(e.point.y-prediction).toExponential(3)}];s.readouts.push(...rows);
    observe(s,{id:'beam-event',label:e.label,at,formula:m.kind==='electric-deflection'?'T=L/vx；y探=y入+vy入T+qET²/(2m)+(vy入+qET/m)D/vx':m.kind==='velocity-selector'?'v匹配=E/B；有限狭缝仍按实际交点判定':'r=mv/|qB|；y返回=y入−2m vx入/(qB)',
        description:`该记录在模型子步中按真实场接口或探测面求根，t=${e.time.toFixed(6)}τ；同刻前后态不是相邻截图。${e.after.active?'粒子仍在途，改变场后按相同末态继续。':'该球终止于器件/观察边界；保留到达速度，不用人为零速度冒充已求解吸收冲量。'} 只检查记录不改当前时间。独立预测使用同一球真实入场位置/速度，三种质量不共用名义落点；场若在该球飞行期间实时改变，旧恒场公式不再适用。`,readoutLabels:rows.map(r=>r.label)},s.shapes.slice(start));
}
export function beamInquiryTasks(kind:ChargedParticleKind):NonNullable<SimulationExhibitSpec['tasks']>{
    const title={'electric-deflection':'用真实出场后惯性段核对落点','magnetic-deflection':'用入场速度独立核对磁偏转落点','velocity-selector':'让匹配金束实际穿过有限狭缝','mass-spectrometer':'同速三质量形成三个真实落点'}[kind];
    return[{id:`beam-inquiry:${kind}`,label:title,description:kind==='velocity-selector'?'先把 E/B 调到中心束速度，真实金束通过而其他束被截获。':'从单组三束或连续束观察真实检测事件，再比较入场条件与独立公式；显示预览线不算命中。',sample:({model})=>{const m=model as ChargedParticleModel,events=m.events.filter(e=>e.epoch===m.epoch);let passed=false;
        if(kind==='velocity-selector')passed=Math.abs(m.electric/m.magnetic-m.launch)<1e-8&&events.some(e=>e.type==='slit'&&e.species===1)&&events.some(e=>e.type==='absorbed'&&e.species!==1);
        else if(kind==='mass-spectrometer'){const hits=[0,1,2].map(i=>[...events].reverse().find(e=>e.type==='detected'&&e.species===i));passed=hits.every(e=>!!e)&&hits[0]!.point.y>hits[1]!.point.y&&hits[1]!.point.y>hits[2]!.point.y&&hits.every(e=>{const p=beamEventPrediction(m,e!);return p!==null&&Math.abs(p-e!.point.y)<1e-7;});}
        else passed=events.some(e=>{const p=beamEventPrediction(m,e);return p!==null&&Math.abs(p-e.point.y)<1e-7&&Math.abs(e.before.energy-e.energy0-e.before.work)<1e-7;});
        return{status:passed?'passed':'running',progress:passed?1:0,summary:passed?'实际事件和独立入场公式满足判据':'等待当前条件的真实穿场/截获/探测事件；有界记录外的数据不补零'};
    }}];
}
export function beamTrialAtlas(kind:ChargedParticleKind):NonNullable<SimulationExhibitSpec['atlas']>{const electric=kind==='electric-deflection',selector=kind==='velocity-selector',linear=electric||selector;
    return{id:`beam-atlas:${kind}`,version:1,duration:12.1,step:1/480,x:{key:'launch',label:'中心束入速',minimum:2.8,maximum:linear?6:4.4,samples:9},
        y:selector?{key:'electric',label:'电场 E',minimum:2.4,maximum:7.2,samples:9}:electric?{key:'electric',label:'电场 E',minimum:.4,maximum:2.8,samples:9}:{key:'magnetic',label:'分析磁场 B',minimum:1.8,maximum:3.4,samples:9},
        fixedValues:{sourceMode:'pulse',continuous:false,spread:0,...(selector?{magnetic:1.2}:{})},description:selector?'每格真实单组三束，B=1.2，角展宽为零；金/青/橙单束通过、混合通过与全挡分开。探测器和狭缝均为有限尺寸。':'每格真实单组三束、零角展宽，保留源的有限位置宽度；按三束全部/部分命中、全截获或观察窗外分类，不将飞出画面当命中。',
        colors:[[115,222,186],[245,196,104],[255,130,110],[170,148,249],[112,131,158]],
        create:v=>new ChargedParticleModel(kind,v),outcome:source=>{const m=source as ChargedParticleModel;if(m.emitted!==3||m.particles.some(p=>p.epoch===m.epoch))return null;
            if(selector){const species=new Set(m.hits.map(h=>h.species));if(species.size===0)return{kind:4,label:'三束全部被挡或未达探测器'};if(species.size>1)return{kind:3,label:'多束通过有限狭缝'};const i=[...species][0];return{kind:i===1?0:i===0?1:2,label:`仅${speciesNames[i]}命中探测器`};}
            return m.detected===3?{kind:0,label:'三束全部命中有限探测器'}:m.detected>0?{kind:1,label:`${m.detected}/3 束命中`}:m.absorbed===3?{kind:2,label:'三束全部被极板或狭缝截获'}:{kind:3,label:'未命中 · 有粒子越出量程或观察窗'};
        }};
}
