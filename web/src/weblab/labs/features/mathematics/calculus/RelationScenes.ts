import { body,circle,fixed,label,path,polygon,scene,vector,type ExperimentScene,type Point } from '../../../animation/ExperimentScene';
import { sampleCurve,TAU } from '../../../animation/CurveSampling';
import { constructionAxes,constructionLine,clippedCurve } from '../../../animation/PlotConstruction';
import type { StudioContext } from '../../../templates/ParametricStudioSpec';
import { ellipseAxes } from '../ellipse-studio/EllipseGeometry';
import { signedPolygonArea } from '../advanced-geometry/AdvancedGeometry';
import { derivativeChain } from './CalculusGeometry';
import { affineDeterminant,affineMap,constrainedQuadratic,fubiniExact,fubiniHorizontal,fubiniVertical,midpointSum,quadraticExtrema,quadraticGradient,taylorValue } from './RelationGeometry';
import { conicSignals } from '../conic-relations/ConicObservations';
import { analyticSignals } from '../analysis/MathObservations';
import { productAreas } from '../../../ui/experiment/RelationDiagrams';
import { angleMark } from '../../../ui/experiment/GeometryMeasurements';
import {affineReferenceProbe,fubiniProbePosition} from './RelationInquiry';
import {derivativeProbeX,absoluteCornerDetail} from './CalculusInquiry';
import {ellipseProbeAngle,ellipseSectorAngle} from '../ellipse-studio/EllipseInquiry';
import {observe} from '../../../ui/experiment/ObservationFocus';

const O={x:0,y:0};
export function affineJacobianScene(c:StudioContext):ExperimentScene{
    const orientation=String(c.values.orientation??'positive'),sx=Number(c.values.stretch)*(orientation==='flip'?-1:orientation==='rank-one'?0:1),sy=Number(c.values.vertical),shear=Number(c.values.shear),det=affineDeterminant(sx,sy),n=8;
    const map=(p:Point)=>affineMap(p,sx,sy,shear),probe=affineReferenceProbe(c);
    const s=scene('雅可比把小网格变成面积权重','x=sₓu+kv · y=sᵧv · dA=|sₓsᵧ| du dv',
        '拖动金色基向量端点，方格与选中面元一起变形。剪切改变角度，伸缩改变面积；探针在固定参考方格内巡游。',[-3.2,3.2,-2.4,2.4]);
    constructionAxes(s);
    const boundary=[{x:-1,y:-1},{x:1,y:-1},{x:1,y:1},{x:-1,y:1}],mapped=boundary.map(map);polygon(s,mapped,'cyan',.08);
    for(let i=0;i<=n;i++){const q=-1+2*i/n;path(s,[map({x:q,y:-1}),map({x:q,y:1})],'cyan',1.1,.45);path(s,[map({x:-1,y:q}),map({x:1,y:q})],'cyan',1.1,.45);}
    const left=-1+Math.floor((probe.x+1)*n/2)*2/n,bottom=-1+Math.floor((probe.y+1)*n/2)*2/n;
    const cell=[{x:left,y:bottom},{x:left+2/n,y:bottom},{x:left+2/n,y:bottom+2/n},{x:left,y:bottom+2/n}],mappedCell=cell.map(map);
    polygon(s,mappedCell,'amber',.28);const mappedCellShape=s.shapes[s.shapes.length-1];path(s,[...mapped,mapped[0]],'cyan',2.8,1,false,true);
    const A=map({x:1,y:0}),B=map({x:0,y:1});vector(s,O,A,'amber');vector(s,O,B,'amber');body(s,A,.07,'amber');body(s,B,.07,'amber');
    const basisShapes=s.shapes.slice(-4);
    path(s,sampleCurve(t=>map({x:Math.cos(t),y:Math.sin(t)}),180),'purple',1.8,.65);
    label(s,'拖动基向量',B,'amber',12,22);body(s,map(probe),.09,'coral');s.handles=[{id:'basis-u',at:A,ink:'amber'},{id:'basis-v',at:B,ink:'amber'}];
    if(c.values.showGuides){for(let i=0;i<=4;i++){const q=-1+i*.5;
        path(s,[{x:q,y:-1},{x:q,y:1}],'white',.8,.18);path(s,[{x:-1,y:q},{x:1,y:q}],'white',.8,.18);}}
    s.detail=productAreas([{label:'|det J|',first:Math.abs(sx),second:sy,ink:'amber'}],1.65,
        orientation==='rank-one'?'行列式为零：面元退化为线，换元不再可逆':`同一单位 · |sₓ|×sᵧ；${orientation==='flip'?'负行列式改变取向':'正取向'}`);
    s.note+=` · det J=${det.toFixed(3)}${orientation==='rank-one'?' · 非可逆映射':''}`;
    s.readouts=[{label:'面积倍率 |det J|',value:fixed(Math.abs(det))},{label:'参考总面积',value:'4.000'},
        {label:'变换后总面积',value:fixed(Math.abs(signedPolygonArea(mapped)))},{label:'选中面元面积',value:fixed(Math.abs(signedPolygonArea(mappedCell)),6)},
        {label:'面元公式误差',value:Math.abs(signedPolygonArea(mappedCell)-det*4/(n*n)).toExponential(1)}];
    observe(s,{id:'affine-probe',label:'源面元与它的真实像',at:map(probe),description:`原坐标 (u,v)=(${probe.x.toFixed(3)},${probe.y.toFixed(3)})；原单元面积 4/${n*n}，映射后 ${Math.abs(signedPolygonArea(mappedCell)).toFixed(6)}。${sx===0?'退化映射没有唯一逆像，使用原坐标控件指定源点。':'拖动红柄按真实逆矩阵恢复源坐标，不靠显示范围猜测。'}`,formula:'ΔA=|det J|ΔuΔv · det J=sₓsᵧ',readoutLabels:['选中面元面积','面积倍率 |det J|','面元公式误差']},[mappedCellShape]);
    observe(s,{id:'basis-vector-v',label:'第二基向量与剪切',at:B,description:'横移该基向量改变 k，会改变夹角但不改变 det J。纵移改变 sᵧ，才改变面积倍率；负取向与零秩另作真实分支处理。',formula:'J=[(sₓ,0),(k,sᵧ)] · det J=sₓsᵧ',readoutLabels:['面积倍率 |det J|','变换后总面积']},basisShapes);return s;
}
function fubiniDomain(s:ExperimentScene):void{
    polygon(s,[...sampleCurve(x=>({x,y:x*x}),120,0,1),{x:0,y:0}],'cyan',.11);
    path(s,sampleCurve(x=>({x,y:x*x}),120,0,1),'cyan',2.4,.9,false,true);path(s,[O,{x:1,y:1}],'purple',2.2,.9);
    constructionAxes(s);label(s,'y=x',{x:.88,y:.88},'purple',-24,18);label(s,'y=x²',{x:.82,y:.82*.82},'cyan',18,-18);
}
export function fubiniScene(c:StudioContext):ExperimentScene{
    const w=Number(c.values.density),n=Number(c.values.partitions),p=fubiniProbePosition(c),dx=1/n;
    const s=scene('同一个弯曲区域，两种积分顺序','∫₀¹∫ₓ²ˣ (1+λx)dy dx = ∫₀¹∫ᵧ√ʸ (1+λx)dx dy',
        '主图竖切：固定 x 后，y 从 x² 到 x。小图横切：固定 y 后，x 从 y 到 √y。两组积分限来自同一边界，密度不因换序而改变。',[-.15,1.2,-.15,1.2]);
    for(let i=0;i<n;i++){const lo=i*dx,hi=(i+1)*dx;polygon(s,[{x:lo,y:lo*lo},{x:hi,y:hi*hi},{x:hi,y:hi},{x:lo,y:lo}],'cyan',.06+.14*(1+w*(lo+hi)/2)/(1+w));}
    fubiniDomain(s);path(s,[{x:p,y:p*p},{x:p,y:p}],'amber',4,1,false,true);const verticalSlice=s.shapes[s.shapes.length-1];body(s,{x:p,y:(p*p+p)/2},.024,'coral');
    const d=scene('横切同一区域','y ≤ x ≤ √y','密度仍为 1+λx，先沿 x 积分。',s.bounds);fubiniDomain(d);
    for(let i=0;i<n;i++){const lo=i/n,hi=(i+1)/n;polygon(d,[{x:lo,y:lo},{x:Math.sqrt(lo),y:lo},{x:Math.sqrt(hi),y:hi},{x:hi,y:hi}],
        i%2?'purple':'cyan',.08+.12*(1+w*(Math.sqrt((lo+hi)/2)+(lo+hi)/2)/2)/(1+w));}
    path(d,[{x:p,y:p},{x:Math.sqrt(p),y:p}],'amber',3,1,false,true);body(d,{x:(p+Math.sqrt(p))/2,y:p},.02,'coral');
    d.caption='横切同一域 · 左端 x=y，右端 x=√y';s.detail=d;
    const vertical=midpointSum(x=>fubiniVertical(x,w),0,1,n),horizontal=midpointSum(y=>fubiniHorizontal(y,w),0,1,n),exact=fubiniExact(w);
    s.readouts=[{label:'解析加权总量',value:fixed(exact,6)},{label:'先 y 后 x 近似',value:fixed(vertical,6)},
        {label:'先 x 后 y 近似',value:fixed(horizontal,6)},{label:'两种近似之差',value:Math.abs(vertical-horizontal).toExponential(2)},
        {label:'横切近似误差',value:Math.abs(horizontal-exact).toExponential(2)}];
    observe(s,{id:'fubini-probe',label:'两种切法的真实积分限',at:{x:p,y:(p*p+p)/2},description:`竖切 x=${p.toFixed(3)}：y 从 ${(p*p).toFixed(3)} 到 ${p.toFixed(3)}，弦积分 ${fubiniVertical(p,w).toFixed(6)}；横切 y=${p.toFixed(3)}：x 从 ${p.toFixed(3)} 到 ${Math.sqrt(p).toFixed(3)}，弦积分 ${fubiniHorizontal(p,w).toFixed(6)}。两条局部弦一般不等长，完整积分才相同。`,formula:'∫₀¹∫ₓ²ˣρ dy dx = ∫₀¹∫ᵧ√ʸρ dx dy',readoutLabels:['解析加权总量','先 y 后 x 近似','先 x 后 y 近似','两种近似之差']},[verticalSlice]);return s;
}
export function greenAreaScene(c:StudioContext):ExperimentScene{
    const {a,b}=ellipseAxes(Number(c.values.eccentricity)),n=Number(c.values.partitions),t=ellipseProbeAngle(c),sign=c.values.boundaryDirection==='clockwise'?-1:1,raw=ellipseSectorAngle(c),
        travel=sign>0?raw:raw===0?0:raw===TAU?-TAU:raw-TAU,phase=Math.abs(travel);
    const point=(theta:number):Point=>({x:a*Math.cos(theta),y:b*Math.sin(theta)}),boundary=sampleCurve(q=>point(sign*q),n).slice(0,n),area=signedPolygonArea(boundary);
    const s=scene('沿边界走一圈，也能量出内部面积','S=½∮(x dy−y dx) · 离散化得到鞋带公式',
        '逆时针边界积分累计有向面积。三角扇形与多边形来自实际采样点；青线是精确椭圆，金色折线是有限分割近似，两者明确区分。',[-3.4,3.4,-3.4,3.4]);
    constructionAxes(s);for(let i=0;i<n;i++){const triangle=[O,boundary[i],boundary[(i+1)%n]];polygon(s,triangle,i%2?'purple':'cyan',.08);
        observe(s,{id:`green-edge:${i}`,label:`第 ${i+1}/${n} 段边界的贡献`,at:{x:(triangle[1].x+triangle[2].x)/2,y:(triangle[1].y+triangle[2].y)/2},description:`本段叉积面积 ${signedPolygonArea(triangle).toFixed(6)}；点的顺序改变，符号随之改变。所有段加起来是有向多边形面积，不把绝对值逐段相加冒充边界积分。`,formula:'ΔSᵢ=(xᵢyᵢ₊₁−yᵢxᵢ₊₁)/2',readoutLabels:['边界多边形面积','边界求积误差']},[s.shapes[s.shapes.length-1]]);}
    polygon(s,[O,...sampleCurve(point,Math.max(2,Math.ceil(phase*32)),0,travel)],sign>0?'amber':'purple',.13);const sweptSector=s.shapes[s.shapes.length-1];
    path(s,sampleCurve(point,360),'cyan',2.5,1,false,true);path(s,[...boundary,boundary[0]],'amber',1.2,.75);
    if(c.values.showGuides)for(let i=0;i<8;i++){const theta=i*TAU/8,p=point(theta),tangent={x:-a*Math.sin(theta),y:b*Math.cos(theta)},d=Math.hypot(tangent.x,tangent.y);
        vector(s,p,{x:p.x+tangent.x*.32/d,y:p.y+tangent.y*.32/d},'white',.7);}
    body(s,point(t),.1,'coral');
    const delta=TAU/n,index=Math.floor(phase/delta),fraction=phase/delta-index,A=boundary[index%n],B=boundary[(index+1)%n];
    const polygonPoint={x:A.x+(B.x-A.x)*fraction,y:A.y+(B.y-A.y)*fraction};
    if(c.values.showGuides){body(s,polygonPoint,.045,'purple');path(s,[point(t),polygonPoint],'white',1.2,.7);}
    const maximumError=Math.PI*a*b*(1-Math.sin(TAU/12)/(TAU/12));
    s.detail=conicSignals(`green-error:${a}:${b}:${n}:${sign}`,[0,TAU],phase,[
        {label:'累计面积',ink:'amber',sample:theta=>sign*a*b*theta/2,minimum:sign>0?0:-Math.PI*a*b*1.05,maximum:sign>0?Math.PI*a*b*1.05:0},
        {label:'离散差额',ink:'purple',sample:theta=>(sign*Math.PI*a*b-area)*theta/TAU,minimum:sign>0?0:-maximumError*1.05,maximum:sign>0?maximumError*1.05:0}],
        '同一绕行角 θ · 下行按最粗 12 边形误差定标');
    s.readouts=[{label:sign>0?'精确面积 πab':'精确有向面积 −πab',value:fixed(sign*Math.PI*a*b,6)},{label:'边界多边形面积',value:fixed(area,6)},
        {label:'边界求积误差',value:Math.abs(area-sign*Math.PI*a*b).toExponential(3)},
        {label:'本周累计面积',value:fixed(a*b*travel/2)},{label:'边界分割数',value:String(n)}];
    if(sign<0){s.formula='顺时针：½∮(x dy−y dx)=−πab · 几何面积=|有向面积|';s.note='顺时针真实反转边界点序与有向叉积，区域形状不变。累计面积和鞋带和保留负号；右图下行同样保留有向误差，不把负数取绝对值后改名为积分。';}
    observe(s,{id:'ellipse-point',label:'边界积分的当前点与累计扇形',at:point(t),description:`当前${sign>0?'逆':'顺'}时针累计量 ${(a*b*travel/2).toFixed(6)}；真实椭圆与有限多边形不同，单段贡献可点选。方向改符号，不移动中心或改变区域。`,formula:s.formula,readoutLabels:['本周累计面积','边界多边形面积','边界求积误差']},[sweptSector]);return s;
}
export function taylorScene(c:StudioContext):ExperimentScene{
    const w=Number(c.values.weight),radius=Number(c.values.neighborhood),order=Number(c.values.order),center=derivativeProbeX(c),family=String(c.values.functionFamily??'sine'),d=derivativeChain(center,w,family);
    const fn=(x:number)=>derivativeChain(x,w,family)[0],approx=(h:number,n=order)=>taylorValue(center,w,h,n,family);
    const terms=['f(x₀)','f′(x₀)h','f″(x₀)h²/2','f‴(x₀)h³/6'];
    const s=scene('一阶到三阶，逐层修正局部形状',`T${['₀','₁','₂','₃'][order]}(h)=${terms.slice(0,order+1).join('+')}`,
        '同一展开点比较直线、二次与三次近似。颜色填充显示选中近似的真实误差；缩小邻域观察收敛，余项上界与采样误差分别显示。',[-4,4,-3.7,8.5]);
    constructionAxes(s);clippedCurve(s,sampleCurve(x=>({x,y:fn(x)}),320,-4,4),'cyan',2.6,.95,true);
    if(!Number.isFinite(d[1])){s.note='展开点不可导，无法构造一至三阶泰勒多项式。移开展开点，可观察单侧线性片段及跨尖点误差。';s.readouts=[{label:'选中近似阶数',value:String(order)},{label:'展开点 x₀',value:fixed(center)},{label:'采样最大误差',value:'不定义'},{label:'理论余项上界',value:'不适用'},{label:'函数族',value:'绝对值'}];
        s.detail=absoluteCornerDetail();
        observe(s,{id:'taylor-center',label:'没有合法泰勒展开的原点',at:{x:center,y:d[0]},description:'这里缺少唯一的一阶导数，所以不能继续拼出一个假的二次或三次泰勒多项式。将展开点移到非零位置，再检查邻域是否跨过尖点。',formula:'f(x)=|x| · x₀=0 不可导',readoutLabels:['采样最大误差','理论余项上界']},s.shapes);return s;}
    const region=[...sampleCurve(h=>({x:center+h,y:fn(center+h)}),120,-radius,radius),...sampleCurve(h=>({x:center+h,y:approx(h)}),120,radius,-radius)];
    // One full-cycle camera includes every legal neighborhood and all three finite approximations.
    polygon(s,region,'amber',.13);
    for(const n of [1,2,3]){const start=s.shapes.length;clippedCurve(s,sampleCurve(h=>({x:center+h,y:approx(h,n)}),150,-radius,radius),n===1?'white':n===2?'purple':'amber',n===order?3:1.3,n===order?1:.4,true);
        observe(s,{id:`taylor-order:${n}`,label:`${n} 阶近似的真实端点`,at:{x:center+radius,y:approx(radius,n)},description:`同一展开点 ${center.toFixed(4)}、偏移 h=${radius.toFixed(3)}，T${n}=${approx(radius,n).toFixed(6)}；实际函数值 ${fn(center+radius).toFixed(6)}。每一级只增加同一点的一个导数项，不改变原函数。`,formula:`T${n}=f(x₀)+f′(x₀)h${n>=2?'+f″(x₀)h²/2':''}${n>=3?'+f‴(x₀)h³/6':''}`,readoutLabels:['采样最大误差','理论余项上界','展开点 x₀']},s.shapes.slice(start));}
    body(s,{x:center,y:d[0]},.1,'coral');label(s,'x₀',{x:center,y:d[0]},'coral',18,20);
    const coefficients=family==='cubic'?[.3*3.9,.3,0]:family==='exponential'?[.36*.25*Math.exp(.6*3.9)+2*w,.216*.25*Math.exp(.6*3.9),.1296*.25*Math.exp(.6*3.9)]:[1+2*w,1,1];
    const bounds=family==='absolute'?[2*radius,2*radius,2*radius]:[coefficients[0]*radius**2/2,coefficients[1]*radius**3/6,coefficients[2]*radius**4/24],bound=bounds[order-1];
    const errors=sampleCurve(h=>({x:h,y:fn(center+h)-approx(h)}),180,-radius,radius),max=Math.max(...errors.map(p=>Math.abs(p.y)));
    s.detail=analyticSignals(undefined,[-radius,radius],radius,[1,2,3].map((n,i)=>({
        label:`${n}阶误差`,ink:(['white','purple','amber'] as const)[i],minimum:-Math.max(1e-12,bounds[i])*1.05,maximum:Math.max(1e-12,bounds[i])*1.05,
        sample:h=>fn(center+h)-approx(h,n)})),'同一偏移 h · 各行按各自理论余项界定标');
    s.readouts=[{label:'选中近似阶数',value:String(order)},{label:'展开点 x₀',value:fixed(center)},
        {label:'采样最大误差',value:fixed(max,6)},{label:'理论余项上界',value:family==='absolute'&&radius>=Math.abs(center)?'跨不可导点，不适用':fixed(family==='absolute'?0:bound,6)},
        {label:'模型时间',value:`${fixed(c.time,2)} s`}];
    observe(s,{id:'taylor-center',label:'同一函数的展开点 x₀',at:{x:center,y:d[0]},description:'拖动这一点会同时改变所有阶近似的系数，而不是平移一组预画曲线。余项上界必须满足光滑条件；跨过绝对值尖点时不能套用。',formula:'Tₙ(h)=Σ f⁽ᵏ⁾(x₀)hᵏ/k!',readoutLabels:['展开点 x₀','采样最大误差','理论余项上界']},s.shapes.filter(q=>q.objectIds?.some(id=>id.startsWith('taylor-order:'))));return s;
}
let fieldWeight=NaN,cachedField:ExperimentScene['field'];
function quadraticField(weight:number):NonNullable<ExperimentScene['field']>{
    if(weight!==fieldWeight||!cachedField){const columns=49,rows=49,values=new Float32Array(columns*rows);
        for(let j=0;j<rows;j++)for(let i=0;i<columns;i++)values[j*columns+i]=constrainedQuadratic({x:-3.1+6.2*i/(columns-1),y:-3.1+6.2*j/(rows-1)},weight);
        fieldWeight=weight;cachedField={columns,rows,values,minimum:0,maximum:32,bounds:[-3.1,3.1,-3.1,3.1]};}
    return cachedField;
}
export function constraintAngle(c:StudioContext):number{return c.values.automatic?c.time*.7:Number(c.values.angle)*Math.PI/180;}
export function constraintScene(c:StudioContext):ExperimentScene{
    const w=Number(c.values.coupling),r=2,t=constraintAngle(c),P={x:r*Math.cos(t),y:r*Math.sin(t)},ext=quadraticExtrema(r,w),gradient=quadraticGradient(P,w),norm=Math.hypot(gradient.x,gradient.y);
    const s=scene('沿约束圆寻找极值','f=x²+2μxy+2y² · g=x²+y²=4 · 驻点满足 ∇f=λ∇g',
        '热力图与等高线表示同一个二元函数。拖动圆上的金点，比较目标函数梯度和约束法向；两者平行时，沿圆的切向变化率为零。箭头统一长度，只比较方向。',[-3.4,3.4,-3.4,3.4]);
    s.field=quadraticField(w);const maxAxis={x:Math.cos(ext.angle),y:Math.sin(ext.angle)},minAxis={x:-maxAxis.y,y:maxAxis.x};
    for(const level of [1,2.5,4,6,8,11,14,18])clippedCurve(s,sampleCurve(v=>{
        const x=Math.sqrt(level/(ext.maximum/4))*Math.cos(v),y=Math.sqrt(level/(ext.minimum/4))*Math.sin(v);
        return{x:maxAxis.x*x+minAxis.x*y,y:maxAxis.y*x+minAxis.y*y};},180),'cyan',1,.28);
    circle(s,O,r,'white');
    const extrema=[{p:{x:maxAxis.x*r,y:maxAxis.y*r},ink:'purple' as const},{p:{x:minAxis.x*r,y:minAxis.y*r},ink:'cyan' as const}];
    for(const q of extrema)for(const sign of [-1,1])body(s,{x:sign*q.p.x,y:sign*q.p.y},.055,q.ink);
    if(c.values.showGuides)constructionLine(s,P,{x:-Math.sin(t),y:Math.cos(t)},'white',.55,1.5);
    vector(s,P,{x:P.x+gradient.x*.72/norm,y:P.y+gradient.y*.72/norm},'cyan',1);
    vector(s,P,{x:P.x+P.x*.72/r,y:P.y+P.y*.72/r},'purple',1);
    const gradientShapes=s.shapes.slice(-2);
    if(c.values.showGuides)angleMark(s,P,P,gradient,.3,'white');
    body(s,P,.105,'amber');label(s,'拖动 P',P,'amber',16,20);s.handles=[{id:'constraint-point',at:P,ink:'amber'}];
    const value=constrainedQuadratic(P,w),wrapped=((t%TAU)+TAU)%TAU,derivative=gradient.x*(-r*Math.sin(t))+gradient.y*r*Math.cos(t);
    s.detail=analyticSignals(`constraint:${w}`,[0,TAU],wrapped,[
        {label:'圆上 f',ink:'cyan',minimum:0,maximum:12,sample:v=>constrainedQuadratic({x:r*Math.cos(v),y:r*Math.sin(v)},w)},
        {label:'切向导数',ink:'purple',minimum:-8.5,maximum:8.5,sample:v=>{const g=quadraticGradient({x:r*Math.cos(v),y:r*Math.sin(v)},w);
            return r*(-g.x*Math.sin(v)+g.y*Math.cos(v));}}],
        '同一角度 θ · 极值处切向导数为零，独立刻度');
    s.readouts=[{label:'当前位置 f(P)',value:fixed(value)},{label:'全局最小值',value:fixed(ext.minimum)},
        {label:'全局最大值',value:fixed(ext.maximum)},{label:'沿圆变化率 df/dθ',value:fixed(derivative)},
        {label:'约束误差 |g−4|',value:Math.abs(P.x*P.x+P.y*P.y-4).toExponential(1)}];
    observe(s,{id:'constraint-gradients',label:'P 处的两种梯度',at:P,description:`沿圆的真实变化率 df/dθ=${derivative.toFixed(5)}。两箭头只统一显示长度来比较方向；驻点既可能是最大也可能是最小，须与解析极值和实际 f(P) 一起判断。`,formula:'df/dθ=∇f·r′(θ) · 驻点 ∇f∥∇g',readoutLabels:['沿圆变化率 df/dθ','当前位置 f(P)','全局最小值','全局最大值','约束误差 |g−4|']},gradientShapes);return s;
}
