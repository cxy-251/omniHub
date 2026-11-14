import type {ParametricStudioSpec,StudioContext} from '../../../templates/ParametricStudioSpec';
import type {ParameterDefinition,ParameterSchema,ParameterValues} from '../../../parameters/ParameterSchema';
import {studioPlayback,studioDisplayHelp} from '../../../templates/StudioParameters';
import {playbackHelp} from '../../../ui/experiment/ParameterPresentation';
import {clamp,bezierOffset} from './ExplorationGeometry';
import {cassiniScene,offsetScene,rationalScene,widthScene,mobiusScene,pencilScene,lloydScene,lloydFor,newtonScene,greenScene,convolutionScene} from './ExplorationScenes';
import {explorationInquirySpec} from './ExplorationInquiry';

const num=(key:string,label:string,value:number,min:number,max:number,step=.01):ParameterDefinition=>({kind:'number',key,label,defaultValue:value,minimum:min,maximum:max,step,decimals:step===1?0:2});
const select=(key:string,label:string,value:string,options:readonly [string,string][]):ParameterDefinition=>({kind:'select',key,label,defaultValue:value,options:options.map(([value,label])=>({value,label}))});
function spec(id:string,tab:string,frame:ParametricStudioSpec['frame'],schema:ParameterSchema,description:string,extra:Partial<ParametricStudioSpec>={}):ParametricStudioSpec{
    const full=[...schema,...studioPlayback],help=Object.fromEntries(full.map(d=>[d.key,{hint:`${d.label}：直接改变当前构型；数值与画面同步，拖动后保持你的选择。`,...(d.kind==='number'?{rangeLabels:['较小','较大'] as [string,string]}:{})}]));
    return{id,tab,frame,schema:full,parameters:{common:schema.slice(0,2).map(d=>d.key),help:{...help,...studioDisplayHelp,speed:playbackHelp}},
        presentation:{title:tab,subtitle:description,readout:'当前条件',sideControls:true,controlColumns:1,wideDetail:true,compactDetail:true,observationFirst:true,metrics:true,compactPlotAspect:1.35,
            steps:[{title:'直接操作，看见变化',description},{title:'观察与对照',description:'金色控制柄可以直接拖动；保存当前条件后再调整，紫色显示同一相位的参考。详细数值和模型说明在参数下方。'}]},...extra};
}
export const explorationSpecs:readonly ParametricStudioSpec[]=[
    spec('cassini-topology','卡西尼 · 两环相接',cassiniScene,[num('ratio','距离乘积比例 b/a',1,.45,1.65),num('focus','两焦点半距 a',1.35,.65,1.7)],'拖动比例，让两条闭环相接成 8 字，再连成一整条轮廓；焦点仍在原来的位置。',{
        sweep:{key:'ratio',minimum:.6,maximum:1.5,period:32},drag:(id,p,c):ParameterValues=>id==='focus'?{focus:clamp(p.x,.65,1.7)}:{ratio:clamp(p.y/Number(c.values.focus),.45,1.65)},
        presets:[{id:'two',label:'两环',hint:'b/a<1，两个分离闭环',values:{ratio:.75}},{id:'critical',label:'临界 8 字',hint:'b=a，原点相接',values:{ratio:1}},{id:'one',label:'单环',hint:'b/a>1，轮廓连通',values:{ratio:1.4}}]}),
    spec('curve-offset-singularities','等距曲线与尖点',offsetScene,[num('distance','向内偏移距离',.85,-.5,2),num('minor','椭圆短半轴',1.45,1,2.1),select('profile','原始曲线','ellipse',[['ellipse','椭圆'],['bezier','三次贝塞尔']])],'移动金点改变偏移距离；比较临界前后，法线、曲率圆与真实尖点一起变化。',{
        sweep:{key:'distance',minimum:0,maximum:1.6,period:36},drag:(id,p,c):ParameterValues=>{if(id==='minor')return{minor:clamp(p.y,1,2.1)};const q=bezierOffset(0,0);return{distance:clamp(c.values.profile==='bezier'?(p.x-q.p.x)*q.normal.x+(p.y-q.p.y)*q.normal.y:2.55-p.x,-.5,2)};},
        presets:[{id:'smooth',label:'平滑内缩',hint:'低于首次临界距离',values:{distance:.25}},{id:'critical',label:'临界附近',hint:'临界距离由短半轴实时确定',values:{minor:1.45,distance:.8245}},{id:'loop',label:'尖点与回环',hint:'保留未经修剪的真实偏移轨迹',values:{distance:1.35}}]}),
    spec('rational-bezier-conics','有理贝塞尔与圆锥',rationalScene,[num('weight','中间控制点权重',Math.SQRT1_2,.1,3),num('height','控制点高度',2.4,.5,3)],'调整权重，保持三个点的位置；下方独立圆弧使用精确权重，可以核验圆的方程。',{
        sweep:{key:'weight',minimum:.2,maximum:2.5},drag:(_id,p)=>({height:clamp(p.y,.5,3)}),
        presets:[{id:'ellipse',label:'椭圆弧',hint:'正权重小于 1',values:{weight:.5}},{id:'parabola',label:'抛物线弧',hint:'权重等于 1',values:{weight:1}},{id:'hyperbola',label:'双曲线弧',hint:'权重大于 1',values:{weight:2}}]}),
    spec('constant-width-support','等宽轮廓与支撑',widthScene,[select('profile','轮廓类型','reuleaux',[['reuleaux','勒洛三角形'],['circle','圆形对照']])],'不圆的轮廓仍同时接触两条固定平行线；观察接触点和轮廓中心的移动。'),
    spec('mobius-grid','复平面映射',mobiusScene,[num('strength','映射弯曲程度 k',.45,-.7,.7),num('pointX','原像点横坐标',1,-2.8,2.8),num('pointY','原像点纵坐标',.8,-2.8,2.8)],'拖动左侧金点，右侧像点同步响应；网格的弯曲、圆与直线之间的转换来自同一映射。',{
        sweep:{key:'strength',minimum:-.6,maximum:.6,period:36},drag:(_id,p)=>({pointX:clamp((p.x+3.25)/.7,-2.8,2.8),pointY:clamp(p.y/.7,-2.8,2.8)})}),
    spec('conic-pencil-degeneration','圆锥曲线族与退化',pencilScene,[num('lambda','二次式参数 λ',.4,0,1,.005)],'拖动底部金点；曲线伸到画外时保持坐标系，临界位置准确显示为两条直线。',{
        sweep:{key:'lambda',minimum:.05,maximum:.95,period:32},drag:(_id,p)=>({lambda:clamp((p.x+3.4)/6.8,0,1)}),
        presets:[{id:'ellipse',label:'椭圆',hint:'二次型两个特征值同号',values:{lambda:.3}},{id:'lines',label:'退化直线',hint:'λ=0.5，方程为 x²=1',values:{lambda:.5}},{id:'hyperbola',label:'双曲线',hint:'二次型两个特征值异号',values:{lambda:.8}}]}),
    spec('voronoi-lloyd-relaxation','分区 · 质心自组织',lloydScene,[num('count','种子数量',20,4,32,1),num('density','向右增加的密度',0,-.85,.85),{kind:'toggle',key:'iterating',label:'自动迭代',defaultValue:true},{kind:'toggle',key:'autoTour',label:'收敛后展播下一组初值',defaultValue:false},num('seed','初始布局种子',17,1,999,1)],'种子移向自己区域的质心，区域重新组织；拖动可扰动，选中后可锁点，再看其余区域如何调整。',{
        snapshotComparison:true,drag:(id,p,c)=>{lloydFor(c).drag(Number(id.split(':')[1]),p);return{autoTour:false};},
        actions:[{id:'LloydStep',label:'完成一步迭代',run:c=>{lloydFor(c).iterate();return{iterating:false};}},
            {id:'LloydLock',label:'锁定 / 释放选中种子',run:c=>{const m=lloydFor(c);if(m.locked.has(m.selected))m.locked.delete(m.selected);else m.locked.add(m.selected);m.converged=false;return{autoTour:false};}},
            {id:'LloydNew',label:'换一组初始布局',run:c=>({seed:(Number(c.values.seed)+37)%999+1})}]}),
    spec('newton-root-basins','牛顿迭代吸引域',newtonScene,[num('pointX','初值实部',.2,-2.7,2.7),num('pointY','初值虚部',.3,-2,2),num('rootX','可动根实部',-.5,-2,2),num('rootY','可动根虚部',.8660254,.15,1.8)],'拖动金点看真实迭代路径；拖动紫色根，背景按新的根分布重新计算，尚未计算处保持透明。',{
        drag:(id,p):ParameterValues=>id==='root'?{rootX:clamp(p.x,-2,2),rootY:clamp(p.y,.15,1.8)}:{pointX:clamp(p.x,-2.7,2.7),pointY:clamp(p.y,-2,2)}}),
    spec('green-circulation-flux','格林 · 环流与通量',greenScene,[select('fieldMode','观察的场与积分','circulation',[['circulation','旋转场 · 环流'],['flux','辐射场 · 通量']]),num('radius','区域右侧半径',1.9,.7,2.6),num('height','区域顶部半径',1.25,.6,1.9),select('region','区域形状','polygon',[['polygon','可编辑简单多边形'],['ellipse','椭圆']]),num('left','左顶点半径',1.8,.6,2.6),num('bottom','下顶点半径',1.1,.6,1.9)],'拖动边界改变区域；场的局部贡献与整条边界的积分始终对应，旋转与辐射分别观察。',{
        drag:(id,p):ParameterValues=>id==='height'?{height:clamp(p.y,.6,1.9)}:id==='left'?{left:clamp(-p.x,.6,2.6)}:id==='bottom'?{bottom:clamp(-p.y,.6,1.9)}:{radius:clamp(p.x,.7,2.6)}}),
    spec('convolution-overlap','卷积 · 重叠生成',convolutionScene,[num('shift','核的平移位置',0,-3.2,3.2),num('width','核半宽',.65,.25,1.5),select('kernel','归一化核','triangle',[['triangle','三角核'],['box','方形核'],['ramp','非对称斜坡核']]),select('input','原始函数','box',[['box','方波'],['triangle','三角脉冲'],['double','双脉冲'],['custom','拖动折线函数']]),...Array.from({length:5},(_,i)=>num(`sample${i}`,`折线采样 ${i+1}`,[0,.4,1,.6,0][i],0,1.5))],'拖动紫色柄平移核，金色乘积面积就是副图当前输出；改变核宽，高度按归一化同步变化。',{
        sweep:{key:'shift',minimum:-3.2,maximum:3.2,period:24},drag:(id,p):ParameterValues=>id.startsWith('sample:')?{input:'custom',[`sample${id.split(':')[1]}`]:clamp(p.y,0,1.5)}:{shift:clamp(p.x,-3.2,3.2)}}),
].map(explorationInquirySpec);
