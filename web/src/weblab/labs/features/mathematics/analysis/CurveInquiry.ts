import type {ParametricStudioSpec,StudioContext} from '../../../templates/ParametricStudioSpec';
import type {Point} from '../../../animation/ExperimentScene';
import {rosePoint,roseSweptArea,superellipsePoint} from '../formula-studio/FormulaGeometry';
import {bezierControls,bezierConstruction,joinedBezier} from '../curve-design/BezierGeometry';
import {superformulaCurve} from '../curve-design/SuperformulaGeometry';
const TAU=Math.PI*2,supported=new Set(['fourier-outline','polar-rose','superellipse','bezier-casteljau','gielis-superformula']);
export function curvePhase(c:StudioContext,rate:number):number{return c.values.curveProbeAutomatic===false?TAU*Number(c.values.curveProbeProgress??0):rate*c.time;}
export function curveProgress(c:StudioContext,rate:number):number{const t=curvePhase(c,rate)/TAU;return c.values.curveProbeAutomatic===false?t:((t%1)+1)%1;}
export function bezierProgress(c:StudioContext):number{return c.values.curveProbeAutomatic===false?Number(c.values.curveProbeProgress??0):(1-Math.cos(1.05*c.time))/2;}
/** Nearest true parameter point, refined in a bounded interval. It edits a condition, never a rendered approximation. */
export function nearestCurveParameter(point:Point,sample:(u:number)=>Point,preferred?:number):number{
    const error=(u:number)=>{const p=sample(u);return(p.x-point.x)**2+(p.y-point.y)**2;};let index=0,best=Infinity;
    if(preferred!==undefined&&preferred>=0&&preferred<=1&&error(preferred)<1e-20)return preferred;
    for(let i=0;i<=256;i++){const e=error(i/256);if(e<best-1e-12||Math.abs(e-best)<=1e-12&&preferred!==undefined&&Math.abs(i/256-preferred)<Math.abs(index/256-preferred)){best=e;index=i;}}
    let low=Math.max(0,(index-1)/256),high=Math.min(1,(index+1)/256);
    for(let i=0;i<28;i++){const a=low+(high-low)/3,b=high-(high-low)/3;if(error(a)<error(b))high=b;else low=a;}return(low+high)/2;
}
export function curveInquirySpec(spec:ParametricStudioSpec):ParametricStudioSpec{
    if(!supported.has(spec.id))return spec;
    const bezier=spec.id==='bezier-casteljau',superformula=spec.id==='gielis-superformula',fourier=spec.id==='fourier-outline';
    return{...spec,schema:[...spec.schema,{kind:'toggle',key:'curveProbeAutomatic',label:'描绘点自动巡游',defaultValue:true},
        {kind:'number',key:'curveProbeProgress',label:bezier?'固定插值 t':superformula?'固定弧长分数 s/L':'固定参数圈进度 θ/2π',defaultValue:0,minimum:0,maximum:1,step:.001,decimals:3},
        ...(bezier?[{kind:'select' as const,key:'bezierConstructionMode',label:'同一曲线的生成方式',defaultValue:'recursive',options:[{value:'recursive',label:'逐层递归取点'},{value:'weighted',label:'四个权重向量相加'}]}]:[])],
        changed:(key,c)=>({...spec.changed?.(key,c),...(key==='curveProbeProgress'?{curveProbeAutomatic:false}:{})}),
        parameters:{...spec.parameters,common:fourier?['outlinePreset','terms','curveProbeAutomatic']:bezier?['bezierConstructionMode','curveProbeAutomatic','curveProbeProgress']:superformula?['style','curveProbeAutomatic','curveProbeProgress']:[spec.id==='polar-rose'?'petals':'power','curveProbeAutomatic','curveProbeProgress'],
            help:{...spec.parameters.help,curveProbeAutomatic:{hint:'关闭后保持同一个真实模型参数；拖动描绘点也会关闭。参数不是截图中的像素位置'},
                curveProbeProgress:{hint:bezier?'直接检验端点、内点和退化；t=0、1 保留真实端点而非循环跳回':superformula?'弧长表反查真实公式参数；1 保留整圈端点读数，0 为起点':'一圈参数的真实进度；1 与 0 的空间点可重合，累计角和面积不同',rangeLabels:[bezier?'t=0':'起点',bezier?'t=1':'完整一周']},
                bezierConstructionMode:{hint:'两种构造都使用同一个 t 和四个实际控制点；向量贡献为 bᵢ(t)Pᵢ，不是给曲线附加装饰线'}}},
        actions:[...(spec.actions??[]),{id:'CurveStart',label:bezier?'定位 t=0':'定位轮廓起点',run:()=>({curveProbeAutomatic:false,curveProbeProgress:0})},
            {id:'CurveMiddle',label:bezier?'定位 t=0.5':'定位半周进度',run:()=>({curveProbeAutomatic:false,curveProbeProgress:.5})}],
        drag:(id,p,c)=>{if(id!=='CurveProbe')return spec.drag?.(id,p,c)??{};
            if(fourier)return spec.drag?.(id,p,c)??{};
            const retainEnd=(u:number)=>c.values.curveProbeAutomatic===false&&Number(c.values.curveProbeProgress)===1&&(u<1e-10||u>1-1e-10)?1:u;
            if(spec.id==='superellipse'){const a=2.6,b=a*Number(c.values.ratio),power=Number(c.values.power),x=Math.sign(p.x)*Math.abs(p.x/a)**(power/2),y=Math.sign(p.y)*Math.abs(p.y/b)**(power/2);return{curveProbeAutomatic:false,curveProbeProgress:retainEnd(((Math.atan2(y,x)/TAU)%1+1)%1)};}
            if(superformula){const q=superformulaCurve(String(c.values.style),Number(c.values.symmetry),Number(c.values.sharpness)),angle=((Math.atan2(p.y,p.x)%TAU)+TAU)%TAU;return{curveProbeAutomatic:false,curveProbeProgress:retainEnd(q.table.fraction(angle))};}
            if(bezier){const controls=c.values.customControls===true?Array.from({length:4},(_,i)=>({x:Number(c.values[`control${i}x`]),y:Number(c.values[`control${i}y`])})):bezierControls(String(c.values.profile),Number(c.values.bend));return{curveProbeAutomatic:false,curveProbeProgress:nearestCurveParameter(p,u=>bezierConstruction(controls,u).point,bezierProgress(c))};}
            return{curveProbeAutomatic:false,curveProbeProgress:nearestCurveParameter(p,u=>rosePoint(Number(c.values.petals),TAU*u),curveProgress(c,.75))};
        },
        tasks:[...(spec.tasks??[]),...(!fourier?[{id:`${spec.id}:inquiry`,label:bezier?'区分 G1 与 C1 连续':superformula?'比较等弧长与等角进度':spec.id==='polar-rose'?'分清奇数玫瑰的重走面积':'定位内凹轮廓的轴端尖点',
            description:bezier?'选择 G1 接合并固定 t=1。接合切向共线，而导数长度不同；不是 C1，更不是仅因看起来圆滑就连续。':superformula?'固定一个内点弧长进度，使同一轮廓的实际极角分数与弧长分数相差至少 0.02；等速描线不是等角速度。':spec.id==='polar-rose'?'取奇数 n 并固定完整参数周。空间轮廓已经重走两次，参数扫面积应为去重花瓣面积的两倍。':'将 p 调到 1 以下并固定轴端。这里没有唯一的常规光滑曲率，不绘制假的光滑密切圆。',sample:(c:StudioContext)=>{
                if(c.values.curveProbeAutomatic!==false)return{status:'available' as const,progress:0,summary:'先固定真实描绘参数；自动巡游不替你完成条件布置'};
                const u=Number(c.values.curveProbeProgress);let pass=false,summary='';
                if(bezier){const controls=c.values.customControls===true?Array.from({length:4},(_,i)=>({x:Number(c.values[`control${i}x`]),y:Number(c.values[`control${i}y`])})):bezierControls(String(c.values.profile),Number(c.values.bend)),mode=String(c.values.joinMode),q=joinedBezier(controls,mode);pass=mode==='g1'&&u===1&&Math.abs(q.tangentCross)<1e-8&&q.derivativeError>.1;summary=`接合切向叉积 ${q.tangentCross.toExponential(2)}，导数差 ${q.derivativeError.toFixed(4)}`;}
                else if(superformula){const q=superformulaCurve(String(c.values.style),Number(c.values.symmetry),Number(c.values.sharpness)),angle=u===1?TAU:q.table.parameter(u),difference=Math.abs(angle/TAU-u);pass=u>.05&&u<.95&&difference>=.02;summary=`s/L=${u.toFixed(4)}，φ/2π=${(angle/TAU).toFixed(4)}，差 ${difference.toFixed(4)}`;}
                else if(spec.id==='polar-rose'){const n=Number(c.values.petals),sweep=roseSweptArea(n,u*TAU),unique=(n%2?1:2)*Math.PI*2.5**2/4;pass=n%2===1&&u===1&&Math.abs(sweep/unique-2)<1e-8;summary=`本周扫面积 ${sweep.toFixed(5)}，去重面积 ${unique.toFixed(5)}，比 ${(sweep/unique).toFixed(3)}`;}
                else{const p=Number(c.values.power),P=superellipsePoint(2.6,2.6*Number(c.values.ratio),p,u*TAU);pass=p<1&&(P.x===0||P.y===0);summary=`p=${p.toFixed(2)}，${P.x===0||P.y===0?'轴端尖点':'普通曲线点'}`;}
                return{status:pass?'passed' as const:'running' as const,progress:pass?1:0,summary};}}]:[])]};
}
