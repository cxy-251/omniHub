import type { ParametricStudioSpec } from '../../../templates/ParametricStudioSpec';
import { studioPlayback,studioDisplayHelp } from '../../../templates/StudioParameters';
import { playbackHelp } from '../../../ui/experiment/ParameterPresentation';
import { ellipseCurvatureScene,ellipseFociScene,ellipseParameterScene,ellipseReflectionScene } from './EllipseScenes';
import { ellipseObject } from '../objects/MathObjects';
import { conicStudios } from '../conic-relations/ConicObservations';
import {ellipseInquirySpec} from './EllipseInquiry';

export const ellipseStudioShared={object:ellipseObject,schema:[{kind:'number' as const,key:'eccentricity',label:'离心率 e',defaultValue:.6,minimum:.15,maximum:.8,step:.01,decimals:2},...studioPlayback],
    presets:[{id:'round',label:'接近圆',hint:'两焦点靠近，弯曲程度较均匀',values:{eccentricity:.2}},
        {id:'classic',label:'标准椭圆',hint:'焦点、参数圆与弯曲程度都有明显差异',values:{eccentricity:.6}},
        {id:'flat',label:'扁长椭圆',hint:'长轴不变，短轴变短，两端更尖',values:{eccentricity:.8}}],
    parameters:{common:['eccentricity','speed','showHistory'],help:{...studioDisplayHelp,speed:playbackHelp,
        eccentricity:{label:'椭圆扁圆程度',hint:'长半轴保持不变；离心率决定焦距与短半轴',rangeLabels:['接近圆','更扁长'] as [string,string],change:'live' as const}}}};
export const ellipseSpecs:readonly ParametricStudioSpec[]=conicStudios([
    {...ellipseStudioShared,id:'ellipse-foci',tab:'焦点与定长绳',frame:ellipseFociScene,presentation:{title:'两点、一根绳、一条椭圆',subtitle:'让焦距、半轴和定长关系同时可见。',readout:'总长误差',compactPlotAspect:1.1,
        steps:[{title:'固定的是两个焦点',description:'点击焦点或橙点，联动相关绳段、公式和读数；点击空白退出。橙点沿椭圆运动，两段绳长一增一减，小图同刻度拼出恒定总长。'},
            {title:'不是几个独立参数',description:'固定 a 后，c=ae、b=a√(1−e²) 同步改变。副图前两行分别量两段绳，第三行把它们按原长度拼接，任何位置都到同一个 2a 刻度。'}]}},
    {...ellipseStudioShared,id:'ellipse-parameter',tab:'参数圆与面积',frame:ellipseParameterScene,presentation:{title:'圆的投影，就是椭圆',subtitle:'从参数方程到面积，不再只看一串字母。',readout:'方程残差',compactPlotAspect:1,
        steps:[{title:'同一个横坐标',description:'紫点在固定参数圆上旋转，橙点在同一竖线上压缩至 b/a 倍高度。连接线展示参数方程的实际构造。'},
            {title:'坐标与面积同时压缩',description:'副图两个纵坐标都采用 [−a,a]，椭圆振幅确实只有圆的 b/a，未分别拉满高度。对应扇形面积为 abθ/2，整圈为 πab；参数角 θ 通常不等于椭圆点的极角。'}]}},
    {...ellipseStudioShared,id:'ellipse-reflection',tab:'切线与反射',frame:ellipseReflectionScene,presentation:{title:'把焦点变成光路',subtitle:'切线、法线、入射与反射都来自当前椭圆。',readout:'反射方向误差',compactPlotAspect:1.1,
        steps:[{title:'先求法线，再算反射',description:'法向量来自椭圆方程梯度。用反射公式求出的方向，与指向另一焦点的方向一致；误差实时核验。'},
            {title:'固定光路上的脉冲，和移动探针分开',description:'白脉冲各自沿固定反射点的两段光路匀速传播，总路程均为 2a，因而同时到达另一焦点。橙点只巡游测角；副图把当前切线放平，两弧均对法线量角，不把移动探针当作光子。'}]}},
    {...ellipseStudioShared,id:'ellipse-curvature',tab:'曲率与渐屈线',frame:ellipseCurvatureScene,presentation:{title:'同一条椭圆，不同的弯曲',subtitle:'曲率中心走出一条四尖轨迹。',readout:'曲率半径 ρ',compactPlotAspect:1,
        steps:[{title:'局部相切的圆',description:'金色圆弧在橙点处具有与椭圆相同的切线和曲率。紫点是这个圆的圆心；它的位置由公式实时求出。'},
            {title:'圆心轨迹与倒数关系',description:'紫线是整圈曲率中心形成的渐屈线。金色整圆保持实际半径并按窗口裁切，亮弧突出当前接触。副图同一参数角比较 ρ 与 κ=1/ρ，刻度独立；半径最小时，曲率最大。'}]}},
]).map(ellipseInquirySpec);
