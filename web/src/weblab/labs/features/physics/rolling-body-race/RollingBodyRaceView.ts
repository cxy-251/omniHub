import type { Node } from '../../../core/cc';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import type { ViewportSnapshot } from '../../../services/ViewportService';
import { SchemaExhibit } from '../../../ui/experiment/SchemaExhibit';
import { rollingExhibit } from '../PhysicsExhibitScenes';
import type { RollingBodyRaceViewState } from './RollingBodyRaceTypes';
import type { RollingBodyRaceViewModel } from './RollingBodyRaceViewModel';
import { rollingControls } from '../PhysicsControlGuides';
import {textFileExchange} from '../../../services/TextFileExchange';
import {runtimePerformance} from '../../../animation/PerformanceLedger';
import type {ParameterValues} from '../../../parameters/ParameterSchema';

export interface RollingBodyRaceViewActions {
    parameterChanged(key: string): void;
    reportError(error: unknown): void;
    refresh():void;
    restoreConditions(values:Readonly<ParameterValues>):void;
}
/** Original model/schema, shared native stage, model-derived scene and measurements. */
export class RollingBodyRaceView {
    private readonly stage: SchemaExhibit;
    private alive=true;
    constructor(root: Node, schema: ParameterSchema, private readonly viewModel: RollingBodyRaceViewModel, actions: RollingBodyRaceViewActions) {
        const priority = ['speed', 'viewSpan', 'boundary', 'preset', 'displayMode', 'particleSpeed', 'slopeAngle'];
        const ordered = [...schema].sort((a,b) => (priority.includes(a.key)?priority.indexOf(a.key):100) - (priority.includes(b.key)?priority.indexOf(b.key):100));
        this.stage = new SchemaExhibit(root, ordered, viewModel, key => actions.parameterChanged(key), {
            title:'同一坡面，四种滚滑结局',subtitle:'保留原理想纯滚；有限摩擦让不同惯量跨过不同门槛。',readout:'First arrival',observationDetails:true,
            observationFirst:true,detailPriority:true,explanationStepHeight:120,compactPlotAspect:2.3,
            steps:[{title:'势能不仅变成平动能',description:'滚动还需要转动动能。I/mr² 越小，沿坡加速度越大；理想条件下实心球先到。'},
                {title:'白点也有自己的轨迹',description:'白点位于半径 0.78r 处，细线描出过去 0.8 秒的真实内点滚迹，不是球心路径或圆周装饰。圆环保持空心，球壳保留剖面；转角始终满足 θ=s/r。'},
                {title:'同一时刻，比较能量去向',description:'灰色是剩余势能，青色平动、金色转动，橙色为真实接触滑程产生的热。有限模式真实判断是否纯滚；静摩擦不产热。终点截停后保留到达前值，不继续转动；半径改变自转不改变本模型平动到达时刻。'}],
        },()=>[{kind:'action',id:'RollingFrictionExample',label:'同坡对照：实心球滚，圆环滑',hint:'30° 坡、μs=0.20、μk=0.15，关闭自动重来方便比较同次到达',onPress:()=>{viewModel.set('frictionMode','finite');viewModel.set('staticFriction',.2);viewModel.set('kineticFriction',.15);viewModel.set('slopeAngle',30);viewModel.set('autoRestart',false);actions.parameterChanged('frictionMode');this.stage.refresh();actions.refresh();}},
            ...viewModel.experiment.controls({values:()=>viewModel.snapshot,restore:values=>actions.restoreConditions(values),refresh:()=>this.stage.refresh(),changed:()=>actions.refresh(),files:textFileExchange,isAlive:()=>this.alive})],rollingControls);
        this.stage.onObservation(id=>{const value=id.replace('rolling-body:','');if(id.startsWith('rolling-body:')&&viewModel.set('inspectedBody',value)){this.stage.refresh();actions.refresh();}});
    }
    layout(viewport: ViewportSnapshot): void { this.stage.layout(viewport); }
    render(state: RollingBodyRaceViewState): void { this.viewModel.experiment.update(state,(id,value)=>this.stage.setReadout(id,value));this.stage.render(runtimePerformance.measure('scene:rolling-body-race',()=>rollingExhibit(state))); }
    refreshParameterPanel(): void { this.stage.refresh(); }
    destroy(): void { this.alive=false;this.stage.destroy(); }
}
