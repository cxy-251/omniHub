import type { ParameterSchema,ParameterValues } from '../../../parameters/ParameterSchema';
import type { SimulationExhibitSpec } from '../../../templates/SimulationExhibitSpec';
import { studioPlayback, studioDisplayHelp } from '../../../templates/StudioParameters';
import { playbackHelp } from '../../../ui/experiment/ParameterPresentation';
import { MotionChainModel, type MotionChainKind } from './MotionChainModel';
import { motionChainScene } from './MotionChainScenes';
import {chainInquiryTask,chainEvents} from './MotionChainInquiry';
import type {ExperimentTaskReport} from '../../../animation/ExperimentTask';

const number=(key:string,label:string,value:number,min:number,max:number,step:number,unit=''):ParameterSchema[number]=>
    ({kind:'number',key,label,defaultValue:value,minimum:min,maximum:max,step,decimals:step<.1?2:step<1?1:0,unit});
const repeat:ParameterSchema=[{kind:'toggle',key:'repeat',label:'重复释放',defaultValue:true}];
const entries:readonly {kind:MotionChainKind;tab:string;title:string;subtitle:string;copy:readonly[string,string];schema:ParameterSchema;common:string[]}[]=[
    {kind:'belt-spring',tab:'带面—斜面—弹簧',title:'加速、滑落，再把动能交给弹簧',subtitle:'电机输入、重力势能、弹性势能与摩擦热在同一装置中转换。',
        copy:['青色带面有真实运动速度；摩擦由质点与带面的相对速度决定。离开带面后沿同一光滑斜面进入紫色弹簧区，反弹后还能重新接触带面。',
            '观察副图中动能与弹性势能的交替，以及电机累计功。14 秒为一次明确的重复试验；关闭重复后保留本轮末态。球仅表示质点，不计算滚动惯量。'],
        schema:[number('belt','带面速度',3.5,1,6,.1,' m/s'),number('stiffness','弹簧刚度',14,8,28,1,' N/m'),number('friction','带面摩擦系数',.22,.08,.5,.01),number('incline','斜面角度',20,12,28,1,'°'),
            {kind:'select',key:'direction',label:'电机方向',defaultValue:'forward',options:[{value:'forward',label:'顺坡'},{value:'reverse',label:'逆坡'},{value:'switch',label:'7 s 后反向'}]}],common:['belt','direction','stiffness']},
    {kind:'sliding-board',tab:'滑块—木板',title:'摩擦同时改变两件物体的速度',subtitle:'地面光滑；滑块与木板交换动量，并把相对运动转化为热。',
        copy:['红色滑块进入黄色木板，接触摩擦对两者大小相等、方向相反。摩擦足够时两条速度线靠拢；滑块先到板边则失去支撑，进入自由落体。',
            '调初速度或摩擦，比较“共同匀速”和“滑出木板”。副图两条速度使用同一刻度，水平总动量可核验；木板按不转动的平动模型处理。到观察区终点后，重复器重新释放。'],
        schema:[number('launch','滑块初速度',4.5,2,7,.1,' m/s'),number('friction','接触摩擦系数',.25,.08,.65,.01),number('mass','木板 / 滑块质量',3,1,6,.1),number('travel','初态距板边可滑行程',3.1,2.2,4.5,.0001,' m')],common:['launch','travel','mass']},
    {kind:'loop-release',tab:'圆轨道脱离',title:'支持力降到零，圆周运动就结束了',subtitle:'同一圆轨道，低速往返、中速离轨、高速整圈，分界来自接触条件。',
        copy:['轨道只向圆内推质点，不能向外拉。青球受约束运动，支持力降到零时标出黄色离轨点，随后按原切向速度和重力飞行。',
            '拖动底部黄色速度箭头，或调发射速度，对比三种结果。副图读取支持力和速率；圆心与轨道始终固定。落到下方收集区才开始下一次试验，整圈运动不假装混沌。'],
        schema:[number('launch','底部发射速度',7.1,3,10.5,.1,' m/s')],common:['launch']},
    {kind:'projectile-catch',tab:'抛体接轨',title:'从自由飞行，切换到轨道滑行',subtitle:'落点由初速度决定；接轨会消去法向速度，而不是无损转弯。',
        copy:['青色质点从发射器斜抛，只有从上方落到右侧轨道才会接入。接触后变为红色，保留切向速度并沿光滑斜面下滑；未接入的质点落到下方观察边界。',
            '拖动黄色发射箭头可同时改变速度和角度，暂停时也立即更新初态。副图显示接轨瞬间的动能损失；这是法向完全非弹性接触，不把损失能量偷偷补回来。'],
        schema:[number('launch','发射速度',7.8,5,10,.1,' m/s'),number('angle','发射角度',20,5,45,1,'°'),number('target','轨道水平偏移',0,-.8,.8,.05,' m'),number('railAngle','坡面转角修正',0,-6,6,.5,'°')],common:['launch','angle','target']},
];
export const motionChainSpecs:readonly SimulationExhibitSpec[]=entries.map(e=>({
    id:`motion-${e.kind}`,tab:e.tab,timeline:true,displayOnly:['inspectEvent'],presentation:{title:e.title,subtitle:e.subtitle,readout:e.kind==='sliding-board'?'水平动量':'能量平衡误差',observationDetails:true,
        steps:[{title:'沿着事件链观察',description:e.copy[0]},{title:'改变条件，对照结果',description:e.copy[1]}]},
    eventInspection:{key:'inspectEvent',events:m=>chainEvents(m as MotionChainModel)},
    critical:e.kind==='sliding-board'?{key:'travel',label:'共速所需相对行程',value:v=>Number(v.launch)**2/(2*Number(v.friction)*9.81*(1+1/Number(v.mass))),sweepRange:[2.8,3.3],duration:7}:
        e.kind==='loop-release'?{key:'launch',label:'保持整圈的临界底速',value:()=>Math.sqrt(5*9.81*1.7),sweepRange:[8.8,9.5],duration:8}:undefined,
    atlas:e.kind==='sliding-board'?{id:'board-speed-travel',version:2,duration:7,
        x:{key:'launch',label:'滑块初速 / m·s⁻¹',minimum:2,maximum:6.8,samples:17},
        y:{key:'travel',label:'初态可滑行程 / m',minimum:2.2,maximum:4.48,samples:13},
        create:v=>new MotionChainModel('sliding-board',{...v,repeat:false}),outcome:model=>{const m=model as MotionChainModel;
            if(m.phase==='共同匀速')return{kind:0,label:'先共速，留在板上',measure:m.vx};
            if(m.events.some(e=>e.label.includes('失去支撑')))return{kind:1,label:'先到板边，滑出',measure:m.vx};return null;}}:e.kind==='projectile-catch'?{
                id:'projectile-real-contact',version:1,duration:4,fixedValues:{repeat:false},description:'实际抛物线与轨道偏置边界求交；关闭重复释放；其他轨道条件保持当前值',
                x:{key:'launch',label:'发射速度 / m·s⁻¹',minimum:5,maximum:10,samples:11},y:{key:'angle',label:'发射角度 / °',minimum:5,maximum:45,samples:9},
                create:v=>new MotionChainModel('projectile-catch',v),outcome:model=>{const m=model as MotionChainModel;if(m.events.some(e=>e.trial===m.trial&&e.label.startsWith('接轨：')))return{kind:0,label:'发生真实接轨',measure:m.impactLoss};return m.finished?{kind:1,label:'本轮未接轨'}:null;}}:undefined,
    tasks:[...(e.kind==='sliding-board'?[{id:'short-board-stick',label:'短板上先共速',description:'将初态可滑行程调至 3 m 以内，再调整初速和摩擦，使滑块先与木板共速、没有滑出。判定来自真实运行，不会替你修改条件。',sample:({model,values}:Parameters<NonNullable<SimulationExhibitSpec['tasks']>[number]['sample']>[0]):ExperimentTaskReport=>{
        const m=model as MotionChainModel;if(Number(values.travel)>3)return{status:'available',progress:0,summary:'先把初态可滑行程调至 3 m 以内'};
        const events=m.events.filter(e=>e.trial===m.trial);
        if(events.some(e=>e.label.includes('失去支撑')))return{status:'failed',progress:0,summary:'本次先滑出；可减小初速或增大摩擦'};
        if(events.some(e=>e.label==='共同匀速'))return{status:'passed',progress:1,summary:'本轮已先共速，没有滑出'};
        return{status:'running' as const,progress:1-Math.abs(m.vx-m.boardV)/Math.max(.001,Number(values.launch)),summary:'正在比较共速与到达板边的先后'};}}]:[]),...chainInquiryTask(e.kind)],
    schema:[...e.schema,...repeat,...studioPlayback.filter(d=>d.key!=='showGuides'),{kind:'toggle',key:'showPlot',label:'主图切为观测曲线',defaultValue:false},
        {kind:'toggle',key:'showInquiry',label:'显示对象关系与事件快照',defaultValue:true},{kind:'number',key:'inspectEvent',label:'本轮事件序号 · −1 为最近',defaultValue:-1,minimum:-1,maximum:255,step:1,decimals:0}],parameters:{common:[...e.common,'showPlot','repeat','speed'],help:{...studioDisplayHelp,speed:playbackHelp,
        showInquiry:{hint:'白环关联当前对象，紫环明确表示已经记录的事件时刻，不伪造未来轨迹',change:'live'},
        inspectEvent:{hint:'只检查本轮记录，不推进物理时间；真正回看用时间轴，超出时显示缺失',rangeLabels:['最近事件','指定记录'],change:'live'},
        showPlot:{hint:'紧凑屏幕可切换主图为完整速度或支持力曲线',change:'live'},
        repeat:{hint:'收集或本轮结束后明确重新释放；关闭后保留终点',change:'live'},
        direction:{hint:'改变带面真实运动方向；7 s 换向属于外部电机驱动',change:'restart'},
        travel:{hint:'从滑块初态到右边缘的相对行程，判定共速与滑出的竞争',change:'restart',rangeLabels:['短板','长板'],color:'amber'},
        target:{hint:'移动接轨装置，观察是否命中',change:'restart'},railAngle:{hint:'在原坡面角度上转动，重新释放',change:'restart'},
        launch:{hint:e.kind==='loop-release'||e.kind==='projectile-catch'?'改变初始条件并重新释放；黄色箭头也可直接拖动':'改变滑块初速度并重新释放，木板从静止开始',rangeLabels:['低速','高速'],change:'restart',color:'amber'},
        angle:{hint:'改变抛出方向并重新释放',rangeLabels:['平抛方向','向上抛'],change:'restart'},
        belt:{hint:'带面电机的真实速度；计入外部驱动功',rangeLabels:['慢带面','快带面'],change:'restart',color:'cyan'},
        stiffness:{hint:'同一压缩量下的弹簧推力',rangeLabels:['软','硬'],change:'restart',color:'purple'},
        friction:{hint:'增大接触摩擦，也增大滑移耗散',rangeLabels:['光滑','粗糙'],change:'restart'},
        mass:{hint:'木板越重，同样冲量引起的速度变化越小',rangeLabels:['轻板','重板'],change:'restart'},
        incline:{hint:'改变重力沿轨道方向的分量',rangeLabels:['缓坡','陡坡'],change:'restart'}}},
    presets:e.kind==='sliding-board'?[{id:'leave',label:'先滑出',hint:'板边先到，相对速度仍未消失',values:{launch:4,friction:.2,mass:3,travel:2.8}},
        {id:'critical',label:'临界到边',hint:'共速点与板边几乎重合',values:{launch:4,friction:.2,mass:3,travel:3.0581}},
        {id:'together',label:'先共速',hint:'相对滑动消失后仍留在板上',values:{launch:4,friction:.2,mass:3,travel:3.3}}]:e.kind==='loop-release'?[{id:'return',label:'低速往返',hint:'支持力始终非负，尚未到顶就返回',values:{launch:4}},
        {id:'detach',label:'中速离轨',hint:'上半圈支持力先降到零',values:{launch:7.1}},
        {id:'loop',label:'高速整圈',hint:'顶部仍有足够向心速度',values:{launch:10}}]:undefined,
    create:values=>new MotionChainModel(e.kind,values),frame:(m,v)=>motionChainScene(m as MotionChainModel,v),
    drag:e.kind==='loop-release'?(id,p):ParameterValues=>id==='launch'?({launch:Math.max(3,Math.min(10.5,(p.x+.5)*3))}):{}:
        e.kind==='projectile-catch'?(id,p):ParameterValues=>{if(id!=='launch')return{};const dx=Math.max(.1,p.x+4.6),dy=p.y-.8;
            return{launch:Math.max(5,Math.min(10,Math.hypot(dx,dy)/.28)),angle:Math.max(5,Math.min(45,Math.atan2(dy,dx)*180/Math.PI))};}:undefined,
}));
