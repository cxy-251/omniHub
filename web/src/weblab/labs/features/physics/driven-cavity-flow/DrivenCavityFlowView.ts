import type { Node } from '../../../core/cc';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import type { ViewportSnapshot } from '../../../services/ViewportService';
import { SchemaExhibit } from '../../../ui/experiment/SchemaExhibit';
import { cavityExhibit } from './CavityExhibitScene';
import type { DrivenCavityFlowViewState } from './DrivenCavityFlowTypes';
import type { DrivenCavityFlowViewModel } from './DrivenCavityFlowViewModel';
import { flowControls } from '../PhysicsControlGuides';
import {textFileExchange} from '../../../services/TextFileExchange';
import {completeStateControls} from '../../../ui/experiment/CompleteStateControls';
import {runtimePerformance} from '../../../animation/PerformanceLedger';
import type {ParameterValues} from '../../../parameters/ParameterSchema';

export interface DrivenCavityFlowViewActions {
    parameterChanged(key: string): void;
    reportError(error: unknown): void;
    refresh():void;restoreConditions(values:Readonly<ParameterValues>):void;setPaused(paused:boolean):void;
}
export class DrivenCavityFlowView {
    private readonly stage: SchemaExhibit;
    private alive=true;
    constructor(root: Node, schema: ParameterSchema, private readonly viewModel: DrivenCavityFlowViewModel, actions: DrivenCavityFlowViewActions) {
        const priority=['startup','observation','displayMode','lidSpeed','speed','probeX','probeY','viscosity'];
        const ordered=[...schema].sort((a,b)=>(priority.includes(a.key)?priority.indexOf(a.key):100)-(priority.includes(b.key)?priority.indexOf(b.key):100));
        this.stage=new SchemaExhibit(root,ordered,viewModel,key=>actions.parameterChanged(key),{
            title:'一次启动，整个流场怎样建立',
            subtitle:'冷启动、固定探针、真实时间滞后；原中线与四种场显示保留。',
            readout:'Reynolds number',compactPlotAspect:1.55,observationFirst:true,wideDetail:true,detailPriority:true,compactControlsHeight:180,explanationStepHeight:120,observationDetails:true,observationLabel:'对象观察 · 点白色探针或移动顶盖',steps:[
                {title:'先看边界怎样驱动流场',description:'上壁平移，其他三壁固定。D2Q9 格子玻尔兹曼模型求解速度与密度，色图采样真实状态，不是循环视频。'},
                {title:'流线、示踪与固定探针不同',description:'浅白流线来自瞬时速度场，最长每 48 步刷新；示踪尾是数值被动点的过去位置，不是带质量粒子的守恒分布。原副图仍为固定 0.5 中线。白环探针可直接拖动，固定位置后采样真实 u、v、ρ、ω；换位置只重记该点历史，不重新造流场。场的固定色阶不自动拉满，历史越界断段并提示。'},
                {title:'同时间间隔对照，不假称严格稳态',description:'保留原 6000 步预热，也可从静止启动；每播放秒 240 格子步，非现实秒换算。4 步推进、8 步示踪采样、24 步探针采样、240 步场变化对照均不按帧率计。探针最多 600 点、显示最近 12 s；对照最多 360 点、显示最近 24 s。差恰好为零或尚无对照时，对数缺失不补阈值；最新对照游标使用实际采样时刻。顶盖做功、黏性耗散，动能不要求守恒；低马赫 D2Q9 不作湍流/工程精度预测。条件作品与完整运行另存，后者含分布函数与所有示踪/采样余量，显式保存且失败保留旧存档。'},
            ],
        },()=>[...completeStateControls(viewModel.completeState,{name:'顶盖驱动流完整运行',isAlive:()=>this.alive,capture:()=>viewModel.capture(),restore:state=>{viewModel.restore(state);viewModel.pause();actions.setPaused(true);this.stage.refresh();},changed:()=>actions.refresh()}),
            ...viewModel.experiment.controls({values:()=>viewModel.snapshot,restore:values=>actions.restoreConditions(values),refresh:()=>this.stage.refresh(),changed:()=>actions.refresh(),files:textFileExchange,isAlive:()=>this.alive})],flowControls);
        this.stage.enableHandles((id,p)=>{if(this.alive&&id==='flow-probe'&&viewModel.setProbe(p))actions.refresh();},active=>{if(!active)void Promise.resolve().then(()=>{if(this.alive){this.stage.refresh();actions.refresh();}});});
    }
    layout(viewport:ViewportSnapshot):void{this.stage.layout(viewport);}
    render(state:DrivenCavityFlowViewState):void{this.viewModel.experiment.update(state,(id,value)=>this.stage.setReadout(id,value));this.stage.setReadout('CompleteStateNotice',this.viewModel.completeState.status);this.stage.render(runtimePerformance.measure('scene:driven-cavity-flow',()=>cavityExhibit(state)));}
    refreshParameterPanel():void{this.stage.refresh();}
    destroy():void{this.alive=false;this.stage.destroy();}
}
