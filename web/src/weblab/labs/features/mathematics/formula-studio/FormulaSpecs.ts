import type { ParametricStudioSpec } from '../../../templates/ParametricStudioSpec';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import { studioPlayback,studioDisplayHelp } from '../../../templates/StudioParameters';
import { playbackHelp } from '../../../ui/experiment/ParameterPresentation';
import { fourierScene,roseScene,superellipseScene,fourierData } from './FormulaScenes';
import { observedStudios } from '../analysis/MathObservations';
import {curveInquirySpec,nearestCurveParameter,curveProgress} from '../analysis/CurveInquiry';
import {fourierPoint} from './FourierGeometry';

const help={...studioDisplayHelp,speed:playbackHelp};
export const formulaSpecs:readonly ParametricStudioSpec[]=observedStudios([
    {id:'fourier-outline',tab:'傅里叶转轮绘图',sketch:true,frame:fourierScene,
        drag:(id,p,c):ParameterValues=>{if(id!=='CurveProbe')return{};const data=fourierData(c);return{curveProbeAutomatic:false,curveProbeProgress:nearestCurveParameter(p,u=>fourierPoint(data.outline,data.terms.length,u*Math.PI*2),curveProgress(c,.65))};},
        tasks:[{id:'fourier-outline:inquiry',label:'分开遗漏与改写带来的误差',description:'固定描绘参数，保留至少 24 项并把 k=1 的振幅放大到 1.2 倍以上。观察即使补回更多小项，改写保留项造成的误差仍存在；频域总量必须等于实际离散 RMS²。',sample:c=>{const data=fourierData(c),budget=data.errorBudget,pass=c.values.curveProbeAutomatic===false&&Number(c.values.terms)>=24&&Number(c.values.frequency)===1&&Number(c.values.gain)>=1.2&&budget.edited>.01&&Math.abs(data.rms**2-budget.total)<1e-8;
            return{status:pass?'passed':'running',progress:pass?1:0,summary:`改写项 MSE=${budget.edited.toExponential(3)}；Parseval 对照误差 ${Math.abs(data.rms**2-budget.total).toExponential(2)}`};}}],presentation:{title:'你画轮廓，转轮来重建',subtitle:'把闭合路径拆成不同频率的旋转向量。',readout:'均方根误差',compactPlotAspect:1,
        steps:[{title:'并不是沿图片移动',description:'白线经等弧长采样后做离散傅里叶变换。每根彩色向量用自己的频率旋转，首尾相接的末端才是描绘点。'},
            {title:'从轮廓看到频谱',description:'副图按正负频率排列真实离散系数，纵轴为相对最大振幅的对数；青色为保留项，灰色为省略项。增加转轮后，白色目标点与笔尖的偏差真实缩小。'}]},
        schema:[{kind:'select',key:'outlinePreset',label:'描绘轮廓',defaultValue:'star',options:[{value:'star',label:'五角星'},{value:'heart',label:'心形'},{value:'fish',label:'鱼形'},{value:'rounded',label:'圆角矩形'},{value:'custom',label:'自己画'}]},
            {kind:'number',key:'terms',label:'旋转向量数',defaultValue:28,minimum:2,maximum:96,step:1,decimals:0},
            {kind:'select',key:'order',label:'保留项的顺序',defaultValue:'amplitude',options:[{value:'amplitude',label:'先保留大振幅'},{value:'frequency',label:'先保留低频'}]},
            {kind:'toggle',key:'compareTerms',label:'比较 8 / 24 / 64 项',defaultValue:true},
            {kind:'number',key:'frequency',label:'选中的频率 k',defaultValue:1,minimum:-12,maximum:12,step:1,decimals:0},
            {kind:'number',key:'gain',label:'该项振幅倍率',defaultValue:1,minimum:0,maximum:2,step:.01,decimals:2},
            {kind:'number',key:'phase',label:'该项附加相位',defaultValue:0,minimum:-180,maximum:180,step:1,decimals:0},
            {kind:'number',key:'stroke',label:'活动轮廓索引',defaultValue:0,minimum:0,maximum:3,step:1,decimals:0},
            {kind:'select',key:'morphTarget',label:'系数插值目标',defaultValue:'none',options:[{value:'none',label:'保持当前轮廓'},{value:'heart',label:'心形'},{value:'star',label:'五角星'},{value:'fish',label:'鱼形'}]},
            {kind:'number',key:'morph',label:'目标轮廓占比',defaultValue:0,minimum:0,maximum:1,step:.01,decimals:2},...studioPlayback],
        parameters:{common:['outlinePreset','terms','speed'],help:{...help,outlinePreset:{label:'选一个轮廓',hint:'或选择「自己画」，用顶点或笔画建立闭合线稿',change:'live',
            optionHints:{star:'棱角考验高频细节',heart:'曲线与尖端在同一个轮廓中',fish:'非对称闭合轮廓',rounded:'圆弧与近直线的平滑过渡',custom:'使用自己画的闭合线稿'}},
            terms:{label:'重建精细程度',hint:'少量转轮保留大形，更多转轮补回尖角与细节',rangeLabels:['粗轮廓','细节更多'],color:'cyan',change:'live'},
            order:{hint:'同一项数下比较按振幅和按频率排序的重建结果'},compareTerms:{hint:'细线显示同一条件的三种项数，当前重建保持高亮'},
            frequency:{hint:'选择要编辑的有符号频率；k=0 为平移项，不在旋转项中',rangeLabels:['反向旋转','正向旋转']},
            gain:{hint:'只改变所选旋转向量的振幅，频率与其他项保持',rangeLabels:['去掉该项','两倍振幅']},phase:{hint:'旋转所选系数，不改变该项频率',rangeLabels:['−180°','+180°']},
            stroke:{hint:'多轮廓时只突出这条轮廓的转轮；各轮廓保持原位置',rangeLabels:['第一条','第四条']},
            morphTarget:{hint:'目标与原轮廓统一方向、采样和起点后，在线性系数空间插值'},morph:{hint:'零值保留当前轮廓，一值抵达选定目标',rangeLabels:['当前轮廓','目标轮廓']}}}},
    {id:'polar-rose',tab:'极坐标玫瑰',frame:roseScene,presentation:{title:'半径正负交替，花瓣逐一绽开',subtitle:'看见极坐标如何把一个函数折回平面。',readout:'花瓣数',compactPlotAspect:1,
        steps:[{title:'方向与长度分开变化',description:'紫色射线匀速转动，半径按余弦变化。半径变负时，描绘点出现在射线的另一侧；这一点决定花瓣数量。'},
            {title:'花瓣数与扫过面积分别计量',description:'副图同步显示有符号半径与 ∫r²/2 dθ。它累计参数扫过的面积，重走区域会重复计入；奇数 n 一周描线会重走，不能当作去重面积。'}]},
        schema:[{kind:'number',key:'petals',label:'半径频率 n',defaultValue:5,minimum:1,maximum:9,step:1,decimals:0},...studioPlayback],
        presets:[{id:'three',label:'三瓣',hint:'n=3，奇数项走出三瓣',values:{petals:3}},{id:'five',label:'五瓣',hint:'n=5，观察穿过原点时的反向',values:{petals:5}},
            {id:'eight',label:'八瓣',hint:'n=4，偶数项生成两倍花瓣',values:{petals:4}}],
        parameters:{common:['petals','speed','showHistory'],help:{...help,petals:{label:'半径起伏频率',hint:'奇数 n 对应 n 瓣，偶数 n 对应 2n 瓣',rangeLabels:['少瓣','多瓣'],change:'live'}}}},
    {id:'superellipse',tab:'超椭圆变形',frame:superellipseScene,presentation:{title:'从菱形到圆角矩形，只改一个指数',subtitle:'轮廓与公式同步变化，保留真实的凹凸转变。',readout:'方程残差',compactPlotAspect:1.1,
        steps:[{title:'不是两张图之间的变形',description:'每一帧都从当前指数的参数方程重算轮廓。p=1、p=2、p>2 对应菱形、椭圆、圆角矩形族。'},
            {title:'形状变化，方程仍然守恒',description:'副图在同一刻度比较 |x/a|ᵖ、|y/b|ᵖ，两色叠加始终为 1。p<1 时轮廓内凹；轴比只改长宽，作用与指数独立。'}]},
        schema:[{kind:'number',key:'power',label:'形状指数 p',defaultValue:4,minimum:.6,maximum:8,step:.1,decimals:1},
            {kind:'number',key:'ratio',label:'短 / 长轴比',defaultValue:.7,minimum:.4,maximum:1,step:.01,decimals:2},...studioPlayback],
        presets:[{id:'concave',label:'内凹',hint:'p=0.6，四角之间向内收',values:{power:.6}},{id:'diamond',label:'菱形',hint:'p=1，四段直线相连',values:{power:1}},
            {id:'ellipse',label:'椭圆',hint:'p=2，回到熟悉的二次曲线',values:{power:2}},{id:'rounded',label:'圆角矩形',hint:'p=4，边更平、角仍然圆滑',values:{power:4}}],
        parameters:{common:['power','ratio','speed'],help:{...help,power:{label:'轮廓形状',hint:'0.6 内凹 → 1 菱形 → 2 椭圆 → 4 圆角矩形',rangeLabels:['内凹','更方正'],change:'live'},
            ratio:{label:'轮廓长宽比',hint:'横向尺寸固定，改变纵向尺寸',rangeLabels:['扁','等宽高'],change:'live'}}}},
]).map(curveInquirySpec);
