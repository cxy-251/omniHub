import {circle,path,vector,type ExperimentScene} from '../../../animation/ExperimentScene';
import {signalLanes} from '../../../ui/experiment/SignalLanes';
import {observe} from '../../../ui/experiment/ObservationFocus';
import type {ExperimentTask} from '../../../animation/ExperimentTask';
import type {DrivenCavityFlowViewState as State} from './DrivenCavityFlowTypes';
import {flowVelocity} from './FlowAnalysis';
export function appendCavityInquiry(out:ExperimentScene,s:State):void{
    const p=s.probe,m=s.measures,U=Math.abs(s.parameters?.lidSpeed??0),L=s.snapshot.height-1,warmup=s.warmupSteps??6000,time=(s.snapshot.elapsedSteps-warmup)/240;if(!p||!m||!(U>0))return;
    const rows=[{label:'全场平均动能 / U²',value:m.normalizedKinetic===null?'—':m.normalizedKinetic.toFixed(7)},
        {label:'内格散度 RMS · L/U',value:m.divergenceRMS===null?'模板缺失':m.divergenceRMS.toExponential(4)},
        {label:'最大格子马赫数',value:m.maximumMach.toFixed(5)},{label:'归一化涡量平方积分',value:m.normalizedEnstrophy===null?'—':m.normalizedEnstrophy.toFixed(6)}];out.readouts.push(...rows);
    const begin=out.shapes.length;circle(out,p.at,.014,'white');path(out,[{x:p.at.x-.024,y:p.at.y},{x:p.at.x+.024,y:p.at.y}],'white',1,.8);path(out,[{x:p.at.x,y:p.at.y-.024},{x:p.at.x,y:p.at.y+.024}],'white',1,.8);
    if(Math.hypot(p.velocity.x,p.velocity.y)>1e-10)vector(out,p.at,{x:p.at.x+p.velocity.x*.085/U,y:p.at.y+p.velocity.y*.085/U},'amber');out.handles=[{id:'flow-probe',at:p.at,ink:'white'}];
    const gradient=p.gradient?`中心差分 du/dx=${p.gradient.duDx.toExponential(4)}、du/dy=${p.gradient.duDy.toExponential(4)}、dv/dx=${p.gradient.dvDx.toExponential(4)}、dv/dy=${p.gradient.dvDy.toExponential(4)}，局部散度 ${p.gradient.divergence.toExponential(4)} step⁻¹。`:'探针靠近壁面，四个双线性角点没有完整中心差分模板，局部梯度缺失而非零。';
    observe(out,{id:'cavity-probe',label:'固定探针：同一位置的流速、压力与旋转',at:p.at,formula:'p−p₀=(ρ−1)/3；ω=∂v/∂x−∂u/∂y；∇·u=∂u/∂x+∂v/∂y',
        description:`归一化位置 (${p.at.x.toFixed(2)}, ${p.at.y.toFixed(2)})，格点跨度 ${s.snapshot.width-1} × ${L} lu；速度 (${p.velocity.x.toFixed(6)}, ${p.velocity.y.toFixed(6)}) lu/step，ρ=${p.density.toFixed(7)}，相对压力 ${p.pressure.toExponential(4)}。色图同源涡量 ${p.vorticity.toExponential(4)} step⁻¹，由模型中心/边界单边差分后再双线性采样；梯度在完整内格模板上双线性采样，有限 Float32 输出有舍入，未宣称连续解析导数。${gradient}拖动只移动探针并重记该位置的历史，不重开流体；示踪点不是带质量小球，靠壁采用明确的数值夹取。`,readoutLabels:rows.map(r=>r.label)},out.shapes.slice(Math.max(0,begin)));
    const last=s.convergenceHistory?.[s.convergenceHistory.length-1],residual=last?.residual;
    observe(out,{id:'cavity-lid',label:'顶盖驱动、非守恒动能与趋稳对照',at:{x:.5,y:1},formula:'K=½Σρ|u|²；R₂₄₀=√(Σ|uₙ−uₙ₋₂₄₀|²/N)/|U|；Ma=√3 max|u|',
        description:`本次 ${warmup===0?'从静止冷启动':'以真实 6000 步预热开始播放，预热不是稳态证明'}；总求解 ${s.snapshot.elapsedSteps} 步、播放 ${time.toFixed(3)} s。每播放秒 240 格子步不是物理秒换算。最近 240 步对照${residual===null||residual===undefined?'尚无完整时间间隔，未补零':`采于播放 ${last!.time.toFixed(3)} s，R₂₄₀=${residual.toExponential(5)}`}；它衡量同网格固定时间滞后的变化，不是网格误差或严格稳态判据。顶盖持续输入功，黏性会耗散，K 不要求守恒；Σρ|u|²/2=${m.kinetic.toFixed(7)} 是格子输出求和，不转换为 J。涡量平方积分含模型边界单边差分，散度 RMS 只取内格。ρ范围 ${m.densityMinimum.toFixed(6)}–${m.densityMaximum.toFixed(6)}；Ma=${m.maximumMach.toFixed(5)}，低马赫近似仍有压缩性和离散误差，不作湍流/工程精度承诺。`,readoutLabels:rows.map(r=>r.label)},out.shapes.filter(sh=>sh.kind==='path'&&sh.points.every(p=>p.y===1)));
    if(s.observation==='probe'){const left=Math.max(0,time-12),h=(s.probeHistory??[]).filter(p=>p.time>=left);out.detail=signalLanes([
        {label:'探针 u/U',ink:'cyan',points:h.map(p=>({x:p.time,y:p.ux/U})),current:p.velocity.x/U,minimum:-1.1,maximum:1.1,overflow:'mark'},
        {label:'探针 v/U',ink:'purple',points:h.map(p=>({x:p.time,y:p.uy/U})),current:p.velocity.y/U,minimum:-1.1,maximum:1.1,overflow:'mark'},
        {label:'探针 ωL/U',ink:'amber',points:h.map(p=>({x:p.time,y:p.vorticity*L/U})),current:p.vorticity*L/U,minimum:-8,maximum:8,overflow:'mark'}],[left,left+12],time,'固定位置最近 12 s · 每 24 格子步采样 / 越界断段');}
    if(s.observation==='convergence'){const latest=last?.time??0,left=Math.max(0,time-24),h=(s.convergenceHistory??[]).filter(p=>p.time>=left),log=(v:number|null|undefined):number=>v!==null&&v!==undefined&&v>0?Math.log10(v):NaN;out.detail=signalLanes([
        {label:'log R₂₄₀',ink:'cyan',points:h.map(p=>({x:p.time,y:log(p.residual)})),current:log(residual),minimum:-12,maximum:0,overflow:'mark'},
        {label:'K/(NU²)',ink:'amber',points:h.map(p=>({x:p.time,y:p.normalizedKinetic??NaN})),current:last?.normalizedKinetic??NaN,minimum:0,maximum:.12,overflow:'mark'},
        {label:'log 散度',ink:'purple',points:h.map(p=>({x:p.time,y:log(p.divergenceRMS)})),current:log(last?.divergenceRMS),minimum:-12,maximum:0,overflow:'mark'}],[left,left+24],latest,`最近 24 s · 最新 ${latest.toFixed(1)} s；零/缺失无对数点`);}
}
export const cavityTasks:readonly ExperimentTask<State>[]=[
    {id:'cavity-counterflow',label:'同一流场里找到顺流和回流',description:'核对真实竖中线：u/U 同时超过 +0.02 和低于 −0.02；不靠颜色猜测，不强行把 6000 步称为稳态。',sample:s=>{const U=Math.abs(s.parameters?.lidSpeed??0);if(!(U>0))return{status:'unsupported',progress:0,summary:'缺少非零顶盖速度参照'};const values=Array.from({length:81},(_,i)=>flowVelocity(s.snapshot,{x:.5,y:i/80}).x/U),positive=Math.max(...values)>.02,negative=Math.min(...values)<-.02,pass=positive&&negative;return{status:pass?'passed':'running',progress:pass?1:(positive||negative)? .5:0,summary:`同一竖中线：顺流${positive?'已有':'未到'} / 回流${negative?'已有':'未到'}`};}},
    {id:'cavity-transient',label:'记录冷启动后的真实变化',description:'从静止冷启动，至少完成一次 240 格子步的固定滞后对照，实测 R₂₄₀>1e−6 才通过；切换图表本身不算。',sample:s=>{const h=s.convergenceHistory??[],valid=s.warmupSteps===0&&h.some(p=>p.steps>=240&&p.residual!==null&&p.residual>1e-6);return{status:valid?'passed':'running',progress:valid?1:0,summary:valid?'冷启动后已有非零、同网格同时间间隔对照':'选择冷启动并真实推进至少 240 格子步'};}},
];
