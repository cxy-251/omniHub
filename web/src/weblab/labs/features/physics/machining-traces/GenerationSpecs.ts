import type { ParametricStudioSpec } from '../../../templates/ParametricStudioSpec';
import { studioDisplayHelp,studioPlayback } from '../../../templates/StudioParameters';
import { playbackHelp } from '../../../ui/experiment/ParameterPresentation';
import { millingScene,planetaryScene,rackScene } from './GenerationScenes';
import { machiningInquirySpec } from './MachiningInquiry';
const help={...studioDisplayHelp,speed:playbackHelp};
const baseGenerationSpecs:readonly ParametricStudioSpec[]=[
    {id:'contour-milling',tab:'轮廓铣削',frame:millingScene,presentation:{title:'圆刀旋转，沿轮廓匀速进给',subtitle:'改变工件和刀径，刀心路径同步重算。',readout:'相切距离误差',compactPlotAspect:1.55,observationFirst:true,explanationStepHeight:120,
        steps:[{title:'先偏置，再进给',description:'橙色圆刀的中心位于工件外法线方向，偏置距离恰好等于刀具半径；紫线是刀心的完整路径。'},
            {title:'接触局部可以核验',description:'副图明确采用随接触点平移的局部坐标：白线长为刀半径，青箭头是切线，紫箭头是法线。主世界镜头保持固定；圆刀与轮廓相切，不模拟切削力或材料去除。'}]},
        schema:[{kind:'number',key:'power',label:'工件形状指数',defaultValue:4,minimum:2,maximum:6,step:.2,decimals:1},
            {kind:'number',key:'toolRadius',label:'刀具半径',defaultValue:.34,minimum:.18,maximum:.55,step:.01,decimals:2},...studioPlayback],
        presets:[{id:'ellipse',label:'椭圆工件',hint:'指数 2，连续变化的曲率',values:{power:2}},{id:'box',label:'圆角工件',hint:'指数 4，平缓侧面与圆角',values:{power:4}}],
        parameters:{common:['power','toolRadius','speed'],help:{...help,power:{label:'工件轮廓',hint:'2 为椭圆，指数增大后侧面变平',rangeLabels:['椭圆','更方正'],change:'live'},
            toolRadius:{label:'刀具大小',hint:'刀径变化会同步重算等距刀路',rangeLabels:['细刀','粗刀'],color:'amber',change:'live'}}}},
    {id:'rack-involute-envelope',tab:'齿条刀刃包络',frame:rackScene,presentation:{title:'直刀刃如何生成渐开线齿面',subtitle:'工件固定的局部坐标，观察包络而非切削贴图。',readout:'渐开线径向误差',compactPlotAspect:1.55,observationFirst:true,explanationStepHeight:120,
        steps:[{title:'同一把刀的不同位置',description:'紫色淡线是直刀刃在不同滚动参数下的位置。它们的包络就是青色齿面，当前接触点来自包络条件。'},
            {title:'局部镜头，固定不追踪',description:'主图放大一个齿面，小图显示完整齿轮。压力角会改变基圆与齿形；齿根过渡被简化，不作加工精度承诺。'}]},
        schema:[{kind:'number',key:'pressure',label:'压力角',defaultValue:20,minimum:20,maximum:30,step:.5,decimals:1,unit:'°'},...studioPlayback],
        parameters:{common:['pressure','speed','showHistory'],help:{...help,pressure:{label:'刀刃压力角',hint:'改变直刃倾斜、基圆半径和渐开线形状',rangeLabels:['20°','30°'],change:'live'}}}},
    {id:'open-planetary-gears',tab:'行星啮合与描线',frame:planetaryScene,presentation:{title:'齿轮既自转，也绕着另一只转',subtitle:'三个实际齿轮上的定点，持续写出复合轨迹。',readout:'节圆速度差',compactPlotAspect:1.55,observationFirst:true,explanationStepHeight:120,
        steps:[{title:'角速度不是分别编的',description:'行星轮的自转由太阳轮和行星架共同决定。节圆接触速度一致，齿数和相位一起约束每个齿轮。'},
            {title:'固定点，长轨迹',description:'三颗彩色点固定在对应齿轮上。副图对照青色描点与灰色轮心的纵坐标，展示最近三圈的解析参考，允许负输入角；这不是已记录历史，也不把一般转速比强行闭合为一圈。理想运动学，不宣称混沌。'}]},
        schema:[{kind:'number',key:'sunRatio',label:'太阳轮 / 行星架转速',defaultValue:-.27,minimum:-1.2,maximum:1.2,step:.01,decimals:2},...studioPlayback],
        presets:[{id:'fixed',label:'固定太阳轮',hint:'太阳轮不动，行星轮沿外侧滚动',values:{sunRatio:0}},{id:'weave',label:'反向织纹',hint:'两种转动叠加，轨迹更复杂',values:{sunRatio:-.27}},
            {id:'together',label:'同步转动',hint:'太阳轮与行星架同速，观察简化轨迹',values:{sunRatio:1}}],
        parameters:{common:['sunRatio','speed','showHistory'],help:{...help,sunRatio:{label:'太阳轮相对转速',hint:'负值反转，0 固定，1 与行星架同步',rangeLabels:['反转','正转'],color:'amber',change:'live'}}}},
];
export const generationSpecs=baseGenerationSpecs.map(machiningInquirySpec);
