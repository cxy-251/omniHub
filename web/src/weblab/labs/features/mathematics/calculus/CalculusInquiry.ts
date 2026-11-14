import type {ParametricStudioSpec,StudioContext} from '../../../templates/ParametricStudioSpec';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import {derivativeChain,diskProbe,diskMass,diskCumulative,diskChordMass,ballCumulative,ballSliceMass,midpointIntegral,polarDiskSum} from './CalculusGeometry';
import {taylorValue} from './RelationGeometry';
import {phasePortrait} from '../../../animation/ScientificPlots';
export function absoluteCornerDetail(){const s=phasePortrait(Array.from({length:241},(_,i)=>{const h=-1.2+i*.01;return{x:h,y:Math.abs(h)<1e-10?NaN:Math.abs(h)/h};}),null,[-1.28,1.28,-1.4,1.4],'原函数双侧间隔 h','|h|/h','white');
    s.caption='原函数两侧差商 · 零处缺失，不画假的连接或零导数';return s;}
export function derivativeProbeX(c:StudioContext):number{return c.values.calculusAutomatic===false?Number(c.values.calculusPosition??0):2.6*Math.sin(c.time*.65);}
export function integralSlicePosition(c:StudioContext,radius:number):number{return radius*(c.values.calculusAutomatic===false?Number(c.values.calculusPosition??0):Math.sin(c.time*.65));}
export function integralPolarProbe(c:StudioContext,radius:number,rings:number,sectors:number){
    if(c.values.calculusAutomatic!==false)return diskProbe(radius,rings,sectors,c.time);
    const fraction=Number(c.values.integralProbeRadius??.5),angle=(((Number(c.values.integralProbeAngle??0)*Math.PI/180)%(2*Math.PI))+2*Math.PI)%(2*Math.PI),r=radius*fraction;
    return{point:{x:r*Math.cos(angle),y:r*Math.sin(angle)},angle,ring:Math.min(rings-1,Math.floor(fraction*rings)),sector:Math.min(sectors-1,Math.floor(angle/(2*Math.PI)*sectors))};
}
const definitions:Record<string,readonly[string,string]>={
    'derivative-first':['定位原函数的不可导点','选绝对值并固定 x=0，比较原函数两侧变化率；界面不能给出假的零切线，也不能声称已得到高阶导数。'],
    'derivative-second':['把差商误差降到 0.004 内','选择三次多项式并固定点，将 Δx 缩到 0.02；在 f′ 的割线上检验 f″，有限间隔仍保留真实误差。'],
    'derivative-third':['用有限差商得到三阶常数','选择三次多项式并固定点，核验 f″ 的割线斜率精确等于常数 f‴=0.3；这是低阶多项式的精确关系，不是所有函数都如此。'],
    'integral-single-disk':['同一非均匀椭圆的半域质量','把第二半轴比例调至 0.8 以下、密度权重至少 1，在 x=0 固定竖切并细分至至少 24；核验半域质量与完整质量的一半相同，数值误差小于千分之一。'],
    'integral-double-disk':['外环面元与真实雅可比','密度权重至少 1、分割至少 24，把探针固定在 0.8R 之外；当前面元要同时使用真实环扇面积与采样密度，而非把每个格子看成同样重。'],
    'integral-triple-ball':['球体切片的密度也随高度变化','把切片固定在 z/R=0.6 附近，密度权重至少 1、第二轴比例不超过 0.8；截面中心密度应大于 1.3，分层积分保留真实高度权重。'],
    'taylor-local-geometry':['让三阶信息重建三次函数','选三次多项式、三阶近似并固定展开点，把邻域半径调至至少 1。三阶泰勒在整个邻域内应重建原三次函数；指数和正弦的有限阶一般仍有余项。'],
};
/** Direct mathematical probes, not a second animation clock or a renderer-owned integration method. */
export function calculusInquirySpec(spec:ParametricStudioSpec):ParametricStudioSpec{
    if(!definitions[spec.id])return spec;
    const taylor=spec.id==='taylor-local-geometry',differential=spec.id.startsWith('derivative-')||taylor,polar=spec.id==='integral-double-disk',triple=spec.id==='integral-triple-ball',order=spec.id==='derivative-first'?1:spec.id==='derivative-second'?2:3;
    const keys=['calculusAutomatic',...(polar?['integralProbeRadius','integralProbeAngle']:['calculusPosition'])];
    return{...spec,object:spec.object?{...spec.object,keys:[...new Set([...spec.object.keys,...keys])]}:undefined,
        schema:[...spec.schema,{kind:'toggle',key:'calculusAutomatic',label:polar?'面元探针自动巡游':'观察位置自动巡游',defaultValue:true},
            ...(polar?[{kind:'number' as const,key:'integralProbeRadius',label:'采样半径 / R',defaultValue:.5,minimum:.05,maximum:.95,step:.01,decimals:2},
                {kind:'number' as const,key:'integralProbeAngle',label:'采样方向角',defaultValue:0,minimum:0,maximum:360,step:.5,decimals:1,unit:'°'}]:[
                {kind:'number' as const,key:'calculusPosition',label:differential?'观察点横坐标 x':triple?'切片高度 z / R':'累计边界 x / R',defaultValue:0,minimum:differential?-2.6:-1,maximum:differential?2.6:1,step:.01,decimals:2}])],
        changed:(key,c)=>({...spec.changed?.(key,c),...(keys.includes(key)&&key!=='calculusAutomatic'?{calculusAutomatic:false}:{})}),
        parameters:{...spec.parameters,common:taylor?['order','calculusAutomatic','neighborhood']:differential?['functionFamily','calculusAutomatic','differenceStep']:['density','calculusAutomatic','partitions'],help:{...spec.parameters.help,
            calculusAutomatic:{hint:'关闭后拖动当前点或截线中心；只固定数学观察位置，不伪造新的时间推进'},
            calculusPosition:{hint:differential?'精确定位 x，包含不可导点；相关导数视图共享这个横坐标':'以同一半径 R 归一化，允许定位全空、半域与完整累计；截片随位置真实改变',rangeLabels:['负向端','正向端']},
            integralProbeRadius:{hint:'归一化采样半径；真实环扇面积、密度与贡献一起更新',rangeLabels:['靠近中心','靠近边缘']},integralProbeAngle:{hint:'改变真实面元的方向角，跨越 360° 时位置连续',rangeLabels:['正横轴','整圈']}}},
        actions:[...(spec.actions??[]),{id:'CalculusCenter',label:differential?'定位 x=0':polar?'定位中层面元':'定位半域切片',run:():ParameterValues=>polar?{calculusAutomatic:false,integralProbeRadius:.5,integralProbeAngle:0}:{calculusAutomatic:false,calculusPosition:0}},
            ...(!differential&&!polar?[{id:'CalculusWhole',label:'定位完整累计',run:()=>({calculusAutomatic:false,calculusPosition:1})}]:[])],
        drag:(id,p,c)=>{if(id!=='CalculusProbe')return spec.drag?.(id,p,c)??{};
            const r=Number(c.values.radius),aspect=Number(c.values.aspect??1);
            if(differential)return{calculusAutomatic:false,calculusPosition:Math.max(-2.6,Math.min(2.6,p.x))};
            if(polar){const y=p.y/aspect;return{calculusAutomatic:false,integralProbeRadius:Math.max(.05,Math.min(.95,Math.hypot(p.x,y)/r)),integralProbeAngle:((Math.atan2(y,p.x)*180/Math.PI)%360+360)%360};}
            return{calculusAutomatic:false,calculusPosition:Math.max(-1,Math.min(1,(triple?p.y:p.x)/r))};},
        frame:c=>{const s=spec.frame(c),r=Number(c.values.radius),aspect=Number(c.values.aspect??1),x=differential?derivativeProbeX(c):integralSlicePosition(c,r),jet=differential?derivativeChain(x,Number(c.values.weight),String(c.values.functionFamily)):undefined,
            point=differential?{x,y:Number.isFinite(jet![taylor?0:order-1])?jet![taylor?0:order-1]:0}:polar?(()=>{const q=integralPolarProbe(c,r,Number(c.values.partitions)/2,Number(c.values.partitions)*2);return{x:q.point.x,y:q.point.y*aspect};})():triple?{x:0,y:x}:{x,y:0};
            s.handles=[...(s.handles??[]),{id:'CalculusProbe',at:point,ink:'coral'}];s.readouts.push({label:'探针状态',value:c.values.calculusAutomatic===false?'手动固定位置':'自动巡游'});return s;},
        tasks:[...(spec.tasks??[]),{id:`${spec.id}:inquiry`,label:definitions[spec.id][0],description:definitions[spec.id][1],sample:c=>{
            if(c.values.calculusAutomatic!==false)return{status:'available',progress:0,summary:'先固定观察位置；巡游不替你布置目标'};
            const v=c.values;let pass=false,summary='';
            if(taylor){const x=derivativeProbeX(c),w=Number(v.weight),radius=Number(v.neighborhood),family=String(v.functionFamily);let error=0;
                for(let i=0;i<=32;i++){const h=-radius+2*radius*i/32;error=Math.max(error,Math.abs(derivativeChain(x+h,w,family)[0]-taylorValue(x,w,h,Number(v.order),family)));}
                pass=family==='cubic'&&Number(v.order)===3&&radius>=1&&error<1e-10;summary=Number.isFinite(error)?`邻域内最大采样误差 ${error.toExponential(3)}；三次函数的四阶余项为零`:'展开点不可导，不能构造该泰勒多项式';
            }else if(differential){const x=derivativeProbeX(c),w=Number(v.weight),h=Number(v.differenceStep),family=String(v.functionFamily),jet=derivativeChain(x,w,family),quotient=(derivativeChain(x+h,w,family)[order-1]-jet[order-1])/h,error=Math.abs(quotient-jet[order]);
                if(order>1&&(!Number.isFinite(jet[order])||!Number.isFinite(quotient)))return{status:'unsupported',progress:0,summary:'当前端点处的导函数未定义，不能构造这个差商'};
                if(order===1){pass=family==='absolute'&&x===0&&Number.isNaN(jet[1]);summary=pass?'原点左右斜率 −1 / +1，不存在唯一导数':'选择绝对值并把 x 定位到 0';}
                else if(order===2){pass=family==='cubic'&&h<=.020001&&error<.004;summary=`有限差商误差 ${error.toExponential(3)}，不改写成零`;}
                else{pass=family==='cubic'&&Math.abs(jet[3]-.3)<1e-10&&error<1e-10;summary=`f‴=${jet[3].toFixed(4)}，差商误差 ${error.toExponential(2)}`;}
            }else{const r=Number(v.radius),w=Number(v.density),aspect=Number(v.aspect),n=Number(v.partitions),z=integralSlicePosition(c,r);
                if(!polar&&!triple){const exact=aspect*diskCumulative(r,w,z),approx=aspect*midpointIntegral(x=>diskChordMass(r,w,x),-r,z,n*4),error=Math.abs(approx-exact)/Math.max(.001,exact);pass=aspect<=.8&&w>=1&&n>=24&&Math.abs(z)<1e-7&&Math.abs(exact-aspect*diskMass(r,w)/2)<1e-8&&error<.001;summary=`半域质量 ${exact.toFixed(5)}，相对误差 ${error.toExponential(2)}`;}
                else if(polar){const q=integralPolarProbe(c,r,n/2,n*2),radius=Math.hypot(q.point.x,q.point.y)/r,density=1+w*radius*radius,exact=aspect*diskMass(r,w),error=Math.abs(aspect*polarDiskSum(r,w,n/2,n*2)-exact)/exact;pass=w>=1&&n>=24&&radius>=.8&&density>=1.6&&error<.002;summary=`当前 ρ=${density.toFixed(4)}，总量相对误差 ${error.toExponential(2)}`;}
                else{const centerDensity=1+w*z*z/(r*r),exact=aspect*ballCumulative(r,w,z),approx=aspect*midpointIntegral(h=>ballSliceMass(r,w,h),-r,z,n*2),error=Math.abs(approx-exact)/Math.max(.001,exact);pass=aspect<=.8&&w>=1&&n>=24&&Math.abs(z/r-.6)<.02&&centerDensity>1.3&&error<.002;summary=`截面中心 ρ=${centerDensity.toFixed(4)}，分层相对误差 ${error.toExponential(2)}`;}
            }
            return{status:pass?'passed':'running',progress:pass?1:0,summary};
        }}]};
}
