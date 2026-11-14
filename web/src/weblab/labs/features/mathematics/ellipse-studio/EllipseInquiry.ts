import type {ParametricStudioSpec,StudioContext} from '../../../templates/ParametricStudioSpec';
import {ellipseAxes,ellipsePoint,ellipseSample,reflect} from './EllipseGeometry';
import {distance} from '../../../animation/ExperimentScene';
import {ellipseDirectrix,ellipseStripArea,ellipseTangent} from '../conic-relations/ConicRelationGeometry';
export function ellipseProbeAngle(c:StudioContext):number{return c.values.ellipseProbeAutomatic===false?Number(c.values.ellipseProbeAngle??0)*Math.PI/180:c.time*.7*(c.values.boundaryDirection==='clockwise'?-1:1);}
export function ellipseSectorAngle(c:StudioContext):number{const t=ellipseProbeAngle(c);return c.values.ellipseProbeAutomatic===false?Math.max(0,Math.min(2*Math.PI,t)):((t%(2*Math.PI))+2*Math.PI)%(2*Math.PI);}
const supported=new Set(['ellipse-foci','ellipse-parameter','ellipse-reflection','ellipse-curvature','ellipse-directrix-ratio','ellipse-tangent-support','ellipse-area-integral','ellipse-green-boundary-area']);
const tasks:Record<string,readonly[string,string]>={
    'ellipse-foci':['把两段绳长调成相等','固定观察点并拖到短轴端附近，核对 PF₁=PF₂=a；两个焦点仍由同一个 e 决定。'],
    'ellipse-parameter':['区分参数角和极角','把椭圆调扁，固定一个第一象限观察点，使参数角与极角相差至少 10°。同一竖向压缩不会保持一般角度。'],
    'ellipse-reflection':['大角度反射仍回到另一焦点','手动固定观察点与形状，使相对法线的入射角超过 40°，同时保持真实反射方向误差小于 10⁻⁸。光子沿固定光路继续运动。'],
    'ellipse-curvature':['在长轴端找到最小曲率半径','调扁椭圆并固定长轴端点附近，使 ρ/a<0.4；观察这里曲率反而最大，而非最平。'],
    'ellipse-directrix-ratio':['准线在画外，距离关系仍成立','将 e 设到 0.5 以下并手动固定点，准线会出画面。核对真实长度 PF=e·dist(P,d)，不移动相机缩短准线距离。'],
    'ellipse-tangent-support':['支撑最大处，曲率半径最小','固定长轴端附近，使法向支撑 h≈a，同时曲率半径接近 b²/a。两种量并非一同增大。'],
    'ellipse-area-integral':['提高分割精度而不冒充精确','固定累计边界在椭圆中部，增加中点矩形数至至少 96，使相对面积误差小于 5×10⁻⁴。解析面积仍是独立对照。'],
    'ellipse-green-boundary-area':['反向绕行，保留负的有向面积','固定边界点，选择顺时针并把边界分割调至至少 64。真实鞋带和与解析边界积分都应为负，绝对值才是几何面积；相对求积误差小于 0.2%。'],
};
/** Opt-in, actual ellipse coordinates. A fixed probe does not freeze unrelated optical propagation. */
export function ellipseInquirySpec(spec:ParametricStudioSpec):ParametricStudioSpec{
    if(!supported.has(spec.id))return spec;
    const area=spec.id==='ellipse-area-integral',green=spec.id==='ellipse-green-boundary-area';
    return{...spec,object:spec.object?{...spec.object,keys:[...new Set([...spec.object.keys,'ellipseProbeAutomatic','ellipseProbeAngle'])]}:undefined,
        schema:[...spec.schema,{kind:'toggle',key:'ellipseProbeAutomatic',label:'椭圆点自动巡游',defaultValue:true},
            {kind:'number',key:'ellipseProbeAngle',label:'观察点参数角 θ',defaultValue:0,minimum:0,maximum:360,step:.1,decimals:1,unit:'°'},
            ...(green?[{kind:'select' as const,key:'boundaryDirection',label:'边界绕行方向',defaultValue:'counterclockwise',options:[{value:'counterclockwise',label:'逆时针 · 正取向'},{value:'clockwise',label:'顺时针 · 负取向'}]}]:[]),
            ...(area?[{kind:'number' as const,key:'ellipseStrips',label:'面积中点矩形数',defaultValue:48,minimum:8,maximum:192,step:4,decimals:0}]:[])],
        changed:(key,c)=>({...spec.changed?.(key,c),...(key==='ellipseProbeAngle'?{ellipseProbeAutomatic:false}:{})}),
        parameters:{...spec.parameters,common:green?['boundaryDirection','partitions','ellipseProbeAutomatic']:['eccentricity','ellipseProbeAutomatic',area?'ellipseStrips':'speed'],help:{...spec.parameters.help,
            ellipseProbeAutomatic:{hint:'关闭后保持同一个几何观察点；光路脉冲等其他时钟仍继续，拖动橙点也会关闭'},
            ellipseProbeAngle:{hint:'参数圆上的 θ，不等于椭圆点的极角；同一观察点跨已接入的椭圆 Tab 保留',rangeLabels:['长轴正端','整圈回到起点']},
            ellipseStrips:{hint:'真实改变中点求积条数，解析面积独立保留；有限近似不贴上零误差',rangeLabels:['粗分割','细分割']},
            boundaryDirection:{hint:'同时改变实际边界点顺序、鞋带和、累计积分及其符号；几何区域不跟着镜像或漂移'}}},
        actions:[...(spec.actions??[]),{id:'EllipseMajorVertex',label:'定位长轴端',run:()=>({ellipseProbeAutomatic:false,ellipseProbeAngle:0})},
            {id:'EllipseMinorVertex',label:'定位短轴端',run:()=>({ellipseProbeAutomatic:false,ellipseProbeAngle:90})},
            {id:'EllipseOppositePoint',label:'观察对径点',run:c=>({ellipseProbeAutomatic:false,ellipseProbeAngle:((ellipseProbeAngle(c)*180/Math.PI+180)%360+360)%360})}],
        drag:(id,p,c)=>{if(id!=='EllipseProbe')return spec.drag?.(id,p,c)??{};const {a,b}=ellipseAxes(Number(c.values.eccentricity));
            return{ellipseProbeAutomatic:false,ellipseProbeAngle:((Math.atan2(p.y/b,p.x/a)*180/Math.PI)%360+360)%360};},
        frame:c=>{const s=spec.frame(c),{a,b}=ellipseAxes(Number(c.values.eccentricity)),theta=ellipseProbeAngle(c),p=ellipsePoint(a,b,theta),polar=Math.atan2(p.y,p.x);
            s.handles=[...(s.handles??[]),{id:'EllipseProbe',at:p,ink:'coral'}];
            s.readouts.push({label:'观察点参数角',value:`${(ellipseSectorAngle(c)*180/Math.PI).toFixed(2)}°`},{label:'实际极角',value:`${(((polar*180/Math.PI)%360+360)%360).toFixed(2)}°`});
            if(c.values.ellipseProbeAutomatic===false)s.note+=' · 固定的是几何观察点；其他真实时间过程仍继续';return s;},
        tasks:[...(spec.tasks??[]),{id:`${spec.id}:inquiry`,label:tasks[spec.id][0],description:tasks[spec.id][1],sample:c=>{
            if(c.values.ellipseProbeAutomatic!==false)return{status:'available',progress:0,summary:'先拖动橙点或关闭巡游；不替你调整条件'};
            const e=Number(c.values.eccentricity),{a,b}=ellipseAxes(e),theta=ellipseProbeAngle(c),q=ellipseSample(a,b,theta),P=q.point,info=tasks[spec.id][0];let pass=false,summary=info;
            if(spec.id==='ellipse-foci'){const d=Math.abs(distance(P,q.left)-distance(P,q.right));pass=d<.02*a;summary=`两绳长差 ${d.toFixed(5)}，目标短轴端` ;}
            else if(spec.id==='ellipse-parameter'){const polar=Math.atan2(P.y,P.x),difference=Math.abs(Math.atan2(Math.sin(theta-polar),Math.cos(theta-polar)))*180/Math.PI;pass=P.x>0&&P.y>0&&difference>10;summary=`参数角与极角相差 ${difference.toFixed(3)}°` ;}
            else if(spec.id==='ellipse-reflection'){const d1=distance(P,q.left),d2=distance(P,q.right),v={x:(P.x-q.left.x)/d1,y:P.y/d1},r=reflect(v,q.normal),angle=Math.acos(Math.max(-1,Math.min(1,v.x*q.normal.x+v.y*q.normal.y)))*180/Math.PI,error=Math.hypot(r.x-(q.right.x-P.x)/d2,r.y+P.y/d2);pass=angle>40&&error<1e-8;summary=`入射角 ${angle.toFixed(2)}°，反射方向误差 ${error.toExponential(2)}`;}
            else if(spec.id==='ellipse-curvature'){pass=q.radius/a<.4;summary=`ρ/a=${(q.radius/a).toFixed(5)}；短轴端反而有更大的密切圆` ;}
            else if(spec.id==='ellipse-directrix-ratio'){const d=ellipseDirectrix(a,e,theta),error=Math.abs(distance(P,d.focus)-e*Math.abs(P.x-d.foot.x));pass=e<=.5&&d.foot.x>3.4&&error<1e-8;summary=`准线 x=${d.foot.x.toFixed(3)}，距离关系误差 ${error.toExponential(2)}`;}
            else if(spec.id==='ellipse-tangent-support'){const h=ellipseTangent(a,b,theta).support;pass=Math.abs(h-a)<.005*a&&Math.abs(q.radius-b*b/a)<.01*a;summary=`h/a=${(h/a).toFixed(5)}，ρ/(b²/a)=${(q.radius/(b*b/a)).toFixed(5)}`;}
            else if(green){const n=Number(c.values.partitions),sign=c.values.boundaryDirection==='clockwise'?-1:1;let sum=0;for(let i=0;i<n;i++){const p=ellipsePoint(a,b,sign*i*2*Math.PI/n),q=ellipsePoint(a,b,sign*(i+1)*2*Math.PI/n);sum+=(p.x*q.y-p.y*q.x)/2;}
                const exact=sign*Math.PI*a*b,error=Math.abs(sum-exact)/Math.abs(exact);pass=sign<0&&n>=64&&sum<0&&error<.002;summary=`真实有向鞋带和 ${sum.toFixed(5)}，相对误差 ${error.toExponential(3)}`;}
            else if(area){const n=Math.round(Number(c.values.ellipseStrips)),x=P.x,dx=(x+a)/n;let approx=0;for(let i=0;i<n;i++){const u=-a+(i+.5)*dx;approx+=2*b*Math.sqrt(Math.max(0,1-u*u/(a*a)))*dx;}
                const exact=ellipseStripArea(a,b,x),error=Math.abs(approx-exact)/Math.max(.001,exact);pass=n>=96&&Math.abs(x)<.8*a&&error<.0005;summary=`${n} 条，相对误差 ${error.toExponential(2)}；累计边界须在中部` ;}
            return{status:pass?'passed':'running',progress:pass?1:0,summary};
        }}]};
}
