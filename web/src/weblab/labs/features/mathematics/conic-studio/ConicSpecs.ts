import type { ParametricStudioSpec } from '../../../templates/ParametricStudioSpec';
import { studioDisplayHelp,studioPlayback } from '../../../templates/StudioParameters';
import { playbackHelp } from '../../../ui/experiment/ParameterPresentation';
import { causticScene,hyperbolaScene,parabolaScene } from './ConicScenes';
import { parabolaObject,hyperbolaObject } from '../objects/MathObjects';
import { conicStudios } from '../conic-relations/ConicObservations';
import {opticInquirySpec} from '../analysis/OpticInquiry';
const help={...studioDisplayHelp,speed:playbackHelp};
export const conicSpecs:readonly ParametricStudioSpec[]=conicStudios([
    {id:'parabola-focus-directrix',tab:'焦点、准线与反射',object:parabolaObject,frame:parabolaScene,presentation:{title:'一个焦点，一条准线，一束包络',subtitle:'距离定义、切线与反射用同一个点联动。',readout:'等距误差',compactPlotAspect:1.1,
        steps:[{title:'每条淡线都有来处',description:'取准线上的点 Q，连到焦点 F。FQ 的垂直平分线就是抛物线的一条切线；整族切线围出曲线。'},
            {title:'从等距走到等光程',description:'橙点同时量焦距与准线距。白脉冲沿各自固定的竖直入射光路，经一次反射到 F；同一水平发射面到 F 的光程为 H+f，所有脉冲同时抵达。副图前两行等距，第三行显示同一光程，不随移动橙点改写光子路径。'}]},
        schema:[{kind:'number',key:'focal',label:'焦距参数 f',defaultValue:.85,minimum:.65,maximum:1.2,step:.05,decimals:2},
            {kind:'number',key:'sourceTilt',label:'平行入射束倾角',defaultValue:0,minimum:-.3,maximum:.3,step:.005,decimals:3},...studioPlayback],
        parameters:{common:['focal','sourceTilt','speed'],help:{...help,focal:{label:'抛物线开口',hint:'焦点与准线成对移动，开口随 f 改变',rangeLabels:['窄','宽'],change:'live'},
            sourceTilt:{hint:'倾角为零满足轴向聚焦；偏转后按法线重算反射，并测量到焦点的真实偏离',rangeLabels:['向左倾斜','向右倾斜']}}}},
    {id:'hyperbola-distance-difference',tab:'焦距差与渐近线',object:hyperbolaObject,frame:hyperbolaScene,presentation:{title:'两支曲线，共享一个恒定距离差',subtitle:'把距离、渐近线和方程放进同一幅动态图。',readout:'差值误差',compactPlotAspect:1,
        steps:[{title:'焦点不跟着描绘点走',description:'紫色与金色焦点固定。两颗描绘点在左右两支上往返，距离差的绝对值始终为 2a。'},
            {title:'差值也可以直接拼出来',description:'曲线靠近渐近线但不相交。副图按同一长度刻度比较右支的 PF₁、PF₂，并把 PF₂ 与固定 2a 拼接到 PF₁；左支的有符号距离差相反。'}]},
        schema:[{kind:'number',key:'eccentricity',label:'离心率 e',defaultValue:1.55,minimum:1.25,maximum:1.9,step:.01,decimals:2},...studioPlayback],
        parameters:{common:['eccentricity','speed','showGuides'],help:{...help,eccentricity:{label:'焦距与张开程度',hint:'a 固定，焦点距离和 b 同步变化',rangeLabels:['较平','更张开'],change:'live'}}}},
    {id:'semicircle-caustic',tab:'凹面镜焦散',frame:causticScene,presentation:{title:'圆镜反射，聚成一条焦散线',subtitle:'圆镜反射的包络，来自每条真实光路。',readout:'包络切向误差',compactPlotAspect:1,
        steps:[{title:'只在半圆镜面反射',description:'平行光从左侧进入，碰到右侧的凹面镜后按反射定律折返。淡线是整束光，粗线跟随当前入射高度。'},
            {title:'包络与传播分开计算',description:'青线来自反射线族的包络；白点沿固定光路重复发射，在下一次撞镜或窗口边界截止后重新发射，不穿过镜背。副图读取不同镜面角的焦散位置，弧标均对法线量角；线的明暗不冒充光强。'}]},
        schema:[{kind:'number',key:'aperture',label:'采光半角',defaultValue:65,minimum:20,maximum:80,step:1,decimals:0,unit:'°'},...studioPlayback],
        parameters:{common:['aperture','speed','showGuides'],help:{...help,aperture:{label:'镜面参与反射的范围',hint:'小角度近似聚焦，大角度展开明显焦散',rangeLabels:['近轴','广角'],change:'live'}}}},
]).map(opticInquirySpec);
