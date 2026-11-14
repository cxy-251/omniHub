import type { Node } from '../../../core/cc';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import type { ViewportSnapshot } from '../../../services/ViewportService';
import { SchemaExhibit } from '../../../ui/experiment/SchemaExhibit';
import { billiardsExhibit } from '../PhysicsExhibitScenes';
import type { ChaoticBilliardsViewState } from './ChaoticBilliardsTypes';
import type { ChaoticBilliardsViewModel } from './ChaoticBilliardsViewModel';
import { billiardsControls } from '../PhysicsControlGuides';
import {billiardInspectionOptions} from './BilliardInquiry';
import {textFileExchange} from '../../../services/TextFileExchange';
import {runtimePerformance} from '../../../animation/PerformanceLedger';
import type {ParameterValues} from '../../../parameters/ParameterSchema';

export interface ChaoticBilliardsViewActions {
    parameterChanged(key: string): void;
    reportError(error: unknown): void;
    refresh():void;
    restoreConditions(values:Readonly<ParameterValues>):void;
    setPaused(paused:boolean):void;
}
/** Original model/schema, shared native stage, model-derived scene and measurements. */
export class ChaoticBilliardsView {
    private readonly stage: SchemaExhibit;
    private boundary = '';
    private alive=true;private wasPaused=false;private seeking=false;
    constructor(root: Node, schema: ParameterSchema, private readonly viewModel: ChaoticBilliardsViewModel, actions: ChaoticBilliardsViewActions) {
        const priority = ['speed', 'viewSpan', 'boundary', 'preset', 'displayMode', 'particleSpeed', 'slopeAngle'];
        const ordered = [...schema].sort((a,b) => (priority.includes(a.key)?priority.indexOf(a.key):100) - (priority.includes(b.key)?priority.indexOf(b.key):100));
        this.stage = new SchemaExhibit(root, ordered, viewModel, key => actions.parameterChanged(key), {
            title:'每一次反射，都能单独核对',subtitle:'保留原碰撞截面，点检镜面律、圆形弦长与体育场角冲量。',readout:'Collisions',compactPlotAspect:2,
            detailPriority:true,observationFirst:true,observationDetails:true,observationLabel:'对象观察 · 点选质点或紫色旧接触',explanationStepHeight:120,compactTimelineDetail:true,compactControlsHeight:180,
            steps:[{title:'看轨道怎样失去相似',description:'青色与琥珀色只相差极小的发射角，按同一反射律运动。跑道形边界会让大多数相近轨道逐渐分离；不是所有初态都混沌，例如两直墙之间的竖直轨道。'},
                {title:'副图不是轨迹缩略图',description:'每次真实碰撞留下一个截面点：横轴 s/L 是沿边界逆时针走过的周长比例，纵轴 sinχ 是带符号的切向速度占比。点之间不连线，未发生的碰撞不会预先绘制。'},
                {title:'守恒与实际回看分开',description:'圆形的径向冲量保持理想角动量，真实记录可逐次核对 ℓ=2R√(1−sin²χ) 及飞行时间；体育场不套用它。反射记录最多每球 1024 条，控件列最近 16 次及已选保留记录。紫色旧接触选择只检查快照，不改变当前球；真正回到过去使用 1/120 s 原格时间轴。长度为 u、能量按单位质量显示，不编造 kg/J。完整状态录制受 8 MiB 预算，实际窗口由时间轴显示。'}],
        },()=>[{kind:'choice',id:'BilliardContact',label:'检查一次真实反射',advanced:true,hint:'暂停或点更新取得最新列表；选择不会改变运行时刻。超出当前记录的旧选择不会用最新接触冒充',value:viewModel.createViewState().selectedContactId??'',options:billiardInspectionOptions(viewModel.createViewState()),onChange:value=>{viewModel.inspectContact(value);this.stage.refresh();actions.refresh();}},
            {kind:'action',id:'RefreshBilliardContacts',label:'更新反射列表',advanced:true,onPress:()=>{this.stage.refresh();actions.refresh();}},
            ...viewModel.experiment.controls({values:()=>viewModel.snapshot,restore:values=>actions.restoreConditions(values),refresh:()=>this.stage.refresh(),changed:()=>actions.refresh(),files:textFileExchange,isAlive:()=>this.alive})],billiardsControls);
        this.stage.enableTimeline({seek:t=>{this.seeking=true;try{actions.setPaused(true);viewModel.seek(t);actions.refresh();}finally{this.seeking=false;}},play:()=>actions.setPaused(!viewModel.isPaused),compareLabel:'检查最新反射',clearLabel:'隐藏 / 显示快照',compare:()=>{viewModel.inspectContact('');this.stage.refresh();actions.refresh();},clear:()=>{viewModel.set('showNormals',!viewModel.getBoolean('showNormals'));this.stage.refresh();actions.refresh();}});
        this.stage.onObservation(id=>{if(id.startsWith('billiard-current:')){const role=id.slice('billiard-current:'.length);if(viewModel.set('inspectedParticle',role)){viewModel.parameterChanged('inspectedParticle');this.stage.refresh();actions.refresh();}}});
    }
    layout(viewport: ViewportSnapshot): void { this.stage.layout(viewport); }
    render(state: ChaoticBilliardsViewState): void {
        const scene=runtimePerformance.measure('scene:chaotic-billiards',()=>billiardsExhibit(state));
        if(this.boundary!==state.parameters.boundary){
            this.boundary=state.parameters.boundary;
            this.stage.setCompactAspect((scene.bounds[1]-scene.bounds[0])/(scene.bounds[3]-scene.bounds[2]));
            this.stage.refresh();
        }
        // Never destroy the scrubber from its own onChange stack. Event-count changes during
        // seeking are real data updates, not a reason to rebuild native input targets.
        const pausing=this.viewModel.isPaused&&!this.wasPaused;this.wasPaused=this.viewModel.isPaused;
        if(pausing&&!this.seeking)this.stage.refresh();
        this.viewModel.experiment.update(state,(id,value)=>this.stage.setReadout(id,value));
        this.stage.render(scene);
        this.stage.updateTimeline(this.viewModel.timeline);
    }
    refreshParameterPanel(): void { this.stage.refresh(); }
    destroy(): void { this.alive=false;this.stage.destroy(); }
}
