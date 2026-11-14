import type { ParametricStudioSpec,StudioContext } from '../../../templates/ParametricStudioSpec';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import { studioDisplayHelp,studioPlayback } from '../../../templates/StudioParameters';
import { playbackHelp } from '../../../ui/experiment/ParameterPresentation';
import { derivativeObject,integralObject } from '../objects/MathObjects';
import { derivativeScene,doubleIntegralScene,singleIntegralScene,tripleIntegralScene } from './CalculusScenes';
import { observedStudios } from '../analysis/MathObservations';
import {calculusInquirySpec} from './CalculusInquiry';

const playback=studioPlayback.filter(p=>p.key!=='showHistory');
const differential={object:derivativeObject,
    schema:[{kind:'number' as const,key:'weight',label:'所选函数的权重 λ',defaultValue:.18,minimum:.05,maximum:.35,step:.01,decimals:2},
        {kind:'select' as const,key:'functionFamily',label:'函数族',defaultValue:'sine',options:[{value:'sine',label:'正弦与二次项'},{value:'cubic',label:'三次多项式'},{value:'exponential',label:'指数与二次项'},{value:'absolute',label:'绝对值 · 不可导对照'}]},
        {kind:'number' as const,key:'differenceStep',label:'割线间隔 Δx',defaultValue:.25,minimum:.02,maximum:1.2,step:.01,decimals:2},...playback],
    parameters:{common:['weight','differenceStep','speed'],help:{...studioDisplayHelp,speed:playbackHelp,
        functionFamily:{hint:'同一函数族跨一二三阶视图保留；绝对值原点的导数不定义，曲线在跳跃处断开'},
        weight:{label:'同一函数的权重',hint:'三次族的 λ 作用于一次项；正弦和指数族作用于二次项；绝对值不使用 λ',rangeLabels:['较小权重','较大权重'] as [string,string],change:'live' as const},
        differenceStep:{label:'割线两点的间隔',hint:'缩小 Δx，看实际割线斜率如何接近解析导数',rangeLabels:['接近切线','较宽割线'] as [string,string],change:'live' as const}}}};
const integral={object:integralObject,
    schema:[{kind:'number' as const,key:'radius',label:'区域半径 R',defaultValue:2.1,minimum:1.5,maximum:2.4,step:.05,decimals:2},
        {kind:'number' as const,key:'density',label:'径向密度权重 λ',defaultValue:.7,minimum:0,maximum:2,step:.05,decimals:2},
        {kind:'number' as const,key:'aspect',label:'第二方向半轴 / R',defaultValue:1,minimum:.45,maximum:1.15,step:.01,decimals:2},
        {kind:'number' as const,key:'partitions',label:'分割密度',defaultValue:16,minimum:8,maximum:32,step:2,decimals:0},...playback],
    drag:(id:string,p:{x:number;y:number},c:StudioContext):ParameterValues=>id==='IntegralAspect'?{aspect:Math.max(.45,Math.min(1.15,p.y/Number(c.values.radius)))}:{},
    parameters:{common:['radius','aspect','density'],help:{...studioDisplayHelp,speed:playbackHelp,
        aspect:{hint:'平面圆盘变为椭圆；三重页只伸缩 y 轴，主图 x,z 截面仍圆，真实 x,y 切片为椭圆。面积/体积与密度积分乘此雅可比',rangeLabels:['压扁第二方向','略微拉长'] as [string,string],change:'live' as const},
        radius:{label:'圆盘与球体半径',hint:'同一 R 跨积分视图保留；面积随 R²、体积随 R³ 变化',rangeLabels:['较小区域','较大区域'] as [string,string],change:'live' as const},
        density:{label:'外侧比中心重多少',hint:'λ=0 为均匀面积或体积；λ>0 按实际径向密度加权',rangeLabels:['均匀分布','外侧更重'] as [string,string],change:'live' as const},
        partitions:{label:'数值分割有多细',hint:'只改变近似精度；解析结果和区域边界保持不变',rangeLabels:['看清分块','提高精度'] as [string,string],change:'live' as const}}}};

export const calculusSpecs:readonly ParametricStudioSpec[]=observedStudios([
    {...differential,id:'derivative-first',tab:'一阶导数',frame:c=>derivativeScene(c,1),
        presentation:{title:'一阶导数，就是切线斜率',subtitle:'函数值、割线斜率与解析导数同步比较。',readout:'割线与导数差',compactPlotAspect:1.1,
            steps:[{title:'从两点的变化率出发',description:'白色割线连接相隔 Δx 的两点；金色切线由精确 f′ 计算。缩小间隔，观察二者接近但不伪造相等。'},
                {title:'从有限间隔看到极限',description:'副图固定当前 x，展示割线误差随 Δx 缩小的实际过程；金点对应当前间隔，零端取解析极限，不把有限误差抹掉。'}]}},
    {...differential,id:'derivative-second',tab:'二阶导数',frame:c=>derivativeScene(c,2),
        presentation:{title:'再求一次导，看到凹凸变化',subtitle:'在 f′ 上作割线，用误差曲线检验它如何趋近 f″。',readout:'割线与导数差',compactPlotAspect:1.1,
            steps:[{title:'这次切的是一阶导数曲线',description:'主图亮线为 f′，金色切线斜率为 f″。副图固定当前 x，横轴为割线间隔，纵轴为割线斜率减去解析导数。'},
                {title:'把符号还原成原图的形状',description:'f″>0 时 f 凹向上，f″<0 时凹向下。f″ 为零只是拐点候选，还需观察两侧是否变号。'}]}},
    {...differential,id:'derivative-third',tab:'三阶导数',frame:c=>derivativeScene(c,3),
        presentation:{title:'三阶导数，量出二阶变化率',subtitle:'不是增加一个空间维度，而是沿同一函数继续求导。',readout:'割线与导数差',compactPlotAspect:1.1,
            steps:[{title:'在二阶导数图上重复同一操作',description:'主图亮线为 f″，它的切线斜率就是 f‴。割线误差仍由当前两点实际计算，不用装饰波形代替。'},
                {title:'阶数不等于空间维数',description:'三阶导数仍沿同一横坐标研究变化率；副图以固定误差刻度检验 Δx→0，不用自动放大把有限误差伪装成重合。'}]}},
    {...integral,id:'integral-single-disk',tab:'一重积分',frame:singleIntegralScene,
        presentation:{title:'一重积分，把竖条累起来',subtitle:'先沿弦合并密度，再沿一个变量累加。',readout:'近似误差',compactPlotAspect:1,
            steps:[{title:'一根弦对应一个被积函数值',description:'半弦高 h=√(R²−x²)。把这条弦上的密度积分成 g(x)，金色竖条与小图的 g(x) 对应。'},
                {title:'累计量的导数就是弦积分',description:'副图同步显示 g(x) 与累计量 M(x)，满足 M′=g；两行各用自己的固定单位刻度。底色来自真实密度，λ=0 才是纯面积。'}]}},
    {...integral,id:'integral-double-disk',tab:'二重积分',frame:doubleIntegralScene,
        presentation:{title:'二重积分，给每块面积加权',subtitle:'从竖条累加换成面元累加，总量保持一致。',readout:'近似误差',compactPlotAspect:1,
            steps:[{title:'积分域就是当前平面圆盘',description:'每个小环扇形有面积与密度；使用极坐标时 dA=r dr dθ，不能遗漏额外的 r。橙点标出当前采样位置。'},
                {title:'把环带压成径向积分',description:'副图显示径向被积函数 2πrρ(r) 与累计量 M(r)，探针半径同步标记两行。它与一重积分页共用 R、λ，解析总量相同。'}]}},
    {...integral,id:'integral-triple-ball',tab:'三重积分',frame:tripleIntegralScene,drag:undefined,
        presentation:{title:'三重积分，逐层累加截面',subtitle:'二维剖面解释三维积分，不把圆盘冒充球体。',readout:'分层近似误差',compactPlotAspect:1.25,
            steps:[{title:'主图和小图是不同坐标平面',description:'主图是球的 (x,z) 子午截面；金线标出高度 z，小图是该高度真正的 (x,y) 圆盘，半径为 √(R²−z²)。'},
                {title:'每一片先做二重积分',description:'截面密度积分完成后，再沿 z 累加。λ=0 得到 4πR³/3；λ>0 是径向加权总量，不能再把它叫纯体积。'}]}},
]).map(calculusInquirySpec);
