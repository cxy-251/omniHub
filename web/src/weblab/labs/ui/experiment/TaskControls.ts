import type {ExperimentTaskSession} from '../../animation/ExperimentTask';
import type {ExhibitControl} from './ExhibitControls';
export function taskControls<C>(session:ExperimentTaskSession<C>,refresh:()=>void,isAlive:()=>boolean=()=>true):ExhibitControl[]{
    if(!session.definitions.length)return[];
    const controls:ExhibitControl[]=[{kind:'choice',id:'ExperimentTask',label:'探索方式',value:session.selectedId,
        hint:'自由探索不计目标；选择一个可选任务，按真实构型或过程判定',options:[{value:'',label:'自由探索'},...session.definitions.map(d=>({value:d.id,label:d.label}))],
        onChange:id=>{if(!isAlive())return;session.select(id);refresh();}}];
    if(session.active)controls.push({kind:'note',id:'ExperimentTaskGuide',label:session.active.label,body:session.active.description},
        {kind:'readout',id:'ExperimentTaskResult',label:'当前任务判定',multiline:true});
    return controls;
}
