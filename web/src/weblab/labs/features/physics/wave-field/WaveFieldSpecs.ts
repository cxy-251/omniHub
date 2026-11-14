import type { SimulationExhibitSpec } from '../../../templates/SimulationExhibitSpec';
import { WaveFieldModel } from './WaveFieldModel';
import { waveFieldScene } from './WaveFieldScenes';
import {appendWaveInquiry,waveInquiryTasks} from './WaveInquiry';
const model=(m:unknown)=>m as WaveFieldModel;
export const waveFieldSpecs:readonly SimulationExhibitSpec[]=[
    ['waves-two-sources','双源相干','两处振源，织出整片干涉','拖动两处振源，改变距离与相位，探针记录叠加后的真实位移。'],
    ['waves-slit-diffraction','狭缝衍射','穿过狭缝，波前向外展开','比较缝宽与波长；单缝、双缝来自同一障碍边界模型。'],
    ['waves-cavity-modes','腔体驻波','选中频率，让节点显现','固定矩形反射边界，真实驱动与阻尼形成不同响应。'],
    ['waves-moving-source','移动波源','前方压密，后方疏开','亚波速源沿固定直线往返；转向后的波前继续传播。'],
].map(([id,tab,title,subtitle],variant)=>({id,tab,warmup:variant===2?32:5,timeline:true,recordingStep:1/240,displayOnly:['showScreenProfile','showModeReference'],liveParameters:['frequency','phase','source'],liveWhen:(_m,key)=>variant!==3||key!=='frequency',tasks:waveInquiryTasks(variant),
    schema:[{kind:'number',key:'frequency',label:variant===2?'驱动 / 本征频率':variant===3?'请求源频率 / Hz':'源频率 / Hz',defaultValue:variant===2?1:.8,minimum:.3,maximum:1.2,step:.01,decimals:2},
        {kind:'number',key:'phase',label:'两源相位差 / °',defaultValue:0,minimum:-180,maximum:180,step:1,decimals:0},
        {kind:'number',key:'slit',label:'狭缝宽度 / m',defaultValue:.7,minimum:.25,maximum:1.5,step:.05,decimals:2},
        {kind:'toggle',key:'double',label:'双缝',defaultValue:false},
        {kind:'number',key:'shape',label:'腔体高宽比例',defaultValue:1,minimum:.65,maximum:1.1,step:.01,decimals:2},
        {kind:'number',key:'mode',label:'目标振型 n',defaultValue:2,minimum:1,maximum:5,step:1,decimals:0},
        {kind:'number',key:'sourceSpeed',label:'源速 / 波速',defaultValue:.6,minimum:.15,maximum:.8,step:.01,decimals:2},
        {kind:'toggle',key:'source',label:'持续振源',defaultValue:true},
        {kind:'number',key:'speed',label:'播放倍率',defaultValue:1,minimum:.25,maximum:4,step:.25,decimals:2},
        {kind:'toggle',key:'showScreenProfile',label:'副图查看固定屏均方分布',defaultValue:false},{kind:'toggle',key:'showModeReference',label:'显示所选模态参考节点',defaultValue:true}].filter(p=>['frequency','source','speed','showScreenProfile'].includes(p.key)||
            (variant===0?['phase']:variant===1?['slit','double']:variant===2?['shape','mode','showModeReference']:['sourceSpeed']).includes(p.key)) as SimulationExhibitSpec['schema'],
    parameters:{common:[...(variant===0?['phase','frequency','source']:variant===1?['slit','double','frequency']:variant===2?['mode','frequency','source']:['sourceSpeed','frequency','source']),'showScreenProfile','speed'],help:{
        phase:{hint:'两个源共用频率，位移直接叠加；零位移为中性色',rangeLabels:['相位提前','相位滞后']},
        slit:{hint:'改变障碍后从零重建；小于波长时扩展更明显',rangeLabels:['窄缝','宽缝'],change:'restart'},
        double:{hint:'切换障碍几何后从零重建波场和探针历史',change:'restart'},
        shape:{hint:'改变反射边界后从零重建；频率参照随腔体尺寸重算',rangeLabels:['较扁','较高'],change:'restart'},
        mode:{hint:'比较矩形解析本征频率；有限网格存在数值频差',rangeLabels:['低阶','高阶'],change:'restart'},
        frequency:{hint:variant===3?'调整后从零重建；前方波长不足 12 格时降低实际频率，读数显示实际值':'实际驱动频率；腔体页按所选解析本征频率的倍数调整',...(variant===3?{change:'restart' as const}:{})},
        sourceSpeed:{hint:'最大 0.8 倍波速；改变速度后从零重建，转向阶段不套用匀速公式',rangeLabels:['缓慢移动','接近波速'],change:'restart'},
        showScreenProfile:{hint:'x=3.4m 的 49 个固定测量点，指数窗约两周期；不是解析示意或自动归一化',change:'live'},showModeReference:{hint:'单个离散模态的理论节点，不等于驱动叠加场的实际零线',change:'live'}}},
    presets:variant===0?[{id:'in-phase',label:'同相干涉',hint:'原有源位置保持，按零相差重开',values:{phase:0,source:true}},{id:'anti-phase',label:'反相节点',hint:'相差180°；可用中垂线探针实测',values:{phase:180,source:true}}]:variant===1?[
        {id:'narrow',label:'窄缝展开',hint:'λ=2m，名义缝宽0.5m',values:{slit:.5,double:false,frequency:.8,source:true}},{id:'wide',label:'较宽单缝',hint:'改变有限网格中的真实障碍，不贴远场图',values:{slit:1.5,double:false,frequency:1.2,source:true}},{id:'double',label:'双缝相干',hint:'两缝中心距1.5m，真实衍射后叠加',values:{slit:.5,double:true,frequency:.8,source:true}}]:variant===2?[
            {id:'first',label:'低阶驻波',hint:'驱动接近(1,1)名义本征频率',values:{mode:1,frequency:1,shape:1,source:true}},{id:'second',label:'原二阶驻波',hint:'原目标(2,1)保留；实测离散投影而非直接画振型',values:{mode:2,frequency:1,shape:1,source:true}},{id:'fourth',label:'更密节点',hint:'比较(4,1)的网格频率与实际能量占比',values:{mode:4,frequency:1,shape:1,source:true}}]:[
                {id:'slow',label:'缓速移动源',hint:'波源0.35c，转向前后分别观察',values:{sourceSpeed:.35,frequency:.8,source:true}},{id:'original',label:'原移动波源',hint:'波源0.6c，频率按12格前方波长守卫',values:{sourceSpeed:.6,frequency:.8,source:true}},{id:'fast',label:'接近波速',hint:'0.8c仍为亚波速；读数区分请求与实际频率',values:{sourceSpeed:.8,frequency:.8,source:true}}],
    presentation:{title,subtitle,observationDetails:true,readout:'离散场能量',sideControls:true,controlColumns:1,compactDetail:true,compactObservationHeight:96,compactControlsHeight:184,observationFirst:true,metrics:true,compactPlotAspect:1.5,
        steps:[{title:'看真实传播',description:subtitle},{title:'色彩、能量与边界',description:`主图是带符号标量位移。${variant===3?'前方波长至少保留 12 格；必要时降低实际频率，实际值见读数。源按平滑分布注入。':'固定色阶，超出范围饱和显示。'}远边界吸收、腔体反射；振源提供外功，关闭后继续演化。探针只记录已发生的历史。`}]},
    editing:{storageKey:`module:wave-sources:${variant}:v1`,recordingOnEdit:'branch',save:m=>model(m).save(),restore:(m,x)=>model(m).restore(x),drag:(m,id,p)=>model(m).drag(id,p),actions:[
        {id:'probe-default',label:'探针回右侧观察点',run:m=>model(m).drag('probe',{x:3.4,y:0})},
        ...(variant===0?[{id:'probe-bisector',label:'探针到两源中垂线',run:(m:unknown)=>{const q=model(m),[a,b]=q.sources,d=Math.hypot(b.x-a.x,b.y-a.y)||1;q.drag('probe',{x:(a.x+b.x)/2-.6*(b.y-a.y)/d,y:(a.y+b.y)/2+.6*(b.x-a.x)/d});}}]:[])]},
    create:v=>new WaveFieldModel(v,variant,variant===3?144:96),frame:(m,v)=>{const s=waveFieldScene(model(m));appendWaveInquiry(s,model(m),v);return s;},
}));
