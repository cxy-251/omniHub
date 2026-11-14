import type {SimulationExhibitSpec} from '../../../templates/SimulationExhibitSpec';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import {MechanicsModel,mechanicsParameter,mechanicsVariants,type MechanicsFamilyId} from './MechanicsModel';
import {mechanicsScene} from './MechanicsScenes';
import {mechanicsPresentations} from './MechanicsPresentation';
import {mechanicsControlGuide} from './MechanicsControlGuide';
import {playbackHelp} from '../../../ui/experiment/ParameterPresentation';
import {circle,label} from '../../../animation/ExperimentScene';
import {appendMechanicsInquiry,mechanicsInquirySchema,mechanicsInquiryTasks,mechanicsInquiryDrag,mechanicsContactRecords} from './MechanicsInquiry';

export class MechanicsExperiment {
    readonly model:MechanicsModel;readonly events:{time:number;label:string}[]=[];
    constructor(family:MechanicsFamilyId,variant:number,values:Readonly<ParameterValues>){this.model=new MechanicsModel(family,variant,Number(values.physical));}
    get time():number{return this.model.time;}
    get eventsRevision():number{return this.model.impacts;}
    step(dt:number):void{
        const m=this.model,previous=m.time,impacts=m.impacts;m.advance(dt);if(m.impacts===impacts)return;
        if(m.gas){for(const e of m.gas.impacts.filter(e=>e.time>previous+1e-10))this.events.push({time:e.time,label:e.pair?'圆盘接触':'固定壁反射'});}
        else if(m.variant===0&&Number.isFinite(m.lastTransferTime))this.events.push({time:m.lastTransferTime,label:'理想摆端冲量传递'});
        else for(const e of m.contacts.filter(e=>e.time>previous+1e-10))this.events.push({time:e.time,label:e.indices.length===1?'固定壁外冲量':'小车弹性碰撞'});
        if(this.events.length>256)this.events.splice(0,this.events.length-256);
    }
    configure(values:Readonly<ParameterValues>,key:string):void{if(key==='physical'||key==='preset'){this.model.setParameter(Number(values.physical));this.events.length=0;}}
    reset():void{this.model.reset();this.events.length=0;}
    capture(){return{model:this.model.capture(),events:this.events.map(e=>({...e}))};}
    restore(raw:unknown):void{const s=raw as ReturnType<MechanicsExperiment['capture']>;if(!s||!Array.isArray(s.events)||s.events.length>256||s.events.some(e=>!Number.isFinite(e.time)||typeof e.label!=='string'))throw new Error('Invalid mechanics events');
        this.model.restore(s.model);this.events.splice(0,this.events.length,...s.events.map(e=>({...e})));}
}
const cache=new Map<MechanicsFamilyId,readonly SimulationExhibitSpec[]>();
export function mechanicsSpecs(family:MechanicsFamilyId):readonly SimulationExhibitSpec[]{
    const previous=cache.get(family);if(previous)return previous;
    const specs=mechanicsVariants[family].map((tab,variant):SimulationExhibitSpec=>{
        const p=mechanicsParameter(family,variant),guide=mechanicsControlGuide(family,variant),presentation=mechanicsPresentations[family][variant];
        const initial=mechanicsScene(new MechanicsModel(family,variant)).bounds;
        const inquirySchema=mechanicsInquirySchema(family,variant);
        return{id:`${family}:${variant}`,tab,timeline:true,displayOnly:inquirySchema.map(d=>d.key),tasks:mechanicsInquiryTasks(family,variant),
            ...(family==='collision-machines'?{eventInspection:{key:'inspectContact',events:(m:import('../../../templates/SimulationExhibitSpec').ExhibitSimulation)=>mechanicsContactRecords((m as MechanicsExperiment).model)}}:{}),
            schema:[{kind:'number',key:'physical',label:guide.label,defaultValue:p.value,minimum:p.min,maximum:p.max,step:p.step??10**-p.digits,decimals:p.digits,unit:p.unit},
                {kind:'number',key:'speed',label:'播放倍率',defaultValue:1.5,minimum:.25,maximum:4,step:.05,decimals:2,unit:'×'},
                {kind:'toggle',key:'showHistory',label:'运动轨迹',defaultValue:true},{kind:'toggle',key:'showPlot',label:'主图切为观测曲线',defaultValue:false},...inquirySchema],
            parameters:{common:['physical',...(family==='oscillator-fields'?['inspectBody']:family==='collision-machines'?[]:['showReference']),...(family==='kinetic-tracks'&&variant===3?['inspectShot']:[]),'showPlot','speed'],help:{physical:guide,speed:playbackHelp,
                showHistory:{hint:'只切换主图的已发生路径，不修改运动'},showPlot:{hint:'紧凑屏幕也能查看原模型的完整观测图'},
                inspectBody:{hint:'选择真实摆、质点或响应行，只切换检查对象，不重新开始运动',change:'live'},showReference:{hint:'紫色空心标记为固定条件；与真实运行中的对象分开',change:'live'},
                inspectShot:{hint:'同步改变金色在途球、速度分解与副图游标；没有对应旧球时使用实际最早在途球',change:'live'},
                probe:{hint:'只定位参考构型，运行时刻保持不变；主图参考手柄与此数值同步',change:'live'},
                couplerAlong:{hint:'同一连杆上的沿杆坐标，改变实际描点及整周期轨迹，不改变杆长',change:'live'},couplerNormal:{hint:'垂直连杆的刚性偏置；正负两侧可对照，参考描点可直接拖动',change:'live'},
                showLocalPhase:{hint:'只把原相位纹理切为所选摆的线性相图，原图可随时切回',change:'live'}}},
            presentation:{...presentation,observationDetails:true,observationFirst:true,explanationStepHeight:120,compactDetail:true,
                compactPlotAspect:Math.max(family==='kinetic-tracks'?1.9:1.55,(initial[1]-initial[0])/(initial[3]-initial[2]))},
            presets:[{id:'low',label:'较低条件',hint:guide.hint??'比较合法参数范围的低端',values:{physical:p.min}},
                {id:'original',label:'原始条件',hint:'保留原模型的默认值',values:{physical:p.value}},
                {id:'high',label:'较高条件',hint:guide.hint??'比较合法参数范围的高端',values:{physical:p.max}}],
            create:v=>new MechanicsExperiment(family,variant,v),
            frame:(source,v)=>{const m=(source as MechanicsExperiment).model,s=mechanicsScene(m,v);appendMechanicsInquiry(s,m,v);
                s.readouts.push({label:'Simulation time',value:`${m.time.toFixed(2)} s`});if(!v.showHistory)s.shapes=s.shapes.filter(shape=>!shape.history);
                if(family==='collision-machines'&&variant===0){const at={x:-1-2.3*Math.sin(m.parameter),y:1.8-2.3*Math.cos(m.parameter)};
                    circle(s,at,.25,'amber',.35);label(s,'初始释放',at,'amber',0,26);s.handles=[{id:'CradleRelease',at,ink:'amber'}];s.note+=' · 拖动初始释放标记会重开并暂停，不是对运行中的球施加拖力';}
                return s;},
            drag:(id,point,values)=>family==='collision-machines'&&variant===0&&id==='CradleRelease'?{physical:Math.max(p.min,Math.min(p.max,Math.abs(Math.atan2(point.x+1,1.8-point.y))))}:mechanicsInquiryDrag(family,variant,id,point,values),
        };
    });cache.set(family,specs);return specs;
}
