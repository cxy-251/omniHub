/** Plain model checkpoints. Seeking always integrates forward; impacts are never interpolated. */
export interface RecordedSimulation {
    readonly time:number;
    step(dt:number):void;
    capture():unknown;
    restore(state:unknown):void;
    readonly events?:readonly {time:number;label:string}[];
    readonly eventsRevision?:number;
}
export class SimulationRecorder {
    private checkpoints:{time:number;state:unknown;bytes:number}[]=[];
    private last=0;
    private endState:unknown;
    private bytes=0;
    private recordedEvents:{time:number;label:string}[]=[];
    private eventsRevision:number|undefined;
    end=0;
    constructor(readonly model:RecordedSimulation,readonly step=1/480,readonly window=120,readonly budget=8*1024*1024){this.reset();}
    get start():number{return this.checkpoints[0]?.time??this.model.time;}
    get count():number{return this.checkpoints.length;}
    get byteEstimate():number{return this.bytes;}
    get events():readonly {time:number;label:string}[]{return this.recordedEvents;}
    get reviewing():boolean{return this.model.time<this.end-this.step/2;}
    reset():void{this.checkpoints=[];this.bytes=0;this.end=this.model.time;this.last=-Infinity;this.checkpoint();this.endState=this.model.capture();this.copyEvents();}
    advance(dt:number):void{
        if(this.reviewing)this.branch();
        this.model.step(dt);this.end=this.model.time;
        if(this.end-this.last>=2-1e-9)this.checkpoint();
        this.endState=undefined;
        const events=this.model.events??[];
        if(this.model.eventsRevision!==this.eventsRevision||events.length!==this.recordedEvents.length||events[events.length-1]?.time!==this.recordedEvents[this.recordedEvents.length-1]?.time)this.copyEvents();
    }
    seek(time:number):void{
        if(this.endState===undefined)this.endState=this.model.capture();
        const target=Math.max(this.start,Math.min(this.end,time));
        if(target>=this.end-1e-10){this.model.restore(this.endState);return;}
        const checkpoint=[...this.checkpoints].reverse().find(c=>c.time<=target+1e-10)??this.checkpoints[0];
        this.model.restore(checkpoint.state);
        // Snap to the original fixed-step lattice, including after repeated pointer movements.
        const steps=Math.floor((target-this.model.time)/this.step+1e-7);
        for(let i=0;i<steps;i++)this.model.step(this.step);
    }
    branch():void{
        this.end=this.model.time;this.checkpoints=this.checkpoints.filter(c=>c.time<=this.end+1e-10);
        this.bytes=this.checkpoints.reduce((n,c)=>n+c.bytes,0);this.last=this.checkpoints[this.checkpoints.length-1]?.time??-Infinity;
        this.checkpoint();this.endState=undefined;this.copyEvents();
    }
    private checkpoint():void{
        const state=this.model.capture(),bytes=JSON.stringify(state).length*2;
        this.checkpoints.push({time:this.model.time,state,bytes});this.bytes+=bytes;this.last=this.model.time;
        while(this.checkpoints.length>1&&(this.end-this.checkpoints[0].time>this.window||this.bytes>this.budget)){
            this.bytes-=this.checkpoints.shift()!.bytes;
        }
    }
    private copyEvents():void{this.recordedEvents=(this.model.events??[]).map(e=>({time:e.time,label:e.label}));this.eventsRevision=this.model.eventsRevision;}
}
