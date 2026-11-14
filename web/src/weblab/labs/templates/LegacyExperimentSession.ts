import {ConditionLibrary} from '../parameters/ConditionLibrary';
import {clonePlainData} from '../parameters/PlainData';
import {normalizeParameterValues,type ParameterSchema,type ParameterValues} from '../parameters/ParameterSchema';
import {ExperimentTaskSession,type ExperimentTask} from '../animation/ExperimentTask';
import {conditionControls} from '../ui/experiment/ConditionControls';
import {taskControls} from '../ui/experiment/TaskControls';
import {runtimePerformance} from '../animation/PerformanceLedger';
import type {ExhibitControl} from '../ui/experiment/ExhibitControls';
import type {TextFilePort} from '../services/TextFileExchange';
import type {StorageService} from '../services/StorageService';
export function normalizeExperimentCondition(schema:ParameterSchema,raw:unknown):ParameterValues{
    const value=clonePlainData(raw,{characters:65536,nodes:256,depth:4});if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('实验条件不是参数对象');
    const next=normalizeParameterValues(schema,value);for(const[key,v]of Object.entries(value)){if(!(key in next)||typeof v!==typeof next[key])throw new Error('实验参数类型或名称不匹配');}return next;
}
/** Reuses the native shelf for old hosts. All model state, restore semantics and science predicates stay in features. */
export class LegacyExperimentSession<C>{
    readonly conditions:ConditionLibrary;readonly tasks:ExperimentTaskSession<C>;private disposed=false;private message='';
    constructor(storage:StorageService,scope:string,schema:ParameterSchema,tasks:readonly ExperimentTask<C>[]){this.conditions=new ConditionLibrary(storage,`module:${scope}:conditions-v1`,schema);this.tasks=new ExperimentTaskSession(tasks);}
    controls(options:{values:()=>Readonly<ParameterValues>;restore:(values:Readonly<ParameterValues>)=>void;refresh:()=>void;changed:()=>void;files?:TextFilePort;isAlive:()=>boolean}):ExhibitControl[]{
        const alive=()=>!this.disposed&&options.isAlive(),refresh=()=>{if(alive()){options.refresh();options.changed();}};
        const controls:ExhibitControl[]=[...taskControls(this.tasks,refresh).map(control=>({...control,placement:'after-parameters' as const})),...conditionControls(this.conditions,{description:'保存当前题设；恢复为初态并暂停，不冒充完整运行回放',files:options.files,isAlive:alive,
            capture:()=>({values:options.values()}),apply:saved=>{if(!alive())return;options.restore(saved.values);this.message='已恢复当前题设初态并暂停；旧运行轨迹已清空';refresh();},
            refresh,notify:message=>{if(alive()){this.message=message.slice(0,240);options.changed();}}}),
            {kind:'readout',id:'LegacyOperationNotice',label:'方案操作结果',hint:'反馈保留在作品区，不遮挡科学对象',section:'works',advanced:true,multiline:true,lines:4,fullWidth:true},
            {kind:'note',id:'RuntimePerformance',label:'CPU / 自有资源采样',advanced:true,placement:'after-parameters',body:runtimePerformance.describe()}];
        return controls.map(c=>{
            if(c.kind==='action')return{...c,onPress:()=>{if(alive())c.onPress();}};
            if(c.kind==='choice'||c.kind==='text')return{...c,onChange:(value:string)=>{if(alive())c.onChange(value);}};
            if(c.kind==='slider')return{...c,onChange:(value:number)=>{if(alive())c.onChange(value);}};
            if(c.kind==='toggle')return{...c,onChange:(value:boolean)=>{if(alive())c.onChange(value);}};
            return c;
        });
    }
    update(context:C,setReadout:(id:string,value:string)=>void):void{if(this.disposed)return;this.tasks.evaluate(context);setReadout('ExperimentTaskResult',this.tasks.summary());setReadout('LegacyOperationNotice',this.message||'仅本机保存；条件、演化状态和回放分别标注');}
    dispose():void{this.disposed=true;}
}
