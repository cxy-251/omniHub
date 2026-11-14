import type { Node } from '../../../core/cc';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import type { ViewportSnapshot } from '../../../services/ViewportService';
import { SchemaExhibit } from '../../../ui/experiment/SchemaExhibit';
import { mechanismExhibit } from './MechanismExhibitScene';
import type { MechanicalLinkageKind, SliderCrankViewState } from './SliderCrankTypes';
import { MECHANICAL_LINKAGE_TABS, type SliderCrankViewModel } from './SliderCrankViewModel';
import { mechanismControls } from '../PhysicsControlGuides';
import { mechanismPresentations } from './MechanismPresentation';
import {conditionControls} from '../../../ui/experiment/ConditionControls';
import {taskControls} from '../../../ui/experiment/TaskControls';
import {textFileExchange} from '../../../services/TextFileExchange';
import {runtimePerformance} from '../../../animation/PerformanceLedger';
import type {ParameterValues} from '../../../parameters/ParameterSchema';

export interface MechanicalLinkagesViewActions {
    mechanismChanged(mechanism: MechanicalLinkageKind): void;
    parameterChanged(key: string): void;
    reportError(error: unknown): void;
    restoreConditions(values:Readonly<ParameterValues>):void;
}
export class MechanicalLinkagesView {
    private readonly stage: SchemaExhibit;
    private mechanism = '';
    private alive=true;private notice='';
    constructor(root: Node, schema: ParameterSchema, private readonly viewModel: SliderCrankViewModel, actions: MechanicalLinkagesViewActions,
        options: { controlled?:boolean } = {}) {
        const priority = ['speed','rpm','configuration','scale'];
        const ordered=[...schema].sort((a,b)=>(priority.includes(a.key)?priority.indexOf(a.key):100)-(priority.includes(b.key)?priority.indexOf(b.key):100));
        this.stage = new SchemaExhibit(root,ordered,viewModel,key=>actions.parameterChanged(key),{
            title:'旋转，经由约束变成行程',
            subtitle:'八种机构保留原模型，共用绘图、导数与操作工作台。',
            readout:'Output',
            compactPlotAspect:1.75,
            steps:[],
        },()=>[...(options.controlled?[]:[{kind:'choice' as const,id:'Mechanism',label:'Mechanism',value:viewModel.getString('mechanism'),
            options:MECHANICAL_LINKAGE_TABS.map(tab=>({value:tab.id,label:tab.label})),
            hint:'直接选择机构，随后微调比例与电机',
            onChange:(value:string)=>actions.mechanismChanged(value as MechanicalLinkageKind)}]),
            ...taskControls(viewModel.tasks,()=>{this.stage.refresh();actions.parameterChanged('task');}),
            {kind:'action',id:'ReferenceQuarter',label:'检查固定四分之一输入角',onPress:()=>{viewModel.set('inspectionAngle',90);viewModel.set('showReference',true);this.stage.refresh();actions.parameterChanged('inspectionAngle');}},
            ...conditionControls(viewModel.conditions,{description:'保存当前机构比例、转速和材料点；恢复到零输入角并暂停，不是运动历史',files:textFileExchange,isAlive:()=>this.alive,capture:()=>({values:viewModel.snapshot}),apply:saved=>{actions.restoreConditions(saved.values);this.notice='已恢复当前机构条件，输入角归零并暂停；固定参考角与材料点保留';this.stage.refresh();actions.parameterChanged('restore');},refresh:()=>{this.stage.refresh();actions.parameterChanged('refresh');},notify:message=>{this.notice=message;actions.parameterChanged('notice');}}),
            {kind:'readout',id:'NativeOperationNotice',label:'方案操作结果',section:'works',advanced:true,multiline:true,lines:4,fullWidth:true},
            {kind:'note',id:'RuntimePerformance',label:'CPU / 自有资源采样',advanced:true,placement:'after-parameters',body:runtimePerformance.describe()}],mechanismControls);
        this.stage.enableHandles((id,p)=>{if(viewModel.dragReference(id,p))actions.parameterChanged('drag');},active=>{if(!active)void Promise.resolve().then(()=>{if(this.alive){this.stage.refresh();actions.parameterChanged('dragEnd');}});});
    }
    layout(viewport: ViewportSnapshot): void { this.stage.layout(viewport); }
    render(state: SliderCrankViewState): void {
        const scene=runtimePerformance.measure('scene:mechanical-linkages',()=>mechanismExhibit(state)),b=scene.bounds;
        if(this.mechanism!==state.mechanism){this.mechanism=state.mechanism;
            this.stage.setPresentation({...mechanismPresentations[state.mechanism],observationDetails:true});
            this.stage.setCompactAspect(Math.max(state.mechanism==='four-bar'?1:1.55,(b[1]-b[0])/(b[3]-b[2])));this.stage.refresh();}
        this.stage.setToggleValue('showReference',!!state.investigation?.reference);this.stage.setReadout('ExperimentTaskResult',this.viewModel.tasks.summary());this.stage.setReadout('NativeOperationNotice',this.notice||'保存和恢复结果显示在这里，不遮挡机构');this.stage.render(scene);
    }
    refreshParameterPanel(): void { this.stage.refresh(); }
    destroy(): void { this.alive=false;this.stage.destroy(); }
}
