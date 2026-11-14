import type {ParametricStudioSpec,StudioContext} from '../../../templates/ParametricStudioSpec';
import type {ParameterDefinition,ParameterValues} from '../../../parameters/ParameterSchema';
import type {Point} from '../../../animation/ExperimentScene';
import {cassiniPoint,rationalBezier,rationalWeights,reuleauxSupport,rotate,ellipseOffset,bezierOffset,newtonCriticalPoints,newtonOrbit,mobiusDerivative,convolution,signal,kernel,TAU} from './ExplorationGeometry';
import {lloydFor} from './ExplorationSession';
import {nearestCurveParameter} from '../analysis/CurveInquiry';
const animated=new Set(['cassini-topology','curve-offset-singularities','rational-bezier-conics','constant-width-support','green-circulation-flux']);
export function explorationProgress(c:StudioContext,rate:number):number{return c.values.inquiryAutomatic===false?Number(c.values.inquiryProgress??0):((c.time*rate/TAU)%1+1)%1;}
export function rationalProgress(c:StudioContext):number{return c.values.inquiryAutomatic===false?Number(c.values.inquiryProgress??0):(1+Math.sin(c.time*.6))/2;}
export function offsetProgress(c:StudioContext):number{return c.values.profile==='bezier'?(c.values.inquiryAutomatic===false?Number(c.values.inquiryProgress??0):(1-Math.cos(c.time*.6))/2):explorationProgress(c,.6)*TAU;}
export function cassiniProbe(c:StudioContext){
    const a=Number(c.values.focus),ratio=Number(c.values.ratio),b=a*ratio,phase=c.time*.6;
    if(c.values.inquiryAutomatic===false){const theta=Number(c.values.inquiryProgress??0)*TAU,branch=c.values.cassiniBranch==='inner'?-1:1;return{point:cassiniPoint(a,b,theta,branch),theta,branch};}
    if(Math.abs(ratio-1)<1e-12){const sin=Math.sin(phase),cos=Math.cos(phase),factor=a*Math.SQRT2/(1+sin*sin),point={x:factor*cos,y:factor*sin*cos};return{point,theta:Math.atan2(point.y,point.x),branch:1};}
    const theta=ratio<1?.5*Math.asin(ratio*ratio)*Math.sin(phase):phase,branch=ratio<1&&Math.cos(phase)<0?-1:1;return{point:cassiniPoint(a,b,theta,branch),theta,branch};
}
export function widthPose(c:StudioContext){
    const width=3.5,angle=explorationProgress(c,.45)*TAU,circle=c.values.profile==='circle',up={x:Math.sin(angle),y:Math.cos(angle)},down={x:-up.x,y:-up.y},
        support=(n:Point)=>circle?{point:{x:width*n.x/2,y:width*n.y/2},value:width/2}:reuleauxSupport(width,n),upper=support(up),lower=support(down),low=-lower.value,high=upper.value,center={x:0,y:-low-width/2};
    return{width,angle,low,high,center,first:{...rotate(lower.point,angle),y:rotate(lower.point,angle).y+center.y},second:{...rotate(upper.point,angle),y:rotate(upper.point,angle).y+center.y}};
}
export function explorationRoots(c:StudioContext):Point[]{return[{x:1,y:0},{x:Number(c.values.rootX??-.5),y:Number(c.values.rootY??.8660254)},{x:-.5,y:-.8660254}];}
export function newtonStart(c:StudioContext):Point{return c.values.newtonCritical==='first'?newtonCriticalPoints(explorationRoots(c))[0]:c.values.newtonCritical==='second'?newtonCriticalPoints(explorationRoots(c))[1]:{x:Number(c.values.pointX??.2),y:Number(c.values.pointY??.3)};}
export function pencilProbe(c:StudioContext){const a=1-2*Number(c.values.lambda),y=c.values.pencilAutomatic===false?Number(c.values.pencilY??0):Math.min(2.8,a>0?1/Math.sqrt(a):2.8)*.98*Math.sin(c.time*.6),radicand=1-a*y*y;return radicand>=0?{x:(c.values.pencilBranch==='left'?-1:1)*Math.sqrt(radicand),y}:null;}
export function greenBoundary(c:StudioContext){
    const a=Number(c.values.radius),b=Number(c.values.height),left=Number(c.values.left),bottom=Number(c.values.bottom),poly=c.values.region==='polygon',sign=c.values.boundaryDirection==='clockwise'?-1:1,n=poly?4:Math.round(Number(c.values.boundarySegments??96)),vertices=[{x:a,y:0},{x:0,y:b},{x:-left,y:0},{x:0,y:-bottom}],
        points=poly?(sign>0?[...vertices,vertices[0]]:[vertices[0],...vertices.slice(1).reverse(),vertices[0]]):Array.from({length:n+1},(_,i)=>({x:a*Math.cos(sign*i*TAU/n),y:b*Math.sin(sign*i*TAU/n)})),contributions=points.slice(0,-1).map((p,i)=>(p.x*points[i+1].y-p.y*points[i+1].x)/2),area=poly?(a+left)*(b+bottom)/2:Math.PI*a*b;
    return{points,vertices,contributions,area,sign,n,boundary:contributions.reduce((a,b)=>a+b,0)};
}
export function boundaryProbe(points:readonly Point[],fraction:number){
    const lengths=points.slice(0,-1).map((p,i)=>Math.hypot(points[i+1].x-p.x,points[i+1].y-p.y)),total=lengths.reduce((a,b)=>a+b,0);let rest=Math.max(0,Math.min(1,fraction))*total,index=0;
    while(index<lengths.length-1&&rest>lengths[index])rest-=lengths[index++];const a=points[index],b=points[index+1],u=lengths[index]>0?rest/lengths[index]:0;
    return{point:{x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u},index,total};
}
export function nearestBoundaryFraction(points:readonly Point[],p:Point):number{
    let total=0,best=Infinity,at=0,prefix=0;const lengths=points.slice(0,-1).map((q,i)=>Math.hypot(q.x-points[i+1].x,q.y-points[i+1].y));total=lengths.reduce((a,b)=>a+b,0);
    for(let i=0;i<lengths.length;i++){const a=points[i],b=points[i+1],dx=b.x-a.x,dy=b.y-a.y,u=lengths[i]>0?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(lengths[i]**2))):0,d=(a.x+u*dx-p.x)**2+(a.y+u*dy-p.y)**2;if(d<best){best=d;at=prefix+u*lengths[i];}prefix+=lengths[i];}return total>0?at/total:0;
}
export function convolutionSample(c:StudioContext){
    const width=Number(c.values.width),kind=String(c.values.kernel),input=String(c.values.input),shift=Number(c.values.shift),count=Math.round(Number(c.values.quadratureCount??600)),step=6/count,levels=Array.from({length:5},(_,i)=>Number(c.values[`sample${i}`])),
        index=Math.max(0,Math.min(count-1,Math.floor((Number(c.values.convolutionProbe??0)+3)/step))),tau=-3+(index+.5)*step,f=signal(tau,input,levels),g=kernel(shift-tau,width,kind),value=convolution(shift,width,kind,input,count,levels),refined=convolution(shift,width,kind,input,count*2,levels);
    return{width,kind,input,shift,count,step,levels,index,tau,f,g,contribution:f*g*step,value,refined};
}
const titles:Record<string,string>={'cassini-topology':'在临界交点核验距离乘积','curve-offset-singularities':'局部零速来自曲率，不是折线误差','rational-bezier-conics':'双曲线弧仍可留在正权凸包','constant-width-support':'用精确支撑验证非圆等宽','mobius-grid':'保角不等于保持长度','conic-pencil-degeneration':'行列式为零时仍有真实平行线','voronoi-lloyd-relaxation':'锁点条件下继续真实优化','newton-root-basins':'从真实导数零点出发','green-circulation-flux':'反向绕行与真实离散误差','convolution-overlap':'非对称核必须先翻转'};
const descriptions:Record<string,string>={
    'cassini-topology':'取 b/a=1，固定极角 θ=45° 的较大实根，定位两环的共同原点。用当前点到两焦点的实际距离相乘核对 a²，不读取目标常数冒充测量。',
    'curve-offset-singularities':'选择椭圆，固定观察参数在长轴端，令偏移接近 b²/a。实际速度因子 |1−dκ|<10⁻⁴ 才计为近临界；不把有限精度控制值称为解析零点。',
    'rational-bezier-conics':'固定 t=0.5 并将中间权重设为 2 或更大；核验归一化三权重均为正且和为 1。完整支撑曲线虽是双曲线，这个有界弧仍在控制三角形内。',
    'constant-width-support':'选择勒洛轮廓并固定一个姿态，用真实圆弧支撑点核对两固定直线间距；轮廓点采样误差单列，不用采样近似冒充精确等宽。',
    'mobius-grid':'设置 |k|>0.2 并拖动原像点，使局部长度倍率与 1 相差超过 0.25；观察两正交微分向量仍正交。映射极点没有有限导数，不算保角任务成功。',
    'conic-pencil-degeneration':'设置 λ=0.5，固定观察点 y 的绝对值大于 1；此时 x 恒为 ±1，二次型降秩却没有让整条轨迹消失。',
    'voronoi-lloyd-relaxation':'设置 |密度梯度|≥0.5，锁住至少一个实际种子，执行至少三步迭代。用真实离散目标值核对其余种子仍在降低能量。',
    'newton-root-basins':'在初值来源中选择当前 f′ 的一个精确零点。若它不是 f 的根，Newton 不能执行除法；必须报告导数为零，不把失败涂成某一根的吸引域。',
    'green-circulation-flux':'选择椭圆和顺时针，增加真实分割至至少 128，使有向边界和与有向区域积分的相对误差小于 0.1%；几何面积依然为正。',
    'convolution-overlap':'选择非对称斜坡核，在输入脉冲边缘移动核，使翻转与未翻转的数值积分相差超过 0.1。可取方波、核半宽 0.65、t≈1.1。',
};
export function explorationInquirySpec(spec:ParametricStudioSpec):ParametricStudioSpec{
    const id=spec.id,extra:ParameterDefinition[]=[];
    if(animated.has(id))extra.push({kind:'toggle',key:'inquiryAutomatic',label:'观察参数自动巡游',defaultValue:true},{kind:'number',key:'inquiryProgress',label:id==='rational-bezier-conics'?'固定有理参数 t':'固定观察参数进度',defaultValue:0,minimum:0,maximum:1,step:.0001,decimals:4});
    if(id==='cassini-topology')extra.push({kind:'select',key:'cassiniBranch',label:'极坐标平方根分支',defaultValue:'outer',options:[{value:'outer',label:'较大的 r² 根'},{value:'inner',label:'较小的 r² 根'}]});
    if(id==='conic-pencil-degeneration')extra.push({kind:'toggle',key:'pencilAutomatic',label:'曲线上观察点自动移动',defaultValue:true},{kind:'number',key:'pencilY',label:'观察点纵坐标 y',defaultValue:0,minimum:-2.9,maximum:2.9,step:.01,decimals:2},{kind:'select',key:'pencilBranch',label:'观察左右分支',defaultValue:'right',options:[{value:'right',label:'正横坐标'},{value:'left',label:'负横坐标'}]});
    if(id==='voronoi-lloyd-relaxation')extra.push({kind:'number',key:'selectedSite',label:'观察种子编号',defaultValue:0,minimum:0,maximum:31,step:1,decimals:0});
    if(id==='newton-root-basins')extra.push({kind:'select',key:'newtonCritical',label:'初值来源',defaultValue:'manual',options:[{value:'manual',label:'手动复初值'},{value:'first',label:'当前 f′ 的第一个精确零点'},{value:'second',label:'当前 f′ 的第二个精确零点'}]},
        {kind:'toggle',key:'newtonStepAutomatic',label:'迭代路径自动示踪',defaultValue:true},{kind:'number',key:'newtonStep',label:'观察第几步',defaultValue:0,minimum:0,maximum:48,step:1,decimals:0});
    if(id==='green-circulation-flux')extra.push({kind:'select',key:'boundaryDirection',label:'边界绕行取向',defaultValue:'counterclockwise',options:[{value:'counterclockwise',label:'逆时针 · 正向'},{value:'clockwise',label:'顺时针 · 反向'}]},
        {kind:'number',key:'boundarySegments',label:'椭圆边界真实分割数',defaultValue:96,minimum:8,maximum:384,step:8,decimals:0});
    if(id==='convolution-overlap')extra.push({kind:'number',key:'convolutionProbe',label:'观察乘积位置 τ',defaultValue:0,minimum:-2.8,maximum:2.8,step:.001,decimals:3},{kind:'number',key:'quadratureCount',label:'真实中点求积条数',defaultValue:600,minimum:300,maximum:2400,step:300,decimals:0});
    const keys:Record<string,readonly string[]>={'cassini-topology':['ratio','inquiryAutomatic','inquiryProgress'],'curve-offset-singularities':['distance','inquiryAutomatic','inquiryProgress'],'rational-bezier-conics':['weight','inquiryAutomatic','inquiryProgress'],'constant-width-support':['profile','inquiryAutomatic','inquiryProgress'],
        'conic-pencil-degeneration':['lambda','pencilAutomatic','pencilY'],'voronoi-lloyd-relaxation':['iterating','selectedSite','density'],'newton-root-basins':['newtonCritical','newtonStepAutomatic','newtonStep'],'green-circulation-flux':['fieldMode','boundaryDirection','boundarySegments'],'convolution-overlap':['kernel','shift','convolutionProbe']};
    return{...spec,schema:[...spec.schema.map(p=>id==='curve-offset-singularities'&&p.key==='distance'?{...p,step:.0001,decimals:4}:p),...extra],parameters:{...spec.parameters,common:keys[id]??spec.parameters.common,
        help:{...spec.parameters.help,...Object.fromEntries(extra.map(p=>[p.key,{hint:p.key==='inquiryAutomatic'?'关闭后固定真实观察参数，调整构型不会悄悄移动参考点':p.key==='newtonCritical'?'按当前三个根解析求 f′ 的复零点，不用精度有限的滑块近似':'该值改变实际模型条件或观察位置；缺失与退化按真实方程显示',...(p.kind==='number'?{rangeLabels:[String(p.minimum),String(p.maximum)] as [string,string]}:{})}]))}},
        changed:(key,c):ParameterValues=>{if(key==='selectedSite'){lloydFor(c).selected=Math.max(0,Math.min(Number(c.values.count)-1,Number(c.values.selectedSite)));}
            return{...spec.changed?.(key,c),...(key==='inquiryProgress'?{inquiryAutomatic:false}:key==='pencilY'?{pencilAutomatic:false}:key==='newtonStep'?{newtonStepAutomatic:false}:id==='newton-root-basins'&&(key==='pointX'||key==='pointY')?{newtonCritical:'manual'}:{})};},
        actions:[...(spec.actions??[]),...(id==='cassini-topology'?[{id:'CassiniCrossing',label:'定位临界 8 字交点',run:()=>({ratio:1,inquiryAutomatic:false,inquiryProgress:.125,cassiniBranch:'outer'})}]:
            id==='curve-offset-singularities'?[{id:'OffsetNearCritical',label:'定位长轴端近临界',run:(c:StudioContext)=>({profile:'ellipse',inquiryAutomatic:false,inquiryProgress:0,distance:Number(c.values.minor)**2/2.55})}]:
                id==='conic-pencil-degeneration'?[{id:'PencilDegenerate',label:'观察两条退化直线',run:()=>({lambda:.5,pencilAutomatic:false,pencilY:2})}]:[])],
        drag:(handle,p,c):ParameterValues=>{if(handle==='ExplorationProbe'){
                if(id==='cassini-topology'){const theta=((Math.atan2(p.y,p.x)%TAU)+TAU)%TAU,a=Number(c.values.focus),b=a*Number(c.values.ratio),first=cassiniPoint(a,b,theta),second=cassiniPoint(a,b,theta,-1),error=(q:Point|null)=>q?Math.hypot(q.x-p.x,q.y-p.y):Infinity;return{inquiryAutomatic:false,inquiryProgress:theta/TAU,cassiniBranch:error(second)<error(first)?'inner':'outer'};}
                if(id==='rational-bezier-conics'){const control=[{x:-2,y:0},{x:0,y:Number(c.values.height)},{x:2,y:0}];return{inquiryAutomatic:false,inquiryProgress:nearestCurveParameter(p,t=>rationalBezier(control,Number(c.values.weight),t),rationalProgress(c))};}
                if(id==='curve-offset-singularities'){const d=Number(c.values.distance),bezier=c.values.profile==='bezier',sample=(u:number)=>bezier?bezierOffset(u,d).point:ellipseOffset(2.55,Number(c.values.minor),u*TAU,d).point;return{inquiryAutomatic:false,inquiryProgress:nearestCurveParameter(p,sample,bezier?offsetProgress(c):offsetProgress(c)/TAU)};}
                if(id==='green-circulation-flux'){let u=nearestBoundaryFraction(greenBoundary(c).points,p);if(c.values.inquiryAutomatic===false&&c.values.inquiryProgress===1&&u<1e-10)u=1;return{inquiryAutomatic:false,inquiryProgress:u};}
                if(id==='conic-pencil-degeneration')return{pencilAutomatic:false,pencilY:Math.max(-2.9,Math.min(2.9,p.y)),pencilBranch:p.x<0?'left':'right'};
                if(id==='constant-width-support'){const pose=widthPose(c),angle=((Math.atan2(p.y-pose.center.y,p.x)%TAU)+TAU)%TAU;return{inquiryAutomatic:false,inquiryProgress:angle/TAU};}
                if(id==='convolution-overlap')return{convolutionProbe:Math.max(-2.8,Math.min(2.8,p.x))};
                return{};
            }
            const valid=id==='cassini-topology'?handle==='ratio'||handle==='focus':id==='curve-offset-singularities'?handle==='distance'||handle==='minor':id==='rational-bezier-conics'?handle==='height':id==='mobius-grid'?handle==='point':id==='conic-pencil-degeneration'?handle==='lambda':id==='voronoi-lloyd-relaxation'?/^site:\d+$/.test(handle):id==='newton-root-basins'?handle==='root'||handle==='probe':id==='green-circulation-flux'?['radius','height','left','bottom'].includes(handle):id==='convolution-overlap'?handle==='shift'||/^sample:[0-4]$/.test(handle):false;
            return valid?{...spec.drag?.(handle,p,c),...(id==='newton-root-basins'&&handle==='probe'?{newtonCritical:'manual'}:id==='voronoi-lloyd-relaxation'?{selectedSite:Number(handle.split(':')[1])}:{})}:{};},
        tasks:[...(spec.tasks??[]),{id:`${id}:inquiry`,label:titles[id],description:descriptions[id],sample:c=>{
            let pass=false,summary='';
            if(id==='cassini-topology'){const q=cassiniProbe(c),a=Number(c.values.focus),product=q.point?Math.hypot(q.point.x+a,q.point.y)*Math.hypot(q.point.x-a,q.point.y):null;pass=c.values.inquiryAutomatic===false&&Number(c.values.ratio)===1&&!!q.point&&Math.hypot(q.point.x,q.point.y)<1e-6&&product!==null&&Math.abs(product-a*a)<1e-8;summary=product===null?'这个角域没有所选实分支':`实际焦距乘积 ${product.toFixed(6)}；需定位 8 字交点`;}
            else if(id==='curve-offset-singularities'){const b=Number(c.values.minor),d=Number(c.values.distance),factor=1-d*2.55/(b*b);pass=c.values.profile==='ellipse'&&c.values.inquiryAutomatic===false&&Number(c.values.inquiryProgress)===0&&Math.abs(factor)<1e-4;summary=`长轴端速度因子 1−dκ=${factor.toExponential(3)}；临界 d=b²/a=${(b*b/2.55).toFixed(7)}`;}
            else if(id==='rational-bezier-conics'){const w=Number(c.values.weight),t=rationalProgress(c),weights=rationalWeights(w,t);pass=c.values.inquiryAutomatic===false&&w>=2&&Math.abs(t-.5)<1e-6&&weights.every(q=>q>=0)&&Math.abs(weights.reduce((a,b)=>a+b,0)-1)<1e-8;summary=`三个归一化权重 ${weights.map(q=>q.toFixed(4)).join(' / ')}，当前只是双曲线的有界弧段`;}
            else if(id==='constant-width-support'){const q=widthPose(c);pass=c.values.profile==='reuleaux'&&c.values.inquiryAutomatic===false&&Math.abs(q.high-q.low-q.width)<1e-8;summary=`精确支撑差 ${Math.abs(q.high-q.low-q.width).toExponential(3)}，姿态来自规定运动，不是无滑动解`;}
            else if(id==='mobius-grid'){const d=mobiusDerivative({x:Number(c.values.pointX),y:Number(c.values.pointY)},Number(c.values.strength)),scale=d?Math.hypot(d.x,d.y):null;pass=scale!==null&&Math.abs(scale-1)>.25&&Math.abs(Number(c.values.strength))>.2;summary=scale===null?'极点无有限导数，不计为保角成功':`局部长度倍率 ${scale.toFixed(6)}；复乘法使两正交方向仍正交`;}
            else if(id==='conic-pencil-degeneration'){const p=pencilProbe(c);pass=c.values.pencilAutomatic===false&&Number(c.values.lambda)===.5&&!!p&&Math.abs(Math.abs(p.x)-1)<1e-8&&Math.abs(p.y)>1;summary=p?`det=1−2λ=${(1-2*Number(c.values.lambda)).toFixed(5)}；观察点 (${p.x.toFixed(4)},${p.y.toFixed(4)})`:'当前纵坐标没有实交点';}
            else if(id==='voronoi-lloyd-relaxation'){const m=lloydFor(c);pass=m.iteration>=3&&m.locked.size>0&&Math.abs(m.density)>=.5&&m.history.length>1&&m.history[m.history.length-1]<m.history[0];summary=`实际 ${m.iteration} 步，锁定 ${m.locked.size} 点，目标 ${m.history[m.history.length-1]?.toFixed(6)??'待单步计算'}`;}
            else if(id==='newton-root-basins'){const q=newtonOrbit(newtonStart(c),explorationRoots(c));pass=['first','second'].includes(String(c.values.newtonCritical))&&q.status==='derivative';summary=`真实初值迭代终态：${q.status}；不在导数零点执行除法`;}
            else if(id==='green-circulation-flux'){const q=greenBoundary(c),error=Math.abs(q.boundary-q.sign*q.area)/q.area;pass=q.sign<0&&c.values.region==='ellipse'&&q.n>=128&&error<.001;summary=`有向离散边界 ${q.boundary.toFixed(6)}，有向区域 ${(-q.area).toFixed(6)}；相对误差 ${error.toExponential(3)}`;}
            else{const q=convolutionSample(c);let wrong=0;for(let i=0;i<q.count;i++){const x=-3+(i+.5)*q.step;wrong+=signal(x,q.input,q.levels)*kernel(x-q.shift,q.width,q.kind)*q.step;}pass=q.kind==='ramp'&&Math.abs(q.value-wrong)>.1;summary=`真实 g(t−τ) 积分 ${q.value.toFixed(5)}；未翻转的 g(τ−t) 得 ${wrong.toFixed(5)}`;}
            return{status:pass?'passed':'running',progress:pass?1:0,summary};}}]};
}
