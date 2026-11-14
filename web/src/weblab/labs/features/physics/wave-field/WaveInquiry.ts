import {circle,label,path,vector,type ExperimentScene} from '../../../animation/ExperimentScene';
import {phasePortrait} from '../../../animation/ScientificPlots';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import type {SimulationExhibitSpec} from '../../../templates/SimulationExhibitSpec';
import {observe} from '../../../ui/experiment/ObservationFocus';
import type {WaveFieldModel} from './WaveFieldModel';
const read=(label:string,value:number|null,unit='')=>({label,value:value===null||!Number.isFinite(value)?'当前没有可靠测量':value.toFixed(6)+unit});
export function wavePhaseReference(m:WaveFieldModel){const a=m.sources[0],b=m.sources[1],p=m.probe,r1=Math.hypot(p.x-a.x,p.y-a.y),r2=Math.hypot(p.x-b.x,p.y-b.y),difference=r2-r1,phase=Number(m.parameters.phase)*Math.PI/180-2*Math.PI*m.frequency*difference/m.c;
    return{r1,r2,difference,phase,equalAmplitudeReference:2+2*Math.cos(phase)};
}
export function appendWaveInquiry(s:ExperimentScene,m:WaveFieldModel,v:Readonly<ParameterValues>):void{
    const local=m.localProbe(),stats=m.probeStatistics(),start=s.shapes.length,p=m.probe;circle(s,p,.125,'purple',.85);
    if(local?.flux){const n=Math.hypot(local.flux.x,local.flux.y);if(n>1e-10)vector(s,p,{x:p.x+.55*local.flux.x/n,y:p.y+.55*local.flux.y/n},'purple',.8);}
    const rows=[{label:'探针真实位移 / 速度',value:local?`${local.value.toFixed(6)} / ${local.velocity.toFixed(6)}`:'障碍上无开放场测量'},
        {label:'探针已记录 RMS / 窗长',value:stats.rms===null?'等待真实采样':`${stats.rms.toFixed(6)} / ${stats.duration.toFixed(3)} s · ${stats.samples}样本`},
        read('局部离散能流大小',local?.flux?Math.hypot(local.flux.x,local.flux.y):null)];s.readouts.push(...rows);
    observe(s,{id:'wave-probe',label:'拖动真实场探针，不搬动波场',at:p,formula:'S=−c²uₜ∇u；RMS=√⟨u²⟩',description:'探针记录已经发生的数值场，不是解析贴图。紫箭头只画能流方向、固定长度，不用箭头长度冒充通量大小。障碍或缺失邻域不补零梯度。移动探针只清空其测量窗口、保留场与时间；完整回看从编辑处重新记录。',readoutLabels:rows.map(r=>r.label)},s.shapes.slice(start));
    s.handles=[...(s.handles??[]),{id:'probe',at:p,ink:'purple'}];
    if(m.variant===0){const q=wavePhaseReference(m),begin=s.shapes.length;path(s,[m.sources[0],p],'cyan',1,.3);path(s,[m.sources[1],p],'amber',1,.3);s.readouts.push(read('两源至探针真实路程差',q.difference,' m'),read('等幅远场相位参考强度',q.equalAmplitudeReference));
        observe(s,{id:'wave-phase-reference',label:'几何相位参考与真实网格场分开',at:{x:(m.sources[0].x+m.sources[1].x)/2,y:(m.sources[0].y+m.sources[1].y)/2},formula:'Δφ=φ₂−2πf(r₂−r₁)/c；I等幅=2+2cosΔφ',description:`真实距离 r₁=${q.r1.toFixed(6)} m，r₂=${q.r2.toFixed(6)} m。相位参考是假设两路等幅、远场单频的关系，不是该有限二维场的实际强度；距离衰减、边界、启动瞬态仍由实际 u/v 求解。`,readoutLabels:['两源至探针真实路程差','等幅远场相位参考强度']},s.shapes.slice(begin));}
    if(m.variant===1){const wavelength=m.c/m.frequency,width=Number(m.parameters.slit);s.readouts.push(read('波长 / 名义缝宽',wavelength/width),{label:'单缝远场首暗角参考',value:width>=wavelength?(Math.asin(wavelength/width)*180/Math.PI).toFixed(5)+'° · 仅远场近似':'缝宽小于波长，无有限一阶暗角'});}
    if(m.variant===2){const q=m.cavityProjection();if(q){s.readouts.push({label:'名义 / 离散本征频率',value:m.naturalFrequency(Number(m.parameters.mode),1).toFixed(6)+' / '+q.frequency.toFixed(6)+' Hz'},read('所选离散模态能量占比',q.fraction),read('所选模态位移系数',q.displacement));
        if(v.showModeReference!==false){const n=Number(m.parameters.mode),[a,b,c,d]=q.bounds;for(let i=1;i<n;i++)path(s,[{x:a+(b-a)*i/n,y:c},{x:a+(b-a)*i/n,y:d}],'white',1,.32);label(s,'所选离散模态的参考节点', {x:0,y:d-.18},'muted',0,0);}
        observe(s,{id:'wave-mode-reference',label:'投影到实际网格的一个本征模态',at:{x:0,y:q.bounds[3]},formula:'u≈aₙφₙ₁；ω离散²=4c²[sin²(nπ/2Nx)/hx²+sin²(π/2Ny)/hy²]',description:'模态系数来自对当前 u/v 的真实离散内积，能量占比不是把目标模式名称当作已形成振型。白线是选定单模态的理论节点；驱动场含其他模式时，白线上的实测位移不必为零。名义矩形尺寸与实际网格 Dirichlet 边界频率分开。',readoutLabels:['名义 / 离散本征频率','所选离散模态能量占比','所选模态位移系数']},[]);}}
    if(m.variant===3){const beta=Number(m.parameters.sourceSpeed),q=m.probeFrequency();s.readouts.push({label:'匀速轴向前 / 后参考波长',value:(m.c*(1-beta)/m.frequency).toFixed(6)+' / '+(m.c*(1+beta)/m.frequency).toFixed(6)+' m'},read('探针周期相对参考误差',q.measured===null||q.reference===null?null:(q.measured-q.reference)/q.reference));}
    if(v.showScreenProfile){s.detail=phasePortrait(m.screenProfile(),null,[-2.6,2.6,-.02,m.variant===1?.3:4],'屏 y / m','⟨u²⟩','amber');s.detail.caption=`x=3.4m 固定测量屏 · 指数加权真实均方位移 · ${m.profileSamples} 次采样`;
        s.note+=' 副图每个点均由实际场连续采样，指数窗约两个驱动周期；不是预制衍射图或自动归一化亮度。';}
}
export function waveInquiryTasks(variant:number):NonNullable<SimulationExhibitSpec['tasks']>{const names=['实测对称反相节点','窄缝后仍有真实离轴响应','激发所选离散驻波模态','比较实测周期与延迟时间参考'];
    return[{id:`wave-inquiry:${variant}`,label:names[variant],description:variant===0?'采用左右对称分离振源、相位差 180°，把探针移到中垂线上；真实 RMS 足够小且其他地方有场能才算达成。':variant===1?'采用小于波长的单缝，观察固定测量屏的真实离轴响应，不把解析示意当测量。':variant===2?'连续驱动接近目标频率，让该网格模态的实测能量占比超过 35%。':'在单一匀速发射段内，用真实探针完整周期与传播延迟参考比较；跨转向或建立阶段不判定。',sample:({model})=>{const m=model as WaveFieldModel,stats=m.probeStatistics();let passed=false;
        if(variant===0){const [a,b]=m.sources;passed=Math.abs(a.x+b.x)<1e-8&&Math.abs(a.y-b.y)<1e-8&&Math.abs(a.x-b.x)>.5&&Math.abs(m.probe.x)<1e-8&&Math.abs(Math.abs(Number(m.parameters.phase))-180)<1e-8&&stats.rms!==null&&stats.rms<.002&&stats.duration>=Math.min(4,2/m.frequency)-1/30-1e-8&&m.energy()>.02;}
        if(variant===1){const profile=m.screenProfile().filter(p=>Number.isFinite(p.y)),mean=(xs:typeof profile)=>xs.reduce((a,p)=>a+p.y,0)/Math.max(1,xs.length),axis=mean(profile.filter(p=>Math.abs(p.x)<.3)),outer=mean(profile.filter(p=>Math.abs(p.x)>1&&Math.abs(p.x)<2));passed=m.parameters.double!==true&&m.c/m.frequency>Number(m.parameters.slit)&&m.profileSamples>=60&&axis>1e-8&&outer/axis>.03;}
        if(variant===2){const q=m.cavityProjection();passed=!!q&&q.fraction!==null&&q.fraction>.35&&q.modalEnergy>.01;}
        if(variant===3){const q=m.probeFrequency();passed=q.measured!==null&&q.reference!==null&&Math.abs(q.measured-q.reference)/q.reference<.25&&Math.abs(q.reference/m.frequency-1)>.15;}
        passed=passed&&m.parameters.source!==false;return{status:passed?'passed':'running',progress:passed?1:0,summary:passed?'实际网格、测量窗口与独立参考满足判据':'等待真实传播与采样；无法定义的参考和缺失周期不计完成'};
    }}];
}
