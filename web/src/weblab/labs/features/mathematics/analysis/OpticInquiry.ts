import type {ParametricStudioSpec,StudioContext} from '../../../templates/ParametricStudioSpec';
import type {ParameterSchema,ParameterValues} from '../../../parameters/ParameterSchema';
import {unifiedConic} from '../conic-relations/ConicRelationGeometry';
import {mirrorRay,firstReflectionEnd} from '../conic-studio/ConicGeometry';
export function mirrorProbeAngle(c:StudioContext):number{return Number(c.values.aperture)*Math.PI/180*(c.values.mirrorProbeAutomatic===false?Number(c.values.mirrorProbePosition??0):Math.sin(c.time*.85));}
export function mirrorAxisCrossing(radius:number,angle:number,bounds:readonly[number,number,number,number]){
    const ray=mirrorRay(radius,angle),end=firstReflectionEnd(radius,angle,bounds),travel=radius/(2*Math.cos(angle)),length=Math.hypot(end.x-ray.point.x,end.y-ray.point.y);
    return{point:{x:radius/(2*Math.cos(angle)),y:0},travel,firstLength:length,reachable:travel<=length+1e-9};
}
export function unifiedProbe(c:StudioContext){
    const e=Number(c.values.eccentricity),asymptote=c.values.unifiedAsymptote===true,theta=asymptote?(e>=1?Math.acos(1/e):0):c.values.unifiedProbeAutomatic===false?Number(c.values.unifiedProbeAngle??180)*Math.PI/180:Math.PI+1.15*Math.sin(c.time*.7),denominator=1-e*Math.cos(theta);
    if(asymptote&&e<1)return{kind:'unavailable' as const,theta,point:null,denominator};
    if(asymptote||Math.abs(denominator)<1e-10)return{kind:'infinite' as const,theta,point:null,denominator};
    return{kind:'finite' as const,theta,point:unifiedConic(e,theta),denominator};
}
export function opticInquirySpec(spec:ParametricStudioSpec):ParametricStudioSpec{
    const mirror=spec.id==='semicircle-caustic';if(!mirror&&spec.id!=='conic-distance-ratio')return spec;
    const extra:ParameterSchema=mirror?[{kind:'toggle',key:'mirrorProbeAutomatic',label:'镜面入射高度自动巡游',defaultValue:true},
        {kind:'number',key:'mirrorProbePosition',label:'所选镜面角 / 采光半角',defaultValue:0,minimum:-1,maximum:1,step:.001,decimals:3}]:
        [{kind:'toggle',key:'unifiedProbeAutomatic',label:'距离定义点自动巡游',defaultValue:true},{kind:'number',key:'unifiedProbeAngle',label:'有向径向参数 θ',defaultValue:180,minimum:0,maximum:360,step:.1,decimals:1,unit:'°'},
            {kind:'toggle',key:'unifiedAsymptote',label:'精确检验无穷远方向',defaultValue:false}];
    return{...spec,schema:[...spec.schema,...extra],parameters:{...spec.parameters,common:mirror?['aperture','mirrorProbeAutomatic','mirrorProbePosition']:['eccentricity','unifiedProbeAutomatic','unifiedAsymptote'],help:{...spec.parameters.help,
        mirrorProbeAutomatic:{hint:'关闭后固定选中的反射点；整束光中的白脉冲仍按真实光路传播'},mirrorProbePosition:{hint:'真实镜面角相对当前采光半角，直接拖动镜面金点也可调整',rangeLabels:['下端边缘','上端边缘']},
        unifiedProbeAutomatic:{hint:'关闭后用真实有向参数定位几何点；拖动红点或检验无穷方向也会关闭'},unifiedProbeAngle:{hint:'有向 r 可以为负；双曲线左支的实际方向与 θ 相差 π。到分母零处没有有限点',rangeLabels:['0°，可达左支','完整参数周']},
        unifiedAsymptote:{hint:'用当前 e 的精确 acos(1/e) 求零分母，不靠滑块近似；椭圆不存在这种方向，不伪造无穷点'}}},
        changed:(key,c):ParameterValues=>({...spec.changed?.(key,c),...(key==='mirrorProbePosition'?{mirrorProbeAutomatic:false}:key==='unifiedProbeAngle'?{unifiedProbeAutomatic:false,unifiedAsymptote:false}:key==='unifiedAsymptote'?{unifiedProbeAutomatic:false}:key==='unifiedProbeAutomatic'&&c.values.unifiedProbeAutomatic?{unifiedAsymptote:false}:{})}),
        actions:[...(spec.actions??[]),mirror?{id:'MirrorAxis',label:'定位近轴焦散尖点',run:()=>({mirrorProbeAutomatic:false,mirrorProbePosition:0})}:{id:'UnifiedLeftBranch',label:'检验双曲线另一分支',run:()=>({eccentricity:1.8,unifiedProbeAutomatic:false,unifiedAsymptote:false,unifiedProbeAngle:0})}],
        drag:(id,p,c):ParameterValues=>{if(id!=='OpticProbe')return spec.drag?.(id,p,c)??{};
            if(mirror)return{mirrorProbeAutomatic:false,mirrorProbePosition:Math.max(-1,Math.min(1,Math.atan2(p.y,p.x)/(Number(c.values.aperture)*Math.PI/180)))};
            const angle=Math.atan2(p.y,p.x)+(Number(c.values.eccentricity)>1&&p.x< -2?Math.PI:0);return{unifiedProbeAutomatic:false,unifiedAsymptote:false,unifiedProbeAngle:((angle*180/Math.PI)%360+360)%360};},
        tasks:[...(spec.tasks??[]),{id:`${spec.id}:inquiry`,label:mirror?'区分首次反射和延长线的焦点':'同一距离比覆盖双曲线另一支',description:mirror?'固定广角入射，使反射支撑直线的轴交点位于二次撞镜之后；首次反射的光子不能穿过镜面继续飞到那个交点。':'固定 e>1 的有向参数，使实际点位于准线左侧。PF 和准线距仍为正，r 却为负；距离定义不只覆盖一支。',sample:c=>{
            if(mirror){const angle=mirrorProbeAngle(c),cross=mirrorAxisCrossing(2.15,angle,[-3.05,2.65,-2.65,2.65]),pass=c.values.mirrorProbeAutomatic===false&&Math.abs(angle)>Math.PI/3&&!cross.reachable;return{status:pass?'passed':'running',progress:pass?1:0,summary:`反射线至轴交点 ${cross.travel.toFixed(4)}；首次可走 ${cross.firstLength.toFixed(4)}；${cross.reachable?'可抵达':'先被镜面或窗口截断'}`};}
            const q=unifiedProbe(c),p=q.point,e=Number(c.values.eccentricity),error=p?Math.abs(Math.hypot(p.x,p.y)-e*Math.abs(p.x+2)):null,pass=c.values.unifiedProbeAutomatic===false&&e>1&&!!p&&p.x< -2&&error!==null&&error<1e-8;
            return{status:pass?'passed':'running',progress:pass?1:0,summary:p?`Pₓ=${p.x.toFixed(4)}，PF=${Math.hypot(p.x,p.y).toFixed(4)}，定义误差 ${error!.toExponential(2)}`:q.kind==='infinite'?'当前为无穷远方向，没有有限距离比':'椭圆无无穷远方向'};
        }}]};
}
