import type {ParameterValues} from '../parameters/ParameterSchema';
import {dataFingerprint} from '../parameters/PlainData';
export interface TrialAxis {readonly key:string;readonly label:string;readonly minimum:number;readonly maximum:number;readonly samples:number}
export interface TrialModel {readonly time:number;step(dt:number):void}
export interface TrialOutcome {readonly kind:number;readonly label:string;readonly measure?:number}
export const defaultTrialColors=[[115,222,186],[255,130,110],[170,148,249],[245,196,104]] as const;
export interface TrialAtlasSpec<M extends TrialModel=TrialModel>{
    readonly id:string;readonly version:number;readonly x:TrialAxis;readonly y:TrialAxis;
    readonly duration:number;readonly step?:number;
    /** Feature-declared held conditions are part of every cell, cache identity and reopened trial. */
    readonly fixedValues?:Readonly<ParameterValues>;
    readonly description?:string;
    readonly colors?:readonly (readonly [number,number,number])[];
    create(values:Readonly<ParameterValues>):M;
    outcome(model:M,values:Readonly<ParameterValues>):TrialOutcome|null;
}
export interface TrialCell {readonly index:number;readonly x:number;readonly y:number;readonly values:ParameterValues;outcome:TrialOutcome|null;steps:number;state:'pending'|'running'|'complete'|'undetermined'|'invalid'}
type CachedTrial=Pick<TrialCell,'outcome'|'steps'|'state'>;
/** Cache completed classifications only. No model, trail, listener or native texture survives a trial. */
export class TrialAtlasCache{
    private entries=new Map<string,{cells:CachedTrial[];bytes:number}>();private bytes=0;
    constructor(readonly maximumEntries=4,readonly maximumBytes=1048576){if(!Number.isInteger(maximumEntries)||maximumEntries<1||!Number.isFinite(maximumBytes)||maximumBytes<1)throw new Error('地图缓存预算无效');}
    get(key:string):CachedTrial[]|undefined{const e=this.entries.get(key);if(!e)return;this.entries.delete(key);this.entries.set(key,e);return e.cells.map(c=>({...c,outcome:c.outcome?{...c.outcome}:null}));}
    put(key:string,cells:readonly TrialCell[]):void{
        if(cells.some(c=>c.state==='pending'||c.state==='running'))return;
        const data=cells.map(c=>({state:c.state,steps:c.steps,outcome:c.outcome?{kind:c.outcome.kind,label:c.outcome.label,...(c.outcome.measure===undefined?{}:{measure:c.outcome.measure})}:null}));
        const bytes=JSON.stringify(data).length*2;if(bytes>this.maximumBytes)return;
        const old=this.entries.get(key);if(old){this.bytes-=old.bytes;this.entries.delete(key);}this.entries.set(key,{cells:data,bytes});this.bytes+=bytes;
        while(this.entries.size>this.maximumEntries||this.bytes>this.maximumBytes){const oldest=this.entries.keys().next().value!;this.bytes-=this.entries.get(oldest)!.bytes;this.entries.delete(oldest);}
    }
    get count():number{return this.entries.size;}
    get byteEstimate():number{return this.bytes;}
    clear():void{this.entries.clear();this.bytes=0;}
}
export const trialAtlasCache=new TrialAtlasCache();
/** Independent real trials with a fixed integration lattice and a cancellable per-frame step budget. */
export class TrialAtlas<M extends TrialModel=TrialModel>{
    readonly cells:TrialCell[];readonly values:Float32Array;readonly fingerprint:string;
    revision=0;private next=0;private model:M|null=null;private cancelled=false;
    constructor(readonly spec:TrialAtlasSpec<M>,readonly base:Readonly<ParameterValues>,private readonly cache?:TrialAtlasCache,
        private readonly now:()=>number=()=>typeof performance!=='undefined'?performance.now():Date.now()){
        for(const a of [spec.x,spec.y])if(!a.key||![a.minimum,a.maximum].every(Number.isFinite)||a.maximum<=a.minimum||!Number.isInteger(a.samples)||a.samples<2||a.samples>41)throw new Error('参数地图的坐标范围或网格无效');
        if(spec.x.key===spec.y.key)throw new Error('参数地图需要两个不同参数');
        const colors=spec.colors??defaultTrialColors;
        if(!colors.length||colors.length>32||colors.some(c=>c.length!==3||c.some(v=>!Number.isInteger(v)||v<0||v>255)))throw new Error('分类地图需要独立的有效色表');
        const step=spec.step??1/480;
        if(!(step>0)||!Number.isFinite(step)||!(spec.duration>0)||!Number.isFinite(spec.duration)||Math.ceil(spec.duration/step)*spec.x.samples*spec.y.samples>8000000)throw new Error('参数地图超过试验预算');
        const frozen={...base,...spec.fixedValues};this.fingerprint=dataFingerprint({id:spec.id,version:spec.version,x:spec.x,y:spec.y,duration:spec.duration,step,colors,base:frozen});
        this.cells=Array.from({length:spec.x.samples*spec.y.samples},(_,index)=>{
            const x=spec.x.minimum+(spec.x.maximum-spec.x.minimum)*(index%spec.x.samples)/(spec.x.samples-1),y=spec.y.minimum+(spec.y.maximum-spec.y.minimum)*Math.floor(index/spec.x.samples)/(spec.y.samples-1);
            return{index,x,y,values:{...frozen,[spec.x.key]:x,[spec.y.key]:y},outcome:null,steps:0,state:'pending'};
        });
        this.values=new Float32Array(this.cells.length);this.values.fill(NaN);
        const cached=cache?.get(this.fingerprint);if(cached&&cached.length===this.cells.length){cached.forEach((c,i)=>{Object.assign(this.cells[i],c);if(c.outcome)this.values[i]=c.outcome.kind;});this.next=this.cells.length;this.revision++;}
    }
    get complete():boolean{return this.next>=this.cells.length;}
    get progress():number{return this.next/this.cells.length;}
    get isCancelled():boolean{return this.cancelled;}
    advance(budget=960,milliseconds=6):number{
        if(this.cancelled||this.complete)return 0;
        let used=0;const limit=Math.max(0,Math.min(100000,Math.floor(Number.isFinite(budget)?budget:0))),step=this.spec.step??1/480,maxSteps=Math.ceil(this.spec.duration/step),start=this.now(),timeLimit=Math.max(.1,Math.min(20,Number.isFinite(milliseconds)?milliseconds:6));
        while(used<limit&&!this.complete){
            if(used>0&&this.now()-start>=timeLimit)break;
            const c=this.cells[this.next];
            used++;
            try{
                if(!this.model){this.model=this.spec.create(c.values);c.state='running';}
                this.model.step(step);c.steps++;
                if(!Number.isFinite(this.model.time))throw new Error('试验状态无效');
                const outcome=this.spec.outcome(this.model,c.values);
                if(outcome){if(!Number.isInteger(outcome.kind)||outcome.kind<0||outcome.kind>=(this.spec.colors??defaultTrialColors).length||typeof outcome.label!=='string'||outcome.label.length>160||outcome.measure!==undefined&&!Number.isFinite(outcome.measure))throw new Error('试验判定无效');
                    c.outcome={...outcome};c.state='complete';this.values[this.next]=outcome.kind;this.finish();}
                else if(c.steps>=maxSteps){c.state='undetermined';this.finish();}
            }catch{c.state='invalid';this.finish();}
        }
        return used;
    }
    cancel():void{this.cancelled=true;this.model=null;}
    private finish():void{this.next++;this.model=null;this.revision++;if(this.complete)this.cache?.put(this.fingerprint,this.cells);}
}
