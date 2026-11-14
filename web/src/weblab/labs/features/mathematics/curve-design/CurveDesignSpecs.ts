import type { ParametricStudioSpec } from '../../../templates/ParametricStudioSpec';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import { studioDisplayHelp,studioPlayback } from '../../../templates/StudioParameters';
import { playbackHelp } from '../../../ui/experiment/ParameterPresentation';
import { bezierScene,superformulaScene } from './CurveDesignScenes';
import { observedStudios } from '../analysis/MathObservations';
import { bezierControls } from './BezierGeometry';
import {curveInquirySpec} from '../analysis/CurveInquiry';
const help={...studioDisplayHelp,speed:playbackHelp};
export const curveDesignSpecs:readonly ParametricStudioSpec[]=observedStudios([
    {id:'bezier-casteljau',tab:'贝塞尔递归构造',frame:bezierScene,presentation:{title:'递归分点，画出贝塞尔曲线',subtitle:'控制点固定，三层线性插值共同推动一个描绘点。',readout:'递归 / 公式误差',compactPlotAspect:1.1,
        steps:[{title:'每一层用同一个比例',description:'先在控制多边形的三条边上取点，再得到两点，最后合成橙点；它与三次 Bernstein 公式的结果实时比较。'},
            {title:'四个权重，限制曲线能去哪里',description:'固定色控制点与副图四段圆环一一对应：权重非负且和为 1，解释描绘点为何始终留在控制点凸包内。淡色凸包不等于控制折线。'}]},
        schema:[{kind:'select',key:'profile',label:'控制点构型',defaultValue:'s',options:[{value:'s',label:'S 弯'},{value:'arch',label:'拱线'},{value:'loop',label:'回环'}]},
            {kind:'number',key:'bend',label:'手柄高度',defaultValue:1,minimum:.5,maximum:1.3,step:.05,decimals:2},
            {kind:'toggle',key:'customControls',label:'采用拖动的控制多边形',defaultValue:false},
            {kind:'select',key:'joinMode',label:'第二段曲线的接合',defaultValue:'none',options:[{value:'none',label:'单条曲线'},{value:'corner',label:'只共端点 · 有折角'},{value:'g1',label:'G1 · 切向一致'},{value:'c1',label:'C1 · 一阶导数一致'},{value:'c2',label:'C2 · 二阶也一致'}]},
            ...Array.from({length:4},(_,i)=>['x','y'].map(axis=>({kind:'number' as const,key:`control${i}${axis}`,label:`P${i} ${axis}`,defaultValue:bezierControls('s',1)[i][axis as 'x'|'y'],minimum:-3,maximum:3,step:.01,decimals:2}))).flat(),...studioPlayback],
        drag:(id,p,c)=>{const points=c.values.customControls===true?Array.from({length:4},(_,i)=>({x:Number(c.values[`control${i}x`]),y:Number(c.values[`control${i}y`])})):bezierControls(String(c.values.profile),Number(c.values.bend));
            if(!/^bezier:[0-3]$/.test(id))return{};
            points[Number(id.split(':')[1])]={x:Math.max(-3,Math.min(3,p.x)),y:Math.max(-3,Math.min(3,p.y))};
            return{customControls:true,...Object.fromEntries(points.flatMap((p,i)=>[[`control${i}x`,p.x],[`control${i}y`,p.y]]))};},
        changed:(key):ParameterValues=>/^control[0-3][xy]$/.test(key)?{customControls:true}:{},
        parameters:{common:['profile','bend','speed'],help:{...help,profile:{label:'曲线构型',hint:'选择控制多边形，端点与手柄只在你调整时改变',change:'live'},
            bend:{label:'控制手柄高度',hint:'改变内部控制点高度，凸包、构造线与整条曲线同步重算',rangeLabels:['平缓','更弯曲'],color:'purple',change:'live'},
            customControls:{hint:'开启直接使用你拖动的四个点；关闭回到原有构型与手柄高度'},
            joinMode:{hint:'接合点处分别比较方向、一阶导数和二阶导数，控制多边形来自同一连续性条件'},
            ...Object.fromEntries(Array.from({length:4},(_,i)=>['x','y'].map(axis=>[`control${i}${axis}`,{hint:'控制点的精确模型坐标，直接拖动图上的点也会更新',rangeLabels:['负向','正向']}])).flat())}}},
    {id:'gielis-superformula',tab:'超公式轮廓',frame:superformulaScene,presentation:{title:'星芒、花瓣与圆角，共用一条方程',subtitle:'不同指数改变几何，而不是在预制图片之间切换。',readout:'当前归一化半径',compactPlotAspect:1,
        steps:[{title:'每个轮廓点都有公式来源',description:'修改指数和对称参数后重新计算整条极坐标曲线。描绘点按弧长推进，遇到尖端也保持连续。'},
            {title:'匀弧长不等于匀角速度',description:'副图共用弧长进度 s/L，分别显示真实半径和展开极角；尖端附近两者变化并不均匀。淡紫线为邻近指数对照，金色才是近期路径。'}]},
        presets:[{id:'unequal-feed',label:'等弧长的强对照',hint:'低阶交错轮廓让弧长进度与极角明显不同',values:{style:'alternating',symmetry:2,sharpness:.3}},
            {id:'petal-six',label:'六阶花瓣',hint:'恢复原有花瓣构型，继续比较两种进度',values:{style:'petals',symmetry:6,sharpness:.6}}],
        schema:[{kind:'select',key:'style',label:'轮廓族',defaultValue:'petals',options:[{value:'star',label:'星芒'},{value:'petals',label:'花瓣'},{value:'alternating',label:'交错叶瓣'},{value:'rounded',label:'圆角多边'}]},
            {kind:'number',key:'sharpness',label:'形状指数 n₁',defaultValue:.6,minimum:.25,maximum:2.5,step:.05,decimals:2},
            {kind:'number',key:'symmetry',label:'对称参数 m',defaultValue:6,minimum:2,maximum:12,step:2,decimals:0},...studioPlayback],
        parameters:{common:['style','sharpness','speed'],help:{...help,style:{label:'选择轮廓族',hint:'切换 n₂、n₃ 的组合，再用指数自由精调',change:'live'},
            sharpness:{label:'轮廓张弛',hint:'指数较小时凹凸与尖端更明显，增大后逐渐平缓',rangeLabels:['强凹凸','更平缓'],change:'live'},
            symmetry:{label:'对称参数 m',hint:'采用偶数参数保证完整一周闭合；不是所有构型都等同于花瓣数',rangeLabels:['低阶','高阶'],change:'live'}}}},
]).map(curveInquirySpec);
