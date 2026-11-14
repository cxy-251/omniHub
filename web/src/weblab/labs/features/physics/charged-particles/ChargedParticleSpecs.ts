import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import type { SimulationExhibitSpec } from '../../../templates/SimulationExhibitSpec';
import { studioPlayback,studioDisplayHelp } from '../../../templates/StudioParameters';
import { playbackHelp } from '../../../ui/experiment/ParameterPresentation';
import { ChargedParticleModel,type ChargedParticleKind } from './ChargedParticleModel';
import { chargedParticleScene } from './ChargedParticleScenes';
import {beamInspectionEvents,beamInquiryTasks,beamTrialAtlas} from './BeamInquiry';
const entries:readonly {kind:ChargedParticleKind;tab:string;title:string;subtitle:string;copy:readonly[string,string]}[]=[
    {kind:'electric-deflection',tab:'电场偏转',title:'同速入射，电场把轨迹展开',subtitle:'在两板间加速偏转，离开场区后继续沿出口方向匀速。',
        copy:['三种质量以相同速度进入匀强电场，电荷相同，轻粒子的加速度更大。碰到极板的粒子被吸收，右侧探测器只记录真正到达的位置。',
            '改变电场或入射速度，观察偏转与动能变化。紫色箭头是力、白色箭头是速度示意。模型使用归一化单位，不把它标成真实电子的尺寸或实验室电压。']},
    {kind:'magnetic-deflection',tab:'磁场偏转',title:'磁场改变方向，却不改变速率',subtitle:'相同电荷和初速度，不同质量生成不同半径的圆弧。',
        copy:['正电粒子沿水平方向进入垂直画面的磁场，受力始终与速度垂直。青色较重、金色居中、橙色较轻；同速时半径与质量成正比。',
            '局部匀强场采用解析洛伦兹推进，纯磁步不靠速度归一化伪造守恒。粒子真正回到左侧探测器后才增加落点计数；飞出观察窗单独计数，不偷偷绕回。']},
    {kind:'velocity-selector',tab:'速度选择器',title:'两种力抵消，只放行匹配的速度',subtitle:'青色慢束、金色中心束、橙色快束，共同经过交叉电磁场和狭缝。',
        copy:['电场力向上、磁场力向下；速度等于 E/B 时两者平衡。慢束和快束向相反侧偏转，可能撞极板或被狭缝挡住，并非所有粒子都会直通。',
            '分别调 E、B 和中心束速度，寻找金束直通的条件。狭缝有有限宽度，轻微偏差也可能通过；图中显示的是真实探测样本，不把示意束线当作已经发生的命中。']},
    {kind:'mass-spectrometer',tab:'质谱分离',title:'三束粒子，分出不同落点',subtitle:'同速进入磁场，质荷比决定弯曲半径。',
        copy:['左侧预选器的 E/B 与发射速度联动，先形成窄的同速束，再进入分析磁场。三种质量对应不同半径，回到竖直探测面的位置不同。',
            '调分析磁场或发射速度，观察峰位置移动。副图按真实到达位置累计，纵轴固定为每格 40 次，不把少量样本自动拉成饱满峰。忽略自场、辐射、相对论和束流碰撞。']},
];
export const chargedParticleSpecs:readonly SimulationExhibitSpec[]=entries.map(e=>{
    const selector=e.kind==='velocity-selector',electric=e.kind==='electric-deflection',round=!selector&&!electric;
    const schema:ParameterSchema=[
        ...(!round?[{kind:'number' as const,key:'electric',label:'电场强度',defaultValue:selector?4.8:1.9,minimum:selector?2:.4,maximum:selector?8:3,step:.1,decimals:1}]:[]),
        ...(!electric?[{kind:'number' as const,key:'magnetic',label:'磁场强度',defaultValue:selector?1.2:2.2,minimum:selector?.6:1.8,maximum:selector?2:3.6,step:.05,decimals:2}]:[]),
        {kind:'number',key:'launch',label:'发射速度',defaultValue:electric?4.5:selector?4:3.8,minimum:round?2.8:2.5,maximum:round?4.6:6,step:.1,decimals:1},
        {kind:'toggle',key:'continuous',label:'连续发射',defaultValue:true},
        {kind:'select',key:'sourceMode',label:'发射方式',defaultValue:'stream',options:[{value:'stream',label:'连续束流'},{value:'pulse',label:'单组三束 · 重置重发'}]},
        {kind:'select',key:'inspectSpecies',label:'事件按颜色筛选',defaultValue:'all',options:[{value:'all',label:'全部颜色'},{value:'0',label:'青束'},{value:'1',label:'金束'},{value:'2',label:'橙束'}]},
        {kind:'number',key:'inspectEvent',label:'检查真实事件',defaultValue:-1,minimum:-1,maximum:255,step:1,decimals:0},
        {kind:'number',key:'spread',label:'束流角展宽',defaultValue:selector?0:.006,minimum:0,maximum:.025,step:.001,decimals:3},...studioPlayback];
    return{id:`beam-${e.kind}`,tab:e.tab,timeline:true,displayOnly:['inspectSpecies','inspectEvent'],liveParameters:['electric','magnetic','launch','spread','continuous'],tasks:beamInquiryTasks(e.kind),atlas:beamTrialAtlas(e.kind),
        eventInspection:{key:'inspectEvent',filterKey:'inspectSpecies',events:(m,v)=>beamInspectionEvents(m as ChargedParticleModel,v).map(event=>({time:event.time,label:event.label}))},
        presets:electric?[{id:'pulse-low',label:'单组温和偏转',hint:'零角展宽，查看三质量全部穿场',values:{sourceMode:'pulse',continuous:false,spread:0,launch:4.8,electric:.8}},
            {id:'pulse-high',label:'单组强偏转',hint:'按真实极板和有限探测器截获，不补造峰',values:{sourceMode:'pulse',continuous:false,spread:0,launch:2.8,electric:2.8}},
            {id:'original',label:'原连续束流',hint:'保留原始条件和有限源宽',values:{sourceMode:'stream',continuous:true,spread:.006,launch:4.5,electric:1.9}}]:selector?[{id:'matched',label:'单组匹配选速',hint:'E/B=4，观察真实金束通行',values:{sourceMode:'pulse',continuous:false,spread:0,launch:4,electric:4.8,magnetic:1.2}},
                {id:'mismatch',label:'单组偏离匹配',hint:'保持同一有限狭缝，改变电场',values:{sourceMode:'pulse',continuous:false,spread:0,launch:4,electric:2.4,magnetic:1.2}},
                {id:'original',label:'原连续束流',hint:'默认中心束匹配，慢/快束按真实交点截获',values:{sourceMode:'stream',continuous:true,spread:0,launch:4,electric:4.8,magnetic:1.2}}]:[
                    {id:'pulse-resolved',label:'单组三质量',hint:'保留实际预选器（若存在），核对三个真实落点',values:{sourceMode:'pulse',continuous:false,spread:0,launch:3.8,magnetic:2.2}},
                    {id:'pulse-window',label:'检验有限量程',hint:'大半径可能先越出观察窗，不将其算作命中',values:{sourceMode:'pulse',continuous:false,spread:0,launch:4.6,magnetic:1.8}},
                    {id:'original',label:'原连续束流',hint:'默认场强、角展宽与有限源宽保留',values:{sourceMode:'stream',continuous:true,spread:.006,launch:3.8,magnetic:2.2}}],
        presentation:{title:e.title,subtitle:e.subtitle,observationDetails:true,readout:electric?'电功—动能误差':'磁步动能相对误差',compactPlotAspect:round?1.3:1.65,
        steps:[{title:'先看粒子如何经过装置',description:e.copy[0]},{title:'再看条件与真实落点',description:e.copy[1]}]},
        schema,parameters:{common:[electric?'electric':'magnetic','launch','sourceMode','continuous','speed'],help:{...studioDisplayHelp,speed:playbackHelp,
            magnetic:{hint:'只改变磁场；旧粒子继续运动，新条件重新累计落点',rangeLabels:['弱场','强场'],change:'live',color:'cyan'},
            electric:{hint:'电场可对粒子做功；选择器需要与磁场同时匹配',rangeLabels:['弱场','强场'],change:'live',color:'purple'},
            launch:{hint:'改变后续粒子的发射速度；质谱预选器会联动匹配',rangeLabels:['低速','高速'],change:'live',color:'amber'},
            continuous:{hint:'关闭仅停止新发射，在途粒子仍继续',change:'live'},
            sourceMode:{hint:'连续模式沿原发射节律；单组模式按新题设在零时刻各发射一种颜色，重置可重发',change:'restart'},
            inspectSpecies:{hint:'只筛选当前条件的真实事件，不改变粒子、参数或仿真时间',change:'live'},
            spread:{hint:'发射方向的有限角展宽，可能被狭缝截获',rangeLabels:['窄束','宽束'],change:'live'}}},
        warmup:18,timeUnit:'τ',create:v=>new ChargedParticleModel(e.kind,v),frame:(m,v)=>chargedParticleScene(m as ChargedParticleModel,v)};
});
