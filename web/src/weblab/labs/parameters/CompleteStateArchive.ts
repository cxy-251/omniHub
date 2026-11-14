import type {StorageService} from '../services/StorageService';
import {clonePlainData,type DataLimits} from './PlainData';
interface CompleteStateRecord {version:1;kind:'complete-state';scope:string;name:string;savedAt:number;payload:unknown}
/** One explicitly saved complete run, separate from condition recipes and best-score records. */
export class CompleteStateArchive {
    status='尚未保存完整运行；这里与条件方案、最佳纪录分开';
    constructor(private readonly storage:StorageService,private readonly key:string,private readonly scope:string,private readonly limits:DataLimits){if(!key||!scope)throw new Error('Complete state archive requires a scope');}
    save(payload:unknown,name:string):boolean{
        const record:CompleteStateRecord={version:1,kind:'complete-state',scope:this.scope,name:name.trim().slice(0,80)||'完整运行',savedAt:Date.now(),payload:clonePlainData(payload,this.limits)};
        if(!this.storage.set(this.key,record)){this.status='完整存档写入失败；原存档未覆盖，请检查本机存储空间或数据容量限制';return false;}
        this.status=`已保存「${record.name}」的完整状态；恢复后先暂停`;return true;
    }
    load():unknown|null{
        const raw=this.storage.get<unknown>(this.key,null);if(raw===null){this.status='尚无完整运行存档';return null;}
        const record=clonePlainData(raw,{characters:this.limits.characters+1024,nodes:this.limits.nodes+16,depth:this.limits.depth+2}) as CompleteStateRecord;
        if(!record||record.version!==1||record.kind!=='complete-state'||record.scope!==this.scope||typeof record.name!=='string'||!record.name||record.name.length>80||!Number.isInteger(record.savedAt)||record.savedAt<0||record.savedAt>1e15||Object.keys(record).sort().join(',')!=='kind,name,payload,savedAt,scope,version')throw new Error('完整存档版本或内容范围不匹配');
        return clonePlainData(record.payload,this.limits);
    }
    restored(message='已恢复完整运行并暂停；再次运行将从保存的求解状态继续'):void{this.status=message.slice(0,240);}
    failed(message:string):void{this.status=`完整存档操作未完成：${message.slice(0,200)}`;}
}
