import type { Node } from '../../../core/cc';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import type { ViewportSnapshot } from '../../../services/ViewportService';
import { SchemaExhibit } from '../../../ui/experiment/SchemaExhibit';
import { lorenzExhibit } from '../PhysicsExhibitScenes';
import type { LorenzAttractorViewState } from './LorenzAttractorTypes';
import type { LorenzAttractorViewModel } from './LorenzAttractorViewModel';
import { lorenzControls } from '../PhysicsControlGuides';
import {textFileExchange} from '../../../services/TextFileExchange';
import {runtimePerformance} from '../../../animation/PerformanceLedger';
import type {ParameterValues} from '../../../parameters/ParameterSchema';

export interface LorenzAttractorViewActions {
    parameterChanged(key: string): void;
    reportError(error: unknown): void;
    refresh():void;
    restoreConditions(values:Readonly<ParameterValues>):void;
}
/** Original model/schema, shared native stage, model-derived scene and measurements. */
export class LorenzAttractorView {
    private readonly stage: SchemaExhibit;
    private alive=true;private plane='';
    constructor(root: Node, schema: ParameterSchema, private readonly viewModel: LorenzAttractorViewModel, actions: LorenzAttractorViewActions) {
        const priority = ['speed', 'viewSpan', 'boundary', 'preset', 'displayMode', 'particleSpeed', 'slopeAngle'];
        const ordered = [...schema].sort((a,b) => (priority.includes(a.key)?priority.indexOf(a.key):100) - (priority.includes(b.key)?priority.indexOf(b.key):100));
        this.stage = new SchemaExhibit(root, ordered, viewModel, key => actions.parameterChanged(key), {
            title:'初值分离，不等于数值误差',subtitle:'两初态、同初态细步对照与真实状态投影。',readout:'Separation',compactPlotAspect:1.55,observationFirst:true,detailPriority:true,explanationStepHeight:120,observationDetails:true,
            steps:[{title:'它不是空间中的摆球',description:'坐标代表方程的三个状态变量。青色与金色从近邻状态出发；二维投影不等于三维机械运动。'},
                {title:'分开两种分离来源',description:'青金两初态独立积分；白色细步点从同一青色初态出发，每原步两次 RK4 半步。新副图使用同一对数刻度比较初值差和步长差，≤10⁻¹⁶ 落到底线。步长差不是严格误差界、当前增长率不是渐近李雅普诺夫指数；低驱动可以真实收敛。'},
                {title:'平衡态与投影都能核对',description:'白十字来自 f(X*)=0。非零平衡态用特征多项式和 Routh 余量核对线性稳定，越过 Hopf 线不等于证明当前轨道混沌。三种投影和可选主动旋转仅改变明确镜头，不改变方程或重开时钟。'}],
        },()=>[{kind:'choice',id:'LorenzCase',label:'有对照的初态',hint:'重开：统一 σ=10、β=8/3 与初态，只对照 ρ；保持所选投影',value:this.caseId,options:[{value:'classic',label:'经典蝴蝶 / 初值敏感'},{value:'decay',label:'低驱动 / 收敛原点'}],onChange:value=>{viewModel.set('sigma',10);viewModel.set('beta',8/3);viewModel.set('rho',value==='decay'?.5:28);viewModel.set('initialX',1);viewModel.set('initialY',1);viewModel.set('initialZ',1);viewModel.set('perturbation',.00001);actions.parameterChanged('rho');this.stage.refresh();actions.refresh();}},
            ...viewModel.experiment.controls({values:()=>viewModel.snapshot,restore:values=>actions.restoreConditions(values),refresh:()=>this.stage.refresh(),changed:()=>actions.refresh(),files:textFileExchange,isAlive:()=>this.alive})],lorenzControls);
    }
    layout(viewport: ViewportSnapshot): void { this.stage.layout(viewport); }
    render(state: LorenzAttractorViewState): void {const scene=runtimePerformance.measure('scene:lorenz-attractor',()=>lorenzExhibit(state));if(this.plane!==state.projection){this.plane=state.projection??'xz';this.stage.setCompactAspect(Math.max(1,(scene.bounds[1]-scene.bounds[0])/(scene.bounds[3]-scene.bounds[2])));this.stage.refresh();}this.viewModel.experiment.update(state,(id,value)=>this.stage.setReadout(id,value));this.stage.render(scene);}
    refreshParameterPanel(): void { this.stage.refresh(); }
    private get caseId():string{const v=this.viewModel.snapshot,base=Number(v.sigma)===10&&Math.abs(Number(v.beta)-8/3)<5e-7&&v.initialX===1&&v.initialY===1&&v.initialZ===1&&Math.abs(Number(v.perturbation)-.00001)<1e-10;return!base?'':v.rho===.5?'decay':v.rho===28?'classic':'';}
    destroy(): void { this.alive=false;this.stage.destroy(); }
}
