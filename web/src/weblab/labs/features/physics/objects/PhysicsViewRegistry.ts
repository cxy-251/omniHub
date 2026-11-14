import type { SimulationExhibitSpec } from '../../../templates/SimulationExhibitSpec';
import { motionChainSpecs } from '../motion-chains/MotionChainSpecs';
import { collisionDeviceSpecs } from '../collision-devices/CollisionDeviceSpecs';
import { chargedParticleSpecs } from '../charged-particles/ChargedParticleSpecs';
import { ChargedParticleModel } from '../charged-particles/ChargedParticleModel';
import { chargedParticleScene } from '../charged-particles/ChargedParticleScenes';
import { FieldSequenceModel } from '../charged-particles/FieldSequenceModel';
import { fieldSequenceScene,finishMotionScene } from '../shared/MotionScenes';
import { opticalBenchSpecs } from '../optical-bench/OpticalBenchSpecs';
import { waveFieldSpecs } from '../wave-field/WaveFieldSpecs';
import { motionScenarioEntries,motionScenarioSpecs } from './MotionScenarioSpecs';
import { mechanicsVariants,type MechanicsFamilyId } from '../kinetic-motion/MechanicsModel';
import { MECHANICAL_LINKAGE_TABS } from '../slider-crank/LinkageCatalog';
import { machiningSpecs } from '../machining-traces/MachiningSpecs';
import { generationSpecs } from '../machining-traces/GenerationSpecs';
import {mechanicsSpecs} from '../kinetic-motion/MechanicsSpecs';
import {beamInspectionEvents} from '../charged-particles/BeamInquiry';
import {currentMotionEvents,motionInvestigationTask} from '../shared/MotionInvestigation';

export interface PhysicsViewDescriptor {
    readonly id:string;readonly label:string;
    readonly kind:'simulation'|'analytic'|'module';
    readonly directEdit:boolean;readonly eventPlayback:boolean;readonly criticalSweep:boolean;
}
/** Counts real named views, not source modules or preset combinations. Capabilities are opt-in. */
export function physicsModuleViews(moduleId:string):readonly PhysicsViewDescriptor[]{
    const simulations=getPhysicsSimulationSpecs(moduleId);
    if(simulations)return simulations.map(s=>({id:s.id,label:s.tab,kind:'simulation',directEdit:!!(s.drag||s.editing),eventPlayback:s.timeline===true,criticalSweep:!!s.critical}));
    const studios=moduleId==='physics-profile-machining'?generationSpecs:moduleId==='physics-machining-traces'?machiningSpecs:null;
    if(studios)return studios.map(s=>({id:s.id,label:s.tab,kind:'analytic',directEdit:!!s.drag,eventPlayback:false,criticalSweep:!!s.sweep}));
    if(moduleId==='mechanical-linkages')return MECHANICAL_LINKAGE_TABS.map(t=>({id:`mechanism:${t.id}`,label:t.label,kind:'analytic',directEdit:false,eventPlayback:false,criticalSweep:false}));
    const family=moduleId.replace(/^physics-/,'') as MechanicsFamilyId;
    if(moduleId.startsWith('physics-')&&mechanicsVariants[family])return mechanicsVariants[family].map((label,i)=>({id:`${family}:${i}`,label,kind:'simulation',directEdit:false,eventPlayback:false,criticalSweep:false}));
    return[{id:moduleId,label:moduleId,kind:'module',directEdit:false,eventPlayback:moduleId==='double-pendulum',criticalSweep:false}];
}

const originalMagnetic=chargedParticleSpecs.find(s=>s.id==='beam-magnetic-deflection')!;
export const magneticWorkbenchSpec:SimulationExhibitSpec={...originalMagnetic,timeline:true,warmup:0,recreateOn:['regime'],
    liveWhen:m=>m instanceof ChargedParticleModel,
    eventInspection:{key:'inspectEvent',filterKey:'inspectSpecies',events:(m,v)=>m instanceof FieldSequenceModel?currentMotionEvents(m).map(e=>({time:e.time,label:e.label})):beamInspectionEvents(m as ChargedParticleModel,v).map(e=>({time:e.time,label:e.label}))},
    atlas:{...originalMagnetic.atlas!,fixedValues:{...originalMagnetic.atlas!.fixedValues,regime:'beam'},description:originalMagnetic.atlas!.description+' 本图固定三质量束流模式；点击格同时恢复该模式。'},
    tasks:[...(originalMagnetic.tasks??[]).map(task=>({...task,sample:(context:Parameters<typeof task.sample>[0])=>context.model instanceof ChargedParticleModel?task.sample(context):{status:'unsupported' as const,progress:0,summary:'该目标检查三质量束流；可切回束流或选择有界磁场出口目标'}})),
        ...motionInvestigationTask('magnetic-window').map(task=>({...task,sample:(context:Parameters<typeof task.sample>[0])=>context.model instanceof FieldSequenceModel?task.sample(context):{status:'unsupported' as const,progress:0,summary:'该目标检查有界单粒子；可切换单粒子或选择三质量探测目标'}}))],
    presentation:{...originalMagnetic.presentation,title:'磁场改变方向，边界决定下一段运动',
        subtitle:'保留三质量束流，也可切换有界单粒子推演。',
        steps:[{title:'先比较质量，再比较边界',description:'原束流采用三种质量、相同电荷和入射速度，轻粒子半径更小。单粒子模式采用归一化正电质点 q/m=1，可选择矩形或圆形磁区；边界外继续匀速，不把场边界当实体墙。'},
            {title:'用真实事件回看入口与出口',description:'单粒子模式记录真实入出场事件，支持时间回放和同刻对照。原束流仍保持连续发射和实际落点统计；磁力垂直速度、纯磁段不做功，采用非相对论教学模型。'}]},
    schema:[...originalMagnetic.schema,{kind:'select',key:'regime',label:'观察方式',defaultValue:'beam',options:[{value:'beam',label:'原三质量束流'},{value:'bounded',label:'单粒子推演'}]},
        {kind:'select',key:'shape',label:'有界磁区形状',defaultValue:'rectangle',options:[{value:'rectangle',label:'矩形磁区'},{value:'circle',label:'圆形磁区'}]},
        {kind:'number',key:'angle',label:'单粒子入射角',defaultValue:15,minimum:-15,maximum:40,step:1,unit:'°'},
        {kind:'toggle',key:'repeat',label:'重复单粒子试验',defaultValue:true},{kind:'toggle',key:'showForces',label:'单粒子受力',defaultValue:false}],
    parameters:{...originalMagnetic.parameters,common:['regime','magnetic','launch','sourceMode','speed'],help:{...originalMagnetic.parameters.help,
        magnetic:{hint:'三质量束流实时改场并重新统计；有界单粒子按新初值重开',change:'live'},launch:{hint:'束流只改变后续发射；有界单粒子按新初值重开',change:'live'},
        regime:{hint:'保留原束流；单粒子模式可回看边界事件',change:'restart'},shape:{hint:'单粒子模式的真实场边界',change:'restart'},angle:{hint:'改变单粒子入射方向，重开试验',change:'restart'}}},
    create:v=>{if(v.regime==='bounded')return new FieldSequenceModel('magnetic-window',v);
        const m=new ChargedParticleModel('magnetic-deflection',v);if(v.sourceMode!=='pulse')for(let i=0;i<8640;i++)m.step(1/480);return m;},
    frame:(m,v)=>{if(m instanceof FieldSequenceModel){const s=finishMotionScene(fieldSequenceScene(m),m,v);s.readouts.push({label:originalMagnetic.presentation.readout,value:Math.abs(m.balanceError).toExponential(3)});return s;}return chargedParticleScene(m as ChargedParticleModel,v);},
    presets:[...(originalMagnetic.presets??[]).map(p=>({...p,values:{...p.values,regime:'beam'}})),{id:'beam',label:'原三束对照',hint:'质量不同，磁圆弧半径不同',values:{regime:'beam',sourceMode:'stream',continuous:true,spread:.006,magnetic:2.2,launch:3.8}},
        {id:'rectangle',label:'矩形边界',hint:'单粒子进入和离开矩形磁区',values:{regime:'bounded',shape:'rectangle',angle:15,magnetic:2.2,launch:3.8}},
        {id:'circle',label:'圆形边界',hint:'改变边界形状，再比较出口',values:{regime:'bounded',shape:'circle',angle:5,magnetic:2.2,launch:3.8}}],
};
const established:Readonly<Record<string,readonly SimulationExhibitSpec[]>>={
    'physics-motion-chains':motionChainSpecs,'physics-collision-devices':collisionDeviceSpecs,
    'physics-charged-particles':chargedParticleSpecs.map(s=>s.id===originalMagnetic.id?magneticWorkbenchSpec:s),
    'physics-optical-bench':opticalBenchSpecs,'physics-wave-field':waveFieldSpecs,
};
export const motionScenarioGroups=[
    {id:'relative',title:'相对运动与可动斜面',order:13,cover:'motion-chains'},
    {id:'constraints',title:'绳杆与支点变化',order:14,cover:'double-pendulum'},
    {id:'spring',title:'碰撞与弹性储能',order:6,cover:'collision-devices'},
    {id:'pulleys',title:'绳与滑轮',order:16,cover:'pulley-systems'},
    {id:'fields',title:'多阶段电磁运动',order:26,cover:'charged-particles'},
    {id:'induction',title:'电磁感应',order:27,cover:'induction-motion'},
    {id:'driven',title:'驱动与复杂节律',order:24,cover:'double-pendulum'},
] as const;
export function getPhysicsSimulationSpecs(moduleId:string):readonly SimulationExhibitSpec[]|undefined{
    if(established[moduleId])return established[moduleId];
    const family=moduleId.replace(/^physics-/,'') as MechanicsFamilyId;
    if(moduleId.startsWith('physics-')&&mechanicsVariants[family])return mechanicsSpecs(family);
    const group=motionScenarioGroups.find(g=>moduleId===`physics-scenarios-${g.id}`);
    return group?motionScenarioSpecs.filter((_s,i)=>motionScenarioEntries[i].group===group.id):undefined;
}
