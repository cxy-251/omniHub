import { body,circle,distance,fixed,label,path,polygon,rail,scene,vector,type ExperimentScene,type Point } from '../../../animation/ExperimentScene';
import { sampleCurve,TAU } from '../../../animation/CurveSampling';
import { clipPlotSegment,plotLine } from '../../../animation/PlotClipping';
import { phasePortrait,signalPlot } from '../../../animation/ScientificPlots';
import type { StudioContext } from '../../../templates/ParametricStudioSpec';
import { ellipseAxes,ellipsePoint } from '../ellipse-studio/EllipseGeometry';
import { ellipseDirectrix,ellipseStripArea,ellipseTangent,hyperbolaTangent,parabolaChord,unifiedConic,unifiedConicBranches } from './ConicRelationGeometry';
import { quantityBars,productAreas } from '../../../ui/experiment/RelationDiagrams';
import { dimensionSegment,rightAngleMark } from '../../../ui/experiment/GeometryMeasurements';
import { conicSignals } from './ConicObservations';
import {conicProbeValue,conicProbeBranch} from '../analysis/ConicProbe';
import {ellipseProbeAngle} from '../ellipse-studio/EllipseInquiry';
import {observe} from '../../../ui/experiment/ObservationFocus';
import {unifiedProbe} from '../analysis/OpticInquiry';

const origin={x:0,y:0};
const line=(s:ExperimentScene,p:Point,d:Point,ink:'white'|'purple'|'muted'='white',opacity=.7)=>{
    const ends=plotLine(p,d,s.bounds);if(ends)path(s,ends,ink,1.3,opacity);
};
function ellipseBase(c:StudioContext,formula:string,note:string,bounds:[number,number,number,number]=[-3.4,3.4,-3.4,3.4]){
    const e=Number(c.values.eccentricity),{a,b}=ellipseAxes(e),theta=ellipseProbeAngle(c),p=ellipsePoint(a,b,theta);
    const s=scene('椭圆关联公式',formula,note,bounds);
    path(s,sampleCurve(t=>ellipsePoint(a,b,t),480),'cyan',2.8,.85,false,true);
    if(c.values.showHistory)path(s,sampleCurve(t=>ellipsePoint(a,b,t),100,theta-.8,theta),'amber',3,.95,true,true);
    if(c.values.showGuides){line(s,origin,{x:1,y:0},'muted',.25);line(s,origin,{x:0,y:1},'muted',.25);}
    body(s,origin,.035,'white');body(s,p,.1,'coral');return{s,e,a,b,theta,p};
}
export function unifiedConicScene(c:StudioContext):ExperimentScene{
    const e=Number(c.values.eccentricity),probe=unifiedProbe(c),p=probe.point;
    const s=scene('统一的焦点—准线定义','PF = e·dist(P,d) · r = 2e/(1−e cosθ)',
        '固定焦点 F 与准线 x=−2，只改距离比 e：小于 1 为椭圆，等于 1 为抛物线，大于 1 为双曲线。无界分支按固定视窗裁剪，不跨渐近方向连线。',[-4.8,5.2,-4,4]);
    rail(s,[{x:-2,y:-3.6},{x:-2,y:3.6}]);label(s,'d: x=−2',{x:-2,y:3.65},'white',0,0);
    if(c.values.showGuides)for(const reference of [.65,1,1.8])if(Math.abs(reference-e)>.03)
        for(const run of unifiedConicBranches(reference,s.bounds))path(s,run,'muted',1,.2);
    for(const run of unifiedConicBranches(e,s.bounds))path(s,run,'cyan',2.8,.95,false,true);
    body(s,origin,.1,'purple');label(s,'F',origin,'purple',14,-18);
    if(!p){s.note+=probe.kind==='infinite'?' · 这是精确零分母方向，没有有限 P；不夹成巨大假点。':' · e<1 没有无穷远方向，请关闭该检验再观察有限点。';
        if(probe.kind==='infinite')vector(s,origin,{x:3*Math.cos(probe.theta),y:3*Math.sin(probe.theta)},'coral');
        s.detail=scene('当前无有限距离比','','方向指示不是曲线上的有限点。',[-1.5,1.5,-1,1]);label(s.detail,probe.kind==='infinite'?'无有限 P':'椭圆无此方向',{x:0,y:0},'coral',0,0);
        s.readouts=[{label:'曲线类型',value:e===1?'抛物线':e<1?'椭圆':'双曲线'},{label:'离心率 e',value:fixed(e,2)},{label:'PF / dist(P,d)',value:'无有限 P'},{label:'统一定义误差',value:'不适用'},{label:'模型时间',value:`${fixed(c.time,2)} s`}];
        observe(s,{id:'unified-focus',label:'固定焦点与无穷方向',at:origin,formula:'1−e cosθ=0',description:s.note,readoutLabels:['离心率 e','PF / dist(P,d)']},[]);return s;}
    const foot={x:-2,y:p.y},visible=p.x>=s.bounds[0]&&p.x<=s.bounds[1]&&p.y>=s.bounds[2]&&p.y<=s.bounds[3],legs=[];
    if(c.values.showGuides){for(const [a,b,ink]of [[origin,p,'purple'],[p,foot,'amber']] as const){const clipped=clipPlotSegment(a,b,s.bounds);if(clipped){path(s,clipped,ink,2.6,1,false,true);legs.push(s.shapes[s.shapes.length-1]);}}
        if(Math.abs(foot.y)<=3.6){body(s,foot,.06,'amber');rightAngleMark(s,foot,{x:1,y:0},{x:0,y:1},.14,'amber');}}
    if(visible){body(s,p,.105,'coral');s.handles=[{id:'OpticProbe',at:p,ink:'coral'}];}else{s.note+=' · 当前有限 P 位于固定视窗外；保留真实距离，不将它搬回画布。';label(s,'P 在画外',{x:0,y:3.6},'coral',0,0);}
    const focus=distance(origin,p),directrix=Math.abs(p.x+2);
    s.detail=quantityBars([{label:'PF / d',value:focus/directrix,ink:'purple'},{label:'设定 e',value:e,ink:'cyan'}],[0,2],'固定无量纲刻度 · 实际长度另列，近渐近方向不截短距离');
    s.readouts=[{label:'曲线类型',value:Math.abs(e-1)<1e-8?'抛物线':e<1?'椭圆':'双曲线'},
        {label:'离心率 e',value:fixed(e,2)},{label:'PF / dist(P,d)',value:fixed(focus/directrix,6)},
        {label:'统一定义误差',value:Math.abs(focus-e*directrix).toExponential(1)},{label:'模型时间',value:`${fixed(c.time,2)} s`},
        {label:'实际焦点距离 PF',value:focus.toFixed(5)},{label:'实际准线距离',value:directrix.toFixed(5)}];
    if(visible)observe(s,{id:'unified-probe',label:p.x< -2?'准线左侧的另一支':'同一距离定义上的 P',at:p,formula:'|r|=e|x+2| · r=2e/(1−e cosθ)',description:`PF=${focus.toFixed(5)}，准线距=${directrix.toFixed(5)}。${probe.denominator<0?'当前有向 r 为负，实际方向与参数 θ 相反；两个真实距离仍为正。':'半径分母非零，当前点为有限构造。'}副图比较比值，避免把无界长度夹进固定短量程。`,readoutLabels:['PF / dist(P,d)','实际焦点距离 PF','实际准线距离','统一定义误差']},legs);return s;
}
export function ellipseDirectrixScene(c:StudioContext):ExperimentScene{
    const {s,e,a,b,theta,p}=ellipseBase(c,'c=ae · 准线 x=a/e · PF=e·dist(P,d)',
        '椭圆不只满足焦距和：取右焦点 F 与右准线 x=a/e，距离比仍恒为 e。准线出视野时箭头只指示方向，保留同一主相机，小图按真实长度比较。');
    const d=ellipseDirectrix(a,e,theta),h=distance(p,d.focus),v=Math.abs(p.x-d.foot.x);
    if(d.foot.x<s.bounds[1]-.08){rail(s,[{x:d.foot.x,y:-2.8},{x:d.foot.x,y:2.8}]);path(s,[p,d.foot],'amber',2.4,.95,false,true);body(s,d.foot,.05,'amber');}
    else{vector(s,{x:2.7,y:p.y},{x:3.25,y:p.y},'amber',1);label(s,'准线在画外 →',{x:2.75,y:p.y},'amber',-10,20);}
    path(s,[d.focus,p],'purple',3,1,false,true);body(s,d.focus,.09,'purple');label(s,'F',d.focus,'purple',14,-18);
    const focalLeg=s.shapes[s.shapes.length-2];
    s.detail=quantityBars([{label:'PF',value:h,ink:'purple'},{label:'准线 d',value:v,ink:'amber'},
        {label:'e × d',value:e*v,ink:'cyan'}],[0,a/e+a],'整圈固定量程 a/e+a · PF = e·d');
    s.readouts=[{label:'焦距 c',value:fixed(a*e)},{label:'准线位置 a/e',value:fixed(a/e)},
        {label:'实际距离比',value:fixed(h/v,6)},{label:'距离比误差',value:Math.abs(h-e*v).toExponential(1)},
        {label:'方程残差',value:Math.abs(p.x*p.x/(a*a)+p.y*p.y/(b*b)-1).toExponential(1)}];
    observe(s,{id:'ellipse-point',label:'同一点的焦距与准线距离',at:p,description:`焦点 F=(ae,0)，准线 x=a/e=${(a/e).toFixed(3)}；屏幕上的箭头只指向画外准线，副图保留真实垂距而非箭头长度。`,formula:'PF=e|x−a/e| · c=ae',readoutLabels:['距离比误差','实际距离比','准线位置 a/e']},[focalLeg]);
    observe(s,{id:'right-focus',label:'右焦点 F',at:d.focus,description:'这是同一椭圆右焦点。距离和定义、焦点—准线定义与标准方程在同一对半轴上成立，并非三套互不相干的动画。',formula:'c²=a²−b² · e=c/a',readoutLabels:['焦距 c','方程残差']},[focalLeg]);return s;
}
export function ellipseTangentScene(c:StudioContext):ExperimentScene{
    const {s,a,b,theta,p}=ellipseBase(c,'xx₀/a² + yy₀/b² = 1 · h²=a²cos²α+b²sin²α',
        '同一椭圆：标准方程求出梯度法线，再得到切线。O 到当前切线的垂足给出支撑距离 h；整族切线的内边界仍是原椭圆。');
    const q=ellipseTangent(a,b,theta),n={x:Math.cos(q.gradientAngle),y:Math.sin(q.gradientAngle)},foot={x:n.x*q.support,y:n.y*q.support};
    if(c.values.showHistory)for(let i=0;i<64;i++){const q=ellipseTangent(a,b,i*TAU/64);line(s,q.point,q.tangent,'purple',.12);}
    if(c.values.showHistory)path(s,sampleCurve(alpha=>{const h=Math.hypot(a*Math.cos(alpha),b*Math.sin(alpha));return{x:h*Math.cos(alpha),y:h*Math.sin(alpha)};},240),'amber',1.25,.3);
    line(s,p,q.tangent,'white',.95);const tangentLine=s.shapes[s.shapes.length-1];path(s,[origin,foot],'amber',3,1,false,true);const supportLeg=s.shapes[s.shapes.length-1];
    body(s,foot,.075,'amber');vector(s,p,{x:p.x+n.x*.65,y:p.y+n.y*.65},'purple',.8);
    if(c.values.showGuides)rightAngleMark(s,foot,n,q.tangent,.13);
    const support=(alpha:number):number=>Math.hypot(a*Math.cos(alpha),b*Math.sin(alpha));
    s.detail=conicSignals(`support:${a}:${b}`,[-Math.PI,Math.PI],q.gradientAngle,[
        {label:'支撑 h',ink:'amber',sample:support,minimum:0,maximum:a*1.05},
        {label:'半径 ρ',ink:'purple',sample:alpha=>a*a*b*b/support(alpha)**3,minimum:0,maximum:a*a/b*1.05}],
        '同一法向角 α · ρ=a²b²/h³，独立刻度');
    s.readouts=[{label:'切线截式残差',value:Math.abs(p.x*p.x/(a*a)+p.y*p.y/(b*b)-1).toExponential(1)},
        {label:'法向角 α',value:`${fixed(q.gradientAngle*180/Math.PI,1)}°`},{label:'支撑距离 h',value:fixed(q.support)},
        {label:'法向与切向点积',value:Math.abs(q.normal.x*q.tangent.x+q.normal.y*q.tangent.y).toExponential(1)},
        {label:'半轴 a / b',value:`${fixed(a,2)} / ${fixed(b,2)}`}];
    observe(s,{id:'ellipse-point',label:'P 处的切线与梯度',at:p,description:'把当前坐标代入标准方程的双线性形式得到切线；梯度是它的法向量。参数角 θ 与法向角 α 通常不同。',formula:'xx₀/a²+yy₀/b²=1 · n∥(x₀/a²,y₀/b²)',readoutLabels:['切线截式残差','法向与切向点积','法向角 α']},[tangentLine,supportLeg]);
    observe(s,{id:'support-foot',label:'O 到切线的垂足',at:foot,description:'金段是最短距离 h，金色足点曲线不是原椭圆。随着法向角变化，h 与曲率半径满足 ρ=a²b²/h³。',formula:'h²=a²cos²α+b²sin²α · ρ=a²b²/h³',readoutLabels:['支撑距离 h','法向角 α']},[supportLeg,tangentLine]);return s;
}
export function ellipseAreaScene(c:StudioContext):ExperimentScene{
    const {s,a,b,theta,p}=ellipseBase(c,'S(x)=∫₋ₐˣ 2b√(1−u²/a²)du · S(a)=πab',
        '同一椭圆按竖直弦分割，累加到描绘点横坐标。金色弦高是面积函数的导数；读数区分解析面积和 48 条中点矩形近似。');
    const count=Math.max(8,Math.min(192,Math.round(Number(c.values.ellipseStrips??48)))),x=p.x,dx=(x+a)/count;let approximation=0;
    for(let i=0;i<count;i++){
        const u=-a+(i+.5)*dx,h=b*Math.sqrt(Math.max(0,1-u*u/(a*a)));approximation+=2*h*dx;
        polygon(s,[{x:u-dx/2,y:-h},{x:u+dx/2,y:-h},{x:u+dx/2,y:h},{x:u-dx/2,y:h}],'cyan',.1+(i%2)*.05);
        if(dx>1e-10)observe(s,{id:`ellipse-strip:${i}`,label:`第 ${i+1}/${count} 条中点矩形`,at:{x:u,y:0},description:`中点 u=${u.toFixed(4)}，宽 Δx=${dx.toFixed(4)}，弦高=${(2*h).toFixed(4)}；本条面积贡献 ${(2*h*dx).toFixed(6)}。这些贡献相加才是数值近似。`,formula:'ΔSᵢ=2b√(1−uᵢ²/a²)Δx',readoutLabels:[`${count} 条近似面积`,'面积近似误差']},[s.shapes[s.shapes.length-1]]);
    }
    const height=2*b*Math.sqrt(Math.max(0,1-x*x/(a*a)));
    path(s,[{x,y:-height/2},{x,y:height/2}],'amber',3,1,false,true);
    const areaBoundary=s.shapes[s.shapes.length-1];
    const exact=ellipseStripArea(a,b,x);
    s.detail=conicSignals(`ellipse-area:${a}:${b}`,[-a,a],x,[
        {label:'面积 S',ink:'cyan',sample:u=>ellipseStripArea(a,b,u),minimum:0,maximum:Math.PI*a*b*1.05},
        {label:'弦高 h',ink:'amber',sample:u=>2*b*Math.sqrt(Math.max(0,1-u*u/(a*a))),minimum:0,maximum:2*b*1.05}],
        '同一横坐标 x · S′(x)=弦高，独立刻度');
    s.note=s.note.replace('48 条',`${count} 条`);
    s.readouts=[{label:'解析累计面积 S',value:fixed(exact)},{label:`${count} 条近似面积`,value:fixed(approximation)},
        {label:'面积近似误差',value:Math.abs(approximation-exact).toExponential(2)},
        {label:'dS/dx = 弦高',value:fixed(height)},{label:'全椭圆面积 πab',value:fixed(Math.PI*a*b)}];
    observe(s,{id:'ellipse-point',label:'累计边界 P 与局部导数',at:p,description:'金色竖弦给出面积对 x 的真实增长率。拖 P 移动积分上限；改变矩形数会改近似结果，不会改变解析面积。点击中轴附近的矩形查看单条贡献。',formula:'S′(x)=2b√(1−x²/a²) · S(a)=πab',readoutLabels:['dS/dx = 弦高','解析累计面积 S','面积近似误差']},[areaBoundary]);return s;
}
export function parabolaChordScene(c:StudioContext):ExperimentScene{
    const f=Number(c.values.focal),u=conicProbeValue(c,1.35,.9),q=parabolaChord(f,u,Number(c.values.chordHalf??.75));
    const s=scene('弦中点与切线的关联','弦斜率 = u/2f = y′(u) · Mᵧ−Pᵧ=h²/4f',
        '弦两端横坐标为 u−h、u+h；中点 M 在 P 正上方。弦始终平行于 P 处切线，固定半弦宽时中点与曲线的竖直间距恒为 h²/4f。',[-3.2,3.2,-1.5,3.8]);
    path(s,sampleCurve(x=>({x,y:x*x/(4*f)}),400,-2.8,2.8),'cyan',2.7,.9,false,true);
    if(c.values.showHistory&&c.values.probeAutomatic!==false)path(s,sampleCurve(t=>parabolaChord(f,1.35*Math.sin(t*.9)).point,100,c.time-.9,c.time),'amber',3,.8,true,true);
    path(s,[q.a,q.b],'purple',3,1,false,true);path(s,[q.mid,q.point],'amber',3,1,false,true);
    const chordShape=s.shapes[s.shapes.length-2],gapShape=s.shapes[s.shapes.length-1];
    if(c.values.showGuides)line(s,q.point,{x:1,y:q.slope},'white',.8);
    for(const [p,ink]of [[q.a,'purple'],[q.b,'purple'],[q.mid,'amber'],[q.point,'coral']] as const)body(s,p,.085,ink);
    label(s,'M',q.mid,'amber',16,16);label(s,'P',q.point,'coral',16,-18);
    if(c.values.showGuides)dimensionSegment(s,q.point,q.mid,`h²/4f`,'amber',-.17);
    s.detail=conicSignals(`parabola-chord:${f}:${c.values.chordHalf??.75}`,[-1.35,1.35],u,[
        {label:'斜率',ink:'purple',sample:x=>x/(2*f),minimum:-1.2,maximum:1.2},
        {label:'竖间距',ink:'amber',sample:()=>q.gap,minimum:0,maximum:1.2**2/(4*f)*1.08}],
        '同一中点位置 u · 斜率改变，竖直间距不变');
    s.readouts=[{label:'弦斜率',value:fixed((q.b.y-q.a.y)/(q.b.x-q.a.x))},{label:'切线导数',value:fixed(q.slope)},
        {label:'竖直间距 Mᵧ−Pᵧ',value:fixed(q.mid.y-q.point.y)},
        {label:'恒间距误差',value:Math.abs(q.mid.y-q.point.y-q.gap).toExponential(1)},{label:'焦距参数 f',value:fixed(f,2)}];
    observe(s,{id:'conic-probe',label:'P 的导数与对称弦',at:q.point,description:'两端横坐标为 u−h、u+h，代入同一个二次函数后，割线斜率恰等于 u 处导数。这里是抛物线的精确关系，不是“h 很小”的近似。',formula:'[f(u+h)−f(u−h)]/(2h)=f′(u)',readoutLabels:['弦斜率','切线导数','恒间距误差']},[chordShape,gapShape]);
    observe(s,{id:'parabola-chord-midpoint',label:'弦中点 M',at:q.mid,description:'M 与 P 横坐标相同；竖直间距是 h²/4f，随着 h 平方增长。它不是中点到切线的垂距，斜率变化时两种距离应区分。',formula:'Mᵧ−Pᵧ=h²/(4f)',readoutLabels:['竖直间距 Mᵧ−Pᵧ','恒间距误差']},[chordShape,gapShape]);return s;
}
export function hyperbolaTangentScene(c:StudioContext):ExperimentScene{
    const e=Number(c.values.eccentricity),b=Math.sqrt(e*e-1),u=conicProbeValue(c,.85,.8),sign=conicProbeBranch(c),right=hyperbolaTangent(1,b,u),mirror=(p:Point):Point=>({x:sign*p.x,y:p.y}),q={...right,point:mirror(right.point),first:mirror(right.first),second:mirror(right.second)};
    const s=scene('切线在动，三角形面积不变','x cosh u/a − y sinh u/b=1 · S△OAB=ab · P=(A+B)/2',
        '同一双曲线的切线与两条渐近线交于 A、B。切点 P 始终是 AB 中点，三角形 OAB 随运动拉伸却保持面积 ab；这不是等面积贴图动画。',[-3.3,3.8,-4.2,4.2]);
    for(const sign of [-1,1])path(s,sampleCurve(t=>({x:sign*Math.cosh(t),y:b*Math.sinh(t)}),300,-1.45,1.45),'cyan',2.4,.8,false,true);
    if(c.values.showHistory&&c.values.probeAutomatic!==false)path(s,sampleCurve(t=>mirror(hyperbolaTangent(1,b,.85*Math.sin(t*.8)).point),100,c.time-.9,c.time),'amber',3,.8,true,true);
    if(c.values.showGuides){line(s,origin,{x:1,y:b},'muted',.65);line(s,origin,{x:1,y:-b},'muted',.65);}
    polygon(s,[origin,q.first,q.second],'purple',.12);path(s,[origin,q.first,q.second,origin],'purple',2.3,.8,false,true);
    path(s,[q.first,q.second],'amber',3.1,1,false,true);
    const tangentChord=s.shapes[s.shapes.length-1];
    body(s,origin,.06,'white');body(s,q.first,.08,'purple');body(s,q.second,.08,'purple');body(s,q.point,.105,'coral');
    label(s,'A',q.first,'purple',14,14);label(s,'B',q.second,'purple',14,-18);label(s,'P',q.point,'coral',18,14);
    const length=distance(q.first,q.second),height=2*b/length,scale=Math.sqrt(b);
    const footOnLine={x:(q.first.x*q.second.y-q.first.y*q.second.x)*(q.second.y-q.first.y)/length**2,
        y:-(q.first.x*q.second.y-q.first.y*q.second.x)*(q.second.x-q.first.x)/length**2};
    if(c.values.showGuides){path(s,[origin,footOnLine],'white',1.2,.55);rightAngleMark(s,footOnLine,
        {x:-footOnLine.x,y:-footOnLine.y},{x:q.second.x-q.first.x,y:q.second.y-q.first.y},.12);}
    s.detail=productAreas([{label:'归一化面积',first:length/(2*scale),second:height/scale,ink:'amber'}],2.4,
        '等面积矩形 · 宽=底边/(2√ab)，高=高/√ab');
    s.readouts=[{label:'S△OAB',value:fixed(q.area,6)},{label:'半轴乘积 ab',value:fixed(b,6)},
        {label:'恒面积误差',value:Math.abs(q.area-b).toExponential(1)},
        {label:'切点中点误差',value:distance(q.point,{x:(q.first.x+q.second.x)/2,y:(q.first.y+q.second.y)/2}).toExponential(1)},
        {label:'离心率 e',value:fixed(e,2)}];if(sign<0){s.formula='−x cosh u/a − y sinh u/b=1 · S△OAB=ab · P=(A+B)/2';s.note+=' · 当前切线位于真实左支，面积保持正值，中点仍由镜像后的端点计算';}
    observe(s,{id:'conic-probe',label:'P 是渐近线截弦中点',at:q.point,description:'A、B 是当前切线与两条固定渐近线的真实交点。改变分支和 u 后，P=(A+B)/2 仍精确成立；不要把它们误认为坐标轴截点。',formula:'P=(A+B)/2 · |S△OAB|=ab',readoutLabels:['切点中点误差','S△OAB','恒面积误差']},[tangentChord]);
    observe(s,{id:'hyperbola-asymptote-contact',label:'渐近线截点 A',at:q.first,description:'A、B 沿固定渐近线伸缩，底边变长时到切线的高相应缩短，三角形绝对面积始终为 ab。左支的镜像不能改成右支坐标。',formula:'|det(A,B)|/2=ab',readoutLabels:['S△OAB','半轴乘积 ab','恒面积误差']},[tangentChord]);return s;
}
