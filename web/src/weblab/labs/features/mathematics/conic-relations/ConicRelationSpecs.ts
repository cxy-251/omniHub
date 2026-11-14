import type { ParametricStudioSpec } from '../../../templates/ParametricStudioSpec';
import { studioDisplayHelp,studioPlayback } from '../../../templates/StudioParameters';
import { playbackHelp } from '../../../ui/experiment/ParameterPresentation';
import { ellipseStudioShared } from '../ellipse-studio/EllipseSpecs';
import { conicSpecs } from '../conic-studio/ConicSpecs';
import { unifiedConicObject } from '../objects/MathObjects';
import { conicStudios } from './ConicObservations';
import { ellipseAreaScene,ellipseDirectrixScene,ellipseTangentScene,hyperbolaTangentScene,parabolaChordScene,unifiedConicScene } from './ConicRelationScenes';
import {ellipseInquirySpec} from '../ellipse-studio/EllipseInquiry';
import {opticInquirySpec} from '../analysis/OpticInquiry';

export const conicRelationSpecs:readonly ParametricStudioSpec[]=conicStudios([
    {id:'conic-distance-ratio',tab:'圆锥曲线对照',object:unifiedConicObject,frame:unifiedConicScene,
        schema:[{kind:'number',key:'eccentricity',label:'统一离心率 e',defaultValue:.65,minimum:.35,maximum:1.8,step:.01,decimals:2},...studioPlayback.filter(p=>p.key!=='showHistory')],
        parameters:{common:['eccentricity','speed','showGuides'],help:{...studioDisplayHelp,speed:playbackHelp,
            eccentricity:{label:'焦点距离 / 准线距离',hint:'小于 1 是椭圆，等于 1 是抛物线，大于 1 是双曲线',rangeLabels:['椭圆','双曲线'],change:'live'}}},
        presets:[{id:'ellipse',label:'椭圆 e=0.65',hint:'到焦点的距离小于到准线的距离',values:{eccentricity:.65}},
            {id:'parabola',label:'抛物线 e=1',hint:'到焦点和准线等距',values:{eccentricity:1}},
            {id:'hyperbola',label:'双曲线 e=1.8',hint:'恒定距离比大于 1；无界分支按窗口裁剪',values:{eccentricity:1.8}}],
        presentation:{title:'三种曲线，同一个距离定义',subtitle:'焦点与准线固定，只改变离心率，不靠图片切换。',readout:'统一定义误差',compactPlotAspect:1.3,
            steps:[{title:'从点和直线出发',description:'紫点 F 与白色准线 d 固定。P 到 F 的距离除以 P 到 d 的垂距，始终等于滑块设置的 e。'},
                {title:'同一焦点和准线，三种定义',description:'灰线仅作 e=0.65、1、1.8 的固定参照；亮青是当前 e 的曲线。副图把 PF、准线距离 d、e·d 画在同一长度刻度，第一与第三行始终等长。无界方向先断开再裁切，镜头不追随缩放。'}]}},
    {...ellipseStudioShared,id:'ellipse-directrix-ratio',tab:'准线与离心率',frame:ellipseDirectrixScene,
        presentation:{title:'焦距和之外，还有恒定距离比',subtitle:'从半轴、焦距，走到椭圆的准线定义。',readout:'距离比误差',compactPlotAspect:1.3,
            steps:[{title:'准线也由同一尺寸推导',description:'c=ae，右准线位于 x=a/e。橙点到右焦点的距离，恒为到右准线垂距的 e 倍。'},
                {title:'准线出画面，距离仍然完整',description:'焦点、短半轴、准线由同一个 e 决定。准线出画面时保留真实位置并指向画外；副图量程固定为整圈最大距离 a/e+a，避免扁圆参数下截断长距离。PF 与 e·d 始终等长。'}]}},
    {...ellipseStudioShared,id:'ellipse-tangent-support',tab:'切线族与支撑距离',frame:ellipseTangentScene,
        presentation:{title:'方程、法线与切线互相推导',subtitle:'一族切线围住同一椭圆，垂足给出支撑距离。',readout:'法向与切向点积',compactPlotAspect:1.1,
            steps:[{title:'切线不是另一条独立动画',description:'把当前点代入标准方程得到切线 xx₀/a²+yy₀/b²=1。梯度给出垂直于切线的法向方向。'},
                {title:'支撑距离还能连到曲率',description:'h²=a²cos²α+b²sin²α，ρ=a²b²/h³。副图按同一法向角 α 对照两式；刻度独立。主图淡金线是垂足走出的足点曲线，不是椭圆边界，原椭圆和圆心都保持固定。'}]}},
    {...ellipseStudioShared,id:'ellipse-area-integral',tab:'弦高、导数与积分',frame:ellipseAreaScene,
        presentation:{title:'每一条竖弦，累成椭圆面积',subtitle:'面积公式与导数、积分，通过同一条弦联系起来。',readout:'面积近似误差',compactPlotAspect:1.1,
            steps:[{title:'先看局部增长，再看总面积',description:'在横坐标 x 处，面积增加率等于竖弦高度 2b√(1−x²/a²)。青色区域累计到当前点的横坐标。'},
                {title:'副图把微分与积分连起来',description:'上行是精确累计面积 S(x)，下行是竖弦高 h(x)，两个不同量纲各有固定刻度，白游标共用当前 x。S′(x)=h(x)；48 条中点矩形仍保留独立数值误差，不假装有限近似已经精确。'}]}},
    {schema:conicSpecs[0].schema,parameters:conicSpecs[0].parameters,object:conicSpecs[0].object,
        id:'parabola-chord-tangent',tab:'平行弦与切线导数',frame:parabolaChordScene,
        presentation:{title:'弦在移动，与切线始终平行',subtitle:'弦中点、导数与恒定间距，来自同一二次方程。',readout:'恒间距误差',compactPlotAspect:1.1,
            steps:[{title:'固定横向半弦宽 h',description:'两端横坐标为 u−h、u+h。紫色弦斜率等于 u/2f，恰好是曲线上横坐标 u 处的导数。'},
                {title:'两种关系一起保持',description:'金色中点 M 始终在橙点 P 的正上方；竖直距离固定为 h²/4f。改开口参数后斜率和距离一起重算。'}]}},
    {schema:conicSpecs[1].schema,parameters:conicSpecs[1].parameters,object:conicSpecs[1].object,
        id:'hyperbola-tangent-area',tab:'切线中点与恒面积',frame:hyperbolaTangentScene,
        presentation:{title:'切线拉伸，三角形面积不变',subtitle:'双曲线的渐近线、切线与面积不是孤立公式。',readout:'恒面积误差',compactPlotAspect:.95,
            steps:[{title:'与渐近线相交，不与坐标轴混淆',description:'当前切线与 y=±(b/a)x 交于 A、B；橙色切点 P 始终为 AB 中点。三点由同一参数 u 求出。'},
                {title:'把补偿关系化成等面积矩形',description:'白段是 O 到切线的真实高。副图用 底边/(2√ab) 与 高/√ab 作矩形边，面积始终为 1，与固定单位方形比较；宽高可变，不能把副图尺寸当成原图的实际长度。原三角面积仍是 ab。'}]}},
]).map(spec=>opticInquirySpec(ellipseInquirySpec(spec)));
