import type { SimulationExhibitSpec } from '../../../templates/SimulationExhibitSpec';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import { studioPlayback, studioDisplayHelp } from '../../../templates/StudioParameters';
import { playbackHelp } from '../../../ui/experiment/ParameterPresentation';
import { CollisionDeviceModel, type CollisionDeviceKind } from './CollisionDeviceModel';
import { collisionDeviceScene } from './CollisionDeviceScenes';
import {deviceInquiryTasks,inspectedDeviceContacts,contactNames} from './CollisionDeviceInquiry';
const parts:readonly {kind:CollisionDeviceKind;tab:string;title:string;subtitle:string;steps:readonly[string,string]}[]=[
    {kind:'peg-array',tab:'障碍阵列',title:'一片障碍，让相近路线不断分流',subtitle:'球间交换速度，固定圆柱改变方向，长期结果来自连续接触事件。',
        steps:['球与球按真实质量和法向相对速度交换冲量，静止障碍不提供能量。颜色用于追踪个体；没有每帧随机改方向，也没有自动补速。',
            '副图记录真实接触位置与入射法向速率，而非预制分布。默认完全弹性，球群持续运动；降低恢复系数会耗散，允许系统逐渐衰减。']},
    {kind:'rotating-paddle',tab:'旋转拨片',title:'转动的边界，会向小球做功',subtitle:'同一根拨片的不同接触点速度不同，碰后球速也随之改变。',
        steps:['白色拨片绕固定轴由电机持续转动。接触点速度为 ω×r，在该点的相对速度上计算反射；球接近轴心和接近端部会得到不同冲量。',
            '副图对照实测总能与“初能＋电机功−耗散热”。装置不是孤立系统，能量增加来自电机；改转速实时生效，参考轴不跟随画面漂移。']},
    {kind:'impact-pendulum',tab:'摆锤碰撞',title:'一次碰撞，把运动交给摆锤',subtitle:'球群与摆锤共享冲量；摆角变化继续影响下一次相遇。',
        steps:['这是竖直平面中的重力系统。摆锤质量和长度固定，碰撞同时改变小球速度与摆角速度，按转动惯量计算，不能把摆锤当作无限重静墙。',
            '副图分别记录球群能量与摆锤能量，占同一初始能量的比例。完全弹性默认不损失碰撞动能；支点受外力，系统总线动量不能当作守恒量。']},
    {kind:'piston-chamber',tab:'移动活塞',title:'腔室在呼吸，粒子能量也在改变',subtitle:'粒子撞向迎面活塞时增速，追赶退行活塞时减速。',
        steps:['右壁按明确的余弦行程运动，碰撞在真实壁速上求解，满足 v后 = 2v壁 − v前（完全弹性）。固定左壁与上下壁不做功。',
            '副图是一条条实际活塞接触的“腔宽—冲量”散点，不把单次冲量冒充热力学压强。外功和总能变化分别记录；不假装模拟了三维气体。']},
];
export const collisionDeviceSpecs:readonly SimulationExhibitSpec[]=parts.map(p=>({
    id:`apparatus-${p.kind}`,tab:p.tab,timeline:true,liveParameters:['motor','restitution'],displayOnly:['inspectContact','contactFilter'],tasks:deviceInquiryTasks(p.kind),
    eventInspection:{key:'inspectContact',filterKey:'contactFilter',events:(m,v)=>inspectedDeviceContacts(m as CollisionDeviceModel,v).map(c=>({time:c.time,label:contactNames[c.kind]+'接触'}))},
    presentation:{title:p.title,subtitle:p.subtitle,readout:'能量平衡误差',observationDetails:true,
        steps:[{title:'看清边界如何施力',description:p.steps[0]},{title:'核对真实接触与能量',description:p.steps[1]}]},
    schema:[{kind:'number',key:'count',label:'小球数量',defaultValue:p.kind==='impact-pendulum'?8:12,minimum:4,maximum:18,step:1,decimals:0},
        {kind:'number',key:'launch',label:'初始速率',defaultValue:3.6,minimum:1.5,maximum:6,step:.1,decimals:1,unit:' m/s'},
        ...(p.kind==='rotating-paddle'||p.kind==='piston-chamber'?[{kind:'number',key:'motor',label:'电机角速度',defaultValue:1.1,minimum:.25,maximum:2,step:.05,decimals:2,unit:' rad/s'}]:[]),
        ...(p.kind==='piston-chamber'?[{kind:'number',key:'amplitude',label:'活塞半行程',defaultValue:.6,minimum:.2,maximum:.8,step:.05,decimals:2,unit:' m'}]:[]),
        {kind:'number',key:'restitution',label:'恢复系数',defaultValue:1,minimum:.85,maximum:1,step:.01,decimals:2},
        {kind:'select',key:'contactFilter',label:'接触观察范围',defaultValue:'signature',options:[{value:'signature',label:'本装置定义接触'},{value:'all',label:'全部真实接触'}]},
        {kind:'number',key:'inspectContact',label:'接触记录序号',defaultValue:-1,minimum:-1,maximum:239,step:1,decimals:0},...studioPlayback.filter(d=>d.key!=='showGuides')] as ParameterSchema,
    parameters:{common:['count',...(p.kind==='rotating-paddle'||p.kind==='piston-chamber'?['motor']:['launch']),'speed'],help:{
        ...studioDisplayHelp,speed:playbackHelp,count:{hint:'重新布置球群，固定种子便于对照，不更改旧实验',rangeLabels:['稀疏','密集'],change:'restart'},
        launch:{hint:'改变释放时的真实速度，重新开始球群',rangeLabels:['低速','高速'],change:'restart'},
        motor:{hint:'外部电机持续提供或吸收能量；实时改变边界速度',rangeLabels:['慢','快'],change:'live',color:'cyan'},
        amplitude:{hint:'按新行程重开，固定主相机不随腔宽缩放',rangeLabels:['短行程','长行程'],change:'restart'},
        contactFilter:{hint:'先筛选障碍/拨片/摆锤/活塞的定义接触，再按真实时间选择；不改运动或接触规则',change:'live'},
        inspectContact:{hint:'以具名事件选择替代抽象序号滑块；快照与时间轴回看分开',change:'live'},
        restitution:{hint:'1 为完全弹性；小于 1 会逐步衰减，不自动补速',rangeLabels:['耗散','无损'],change:'live'}}},
    warmup:1.2,create:values=>new CollisionDeviceModel(p.kind,values),frame:(m,v)=>collisionDeviceScene(m as CollisionDeviceModel,v),
}));
