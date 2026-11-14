import {body,circle,path,polygon,vector,label,scene,fixed,type ExperimentScene,type Point,type Ink} from '../../../animation/ExperimentScene';
import type {StudioContext} from '../../../templates/ParametricStudioSpec';
import {curveFamily,movingProbe,segmentedCurve,adaptiveCurve} from '../../../ui/experiment/GeometryLayers';
import {observationCloud} from '../../../ui/experiment/ObservationPlots';
import {ellipseOffset,bezierOffset,ellipseOffsetSingularities,boundedScalarRoots,cassiniPoint,rationalBezier,rationalWeights,reuleaux,rotate,mobius,mobiusDerivative,newtonOrbit,kernel,signal,convolution,TAU} from './ExplorationGeometry';
import {LloydModel,regionMoments,lloydBounds} from './LloydModel';
import {regions,seededSites} from '../../../domain/geometry2d/PlanarRegions';
import {explorationMemo as memo,explorationNumber as n,lloydFor} from './ExplorationSession';
import {cassiniProbe,offsetProgress,rationalProgress,widthPose,pencilProbe,explorationRoots,newtonStart,greenBoundary,boundaryProbe,convolutionSample,explorationProgress} from './ExplorationInquiry';
import {observe} from '../../../ui/experiment/ObservationFocus';
import {clippedCurve} from '../../../animation/PlotConstruction';

const inks:Ink[]=['cyan','purple','amber','coral'];
const samples=(fn:(t:number)=>Point,count=360,a=0,b=TAU)=>Array.from({length:count+1},(_,i)=>fn(a+(b-a)*i/count));
function axes(s:ExperimentScene):void{path(s,[{x:s.bounds[0],y:0},{x:s.bounds[1],y:0}],'muted',1,.17);path(s,[{x:0,y:s.bounds[2]},{x:0,y:s.bounds[3]}],'muted',1,.17);}
function data(title:string,points:Point[],caption:string):ExperimentScene{
    const finite=points.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)),ys=finite.map(p=>p.y),xs=points.filter(p=>Number.isFinite(p.x)).map(p=>p.x),lo=Math.min(0,...ys),hi=Math.max(1e-3,...ys);
    const d=observationCloud(title,[Math.min(0,...xs),Math.max(1,...xs),lo-(hi-lo)*.1,hi+(hi-lo)*.12],'参数 / 步','实际量',[{points:finite,ink:'cyan',highlightLast:true}]);
    clippedCurve(d,points,'cyan',1.7,.8);d.caption=caption;return d;
}
export function cassiniScene(c:StudioContext):ExperimentScene{
    const a=n(c,'focus',1.35),ratio=n(c,'ratio',1),b=a*ratio;
    const curves=memo(c,'cassini',`${a}/${b}`,()=>[1,-1].flatMap(branch=>adaptiveCurve(t=>cassiniPoint(a,b,t,branch),0,TAU,.0015,8)));
    const s=scene('距离相乘，轮廓会分裂和相接','PF₁·PF₂=b² · 固定焦距 2a', '金点改变乘积常数；焦点位置固定。临界 b/a=1，两环在原点相接。',[-4,4,-3.2,3.2]);axes(s);
    curveFamily(s,curves,-1);curves.forEach(p=>path(s,p,'cyan',2.2,.85));
    for(const x of [-a,a]){body(s,{x,y:0},.06,'purple');circle(s,{x,y:0},.13,'purple',.3);}
    const probe=cassiniProbe(c),p=probe.point;let legs:typeof s.shapes=[];
    if(p){body(s,p,.065,'amber');path(s,[{x:-a,y:0},p,{x:a,y:0}],'amber',1.3,.7);legs=[s.shapes[s.shapes.length-1]];
        if(ratio<1&&c.values.inquiryAutomatic!==false)body(s,{x:-p.x,y:-p.y},.05,'cyan');}
    else label(s,'当前角域没有所选实分支',{x:0,y:2.8},'coral',0,0);
    s.handles=[{id:'ratio',at:{x:0,y:b},ink:'amber'},{id:'focus',at:{x:a,y:0},ink:'purple'}];
    s.detail=data('两焦距的实际乘积',samples(t=>{const p=cassiniPoint(a,b,t,probe.branch);return{x:t,y:p?Math.hypot(p.x+a,p.y)*Math.hypot(p.x-a,p.y):NaN};},240,0,TAU),'有效曲线上的乘积恒为 b²；无实分支处真实断开，不填目标常数');
    s.readouts=[{label:'b / a',value:fixed(ratio)},{label:'轮廓',value:ratio<1?'两个闭环':Math.abs(ratio-1)<1e-8?'临界双纽线':'单个闭环'},{label:'距离乘积',value:fixed(b*b)},{label:'焦距 2a',value:fixed(2*a)},
        {label:'探针实际乘积',value:p?(Math.hypot(p.x+a,p.y)*Math.hypot(p.x-a,p.y)).toFixed(6):'无实分支'},{label:'当前平方根分支',value:probe.branch>0?'较大的 r² 根':'较小的 r² 根'}];
    if(p){s.handles=[...s.handles,{id:'ExplorationProbe',at:p,ink:'amber'}];observe(s,{id:'cassini-probe',label:'同一实分支上的焦距乘积',at:p,formula:'r²=a²cos2θ±√(b⁴−a⁴sin²2θ)',description:'判别式和 r² 都必须非负。图上的探针由精确分支方程求值，不沿采样折线冒充等乘积点；缺失角域不画假点。临界双纽线的原点才是两环交点。',readoutLabels:['探针实际乘积','距离乘积','当前平方根分支']},legs);}return s;
}
export function offsetScene(c:StudioContext):ExperimentScene{
    const a=2.55,b=n(c,'minor',1.45),d=n(c,'distance',.85),bezier=c.values.profile==='bezier',end=bezier?1:TAU,offset=(t:number,d:number)=>bezier?bezierOffset(t,d):ellipseOffset(a,b,t,d),base=samples(t=>offset(t,0).p,360,0,end);
    const family=memo(c,'offset-family',`${b}/${d}/${bezier}`,()=>Array.from({length:13},(_,i)=>samples(t=>offset(t,d*i/12).point,360,0,end)));
    const s=scene('向内等距，曲线长出尖点','r_d=r+d·n · r′_d=(1−dκ)T','青色为原曲线；金色为当前偏移。导数消失的位置单独标出，回环保留真实几何。',[-4,4,-3,3]);
    path(s,base,'white',1.8,.6);curveFamily(s,family,12);const t=offsetProgress(c),q=offset(t,d);
    const singular=memo(c,'offset-singularities',`${b}/${d}/${bezier}`,()=>{const points:Point[]=[],parameters=bezier?boundedScalarRoots(u=>offset(u,d).factor,0,1):ellipseOffsetSingularities(a,b,d);
        for(const t of parameters){const point=offset(t,d).point;if(!points.some(p=>Math.hypot(p.x-point.x,p.y-point.y)<1e-6))points.push(point);}return points;});
    s.shapes.push({kind:'particle',points:singular,pixelRadius:4,ink:'coral'});path(s,[q.p,q.point],'amber',2,.9);const normalLeg=s.shapes[s.shapes.length-1];body(s,q.p,.06,'white');body(s,q.point,.075,'amber');
    const radius=1/q.curvature,center={x:q.p.x+q.normal.x*radius,y:q.p.y+q.normal.y*radius};
    if(c.values.showGuides&&Math.abs(q.curvature)>.03){circle(s,center,Math.abs(radius),'purple',.2);body(s,center,.035,'purple');}
    s.handles=[{id:'distance',at:offset(0,d).point,ink:'amber'},...(!bezier?[{id:'minor',at:{x:0,y:b},ink:'white' as const}]:[]),{id:'ExplorationProbe',at:q.point,ink:'amber'}];
    s.detail=data('偏移后的局部速度因子',samples(u=>({x:u,y:offset(u,d).factor}),240,0,end), '1−dκ 穿过零：奇点；不是距离采样误差');
    s.readouts=[{label:'偏移 d',value:fixed(d,4)},{label:'曲线类型',value:bezier?'三次贝塞尔':`椭圆 · 临界 ${fixed(b*b/a,6)}`},{label:'当前曲率半径',value:Math.abs(q.curvature)<1e-8?'无穷 · 拐点':fixed(radius)},{label:'检出的奇点',value:String(singular.length)},
        {label:'当前速度因子 1−dκ',value:q.factor.toFixed(7)}];
    observe(s,{id:'offset-probe',label:'法向偏移与真正的局部退化',at:q.point,formula:'r′偏移=(1−dκ)r′源',description:`当前 1−dκ=${q.factor.toFixed(7)}。因子为零才是局部奇异；负值表示局部定向反转。未经修剪的偏移回环不是程序画错，不把近临界的有限因子直接清零。`,readoutLabels:['当前速度因子 1−dκ','当前曲率半径','检出的奇点']},[normalLeg]);return s;
}
export function rationalScene(c:StudioContext):ExperimentScene{
    const w=n(c,'weight',Math.SQRT1_2),h=n(c,'height',2.4),p=[{x:-2,y:0},{x:0,y:h},{x:2,y:0}],fn=(t:number)=>rationalBezier(p,w,t),s=scene('给控制点加权，得到圆锥曲线','B(t)=[(1−t)²P₀+2wt(1−t)P₁+t²P₂] / [(1−t)²+2wt(1−t)+t²]', '端点权重为 1；调整金色控制点或中间权重，观察同一弧段的变化。',[-3.3,3.3,-1,3.5]);
    if(c.values.showGuides)curveFamily(s,[.25,.5,Math.SQRT1_2,1,1.6,2.5].map(k=>samples(t=>rationalBezier(p,k,t),140,0,1)));
    path(s,p,'muted',1.2,.6);path(s,samples(fn,300,0,1),'cyan',3,.95,false,true);const t=rationalProgress(c),pen=fn(t),weights=rationalWeights(w,t);body(s,pen,.085,'amber');
    p.forEach((q,i)=>{body(s,q,.06,i===1?'amber':'white');observe(s,{id:`rational-control:${i}`,label:`第 ${i+1} 控制点的归一化权重`,at:q,formula:'α=(1−t)²/D · β=2wt(1−t)/D · γ=t²/D',description:`当前权重 ${weights[i].toFixed(6)}；三个均非负、和为 1，所以此有界参数弧仍位于控制三角形内，即使完整支撑圆锥是双曲线。`,readoutLabels:['归一化三权重','非退化弧段类型']},[s.shapes[s.shapes.length-1]]);});s.handles=[{id:'height',at:p[1],ink:'amber'},{id:'ExplorationProbe',at:pen,ink:'amber'}];
    // An independent exact quarter circle is a directly checkable reference, not fitted to the arbitrary control triangle.
    const arc=samples(t=>rationalBezier([{x:1,y:0},{x:1,y:1},{x:0,y:1}],Math.SQRT1_2,t),100,0,1);
    const detail=scene('精确四分之一圆','w=√2/2','固定合法控制三角形',[ -.25,1.3,-.25,1.3]);path(detail,arc,'cyan',2.4);path(detail,[{x:1,y:0},{x:1,y:1},{x:0,y:1}],'muted',1,.6);s.detail=detail;
    s.readouts=[{label:'中间权重',value:fixed(w)},{label:'非退化弧段类型',value:w<1?'椭圆弧':w===1?'抛物线弧':'双曲线弧'},{label:'圆弧径向误差',value:Math.max(...arc.map(p=>Math.abs(p.x*p.x+p.y*p.y-1))).toExponential(1)},
        {label:'归一化三权重',value:weights.map(v=>v.toFixed(5)).join(' / ')},{label:'有理参数 t',value:t.toFixed(5)}];return s;
}
export function widthScene(c:StudioContext):ExperimentScene{
    const pose=widthPose(c),{width,angle:t,low,high}=pose,kind=String(c.values.profile),base=memo(c,'width',kind,()=>kind==='circle'?samples(u=>({x:width/2*Math.cos(u),y:width/2*Math.sin(u)})):reuleaux(width,480));
    const rotated=base.map(p=>rotate(p,t)),sampleLow=Math.min(...rotated.map(p=>p.y)),sampleHigh=Math.max(...rotated.map(p=>p.y));
    const points=rotated.map(p=>({x:p.x,y:p.y-low-width/2})),s=scene('不是圆，也能保持相同宽度','h(n)+h(−n)=w', '两条支撑线固定；轮廓按相切约束平移，不宣称无滑动动力学。',[-3.6,3.6,-2.8,2.8]);
    for(const y of [-width/2,width/2])path(s,[{x:-3.3,y},{x:3.3,y}],'white',2,.7);
    polygon(s,points,'cyan',.1);path(s,[...points,points[0]],'cyan',2.6,.95,false,true);
    for(const p of [pose.first,pose.second])body(s,p,.065,'amber');body(s,pose.center,.045,'purple');
    s.detail=data('各方向测得的宽度',samples(u=>{const ps=base.map(p=>rotate(p,u));return{x:u,y:Math.max(...ps.map(p=>p.y))-Math.min(...ps.map(p=>p.y))};},100),'采样支撑宽度；有限边界采样带来微小误差');
    s.readouts=[{label:'支撑线间距',value:fixed(width)},{label:'当前支撑宽度',value:fixed(high-low,7)},{label:'精确支撑误差',value:Math.abs(high-low-width).toExponential(2)},{label:'运动',value:'规定姿态 + 相切平移'},
        {label:'轮廓采样宽度误差',value:Math.abs(sampleHigh-sampleLow-width).toExponential(2)}];
    const marker={x:pose.center.x+.75*Math.cos(t),y:pose.center.y+.75*Math.sin(t)};s.handles=[{id:'ExplorationProbe',at:marker,ink:'amber'}];path(s,[pose.center,marker],'purple',1.4,.8);
    for(const [i,p]of [pose.first,pose.second].entries())observe(s,{id:`width-contact:${i}`,label:i?'上支撑的精确接触点':'下支撑的精确接触点',at:p,formula:'h(n)+h(−n)=w',description:'接触点由三个真实圆弧的支撑极值解析求出，不从低密度轮廓顶点中挑最高/最低。主图两条固定线保持原位，采样误差另外列出；这不是无滑动动力学。',readoutLabels:['当前支撑宽度','精确支撑误差','轮廓采样宽度误差']},[]);return s;
}
export function mobiusScene(c:StudioContext):ExperimentScene{
    const k=n(c,'strength',.45),p={x:n(c,'pointX',1),y:n(c,'pointY',.8)},q=mobius(p,k),s=scene('直线与圆，在映射中互换','w=z/(1+kz) · ad−bc=1','左侧是原平面，右侧是像平面；极点附近断开，不跨无穷远连线。',[-6.4,6.4,-3.1,3.1]);
    const map=(p:Point,side:number)=>({x:p.x*.7+side*3.25,y:p.y*.7});
    const grids=memo(c,'mobius',String(k),()=>Array.from({length:13},(_,i)=>(i-6)*.45).flatMap(v=>[
        ...adaptiveCurve(t=>mobius({x:v,y:t},k),-3,3,.002,4),...adaptiveCurve(t=>mobius({x:t,y:v},k),-3,3,.002,4)]));
    for(let i=-6;i<=6;i++){const v=i*.45;for(const line of [[{x:v,y:-3},{x:v,y:3}],[{x:-3,y:v},{x:3,y:v}]])path(s,line.map(p=>map(p,-1)),'muted',1,.3);}
    curveFamily(s,grids.map(line=>line.map(p=>map(p,1))));
    const original=samples(t=>({x:1.15*Math.cos(t),y:1.15*Math.sin(t)}));path(s,original.map(p=>map(p,-1)),'cyan',2);
    for(const curve of segmentedCurve(t=>mobius({x:1.15*Math.cos(t),y:1.15*Math.sin(t)},k),0,TAU,400,4,.6))path(s,curve.map(p=>map(p,1)),'cyan',2.5,.95);
    body(s,map(p,-1),.065,'amber');if(q&&Math.hypot(q.x,q.y)<5)body(s,map(q,1),.065,'amber');for(const side of [-1,1])body(s,map({x:0,y:0},side),.025,'white');
    s.handles=[{id:'point',at:map(p,-1),ink:'amber'}];label(s,'原平面',{x:-3.2,y:2.6},'white',0,0,true);label(s,'像平面',{x:3.2,y:2.6},'white',0,0,true);
    const scales=samples(x=>{const d=mobiusDerivative({x,y:p.y},k);return{x,y:d?Math.hypot(d.x,d.y):NaN};},180,-2.8,2.8);
    if(p.y===0&&k!==0&&-1/k>=-2.8&&-1/k<=2.8){scales.push({x:-1/k,y:NaN});scales.sort((a,b)=>a.x-b.x);}
    s.detail=data('映射的局部尺度',scales,'|f′(z)|=1/|1+kz|² · 极点缺失，不用常数封顶冒充真实倍率');
    const derivative=mobiusDerivative(p,k),source=map(p,-1),image=q?map(q,1):null;
    if(c.values.showGuides){vector(s,source,{x:source.x+.18,y:source.y},'cyan');vector(s,source,{x:source.x,y:source.y+.18},'purple');
        if(image&&derivative&&Math.abs(image.x)<6.2&&Math.abs(image.y)<3){clippedCurve(s,[image,{x:image.x+.18*derivative.x,y:image.y+.18*derivative.y}],'cyan',2);clippedCurve(s,[image,{x:image.x-.18*derivative.y,y:image.y+.18*derivative.x}],'purple',2);}}
    s.readouts=[{label:'映射参数 k',value:fixed(k)},{label:'原像点位置',value:`${fixed(p.x,2)}, ${fixed(p.y,2)}`},{label:'像点位置',value:q?`${fixed(q.x,2)}, ${fixed(q.y,2)}`:'极点 · 无有限像'},{label:'极点',value:k?fixed(-1/k):'无有限极点'},
        {label:'真实局部长度倍率',value:derivative?Math.hypot(derivative.x,derivative.y).toFixed(6):'极点无有限导数'}];
    observe(s,{id:'mobius-source',label:'同一复导数作用在两个方向',at:source,formula:'f′(z)=1/(1+kz)²',description:derivative?'青紫两箭头表示正交的无穷小方向；乘同一个非零复数后仍正交，却统一缩放。它们是局部微分，不是假称有限线段映成直线。':'当前位于真正映射极点，没有有限像与导数；原平面点仍保留，像平面不画假点。',readoutLabels:['真实局部长度倍率','像点位置','极点']},[]);return s;
}
export function pencilScene(c:StudioContext):ExperimentScene{
    const k=n(c,'lambda',.4),a=1-2*k,s=scene('闭曲线、平行线、开曲线','x²+(1−2λ)y²=1','坐标系固定；接近 λ=1/2 时曲线伸向画外，临界处是两条平行线。',[-4.5,4.5,-3.2,3.2]);axes(s);
    const curves=memo(c,'pencil',String(k),()=>{
        if(Math.abs(a)<1e-9)return[-1,1].map(x=>[{x,y:-3.2},{x,y:3.2}]);
        return[-1,1].flatMap(sign=>segmentedCurve(y=>{const q=1-a*y*y;return q>=0?{x:sign*Math.sqrt(q),y}:null;},-3.2,3.2,640,8,.4));
    });curveFamily(s,curves,-1);curves.forEach(p=>path(s,p,'cyan',2.5,.95));
    const probe=pencilProbe(c);if(probe){body(s,probe,.065,'amber');if(c.values.pencilAutomatic!==false)body(s,{x:-probe.x,y:probe.y},.055,'purple');}else label(s,'这个 y 没有实交点',{x:0,y:2.8},'coral',0,0);
    s.handles=[{id:'lambda',at:{x:-3.4+6.8*k,y:-2.9},ink:'amber'},...(probe?[{id:'ExplorationProbe',at:probe,ink:'amber' as const}]:[])];
    s.detail=data('二次型特征值',Array.from({length:101},(_,i)=>({x:i/100,y:1-2*i/100})),'特征值 1 与 1−2λ；零点对应退化');
    s.readouts=[{label:'λ',value:fixed(k)},{label:'二次型行列式',value:fixed(a)},{label:'类型',value:Math.abs(a)<1e-9?'平行直线':a>0?'椭圆':'双曲线'},{label:'退化条件',value:'λ = 0.500'},
        {label:'观察点方程残差',value:probe?Math.abs(probe.x*probe.x+a*probe.y*probe.y-1).toExponential(2):'无实交点'}];
    if(probe)observe(s,{id:'pencil-probe',label:'退化前后的真实代数点',at:probe,formula:'x²+(1−2λ)y²=1',description:'λ=1/2 时丢失 y² 项，但常数项仍为 1，所以退化为 x=±1 两条平行线，不是消失成空图或任意旋转的线。椭圆域之外的 y 没有实点，必须缺失。',readoutLabels:['二次型行列式','类型','观察点方程残差']},[]);return s;
}
export {lloydFor} from './ExplorationSession';
export function lloydScene(c:StudioContext):ExperimentScene{
    const m=lloydFor(c),clock=memo(c,'lloyd-clock',`${n(c,'count',20)}/${n(c,'density',0)}/${n(c,'seed',17)}`,()=>({time:c.time,from:m.sites.map(p=>({...p})),edited:m.editRevision,finished:-1,round:0,previous:[] as Point[]}));
    if(clock.edited!==m.editRevision){clock.from=m.sites.map(p=>({...p}));clock.edited=m.editRevision;clock.time=c.time;clock.finished=-1;}
    if(c.values.iterating!==false&&c.time-clock.time>.65){const count=Math.min(8,Math.floor((c.time-clock.time)/.65));for(let i=0;i<count&&!m.converged;i++){clock.from=m.sites.map(p=>({...p}));m.iterate();}clock.time=c.time;}
    if(m.converged&&clock.finished<0)clock.finished=c.time;
    if(m.converged&&c.values.autoTour===true&&c.time-clock.finished>4&&!m.locked.size){clock.previous=m.sites.map(p=>({...p}));clock.round++;m.sites=seededSites(m.sites.length,n(c,'seed',17)+clock.round*37);m.iteration=0;m.history=[m.measure()];m.converged=false;clock.from=m.sites.map(p=>({...p}));clock.time=c.time;clock.finished=-1;}
    if(c.time<clock.time)clock.time=c.time;
    const s=scene('从局部质心，组织整片区域','pᵢ ← ∫Vi xρ(x)dA / ∫Vi ρ(x)dA','每一步重算真实分区；锁定选中种子，或拖动它重新开始优化。',[-4.9,4.9,-3,3]);
    const alpha=c.values.iterating===false?1:Math.min(1,Math.max(0,(c.time-clock.time)/.65)),display=m.sites.map((p,i)=>({...p,x:clock.from[i].x+(p.x-clock.from[i].x)*alpha,y:clock.from[i].y+(p.y-clock.from[i].y)*alpha})),cells=regions(display,lloydBounds);
    m.displayed=display;
    for(const r of cells){if(r.points.length<3)continue;const ink=inks[r.site.id%4],center=regionMoments(r,m.density).centroid;
        const start=s.shapes.length,moments=regionMoments(r,m.density);polygon(s,r.points,ink,r.site.id===m.selected?.22:.12);path(s,[...r.points,r.points[0]],ink,1.4,.6);
        path(s,[r.site,center],m.locked.has(r.site.id)?'coral':'white',1.2,.5);body(s,r.site,r.site.id===m.selected?.075:.045,m.locked.has(r.site.id)?'coral':ink);
        if(c.values.showGuides)circle(s,center,.04,'white',.65);
        observe(s,{id:`lloyd-cell:${r.site.id}`,label:`种子 ${r.site.id} 的真实加权区域`,at:r.site,formula:'Eᵢ=∫Viρ|x−pᵢ|²dA · 目标=加权质心',description:`质量 ${moments.mass.toFixed(6)}，能量贡献 ${moments.energy.toFixed(6)}，质心 (${center.x.toFixed(4)},${center.y.toFixed(4)})。白圆不是几何平均点，而是同一密度积分得到的质心；锁点仅限制该种子，不冻结其他区域。`,readoutLabels:['当前画面的 E','选中区质量','选中区能量贡献']},s.shapes.slice(start));
    }
    s.handles=display.map(p=>({id:`site:${p.id}`,at:p,ink:m.locked.has(p.id)?'coral':'amber'}));
    if(clock.previous.length)s.shapes.push({kind:'particle',points:clock.previous,pixelRadius:2,ink:'purple',opacity:.45});
    s.detail=data('每次迭代后的真实目标值',m.history.map((y,x)=>({x,y})),'图中是离散迭代目标；主画面平滑过渡不计额外迭代步');
    if(c.session)c.session.data.lloyd={config:`${n(c,'count',20)}/${n(c,'density',0)}/${n(c,'seed',17)}`,state:m.save()};
    const selected=cells.find(r=>r.site.id===m.selected),moments=selected?regionMoments(selected,m.density):null;
    s.readouts=[{label:'已计算迭代步',value:String(m.iteration)},{label:'当前画面的 E',value:fixed(cells.reduce((sum,r)=>sum+regionMoments(r,m.density).energy,0),5)},{label:'锁定种子',value:String(m.locked.size)},{label:'状态',value:m.converged?c.values.autoTour===true?'已收敛 · 4秒后换初值':'已收敛 · 拖动可扰动':c.values.iterating===false?'手动单步':`第 ${clock.round+1} 组 · 平滑迭代`},
        {label:'选中区质量',value:moments?moments.mass.toFixed(6):'无区域'},{label:'选中区能量贡献',value:moments?moments.energy.toFixed(6):'无区域'}];return s;
}
export function newtonRoots(c:StudioContext):Point[]{return explorationRoots(c);}
export function newtonScene(c:StudioContext):ExperimentScene{
    const roots=newtonRoots(c),key=JSON.stringify(roots),grid=memo(c,'newton-grid',key,()=>({values:new Float32Array(160*120).fill(NaN),row:0}));
    // Four rows per paint; restarting parameters discards the obsolete job immediately.
    for(let r=0;r<(c.paused?120:4)&&grid.row<120;r++,grid.row++)for(let x=0;x<160;x++){
        const q=newtonOrbit({x:-2.8+(x+.5)*5.6/160,y:-2.1+(grid.row+.5)*4.2/120},roots);grid.values[grid.row*160+x]=q.root<0?NaN:q.root;
    }
    const start=newtonStart(c),q=newtonOrbit(start,roots),s=scene('初值微变，迭代走向不同的根','zₙ₊₁=zₙ−f(zₙ)/f′(zₙ) · f=Π(z−rᵢ)','颜色表示最终抵达的根；透明格为未计算或未收敛。点击/拖动金点查看真实离散步骤。',[-2.9,2.9,-2.2,2.2]);
    s.field={columns:160,rows:120,values:grid.values,revision:grid.row,minimum:0,maximum:2,bounds:[-2.8,2.8,-2.1,2.1],colors:[[72,217,236,235],[174,147,255,235],[246,198,107,235]]};
    for(const curve of segmentedCurve(t=>q.path[Math.round(t)]??null,0,Math.max(0,q.path.length-1),Math.max(1,q.path.length-1),8,8))path(s,curve,'white',1.5,.8);
    const index=c.values.newtonStepAutomatic===false?Math.min(q.path.length-1,Number(c.values.newtonStep??0)):Math.floor((c.time*3)%Math.max(1,q.path.length)),current=q.path[index];
    if(Math.abs(current.x)<2.9&&Math.abs(current.y)<2.2)body(s,current,.055,'white');roots.forEach((p,i)=>{circle(s,p,.085,inks[i],.9);body(s,p,.035,inks[i]);});body(s,start,.055,'amber');
    s.handles=[{id:'probe',at:start,ink:'amber'},{id:'root',at:roots[1],ink:'purple'}];
    s.detail=data('迭代到根的最短距离',q.path.filter(p=>Math.hypot(p.x,p.y)<1e5).map((p,i)=>({x:i,y:Math.log10(Math.max(1e-12,Math.min(...roots.map(r=>Math.hypot(r.x-p.x,r.y-p.y)))))})),'对数距离 · 达到 10⁻⁶ 后判为收敛；达到上限不判为根');
    s.readouts=[{label:'步骤',value:String(q.steps)},{label:'终态',value:q.status==='root'?`收敛至根 ${q.root+1}`:q.status==='derivative'?'导数为零或低于安全阈值':q.status==='overflow'?'数值溢出':'48 步内未收敛'},{label:'吸引域计算',value:`${Math.round(grid.row/120*100)}%`},{label:'步数上限',value:'48'},
        {label:'当前观察步骤',value:String(index)},{label:'当前最短根距离',value:Math.min(...roots.map(r=>Math.hypot(r.x-current.x,r.y-current.y))).toExponential(3)}];
    observe(s,{id:'newton-start',label:'牛顿迭代的真实初值',at:start,formula:'f′(z)=0 且 f(z)≠0 ⇒ 不执行 Newton 除法',description:c.values.newtonCritical!=='manual'?'这个初值由当前三根构成的 f′ 解析求得，不由低精度滑块近似到附近。导数为零不是某一根吸引域，也不涂成任意根的颜色。':'每一步为实际复 Newton 更新；达到预算但未收敛保持缺失。离散轨迹不在两次迭代之间伪造中间求解状态。',readoutLabels:['终态','步骤','当前观察步骤','当前最短根距离']},[]);return s;
}
export function greenScene(c:StudioContext):ExperimentScene{
    const a=n(c,'radius',1.9),b=n(c,'height',1.25),kind=String(c.values.fieldMode),circulation=kind!=='flux',boundary=greenBoundary(c),{points,vertices}=boundary;
    const poly=c.values.region==='polygon',left=n(c,'left',1.8),bottom=n(c,'bottom',1.1),s=scene('内部边抵消，留下整条外边界',circulation?'∮Pdx+Qdy=∬(Qₓ−Pᵧ)dA':'∮Pdy−Qdx=∬(Pₓ+Qᵧ)dA','旋转场测环流，辐射场测通量；实际分割边界单独求和，区域积分为独立解析对照。',[-3.3,3.3,-2.5,2.5]);
    polygon(s,points,'cyan',.1);path(s,points,'cyan',2.8,.9);
    const field=(p:Point)=>circulation?{x:-p.y/2,y:p.x/2}:{x:p.x/2,y:p.y/2};
    for(let x=-2.8;x<=2.8;x+=.4)for(let y=-2;y<=2;y+=.4){const p={x,y},v=field(p);vector(s,p,{x:x+v.x*.22,y:y+v.y*.22},'purple',.35);}
    if(c.values.showGuides)for(let x=-a+.18;x<a;x+=.36)for(let y=-b+.18;y<b;y+=.36){if(poly?(Math.abs(x)+.16)/(x<0?left:a)+(Math.abs(y)+.16)/(y<0?bottom:b)>=1:(Math.abs(x)+.16)**2/a**2+(Math.abs(y)+.16)**2/b**2>=1)continue;
        const square=[{x:x-.16,y:y-.16},{x:x+.16,y:y-.16},{x:x+.16,y:y+.16},{x:x-.16,y:y+.16},{x:x-.16,y:y-.16}];path(s,square,'amber',.8,.28);}
    const probe=boundaryProbe(points,explorationProgress(c,.55)),p=probe.point,v=field(p);body(s,p,.07,'amber');vector(s,p,{x:p.x+v.x*.6,y:p.y+v.y*.6},'amber');
    s.handles=[{id:'radius',at:{x:a,y:0},ink:'cyan'},{id:'height',at:{x:0,y:b},ink:'cyan'},{id:'ExplorationProbe',at:p,ink:'amber'}];
    if(poly)s.handles=[...s.handles,{id:'left',at:vertices[2],ink:'cyan'},{id:'bottom',at:vertices[3],ink:'cyan'}];
    let sum=0;const accumulated=[{x:0,y:0},...boundary.contributions.map((v,i)=>({x:i+1,y:sum+=v}))];
    s.detail=data('真实离散边界累计积分',accumulated,'每边用同一线性场精确积分；椭圆折线近似与解析面积的误差另列');
    s.readouts=[{label:'边界积分',value:fixed(boundary.boundary,6)},{label:'区域积分',value:fixed(boundary.sign*boundary.area,6)},{label:'场类型',value:circulation?'旋转 · 环流':'辐射 · 通量'},{label:'另一个量',value:circulation?'散度 = 0':'旋度 = 0'},
        {label:'边界近似误差',value:Math.abs(boundary.boundary-boundary.sign*boundary.area).toExponential(3)},{label:'几何区域面积',value:boundary.area.toFixed(6)}];
    boundary.contributions.forEach((value,i)=>{const first=points[i],second=points[i+1];path(s,[first,second],i===probe.index?'amber':'cyan',i===probe.index?3:1.5,i===probe.index?1:.3);
        observe(s,{id:`green-contribution:${i}`,label:`第 ${i+1}/${boundary.n} 条实际边`,at:{x:(first.x+second.x)/2,y:(first.y+second.y)/2},formula:circulation?'∫边(−y dx+x dy)/2=(x₀y₁−y₀x₁)/2':'∫边(x dy−y dx)/2=(x₀y₁−y₀x₁)/2',description:`本边有向贡献 ${value.toFixed(7)}；这些量真实相加得到边界读数。${boundary.sign<0?'顺时针使环流取向为负；通量公式的右法线此时朝内，若坚持外法向需再乘取向符号。':'逆时针时右法线为外法线。'}椭圆使用 ${boundary.n} 条折线，不伪称有限边界求积已等于解析区域。`,readoutLabels:['边界积分','区域积分','边界近似误差']},[s.shapes[s.shapes.length-1]]);});return s;
}
export function convolutionScene(c:StudioContext):ExperimentScene{
    const sample=convolutionSample(c),{width,kind,input,shift:t,levels}=sample,conv=(x:number)=>convolution(x,width,kind,input,sample.count,levels),height=Math.max(2.5,1.1/width*Math.max(1,input==='custom'?Math.max(...levels):1)),s=scene('重叠的面积，生成一条新曲线','(f*g)(t)=∫f(τ)g(t−τ)dτ','紫色为翻转后平移的核；金色区域是乘积，副图给出同一时刻的中点积分。',[-3.6,3.6,-.3,height]);
    axes(s);const xs=samples(x=>({x,y:signal(x,input,levels)}),500,-3.3,3.3),ks=samples(x=>({x,y:kernel(t-x,width,kind)}),500,-3.3,3.3);
    path(s,xs,'cyan',2.3);path(s,ks,'purple',2,.9);
    const product=samples(x=>({x,y:signal(x,input,levels)*kernel(t-x,width,kind)}),600,-3.3,3.3);polygon(s,[{x:-3.3,y:0},...product,{x:3.3,y:0}],'amber',.25);path(s,product,'amber',1.3,.8);
    const output=memo(c,'convolution',`${width}/${kind}/${input}/${levels}/${sample.count}`,()=>samples(x=>({x,y:conv(x)}),200,-3.3,3.3));
    s.detail=data('平移位置与真实积分',output,'核归一化为面积 1；改变核宽会同时改变高度');body(s.detail,{x:t,y:conv(t)},.065,'amber');
    const midpoint={x:sample.tau,y:sample.f*sample.g};polygon(s,[{x:sample.tau-sample.step/2,y:0},{x:sample.tau+sample.step/2,y:0},{x:sample.tau+sample.step/2,y:midpoint.y},{x:sample.tau-sample.step/2,y:midpoint.y}],'white',.4);const slab=s.shapes[s.shapes.length-1];body(s,midpoint,.05,'white');
    s.handles=[{id:'shift',at:{x:t,y:1.9},ink:'purple'},{id:'ExplorationProbe',at:midpoint,ink:'white'},...(input==='custom'?levels.map((y,i)=>({id:`sample:${i}`,at:{x:i-2,y},ink:'cyan' as const})):[])];
    s.readouts=[{label:'平移 t',value:fixed(t)},{label:'当前积分',value:fixed(sample.value,6)},{label:'核半宽',value:fixed(width)},{label:'解析核面积',value:'1.000'},
        {label:'中点求积条数',value:String(sample.count)},{label:'加倍条数变化',value:Math.abs(sample.refined-sample.value).toExponential(3)},{label:'当前条带贡献',value:sample.contribution.toExponential(3)}];
    observe(s,{id:'convolution-slab',label:`第 ${sample.index+1}/${sample.count} 个中点条带`,at:midpoint,formula:'Δ(f*g)=f(τᵢ)g(t−τᵢ)Δτ',description:`τᵢ=${sample.tau.toFixed(6)}，f=${sample.f.toFixed(6)}，翻转核 g(t−τᵢ)=${sample.g.toFixed(6)}，Δτ=${sample.step.toFixed(6)}，贡献 ${sample.contribution.toExponential(4)}。加倍条数变化只是收敛诊断，不是假称严格误差上界。`,readoutLabels:['当前条带贡献','当前积分','加倍条数变化']},[slab]);return s;
}
