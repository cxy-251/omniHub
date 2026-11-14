export type ExperimentTaskStatus='available'|'running'|'passed'|'failed'|'unsupported';
export interface ExperimentTaskReport {readonly status:ExperimentTaskStatus;readonly progress:number;readonly summary:string}
export interface ExperimentTask<C>{readonly id:string;readonly label:string;readonly description:string;sample(context:C):ExperimentTaskReport}
/** A feature supplies the actual predicate. This session never derives success from display text or animation time. */
export class ExperimentTaskSession<C>{
    private selected='';private report:ExperimentTaskReport|null=null;
    constructor(readonly definitions:readonly ExperimentTask<C>[]){if(new Set(definitions.map(d=>d.id)).size!==definitions.length||definitions.some(d=>!d.id))throw new Error('实验任务 ID 无效');}
    get selectedId():string{return this.selected;}
    get active():ExperimentTask<C>|undefined{return this.definitions.find(d=>d.id===this.selected);}
    select(id:string):void{if(id&&!this.definitions.some(d=>d.id===id))throw new Error('未知实验任务');this.selected=id;this.report=null;}
    evaluate(context:C):ExperimentTaskReport|null{
        const task=this.active;if(!task)return null;
        try{const r=task.sample(context);if(!['available','running','passed','failed','unsupported'].includes(r.status)||!Number.isFinite(r.progress)||typeof r.summary!=='string'||r.status==='passed'&&r.progress!==1)throw new Error('无效任务判定');
            this.report={status:r.status,progress:Math.max(0,Math.min(1,r.progress)),summary:r.summary.slice(0,200)};
        }catch{this.report={status:'unsupported',progress:0,summary:'当前条件无法可靠判定；不计作完成'};}
        return this.report;
    }
    summary():string{if(!this.report)return'修改条件并运行以检验目标';const names:Record<ExperimentTaskStatus,string>={available:'等待布置',running:'检验中',passed:'目标达成',failed:'本次未达成',unsupported:'无法判定'};
        return`${names[this.report.status]} · ${this.report.summary}`;}
}
