import type {CompleteStateArchive} from '../../parameters/CompleteStateArchive';
import type {ExhibitControl} from './ExhibitControls';
/** Native shelf recipe only. The feature validates/reinstates its complete physical or game state. */
export function completeStateControls(archive:CompleteStateArchive,options:{name:string;isAlive:()=>boolean;capture:()=>unknown;restore:(state:unknown)=>void;changed:()=>void}):ExhibitControl[]{
    const run=(action:()=>void):void=>{if(!options.isAlive())return;try{action();}catch(error){archive.failed(error instanceof Error?error.message:String(error));}if(options.isAlive())options.changed();};
    return[{kind:'action',id:'SaveCompleteState',label:'保存完整运行状态',hint:'手动保存，不是只存参数；容量不足时保留原存档',section:'works',advanced:true,onPress:()=>run(()=>{archive.save(options.capture(),options.name);})},
        {kind:'action',id:'RestoreCompleteState',label:'恢复完整运行并暂停',hint:'从原模型状态继续；不将一张场图或分数冒充完整存档',section:'works',advanced:true,onPress:()=>run(()=>{const state=archive.load();if(state===null)return;if(!options.isAlive())return;options.restore(state);archive.restored();})},
        {kind:'readout',id:'CompleteStateNotice',label:'完整运行存档状态',section:'works',advanced:true,multiline:true,lines:5,fullWidth:true}];
}
