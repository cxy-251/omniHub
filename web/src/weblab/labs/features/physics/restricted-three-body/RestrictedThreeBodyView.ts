import type { Node } from '../../../core/cc';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import type { ViewportSnapshot } from '../../../services/ViewportService';
import { SchemaExhibit } from '../../../ui/experiment/SchemaExhibit';
import { threeBodyExhibit } from '../PhysicsExhibitScenes';
import type { PlanarThreeBodyViewState } from './RestrictedThreeBodyTypes';
import type { PlanarThreeBodyViewModel } from './RestrictedThreeBodyViewModel';
import { threeBodyControls } from '../PhysicsControlGuides';
import {textFileExchange} from '../../../services/TextFileExchange';
import {runtimePerformance} from '../../../animation/PerformanceLedger';
import type {ParameterValues} from '../../../parameters/ParameterSchema';

export interface PlanarThreeBodyViewActions {
    parameterChanged(key: string): void;
    reportError(error: unknown): void;
    refresh():void;
    restoreConditions(values:Readonly<ParameterValues>):void;
    setPaused(paused:boolean):void;
}
/** Original model/schema, shared native stage, model-derived scene and measurements. */
export class PlanarThreeBodyView {
    private readonly stage: SchemaExhibit;
    private alive=true;
    constructor(root: Node, schema: ParameterSchema, private readonly viewModel: PlanarThreeBodyViewModel, actions: PlanarThreeBodyViewActions) {
        const priority = ['showForces','selectedBody','viewSpan','softening','energyRange','distanceRange','preset','observation','speed'];
        const ordered = [...schema].sort((a,b) => (priority.includes(a.key)?priority.indexOf(a.key):100) - (priority.includes(b.key)?priority.indexOf(b.key):100));
        this.stage = new SchemaExhibit(root, ordered, viewModel, key => actions.parameterChanged(key), {
            title:'三条轨道，三对能量交换',subtitle:'每个质量都在动；近距离数值细分，不回标能量。',readout:'Energy drift',compactPlotAspect:1.55,observationFirst:true,wideDetail:true,detailPriority:true,explanationStepHeight:120,observationDetails:true,observationLabel:'对象观察 · 点选彩色质量体或两体中点',compactTimelineDetail:true,compactControlsHeight:180,
            steps:[{title:'保持固定世界参照',description:'主相机固定在世界坐标，逃逸物体不会使全图自动缩小；需要时明确调整视野。点大小表示质量，不是硬球碰撞半径。'},
                {title:'局部能量不是三等分',description:'原构型空间保留；新图显示各体相对原初态的 ΔE，原绝对能量仍在读数。每对势能各分一半只是明确的归属约定；三体能量和是真总量，ΔE 之和保留真实漂移，不归零。E*=初始 K+|U|，r*=初始平均边长；两个量程分别固定，历史约 48 s，尾迹长度不改测量历史。越界断段并画边缘提示，不自动缩放造起伏。'},
                {title:'近遇不是硬球碰撞',description:'外步仍为 1/600 s，近遇通过 RK4 同步长/两半步的局部估计自动细分，尝试/深度均有上限；误差超预算不推进，不缩放速度假守恒。近遇尾迹来自受纳子步，普通读数按 50 Hz，二者不冒充相同采样。W 与 U 在软化模型不同，I″=4K质心+2W 不是瞬时维里平衡。原格回看受 8 MiB 预算，恢复条件只回到题设初态并暂停。'}],
        },()=>viewModel.experiment.controls({values:()=>viewModel.snapshot,restore:values=>actions.restoreConditions(values),refresh:()=>this.stage.refresh(),changed:()=>actions.refresh(),files:textFileExchange,isAlive:()=>this.alive}),threeBodyControls);
        this.stage.onObservation(id=>{if(id.startsWith('three-body:')&&viewModel.set('selectedBody',id.slice('three-body:'.length))){this.stage.setChoiceValue('selectedBody',viewModel.getString('selectedBody'));actions.refresh();}});
        this.stage.enableTimeline({seek:t=>{actions.setPaused(true);viewModel.seek(t);actions.refresh();},play:()=>actions.setPaused(!viewModel.isPaused),compareLabel:'局部能量图',clearLabel:'构型空间图',compare:()=>{viewModel.set('observation','energy');this.stage.refresh();actions.refresh();},clear:()=>{viewModel.set('observation','shape');this.stage.refresh();actions.refresh();}});
    }
    layout(viewport: ViewportSnapshot): void { this.stage.layout(viewport); }
    render(state: PlanarThreeBodyViewState): void { this.viewModel.experiment.update(state,(id,value)=>this.stage.setReadout(id,value));this.stage.render(runtimePerformance.measure('scene:planar-three-body',()=>threeBodyExhibit(state,this.viewModel.getNumber('viewSpan'))));this.stage.updateTimeline(this.viewModel.timeline); }
    refreshParameterPanel(): void { this.stage.refresh(); }
    destroy(): void { this.alive=false;this.stage.destroy(); }
}
