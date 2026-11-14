import type { ParameterSchema,ParameterValues } from '../../../parameters/ParameterSchema';
import type { SimulationExhibitSpec } from '../../../templates/SimulationExhibitSpec';
import { studioPlayback,studioDisplayHelp } from '../../../templates/StudioParameters';
import { RelativeMotionModel } from '../relative-motion/RelativeMotionModel';
import { ConstraintMotionModel } from '../constraint-transitions/ConstraintMotionModel';
import { SpringCollisionModel } from '../spring-collisions/SpringCollisionModel';
import { PulleySystemModel } from '../pulley-systems/PulleySystemModel';
import { InductionMotionModel } from '../electromagnetic-induction/InductionMotionModel';
import { FieldSequenceModel } from '../charged-particles/FieldSequenceModel';
import { DrivenMotionModel } from '../driven-motion/DrivenMotionModel';
import { relativeScene,constraintScene,springScene,pulleyScene,inductionScene,fieldSequenceScene,drivenScene,finishMotionScene } from '../shared/MotionScenes';
import type { MotionScenario } from '../shared/MotionScenario';
import type { ExperimentScene } from '../../../animation/ExperimentScene';
import {motionInvestigationTask,motionInvestigationAtlas,currentMotionEvents} from '../shared/MotionInvestigation';

const num=(key:string,label:string,value:number,min:number,max:number,step:number,unit=''):ParameterSchema[number]=>
    ({kind:'number',key,label,defaultValue:value,minimum:min,maximum:max,step,decimals:step<.1?2:step<1?1:0,unit});
const choice=(key:string,label:string,options:readonly[ string,string ][],value=options[0][0]):ParameterSchema[number]=>
    ({kind:'select',key,label,defaultValue:value,options:options.map(([value,label])=>({value,label}))});
const mass=num('mass','质量比 / 负载质量',1,.4,3,.1),speed=num('launch','初速度',3.4,1,5,.1,' m/s'),stiff=num('stiffness','弹簧刚度',6,4,14,.5,' N/m');
const B=num('magnetic','磁场强度',1,.5,2,.05,' T'),R=num('resistance','回路总电阻',.5,.2,2,.05,' Ω'),m=num('mass','导体质量',.2,.1,.8,.05,' kg');
interface Entry {id:string;tab:string;group:string;title:string;copy:readonly[string,string];schema:ParameterSchema;common:string[];
    create(v:Readonly<ParameterValues>):MotionScenario;draw(m:MotionScenario):ExperimentScene;presets:readonly[ string,ParameterValues ][]}
const entries:readonly Entry[]=[
    {id:'cart-toss',tab:'车上抛接',group:'relative',title:'球离开车后，还能落回原来的窗吗？',
        copy:['金色小车按给定车速运动，红球带着对车的抛出速度离开。对地速度是两部分之和；球在空中不跟随车的制动。接收窗的判断使用同一时刻球与车的位置。',
            '先看匀速车上的竖直抛接，再打开制动或改变抛出角度。副图记录真实速率与能量；本页只判定回到窗口，不把撞上给定运动小车当作无损捕获。'],
        schema:[num('cart','小车初速度',2,.5,3,.1,' m/s'),num('launch','对车抛出速度',4,2.5,5,.1,' m/s'),num('angle','对车抛出角',90,65,115,1,'°'),num('brake','小车制动减速度',0,0,3,.1,' m/s²'),choice('frame','显示参考系',[['ground','地面参考系'],['cart','小车参考系']])],common:['cart','angle','brake'],
        create:v=>new RelativeMotionModel('cart-toss',v),draw:m=>relativeScene(m as RelativeMotionModel),presets:[['落回原窗',{cart:2,launch:4,angle:90,brake:0}],['小车刹车',{cart:2,launch:4,angle:90,brake:2}],['向前斜抛',{cart:2,launch:4,angle:70,brake:0}]]},
    {id:'river-crossing',tab:'渡河航向',group:'relative',title:'船头朝向和实际航线，是两件事',
        copy:['河水速度与船相对水的速度相加，得到船相对岸的速度。正对岸的红圈保持固定；相同船速下，垂直朝对岸通常用时最短，但会被水带向下游。',
            '把船头偏向上游以抵消漂移；水流太快时没有能抵消漂移并完成横渡的航向。模型规定均匀水流和对水船速，不计算船壳水动力或转向惯性。'],
        schema:[num('launch','船相对水速度',1.6,.8,2.4,.1,' m/s'),num('flow','水流速度',.8,0,2.6,.1,' m/s'),num('angle','船头航向',90,45,165,1,'°')],common:['angle','flow','launch'],
        create:v=>new RelativeMotionModel('river-crossing',v),draw:m=>relativeScene(m as RelativeMotionModel),presets:[['最短时间方向',{launch:1.6,flow:.8,angle:90}],['抵消下游漂移',{launch:1.6,flow:.8,angle:120}],['水流过强',{launch:1.2,flow:2,angle:150}]]},
    {id:'moving-wedge',tab:'可动斜面',group:'relative',title:'滑块向右，斜面为什么向左退？',
        copy:['滑块和斜面之间只有法向力，地面光滑。斜面并非固定背景，它承受反作用力并后退；水平总动量保持不变，两个物体的动能都计入能量。',
            '改变斜面质量和坡角，观察同一重力势能如何分配。到坡面端点后滑块自由飞行，斜面继续匀速；斜面只平动、不倾覆，滑块按质点处理。'],
        schema:[num('mass','斜面 / 滑块质量',3,1,6,.1),num('angle','坡面角度',30,20,35,1,'°')],common:['mass','angle'],
        create:v=>new RelativeMotionModel('moving-wedge',v),draw:m=>relativeScene(m as RelativeMotionModel),presets:[['轻斜面',{mass:1,angle:30}],['重斜面',{mass:6,angle:30}],['缓坡',{mass:3,angle:20}]]},
    {id:'peg-pendulum',tab:'摆绳碰钉',group:'constraints',title:'经过最低点，转动中心突然改变',
        copy:['固定钉位于原支点正下方。绳经过最低点并接触钉后，剩余绳长决定新的运动半径；球的位置、切向速度连续，张力和角速度会改变。',
            '对比低处固定钉与高处固定钉。球可能绕钉转圈，也可能张力先到零而进入松绳飞行；回到最低点时可恢复原支点。固定钉不随球或镜头移动。'],
        schema:[num('peg','支点到固定钉距离',1.2,.5,1.4,.05,' m'),num('angle','释放角',75,25,85,1,'°')],common:['peg','angle'],
        create:v=>new ConstraintMotionModel('peg-pendulum',v),draw:m=>constraintScene(m as ConstraintMotionModel),presets:[['往返摆动',{peg:.5,angle:35}],['松绳离轨',{peg:1.2,angle:75}],['绕钉整圈',{peg:1.4,angle:85}]]},
    {id:'string-rod',tab:'柔绳与刚杆',group:'constraints',title:'能到最高点，不一定能保持绷紧',
        copy:['金色质点由柔绳牵引，青色质点连接刚杆。相同长度、相同底部速度、相同重力；柔绳只能拉，刚杆还可以推，所以允许的运动不同。',
            '调到两种过顶临界速度之间，刚杆可以通过最高点，柔绳却先失去张力。松绳后按原速度飞行，至重新绷紧边界结束，不模拟之后的绳冲量；弯折线仅表示松弛。'],
        schema:[num('launch','底部发射速度',9.4,5,11,.1,' m/s')],common:['launch'],
        create:v=>new ConstraintMotionModel('string-rod',v),draw:m=>constraintScene(m as ConstraintMotionModel),presets:[['两者都返回',{launch:6}],['只有杆能过顶',{launch:9.4}],['两者均整圈',{launch:10.5}]]},
    {id:'spring-carts',tab:'碰撞弹簧双车',group:'spring',title:'一次碰撞，引出接连发生的运动',
        copy:['青车撞入红车，红车和金车由弹簧连接。碰撞按质量和恢复系数交换冲量，随后弹簧继续压缩与伸长，入射车还有可能再次追上红车。',
            '同时观察整体平移和内部振动。改变质量比、速度或软硬，比较一次撞击与追碰；轨道无摩擦，碰撞损失单独计热。固定观察边界表示本轮结束，不是反弹墙。'],
        schema:[speed,mass,stiff,num('restitution','碰撞恢复系数',1,.6,1,.05)],common:['launch','mass','stiffness'],
        create:v=>new SpringCollisionModel('spring-carts',v),draw:m=>springScene(m as SpringCollisionModel),presets:[['等质量弹性',{launch:3.4,mass:1,stiffness:6,restitution:1}],['重车耦合',{launch:4,mass:3,stiffness:10,restitution:1}],['碰撞有损',{launch:3.4,mass:1,stiffness:6,restitution:.65}]]},
    {id:'embedded-pendulum',tab:'嵌入摆',group:'spring',title:'碰撞损失与上摆储能，发生在两个阶段',
        copy:['质量 0.25 kg 的小球水平嵌入摆块。在最低点的短时碰撞中忽略重力冲量，保留水平动量；嵌入之后二者作为整体摆动。',
            '碰撞不能套机械能守恒，碰后的上摆才按机械能交换。调速度或摆块质量，观察损失热与最高摆角。小球嵌入采用点质量教学模型，不计算材料穿透过程。'],
        schema:[num('launch','入射速度',6.8,3,10,.1,' m/s'),num('mass','摆块质量',1.2,.5,2.5,.1,' kg')],common:['launch','mass'],
        create:v=>new SpringCollisionModel('embedded-pendulum',v),draw:m=>springScene(m as SpringCollisionModel),presets:[['轻摆块',{launch:6.8,mass:.6}],['重摆块',{launch:6.8,mass:2.4}],['高速入射',{launch:10,mass:1.2}]]},
    {id:'spring-recoil',tab:'弹簧释放反冲',group:'spring',title:'同一份弹性势能，怎样分给不同质量？',
        copy:['压缩弹簧同时推开两辆车，达到自然长度后与两车分离。质量不同的车速度不同，系统质心保持匀速；能量按方程分配，不预设平均分。',
            '可开启右侧固定挡板，观察外冲量如何改变总动量。挡板是真实固定边界；没有挡板时两车离开观察窗结束本轮。弹簧轻质、线性、无摩擦。'],
        schema:[mass,stiff,num('compression','初始压缩量',.8,.3,1.2,.05,' m'),{kind:'toggle',key:'wall',label:'右侧固定挡板',defaultValue:false},num('restitution','挡板恢复系数',1,.6,1,.05)],common:['mass','compression','wall'],
        create:v=>new SpringCollisionModel('spring-recoil',v),draw:m=>springScene(m as SpringCollisionModel),presets:[['等质量分离',{mass:1,compression:.8,wall:false}],['不同质量',{mass:3,compression:.8,wall:false}],['外部挡板',{mass:1,compression:1.1,wall:true}]]},
    ...(['table-pulley','moving-pulley','rope-release'] as const).map((kind,index):Entry=>({
        id:kind,tab:['桌面牵引','动滑轮倍速','落地松绳'][index],group:'pulleys',title:['悬挂物多重，才能带动物块？','自由端走两倍，负载只走一倍','悬挂物落地，台面物块并没有停'][index],
        copy:index===1?['蓝色动滑轮由两段绳支承，金色端点经过上方定滑轮。绳长约束让自由端向下时负载向上，位移量相差两倍；轮槽与绳段使用同一几何。','可选给定端速或给定端力。给定速度时外部装置维持运动；给定力时由负载质量决定加速度。拖金色端点可布置初态，轻绳轻滑轮、不计轴摩擦。']:
            ['台面物块和悬挂物由不可伸长的轻绳连接。静摩擦足够时保持静止；超过上限后由净外力共同加速。绳绷紧期间两端速度大小相等。','落地页中悬挂物在支承面完全非弹性停止，其动能转成热；台面物块继续滑行，绳变松。首版结束于松绳阶段，不模拟之后重新绷紧的冲击。'],
        schema:index===1?[num('mass','负载质量',1.2,.6,2,.1,' kg'),num('launch','自由端给定速度',.8,.3,1.2,.05,' m/s'),num('force','自由端给定拉力',7,3,12,.1,' N'),choice('drive','驱动方式',[['speed','给定端速'],['force','给定端力']]),num('offset','自由端初始位移',0,0,.6,.05,' m')]:
            [num('mass','悬挂物质量',.6,.1,1.5,.1,' kg'),num('friction','台面动摩擦系数',.2,.05,.6,.01),...(index===2?[num('height','悬挂物落地行程',1.3,.5,1.8,.05,' m')]:[])],
        common:index===1?['drive','launch','force']:['mass','friction','height'],create:v=>new PulleySystemModel(kind,v),draw:m=>pulleyScene(m as PulleySystemModel),
        presets:index===1?[['给定端速',{drive:'speed',launch:.8,mass:1.2}],['向上加速',{drive:'force',force:7,mass:1.2}],['向下运动',{drive:'force',force:4,mass:1.2}]]:
            [['摩擦平衡',{mass:.1,friction:.3}],['悬挂物牵引',{mass:.6,friction:.2}],['更快牵引',{mass:1.2,friction:.1}]],
    })),
    {id:'electric-magnetic-chain',tab:'多段电磁场',group:'fields',title:'每次入场，都会改变下一段的初始条件',
        copy:['从加速区到偏转区、无场间隙和磁场，速度由上一段真实末态传递。电场改变动能，磁场改变方向；每次穿越边界都标记入出时刻。',
            '调场宽、场强或入射角，比较实际探测位置。撞上偏转极板时保留入射瞬间，不计算吸收后的材料过程。各匀强段解析推进，采用归一化非相对论质点，忽略边缘场、自场和辐射。'],
        schema:[num('launch','入射速度',3.8,2.5,5,.1),num('electric','偏转电场',1.2,.3,5,.05),num('magnetic','分析磁场',.8,.4,1.4,.05),num('width','偏转区宽度',1.5,.6,1.8,.05),num('angle','入射角',0,-15,15,1,'°')],common:['electric','magnetic','width'],
        create:v=>new FieldSequenceModel('electric-magnetic-chain',v),draw:m=>fieldSequenceScene(m as FieldSequenceModel),presets:[['其他探测位置',{launch:3.8,angle:0,electric:1.2,magnetic:.8,width:1.5}],['撞上极板',{launch:2.5,angle:15,electric:5,magnetic:.8,width:1.8}],['目标探测窗',{launch:3.8,angle:0,electric:.3,magnetic:.5,width:.8}]]},
    {id:'switched-field',tab:'交变场注入',group:'fields',title:'初速相同，注入时刻不同，结局也不同',
        copy:['偏转区电场按规定周期换向。粒子进入时处在哪个相位，决定它先向上还是先向下加速；切换时位置和速度连续，加速度立即改变。',
            '用相同初速度比较不同注入相位，再观察离场后的自由飞行和静磁场轨迹。电源承担场切换所需能量；本页只计粒子受到的电场功。'],
        schema:[num('launch','发射速度',3.8,2.5,5,.1),num('electric','电场幅值',1.8,.5,3,.1),num('magnetic','后续磁场',.8,.4,1.4,.05),num('period','换向周期',1,.4,2,.05,' s'),num('phase','注入相位',0,0,.95,.05,' 周'),num('width','电场区宽度',1.5,.8,1.8,.05)],common:['phase','period','electric'],
        create:v=>new FieldSequenceModel('switched-field',v),draw:m=>fieldSequenceScene(m as FieldSequenceModel),presets:[['正半周注入',{phase:0,period:1}],['负半周注入',{phase:.5,period:1}],['场内多次换向',{phase:.25,period:.4}]]},
    ...(['induction-rod','induction-loop','two-conducting-rods'] as const).map((kind,index):Entry=>({id:kind,tab:['导体棒感应','线框进出磁区','双杆感应'][index],group:'induction',
        title:['拉动导体棒，运动会被电流反过来影响','进入、全入、离开，电流为何消失又反向？','电流取决于两杆的相对速度'][index],
        copy:index===0?['导体棒、导轨与电阻组成回路，运动产生感应电动势。电流又让棒受安培力，外力功分成动能与焦耳热；恒力下逐渐接近终端速度。','默认宽幅装置 l=1.5 m、m=1.8 kg、F=2.7 N，终速 0.6 m/s。高中参考预设采用 l=0.5 m、m=0.2 kg、F=0.3 N，终速和时间常数相同；R=0.5 Ω、B=1 T。忽略自感、电容与辐射。']:
            index===1?['线框穿过有限匀强磁场时，磁通由实际重叠面积计算。足够宽的磁区允许全框入场后电流为零；继续离开时，磁通变化方向反过来。','改变初速与框宽，观察能否完全穿出。初速不足时可能仅进入一部分后渐慢；显示低速观察阈值，不把指数衰减说成有限时刻精确停止。集中电阻，忽略自感。']:
            ['两杆都在同一匀强静磁场中，与轨道围成回路。两杆速度差决定电流，安培力在两杆上方向相反，较快者减速、较慢者加速。','系统水平合磁力为零，动量保持，减少的动能成为焦耳热。实际杆接近机械接触前结束本轮；没有把相遇后的碰撞假装包含在电路模型里。'],
        schema:[index===0?B:num('magnetic','磁场强度',.5,.5,2,.05,' T'),index===0?R:num('resistance','回路总电阻',2,.2,2,.05,' Ω'),index===0?num('mass','导体质量',1.8,.1,2,.05,' kg'):m,
            num('length','导体有效长度',index===0?1.5:1.2,.5,1.5,.05,' m'),...(index===0?[num('force','外部拉力',2.7,.1,3,.05,' N'),num('launch','给定匀速',.6,.2,1.2,.05,' m/s'),choice('drive','驱动方式',[['force','恒力牵引'],['uniform','给定匀速'],['incline','重力斜轨']])]:
            index===1?[num('launch','入射速度',3.2,.5,4,.1,' m/s'),num('width','线框宽度',1.2,.6,1.8,.05,' m'),num('fieldWidth','磁区宽度',2,.8,2.8,.1,' m')]:
            [num('launch','红杆初速度',.9,.3,2,.05,' m/s'),num('other','青杆初速度',.1,0,1,.05,' m/s'),num('otherMass','青杆质量',.4,.1,.8,.05,' kg')])],
        common:index===0?['force','resistance','drive']:index===1?['launch','width','fieldWidth']:['launch','other','resistance'],
        create:v=>new InductionMotionModel(kind,v),draw:m=>inductionScene(m as InductionMotionModel),
        presets:index===0?[['宽幅恒力装置',{drive:'force',force:2.7,length:1.5,magnetic:1,resistance:.5,mass:1.8}],['高中参考',{drive:'force',force:.3,length:.5,magnetic:1,resistance:.5,mass:.2}],['给定匀速',{drive:'uniform',launch:.6,length:1.5,mass:1.8}]]:
            index===1?[['完全穿出',{launch:4,magnetic:.5,resistance:2}],['部分进入渐停',{launch:.8,magnetic:1.5,resistance:.3}],['窄磁区',{launch:3,magnetic:.5,resistance:2,fieldWidth:.8,width:1.8}]]:
            [['趋向共速',{launch:.9,other:.1,magnetic:.5,resistance:2}],['开始就共速',{launch:.7,other:.7}],['较强磁耦合',{launch:1.2,other:.1,magnetic:1,resistance:1}]],
    })),
    {id:'impact-oscillator',tab:'碰撞限位振子',group:'driven',title:'驱动、弹簧与限位，交织出不同节律',
        copy:['滑块受弹簧力、阻尼和周期外力，碰到右侧固定挡块后按恢复系数反弹。持续运动由外部驱动供能，碰撞和阻尼分别耗散。',
            '调挡块位置与驱动频率，比较不碰撞、间歇碰撞和密集碰撞；同相位采样来自真实演化。复杂外观并不自动证明混沌，本页不声称所有预设都有正 Lyapunov 指数。'],
        schema:[num('frequency','驱动角频率',2.6,1.5,4,.05,' rad/s'),num('stop','右侧限位位置',.6,.2,1.3,.05,' m'),num('force','驱动力幅值',3,1,5,.1,' N'),num('stiffness','弹簧刚度',8,6,14,.5,' N/m'),num('damping','阻尼系数',.08,.02,.3,.01,' kg/s'),num('restitution','碰撞恢复系数',.85,.6,1,.05)],common:['stop','frequency','force'],
        create:v=>new DrivenMotionModel('impact-oscillator',v),draw:m=>drivenScene(m as DrivenMotionModel),presets:[['远挡块',{stop:1.3,frequency:2,force:1}],['间歇接触',{stop:.6,frequency:2.6,force:3}],['近挡块强驱动',{stop:.2,frequency:3.2,force:5}]]},
    {id:'variable-length-swing',tab:'变长秋千',group:'driven',title:'同样改变摆长，选对时机才能荡高',
        copy:['用给定的连续摆长变化描述理想变长摆。径向速度和角向速度都计入动能，绳张力乘收放绳速度给出外部驱动功率；能量增加有明确来源。',
            '比较不同收放相位的角幅演化。该教学模型不包含人体站蹲机制；只适用于正摆长和张力非负的范围，张力条件失效便明确结束本轮。'],
        schema:[num('phase','变长驱动相位',0,0,.95,.05,' 周'),num('amplitude','相对变长幅度',.06,.01,.1,.01),num('frequency','变长角频率',4.6,3.5,5.5,.05,' rad/s'),num('angle','初始摆角',45,25,65,1,'°')],common:['phase','amplitude','frequency'],
        create:v=>new DrivenMotionModel('variable-length-swing',v),draw:m=>drivenScene(m as DrivenMotionModel),presets:[['同相驱动',{phase:0,amplitude:.06,frequency:4.6}],['相位相反',{phase:.5,amplitude:.06,frequency:4.6}],['小幅收放',{phase:.25,amplitude:.02,frequency:4.6}]]},
];
export const motionScenarioEntries=entries;
export const motionScenarioSpecs:readonly SimulationExhibitSpec[]=entries.map(e=>({id:`scenario-${e.id}`,tab:e.tab,timeline:true,timeUnit:e.group==='fields'?'τ':'s',displayOnly:['frame','inspectEvent'],
    tasks:motionInvestigationTask(e.id),atlas:motionInvestigationAtlas(e.id,e.schema,e.create),
    eventInspection:{key:'inspectEvent',events:m=>currentMotionEvents(m as MotionScenario&{kind:string})},
    presentation:{title:e.title,subtitle:'布置初态，沿事件推演，再比较不同结局。',readout:e.id==='river-crossing'?'对岸漂移':'能量平衡误差',compactPlotAspect:1.65,compactObservationHeight:116,compactControlsHeight:176,observationDetails:true,
        steps:[{title:'装置如何运动',description:e.copy[0]},{title:'改变条件，验证结局',description:e.copy[1]}]},
    schema:[...e.schema,{kind:'toggle',key:'repeat',label:'重复试验',defaultValue:true},{kind:'toggle',key:'showForces',label:'选中对象受力',defaultValue:false},
        {kind:'toggle',key:'showPlot',label:'主图切为观测曲线',defaultValue:false},
        {kind:'toggle',key:'showInquiry',label:'显示对象关系与事件快照',defaultValue:true},
        {kind:'number',key:'inspectEvent',label:'本轮事件序号 · −1 为最近',defaultValue:-1,minimum:-1,maximum:255,step:1,decimals:0},...studioPlayback],
    parameters:{common:[...e.common,'showPlot','speed'],help:{...studioDisplayHelp,...Object.fromEntries(e.schema.map(p=>[p.key,{hint:p.description??'改变题设并暂停在新初态，按运行开始推演',change:'restart'}])),
        frame:{hint:'只改变显示参考系；物理状态、时间和对地账本保持不变',change:'live'},speed:{hint:'改变播放倍率，物理步长保持不变',change:'live'},repeat:{hint:'明确结束后重新释放；关闭后保留末态',change:'live'},
        showInquiry:{hint:'白环关联当前对象与独立公式核对；紫色空心环明确表示已记录事件，不是未来轨迹',change:'live'},
        inspectEvent:{hint:'只检查本轮记录，超出时显示尚无记录；不会改动时间或状态，真正回看使用时间轴',change:'live',rangeLabels:['最近事件','指定事件']},
        showForces:{hint:'力来自当前模型，碰撞用时间轴看前后态',change:'live'},showPlot:{hint:'紧凑屏幕也可查看完整真实采样曲线',change:'live'}}},
    presets:[...e.presets.map(([label,values],i)=>({id:`reference-${i}`,label,hint:`参考条件 ${i+1}：从相同装置验证不同过程`,values})),
        ...(e.id==='spring-carts'?[{id:'verified-recollision',label:'软簧重车 · 真实追碰',hint:'重车与较软弹簧让回程追上入射车；可在事件时间轴检查三次真实接触',values:{mass:3,launch:5,stiffness:4,restitution:1}}]:[])],
    create:e.create,frame:(m,v)=>finishMotionScene(e.draw(m as MotionScenario),m as MotionScenario,v),
    drag:(id,p):ParameterValues=>id==='inspect'?{showForces:true}:e.id==='moving-pulley'?{offset:Math.max(0,Math.min(.6,1.4-p.y))}:{},
}));
