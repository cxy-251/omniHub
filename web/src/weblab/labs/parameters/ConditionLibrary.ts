import {normalizeParameterValues,type ParameterSchema,type ParameterValues} from './ParameterSchema';
import {parsePlainData} from './PlainData';
interface StoragePort {get<T>(key:string,fallback:T):T;set<T>(key:string,value:T):boolean|void}
export interface SavedCondition {version:1;values:ParameterValues;extra?:unknown;name?:string;preview?:string;savedAt?:number}
const MAX_TEXT=262144;
/** Only bounded, finite JSON data can cross the persistence boundary. */
function copyData(value:unknown):unknown{
    if(value===undefined)return undefined;
    const text=JSON.stringify(value);if(text.length>MAX_TEXT)throw new Error('方案过大，请减少轮廓采样后保存');
    let nodes=0;
    const visit=(v:unknown,depth:number):void=>{if(++nodes>50000||depth>12)throw new Error('方案结构过于复杂');
        if(typeof v==='number'&&!Number.isFinite(v))throw new Error('方案含无效数值');
        if(v&&typeof v==='object'){const prototype=Object.getPrototypeOf(v);if(!Array.isArray(v)&&prototype!==null&&Object.getPrototypeOf(prototype)!==null)throw new Error('方案只能包含普通数据');
            for(const x of Object.values(v))visit(x,depth+1);}
        else if(!['undefined','string','number','boolean','object'].includes(typeof v))throw new Error('方案只能包含普通数据');
    };
    visit(value,0);return JSON.parse(text);
}
export class ConditionLibrary {
    private slots:(SavedCondition|null)[]=[null,null,null];
    selected=0;
    constructor(private readonly storage:StoragePort,readonly key:string,private readonly schema:ParameterSchema){
        const raw=storage.get<{version?:number;slots?:unknown[];selected?:number}|null>(key,null);
        if(raw?.version!==1||!Array.isArray(raw.slots))return;
        this.selected=Number.isInteger(raw.selected)?Math.max(0,Math.min(2,raw.selected!)):0;
        this.slots=Array.from({length:3},(_,i)=>{try{const x=raw.slots![i] as SavedCondition|null;return x?.version===1&&x.values&&typeof x.values==='object'?{version:1,values:normalizeParameterValues(schema,x.values),extra:copyData(x.extra),...this.metadata(x)}:null;}catch{return null;}});
    }
    has(index=this.selected):boolean{return!!this.slots[index];}
    get name():string{return this.slots[this.selected]?.name??`方案 ${this.selected+1}`;}
    get preview():string{return this.slots[this.selected]?.preview??'尚未保存；保存后显示题设摘要';}
    describe(index=this.selected):string{return this.slots[index]?.name??`方案 ${index+1}`;}
    rename(name:string):void{const old=this.slots[this.selected];if(!old)throw new Error('先保存当前条件，再为方案命名');
        const previous={...old};old.name=this.cleanName(name);try{this.persist();}catch(error){this.slots[this.selected]=previous;throw error;}}
    save(values:Readonly<ParameterValues>,extra?:unknown,preview?:string):void{
        const previous=this.slots[this.selected];
        const normalized=normalizeParameterValues(this.schema,values);
        this.slots[this.selected]={version:1,values:normalized,extra:copyData(extra),name:previous?.name??`方案 ${this.selected+1}`,savedAt:Date.now(),
            preview:(preview??this.schema.filter(p=>!['speed','showPlot','showForces'].includes(p.key)).slice(0,6).map(p=>`${p.label}=${normalized[p.key]}${p.kind==='number'?p.unit??'':''}`).join(' · ')).slice(0,480)};
        try{this.persist();}catch(error){this.slots[this.selected]=previous;throw error;}
    }
    load():SavedCondition|null{
        const x=this.slots[this.selected];return x?{version:1,values:{...x.values},extra:copyData(x.extra),...this.metadata(x)}:null;
    }
    exportText():string{const x=this.load();if(!x)throw new Error('先保存一个方案再导出');const text=JSON.stringify({format:'cocoslab.condition',version:1,scope:this.key,condition:x},null,2);if(text.length>1048576)throw new Error('导出方案过大，请减少轮廓或编辑数据');return text;}
    importText(text:string):void{
        const raw=parsePlainData(text,{characters:1048576,nodes:60000,depth:20}) as {format?:unknown;version?:unknown;scope?:unknown;condition?:SavedCondition};
        if(!raw||raw.format!=='cocoslab.condition'||raw.version!==1||raw.scope!==this.key)throw new Error('文件版本或实验类型不匹配');
        const x=raw.condition;if(!x||x.version!==1||!x.values||Array.isArray(x.values)||typeof x.values!=='object')throw new Error('方案条件无效');
        const keys=new Set(this.schema.map(p=>p.key));for(const key of Object.keys(x.values))if(!keys.has(key))throw new Error('方案包含当前实验不支持的参数');
        const normalized=normalizeParameterValues(this.schema,x.values);
        for(const p of this.schema)if(p.key in x.values&&typeof x.values[p.key]!==typeof normalized[p.key])throw new Error('方案参数类型无效');
        const previous=this.slots[this.selected];this.slots[this.selected]={version:1,values:normalized,extra:copyData(x.extra),...this.metadata(x)};
        try{this.persist();}catch(error){this.slots[this.selected]=previous;throw error;}
    }
    private cleanName(name:unknown):string{return typeof name==='string'?name.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,40)||`方案 ${this.selected+1}`:`方案 ${this.selected+1}`;}
    private metadata(x:SavedCondition):Partial<SavedCondition>{return{...(typeof x.name==='string'?{name:this.cleanName(x.name)}:{}),
        ...(typeof x.preview==='string'?{preview:x.preview.slice(0,480)}:{}),...(typeof x.savedAt==='number'&&Number.isFinite(x.savedAt)?{savedAt:Math.max(0,x.savedAt)}:{})};}
    private persist():void{if(this.storage.set(this.key,{version:1,selected:this.selected,slots:this.slots})===false)throw new Error('本机存储不可用或已满，方案尚未保存');}
}
