import type {ConditionLibrary,SavedCondition} from '../../parameters/ConditionLibrary';
import type {ParameterValues} from '../../parameters/ParameterSchema';
import type {ExhibitControl} from './ExhibitControls';
import type {TextFilePort} from '../../services/TextFileExchange';
/** Reuses the existing native shelf; no second dialog, clock or rendering layer. */
export function conditionControls(library:ConditionLibrary,options:{
    capture():{values:Readonly<ParameterValues>;extra?:unknown};apply(condition:SavedCondition):void;
    refresh():void;notify(message:string):void;description:string;files?:TextFilePort;isAlive?():boolean;
}):ExhibitControl[]{
    const slot=library.selected,alive=()=>options.isAlive?.()!==false;
    const attempt=(run:()=>void)=>{try{run();}catch(error){options.notify(error instanceof Error?error.message:'方案操作失败');}};
    const controls:ExhibitControl[]=[{kind:'choice',id:'SavedConditionSlot',label:'本机实验方案',advanced:true,value:String(library.selected),
        hint:options.description,options:[0,1,2].map(i=>({value:String(i),label:`${library.describe(i)}${library.has(i)?' · 已保存':' · 空'}`})),
        onChange:id=>{library.selected=Number(id);options.refresh();}},
        {kind:'action',id:'SaveConditions',label:'保存 / 覆盖选中方案',advanced:true,hint:'只写本机，保留另外两个方案',onPress:()=>{
            try{const data=options.capture();library.save(data.values,data.extra);options.notify(`方案 ${library.selected+1} 已保存在本机`);options.refresh();}
            catch(error){options.notify(error instanceof Error?error.message:'方案保存失败');}
        }},
        {kind:'action',id:'RestoreConditions',label:'恢复选中方案并暂停',advanced:true,hint:options.description,onPress:()=>{
            attempt(()=>{const saved=library.load();if(saved)options.apply(saved);else options.notify('这个方案尚未保存，请先保存当前条件');});
        }},
        {kind:'text',id:'ConditionName',label:'方案名称',advanced:true,value:library.name,maximum:40,hint:'完成输入后保存名称；另外两个方案不变',onChange:value=>{
            if(library.selected!==slot||!alive())return;attempt(()=>{library.rename(value);options.notify('方案名称已保存在本机');void Promise.resolve().then(()=>{if(alive())options.refresh();});});}},
        {kind:'note',id:'ConditionPreview',label:'已保存的题设摘要',advanced:true,body:library.preview}];
    if(options.files?.available)controls.push(
        {kind:'action',id:'ExportCondition',label:'导出选中方案 JSON',advanced:true,hint:'导出已保存的参数、编辑几何和版本，不含账户或原生对象',onPress:()=>attempt(()=>{options.files!.save(library.name,library.exportText());options.notify('已发起导出已保存方案');})},
        {kind:'action',id:'ImportCondition',label:'从 JSON 导入到选中槽',advanced:true,hint:'校验版本、实验类型和容量；失败保留原方案，导入后再按恢复',onPress:()=>{
            void options.files!.open().then(text=>{if(!alive()||text===null||library.selected!==slot)return;attempt(()=>{library.importText(text);options.notify('已导入并保存，按恢复查看该方案');options.refresh();});},error=>{if(alive())options.notify(error instanceof Error?error.message:'无法读取文件');});
        }});
    return controls.map(control=>({...control,section:'works' as const}));
}
