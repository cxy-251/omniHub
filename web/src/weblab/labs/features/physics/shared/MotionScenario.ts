import type { Point } from '../../../animation/ExperimentScene';
import type { ExhibitSimulation } from '../../../templates/SimulationExhibitSpec';
import type { ParameterValues } from '../../../parameters/ParameterSchema';

export const MOTION_G=9.81;
export interface MotionEvent {time:number;trial:number;label:string;before:Record<string,number>;after:Record<string,number>}
export interface MotionSample {time:number;t:number;x:number;y:number;v:number;energy:number;heat:number;work:number;aux:number}
export interface ForceSample {at:Point;force:Point;label:string}
export function copyData<T>(data:T):T{return JSON.parse(JSON.stringify(data)) as T;}
export function rk4(y:readonly number[],dt:number,f:(s:readonly number[])=>number[]):number[]{
    const a=f(y),b=f(y.map((v,i)=>v+a[i]*dt/2)),c=f(y.map((v,i)=>v+b[i]*dt/2)),d=f(y.map((v,i)=>v+c[i]*dt));
    return y.map((v,i)=>v+dt*(a[i]+2*b[i]+2*c[i]+d[i])/6);
}
export function positiveRoot(a:number,b:number,c:number,max=Infinity):number|null{
    const roots=Math.abs(a)<1e-12?(Math.abs(b)<1e-12?[]:[-c/b]):b*b-4*a*c<0?[]:[(-b-Math.sqrt(b*b-4*a*c))/(2*a),(-b+Math.sqrt(b*b-4*a*c))/(2*a)];
    const t=roots.filter(v=>v>1e-10&&v<=max+1e-10).sort((x,y)=>x-y)[0];return t??null;
}
/** Each feature owns equations and events. The base only owns bounded observations and trials. */
export abstract class MotionScenario implements ExhibitSimulation {
    time=0;elapsed=0;trial=1;phase='布置初态';finished=false;wait=0;
    state:Record<string,number>={};
    heat=0;work=0;energy0=0;sampleClock=0;
    history:MotionSample[]=[];trail:Point[]=[];events:MotionEvent[]=[];
    values:Readonly<ParameterValues>;
    constructor(values:Readonly<ParameterValues>){this.values={...values};}
    n(key:string,fallback:number):number{const v=this.values[key];return typeof v==='number'&&Number.isFinite(v)?v:fallback;}
    configure(values:Readonly<ParameterValues>,key:string):void{this.values={...values};if(key!=='repeat')this.reset();}
    reset():void{this.time=0;this.trial=1;this.events=[];this.begin();}
    protected begin():void{this.elapsed=0;this.finished=false;this.wait=0;this.heat=0;this.work=0;this.sampleClock=0;this.history=[];this.trail=[];
        this.initialize();this.energy0=this.energy();this.event('释放初态');this.sample();}
    step(dt:number):void{
        if(!Number.isFinite(dt)||dt<0||dt>1/120+1e-10)throw new Error('Motion scenarios require a bounded fixed step');
        if(this.finished){this.time+=dt;this.wait+=dt;if(this.values.repeat!==false&&this.wait>=.8){this.trial++;this.begin();}return;}
        // Small bounded physical substeps resolve contact/constraint transitions without changing playback time.
        const count=Math.max(1,Math.ceil(dt*1920-1e-10)),h=dt/count;
        let consumed=0;
        for(let i=0;i<count&&!this.finished;i++){this.time+=h;this.elapsed+=h;consumed+=h;this.advance(h);}
        this.time+=Math.max(0,dt-consumed);if(this.finished)this.wait+=Math.max(0,dt-consumed);
        if(!Object.values(this.state).every(Number.isFinite))throw new Error('Non-finite motion state');
        this.sampleClock+=dt;if(this.sampleClock>=1/30-1e-10){this.sampleClock%=1/30;this.sample();}
    }
    get position():Point{return{x:this.state.x??0,y:this.state.y??0};}
    get speed():number{return Math.hypot(this.state.vx??this.state.v??0,this.state.vy??0);}
    get auxiliary():number{return this.state.aux??0;}
    get balanceError():number{return(this.energy()+this.heat-this.work-this.energy0)/Math.max(1,Math.abs(this.energy0));}
    forces():ForceSample[]{return[];}
    capture():unknown{return copyData({time:this.time,elapsed:this.elapsed,trial:this.trial,phase:this.phase,finished:this.finished,wait:this.wait,
        state:this.state,heat:this.heat,work:this.work,energy0:this.energy0,sampleClock:this.sampleClock,history:this.history,trail:this.trail,events:this.events,values:this.values});}
    restore(snapshot:unknown):void{Object.assign(this,copyData(snapshot));}
    protected event(label:string,before:Record<string,number>={},offset=0,after:Record<string,number>={}):void{
        this.events.push({time:this.time+offset,trial:this.trial,label,before:{...before},after:{...this.state,...after}});if(this.events.length>256)this.events.shift();
    }
    protected finish(label:string):void{if(!this.finished){this.finished=true;this.phase=label;this.event(label);}}
    protected sample():void{const p=this.position;this.trail.push({...p});if(this.trail.length>360)this.trail.shift();
        this.history.push({time:this.time,t:this.elapsed,...p,v:this.speed,energy:this.energy(),heat:this.heat,work:this.work,aux:this.auxiliary});if(this.history.length>360)this.history.shift();}
    abstract energy():number;
    protected abstract initialize():void;
    protected abstract advance(dt:number):void;
}
