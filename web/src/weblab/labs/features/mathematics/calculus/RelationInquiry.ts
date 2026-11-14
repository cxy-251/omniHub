import type {ParametricStudioSpec,StudioContext} from '../../../templates/ParametricStudioSpec';
import type {ParameterSchema,ParameterValues} from '../../../parameters/ParameterSchema';
import {affineMap,affineDeterminant,fubiniExact,fubiniHorizontal,fubiniVertical,midpointSum,quadraticExtrema,quadraticGradient,constrainedQuadratic} from './RelationGeometry';
export function affineReferenceProbe(c:StudioContext){return c.values.relationAutomatic===false?{x:Number(c.values.referenceU??0),y:Number(c.values.referenceV??0)}:{x:.8*Math.sin(.6*c.time),y:.8*Math.cos(.6*Math.SQRT2*c.time)};}
export function fubiniProbePosition(c:StudioContext):number{return c.values.relationAutomatic===false?Number(c.values.relationPosition??.5):.5+.46*Math.sin(.7*c.time);}
const definitions:Record<string,readonly[string,string]>={
    'affine-jacobian-grid':['面积不变，角度仍然改变','保持正取向，把 |det J| 调为 1、剪切量调至至少 0.8。映射后的单位面元面积不变，但两个基向量不再垂直；不要把行列式误认为角度。'],
    'integral-order-curved-region':['两种求积各自接近同一真值','固定切片位置，将条数调至至少 48。分别核验两种数值和与同一个解析总量的相对误差小于 0.2%，不以两条近似彼此接近冒充正确。'],
    'gradient-constraint-extrema':['找到最小值，而不只停在驻点','固定金点，在约束圆上找到全局最小值；最大值也是切向导数为零的驻点，因此还需比较实际函数值。精确定位按钮按当前交叉项计算位置。'],
};
export function relationInquirySpec(spec:ParametricStudioSpec):ParametricStudioSpec{
    if(!definitions[spec.id])return spec;
    const affine=spec.id==='affine-jacobian-grid',fubini=spec.id==='integral-order-curved-region';
    const extra:ParameterSchema=affine?[{kind:'toggle',key:'relationAutomatic',label:'参考面元自动巡游',defaultValue:true},
        {kind:'number',key:'referenceU',label:'原坐标 u',defaultValue:0,minimum:-.9,maximum:.9,step:.01,decimals:2},
        {kind:'number',key:'referenceV',label:'原坐标 v',defaultValue:0,minimum:-.9,maximum:.9,step:.01,decimals:2}]:fubini?[
        {kind:'toggle',key:'relationAutomatic',label:'切片位置自动巡游',defaultValue:true},{kind:'number',key:'relationPosition',label:'竖切 x / 横切 y 的观察值',defaultValue:.5,minimum:0,maximum:1,step:.01,decimals:2}]:[];
    return{...spec,object:spec.object?{...spec.object,keys:[...spec.object.keys,...extra.map(p=>p.key)]}:undefined,schema:[...spec.schema,...extra],
        changed:(key,c)=>({...spec.changed?.(key,c),...(extra.some(p=>p.key===key)&&key!=='relationAutomatic'?{relationAutomatic:false}:{}),...(!affine&&!fubini&&key==='angle'?{automatic:false}:{})}),
        parameters:{...spec.parameters,common:fubini?['density','partitions','relationAutomatic']:spec.parameters.common,help:{...spec.parameters.help,
            relationAutomatic:{hint:'固定的是参考点或真实切片，不改积分域；拖动红色观察柄也会退出巡游'},
            referenceU:{hint:'在原参数方格中定位 u；退化映射没有唯一逆像，仍可从这里指定源点',rangeLabels:['左侧','右侧']},referenceV:{hint:'在原参数方格中定位 v；实际像点始终由同一矩阵计算',rangeLabels:['下侧','上侧']},
            relationPosition:{hint:'主图用该值作竖切横坐标，小图用它作横切高度；积分限分别由边界求出',rangeLabels:['零边界','单位边界']}}},
        drag:(id,p,c):ParameterValues=>{if(id!=='RelationProbe')return spec.drag?.(id,p,c)??{};
            if(fubini)return{relationAutomatic:false,relationPosition:Math.max(0,Math.min(1,p.x))};
            const orientation=c.values.orientation,sx=Number(c.values.stretch)*(orientation==='flip'?-1:orientation==='rank-one'?0:1),sy=Number(c.values.vertical),k=Number(c.values.shear);
            if(!sx)return{};const v=p.y/sy,u=(p.x-k*v)/sx;return{relationAutomatic:false,referenceU:Math.max(-.9,Math.min(.9,u)),referenceV:Math.max(-.9,Math.min(.9,v))};},
        actions:[...(spec.actions??[]),...(affine||fubini?[{id:'RelationCenter',label:affine?'定位原方格中心':'定位切片 0.5',run:():ParameterValues=>affine?{relationAutomatic:false,referenceU:0,referenceV:0}:{relationAutomatic:false,relationPosition:.5}}]:[
            {id:'ConstraintMinimum',label:'定位当前全局最小值',run:(c:StudioContext)=>({automatic:false,angle:((quadraticExtrema(2,Number(c.values.coupling)).angle+Math.PI/2)*180/Math.PI+360)%360})},
            {id:'ConstraintMaximum',label:'定位当前全局最大值',run:(c:StudioContext)=>({automatic:false,angle:(quadraticExtrema(2,Number(c.values.coupling)).angle*180/Math.PI+360)%360})}])],
        frame:c=>{const s=spec.frame(c);
            if(affine&&c.values.orientation!=='rank-one'){const sx=Number(c.values.stretch)*(c.values.orientation==='flip'?-1:1),q=affineMap(affineReferenceProbe(c),sx,Number(c.values.vertical),Number(c.values.shear));s.handles=[...(s.handles??[]),{id:'RelationProbe',at:q,ink:'coral'}];}
            if(fubini){const x=fubiniProbePosition(c);s.handles=[...(s.handles??[]),{id:'RelationProbe',at:{x,y:(x*x+x)/2},ink:'coral'}];}return s;},
        tasks:[...(spec.tasks??[]),{id:`${spec.id}:inquiry`,label:definitions[spec.id][0],description:definitions[spec.id][1],sample:c=>{
            let pass=false,summary='';const v=c.values;
            if(affine){const sx=Number(v.stretch),sy=Number(v.vertical),k=Number(v.shear),det=affineDeterminant(sx,sy);pass=v.orientation==='positive'&&Math.abs(det-1)<1e-7&&Math.abs(k)>=.8;summary=`|det J|=${Math.abs(det).toFixed(5)}，基向量点积=${(sx*k).toFixed(4)}；不要求角度保持` ;}
            else if(fubini){if(v.relationAutomatic!==false)return{status:'available',progress:0,summary:'先固定切片，再比较两种真正数值积分'};const n=Number(v.partitions),w=Number(v.density),exact=fubiniExact(w),ev=Math.abs(midpointSum(x=>fubiniVertical(x,w),0,1,n)-exact)/exact,eh=Math.abs(midpointSum(y=>fubiniHorizontal(y,w),0,1,n)-exact)/exact;pass=n>=48&&ev<.002&&eh<.002;summary=`竖切相对误差 ${ev.toExponential(2)}，横切 ${eh.toExponential(2)}`;}
            else{if(v.automatic!==false)return{status:'available',progress:0,summary:'先固定约束圆上的观察点'};const w=Number(v.coupling),t=Number(v.angle)*Math.PI/180,P={x:2*Math.cos(t),y:2*Math.sin(t)},q=quadraticGradient(P,w),derivative=2*(-q.x*Math.sin(t)+q.y*Math.cos(t)),error=Math.abs(constrainedQuadratic(P,w)-quadraticExtrema(2,w).minimum);pass=error<1e-5&&Math.abs(derivative)<.02;summary=`距全局最小值 ${error.toExponential(2)}，切向导数 ${derivative.toFixed(5)}；容差包含 0.1° 控件精度` ;}
            return{status:pass?'passed':'running',progress:pass?1:0,summary};
        }}]};
}
