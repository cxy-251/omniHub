import type { ParametricStudioSpec } from '../../../templates/ParametricStudioSpec';
import { studioPlayback,studioDisplayHelp } from '../../../templates/StudioParameters';
import { playbackHelp } from '../../../ui/experiment/ParameterPresentation';
import { cutterScene,inversorScene,trammelScene } from './MachiningScenes';
import { machiningInquirySpec } from './MachiningInquiry';

const help={...studioDisplayHelp,speed:playbackHelp};
const baseMachiningSpecs:readonly ParametricStudioSpec[]=[
    {id:'reuleaux-cutter',tab:'圆角方孔旋刀',presentation:{title:'旋转三角，描出近方轮廓',subtitle:'恒宽刀具的浮动中心与真实圆角扫掠。',readout:'横向宽差',compactPlotAspect:1.55,observationFirst:true,explanationStepHeight:120,
        steps:[{title:'宽度固定，中心不固定',description:'无论刀具转到哪个角度，横向和纵向宽度都等于导向框边长。支架固定，刀具中心按约束平移。'},
            {title:'方形不是贴图',description:'青线来自刀尖的真实轨迹；角部仍是圆角。副图分行显示中心 x、y，固定中心不能满足这两组恒宽约束。完整曲线是当前尺寸的解析参考，不是尚未发生的历史。'}]},
        schema:[{kind:'number',key:'width',label:'刀具 / 导框宽度',defaultValue:3.8,minimum:2.4,maximum:4.2,step:.1,decimals:1},...studioPlayback],
        parameters:{common:['width','speed','showHistory'],help:{...help,width:{label:'刀具与导框宽度',hint:'同步改变等宽刀具和固定导框的尺寸',rangeLabels:['小','大'],change:'live'}}},frame:cutterScene},
    {id:'elliptic-trammel',tab:'双滑块椭圆规',presentation:{title:'两条直线，生成一条椭圆',subtitle:'刚性杆上的外伸点，而不是预设椭圆动画。',readout:'椭圆方程残差',compactPlotAspect:1.55,observationFirst:true,explanationStepHeight:120,
        steps:[{title:'杆长约束',description:'青色和紫色滑块只在各自导轨上移动，橙色描绘点固定在杆上。BP=a、AP=b 在整个转动中不变。'},
            {title:'距离决定半轴',description:'改变半轴比，观察两方向行程。副图分行读取描绘点 x、y，白游标共用同一杆角；两行独立刻度，振幅分别是 a、b，相位相差四分之一圈。'}]},
        schema:[{kind:'number',key:'ratio',label:'短 / 长半轴比',defaultValue:.55,minimum:.25,maximum:.85,step:.01,decimals:2},...studioPlayback],
        presets:[{id:'flat',label:'扁椭圆',hint:'描绘点在两个方向上的行程差异较大',values:{ratio:.3}},
            {id:'classic',label:'标准椭圆',hint:'观察两个滑块与描绘点之间的刚性关系',values:{ratio:.55}},
            {id:'round',label:'接近圆',hint:'两方向行程接近，但仍为椭圆',values:{ratio:.82}}],
        parameters:{common:['ratio','speed','showHistory'],help:{...help,ratio:{label:'椭圆扁圆程度',hint:'改变描绘点在杆上的固定距离',rangeLabels:['更扁','更圆'],change:'live'}}},frame:trammelScene},
    {id:'peaucellier-inversor',tab:'直线反演连杆',presentation:{title:'不用滑轨，也能画直线',subtitle:'七根理想连杆，将圆弧变成严格直线。',readout:'直线误差',compactPlotAspect:1.55,observationFirst:true,explanationStepHeight:120,
        steps:[{title:'圆上的点，直线上的像',description:'金色输入点被短杆约束在过原点的圆上；橙色输出点是它的反演像。六杆单元保持 OP·OQ=L²−r²。'},
            {title:'每根杆都可核验',description:'两根长杆和四条菱形边分别等长。副图观察 OP、OQ 两个距离此消彼长，乘积不变；这与过原点的输入圆共同推出输出直线。读数检查最大杆长误差。'}]},
        schema:[{kind:'number',key:'arc',label:'驱动摆幅',defaultValue:72,minimum:35,maximum:85,step:1,decimals:0,unit:'°'},...studioPlayback],
        parameters:{common:['arc','speed','showHistory'],help:{...help,arc:{label:'输入曲柄摆幅',hint:'摆幅越大，橙色输出点的直线行程越长',rangeLabels:['短行程','长行程'],change:'live'}}},frame:inversorScene},
];
export const machiningSpecs=baseMachiningSpecs.map(machiningInquirySpec);
