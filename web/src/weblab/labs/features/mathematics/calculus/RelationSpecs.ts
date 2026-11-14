import type { ParametricStudioSpec } from '../../../templates/ParametricStudioSpec';
import { studioDisplayHelp,studioPlayback } from '../../../templates/StudioParameters';
import { playbackHelp } from '../../../ui/experiment/ParameterPresentation';
import type { ParameterValues } from '../../../parameters/ParameterSchema';
import { ellipseStudioShared } from '../ellipse-studio/EllipseSpecs';
import { derivativeObject } from '../objects/MathObjects';
import { conicStudios } from '../conic-relations/ConicObservations';
import { observedStudios } from '../analysis/MathObservations';
import { affineJacobianScene,constraintScene,fubiniScene,greenAreaScene,taylorScene } from './RelationScenes';
import {calculusInquirySpec} from './CalculusInquiry';
import {relationInquirySpec} from './RelationInquiry';
import {ellipseInquirySpec} from '../ellipse-studio/EllipseInquiry';

const help={...studioDisplayHelp,speed:playbackHelp};
export const calculusRelationSpecs:readonly ParametricStudioSpec[]=observedStudios(conicStudios([
    {id:'affine-jacobian-grid',tab:'换元与面积倍率',frame:affineJacobianScene,
        object:{id:'affine-grid',label:'同一网格 · 坐标与面积',keys:['stretch','vertical','shear','speed','orientation'],chain:['参数方格','基向量','剪切伸缩','行列式','积分换元']},
        schema:[{kind:'number',key:'stretch',label:'水平伸缩 sₓ',defaultValue:1.15,minimum:.65,maximum:1.6,step:.01,decimals:2},
            {kind:'number',key:'vertical',label:'垂直伸缩 sᵧ',defaultValue:.8,minimum:.55,maximum:1.5,step:.01,decimals:2},
            {kind:'number',key:'shear',label:'剪切量 k',defaultValue:.65,minimum:-1,maximum:1,step:.01,decimals:2},
            {kind:'select',key:'orientation',label:'取向与退化',defaultValue:'positive',options:[{value:'positive',label:'正取向'},{value:'flip',label:'翻转取向'},{value:'rank-one',label:'压成一条线'}]},...studioPlayback],
        parameters:{common:['stretch','vertical','shear'],help:{...help,
            orientation:{hint:'负行列式改变取向；零行列式把区域压成线，不能继续当作可逆换元'},
            stretch:{label:'横向拉伸',hint:'也可拖动主图水平金色基向量，改变面积倍率',rangeLabels:['压缩','拉长'],change:'live'},
            vertical:{label:'纵向拉伸',hint:'也可上下拖动第二个金色基向量，网格与面元同步改变',rangeLabels:['压缩','拉长'],change:'live'},
            shear:{label:'让网格倾斜',hint:'左右拖动第二个金点只改变剪切，行列式和总面积不变',rangeLabels:['向左剪切','向右剪切'],change:'live'}}},
        drag:(id,p):ParameterValues=>id==='basis-u'?{stretch:Math.abs(p.x)}:id==='basis-v'?{vertical:p.y,shear:p.x}:{},
        presentation:{title:'积分换元，为什么要乘行列式',subtitle:'把公式里的面积倍率变成可以拖动的网格。',readout:'面元公式误差',compactPlotAspect:1.2,
            steps:[{title:'用固定单位面积检验换元',description:'主图淡格为原参数网格，金格映射为平行四边形；副图以 sₓ、sᵧ 作真实矩形两边，白色单位方格提供面积参照。'},
                {title:'剪切、取向与退化',description:'面积倍率为 |det J|=|sₓsᵧ|。剪切只改变夹角，负行列式反转取向，零行列式将区域压成线；退化映射不能继续作为可逆换元。'}]}},
    {id:'integral-order-curved-region',tab:'弯曲区域与换序',frame:fubiniScene,
        object:{id:'fubini-region',label:'同一区域 · 同一密度',keys:['density','partitions','speed'],chain:['y=x² 与 y=x','竖切积分限','横切积分限','同一加权总量']},
        schema:[{kind:'number',key:'density',label:'密度权重 λ',defaultValue:1,minimum:0,maximum:2,step:.05,decimals:2},
            {kind:'number',key:'partitions',label:'分割条数',defaultValue:24,minimum:8,maximum:64,step:4,decimals:0},...studioPlayback],
        parameters:{common:['density','partitions','speed'],help:{...help,
            density:{label:'向右逐渐变重',hint:'ρ=1+λx；λ=0 才是纯面积，两种切法使用同一密度',rangeLabels:['均匀面积','右侧更重'],change:'live'},
            partitions:{label:'把条带分得更细',hint:'两种中点求积分别收敛，不假装有限分割已经完全相等',rangeLabels:['看清条带','提高精度'],change:'live'}}},
        presentation:{title:'换积分顺序，先看清边界',subtitle:'弯曲区域不变，横切与竖切给出不同积分限。',readout:'两种近似之差',compactPlotAspect:1.1,
            steps:[{title:'竖切先积 y，横切先积 x',description:'主图固定 x，截线从 x² 延伸到 x；小图固定 y，截线从 y 延伸到 √y。它们不是换了一个积分域。'},
                {title:'换序改变组织方式，不改变结果',description:'同一密度在两种切法下给出同一解析总量 1/6+λ/12。有限条带近似可能不同，增加条数观察各自误差缩小。'}]}},
    {...ellipseStudioShared,id:'ellipse-green-boundary-area',tab:'边界积分与面积',frame:greenAreaScene,
        schema:[...ellipseStudioShared.schema,{kind:'number',key:'partitions',label:'边界分割数',defaultValue:32,minimum:12,maximum:128,step:4,decimals:0}],
        parameters:{common:['eccentricity','partitions','speed'],help:{...ellipseStudioShared.parameters.help,
            partitions:{label:'沿边界取多少点',hint:'有限多边形给出鞋带公式近似，分割越细越接近椭圆面积',rangeLabels:['看清三角扇形','逼近真实边界'],change:'live'}}},
        presentation:{title:'只沿边界走，也能求出面积',subtitle:'格林公式、鞋带公式和椭圆面积在同一图里相遇。',readout:'边界求积误差',compactPlotAspect:1.1,
            steps:[{title:'把每一小段边界变成有向三角形',description:'相邻边界点与原点构成三角扇形，面积为叉积的一半。所有叉积累加就是多边形鞋带公式。'},
                {title:'同时看积分与离散误差',description:'橙点在真椭圆上前进，紫点沿多边形边前进。副图对照累计积分 abθ/2 与离散面积缺口；误差刻度固定参照最粗的 12 边形，增加分割数会真实缩小缺口。'}]}},
    {id:'taylor-local-geometry',tab:'泰勒逼近与误差',frame:taylorScene,object:derivativeObject,
        schema:[{kind:'number',key:'weight',label:'所选函数的权重 λ',defaultValue:.18,minimum:.05,maximum:.35,step:.01,decimals:2},
            {kind:'select',key:'functionFamily',label:'同一函数族',defaultValue:'sine',options:[{value:'sine',label:'正弦与二次项'},{value:'cubic',label:'三次多项式'},{value:'exponential',label:'指数与二次项'},{value:'absolute',label:'绝对值 · 不可导对照'}]},
            {kind:'select',key:'order',label:'重点观察的阶数',defaultValue:'3',options:[{value:'1',label:'一次'},{value:'2',label:'二次'},{value:'3',label:'三次'}]},
            {kind:'number',key:'neighborhood',label:'邻域半径 h',defaultValue:1,minimum:.25,maximum:1.3,step:.05,decimals:2},...studioPlayback],
        parameters:{common:['order','neighborhood','weight'],help:{...help,
            functionFamily:{hint:'与一二三阶导数使用同一函数和权重；不可导展开点明确显示无泰勒构造'},
            order:{label:'用几阶信息逼近',hint:'三条近似始终可比较，选中的阶数突出显示并给出误差',change:'live'},
            neighborhood:{label:'离展开点看多远',hint:'缩小邻域观察近似变准；不通过自动缩放来隐藏误差',rangeLabels:['只看很近','扩大观察范围'],change:'live'},
            weight:{label:'同一函数的权重',hint:'与导数页共用 λ；三次族作用于一次项，正弦和指数族作用于二次项，绝对值不使用',rangeLabels:['较小权重','较大权重'],change:'live'}}},
        presentation:{title:'导数不仅是斜率，还能重建形状',subtitle:'一阶定方向，二阶修正弯曲，三阶继续修正。',readout:'采样最大误差',compactPlotAspect:1.1,
            steps:[{title:'同一展开点同时比较三种近似',description:'青色为真实函数，白色为一次、紫色为二次、金色为三次近似。它们使用同一点的实际导数，而不是预设曲线。'},
                {title:'同时检验一至三阶的误差',description:'副图三行分别显示 f−T₁、f−T₂、f−T₃，各用自己的固定理论余项刻度；不可用不同量程的视觉高度比较绝对误差，数值读数独立保留。'}]}},
    {id:'gradient-constraint-extrema',tab:'梯度与约束极值',frame:constraintScene,
        object:{id:'quadratic-constraint',label:'同一二元函数 · 圆上极值',keys:['coupling','speed'],chain:['函数等高线','目标梯度','圆上切向变化','约束极值']},
        schema:[{kind:'number',key:'coupling',label:'交叉项权重 μ',defaultValue:.55,minimum:-.9,maximum:.9,step:.05,decimals:2},
            {kind:'toggle',key:'automatic',label:'沿圆自动巡游',defaultValue:true},
            {kind:'number',key:'angle',label:'圆上位置角',defaultValue:45,minimum:0,maximum:360,step:.1,decimals:1,unit:'°'},...studioPlayback],
        parameters:{common:['coupling','automatic','speed'],help:{...help,
            coupling:{label:'旋转等高线的方向',hint:'改变 xy 交叉项，梯度场、等高线与极值位置一起改变',rangeLabels:['负向倾斜','正向倾斜'],change:'live'},
            automatic:{label:'让探针沿约束圆移动',hint:'关闭后可拖动金点；拖动时始终投影在同一个固定圆上',change:'live'},
            angle:{label:'精确设置圆上位置',hint:'关闭自动巡游后生效，也可直接拖动画布中的金点',rangeLabels:['0°','360°'],change:'live'}}},
        drag:(id,p):ParameterValues=>id==='constraint-point'&&Math.hypot(p.x,p.y)>1e-8?{automatic:false,angle:((Math.atan2(p.y,p.x)*180/Math.PI)%360+360)%360}:{},
        presentation:{title:'最优点，为什么让两个梯度平行',subtitle:'二维等高线就能解释多元微分与约束极值。',readout:'约束误差 |g−4|',compactPlotAspect:1.1,
            steps:[{title:'主图显示函数，圆圈限制可选位置',description:'热力图和等高线来自 f=x²+2μxy+2y²，白色圆为 x²+y²=4。金点可以拖动，但不会脱离约束。'},
                {title:'把梯度条件变成两条联动曲线',description:'青箭头为目标梯度，紫箭头为约束法向。副图同时显示 f(θ) 和切向导数；导数为零对应圆上驻点，箭头平行不代表长度相等。'}]}},
])).map(spec=>relationInquirySpec(calculusInquirySpec(ellipseInquirySpec(spec))));
