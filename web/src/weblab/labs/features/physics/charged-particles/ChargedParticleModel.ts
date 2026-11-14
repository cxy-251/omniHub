import type {Point} from '../../../animation/ExperimentScene';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import type {ExhibitSimulation} from '../../../templates/SimulationExhibitSpec';
import {clonePlainData} from '../../../parameters/PlainData';
import {firstBeamPlane,propagateUniformField,type LorentzParticle} from './BeamPropagation';

export type ChargedParticleKind='electric-deflection'|'magnetic-deflection'|'velocity-selector'|'mass-spectrometer';
export interface BeamParticle extends LorentzParticle {id:number;species:number;epoch:number;age:number;energy0:number;work:number;filtered:boolean;trail:Point[];sample:number}
export interface BeamHit {y:number;species:number;time:number;speed:number;mass:number;particleId:number}
export interface BeamState {x:number;y:number;vx:number;vy:number;energy:number;work:number;ey:number;b:number;active:boolean}
export interface BeamEvent {time:number;label:string;type:'emission'|'field'|'slit'|'detected'|'absorbed'|'escaped';particleId:number;species:number;epoch:number;mass:number;charge:number;energy0:number;point:Point;before:BeamState;after:BeamState}
/** Retained public API for old model callers. */
export function advanceUniformField(p:LorentzParticle,dt:number,ey:number,b:number):void{propagateUniformField(p,dt,ey,b);}
const energy=(p:LorentzParticle)=>.5*p.mass*(p.vx*p.vx+p.vy*p.vy),checkpointLimits={characters:2*1024*1024,nodes:200000,depth:20};
export class ChargedParticleModel implements ExhibitSimulation {
    time=0;emitted=0;detected=0;absorbed=0;escaped=0;passed=0;epoch=0;magneticError=0;workError=0;
    readonly particles:BeamParticle[]=[];readonly hits:BeamHit[]=[];readonly completed:{species:number;points:Point[]}[]=[];
    readonly exitSamples:{x:number;y:number;species:number}[]=[];readonly events:BeamEvent[]=[];
    private emitClock=.14;private sequence=0;private eventRevision=0;values:Readonly<ParameterValues>;
    constructor(readonly kind:ChargedParticleKind,values:Readonly<ParameterValues>){this.values={...values};this.reset();}
    get eventsRevision():number{return this.eventRevision;}
    n(key:string,fallback:number):number{const v=this.values[key];return typeof v==='number'&&Number.isFinite(v)?v:fallback;}
    get launch():number{return this.n('launch',this.kind==='electric-deflection'?4.5:this.kind==='velocity-selector'?4:3.8);}
    get magnetic():number{return this.n('magnetic',this.kind==='velocity-selector'?1.2:2.2);}
    get electric():number{return this.n('electric',this.kind==='velocity-selector'?4.8:1.9);}
    get source():Point{return{x:-4.95,y:this.kind==='electric-deflection'||this.kind==='velocity-selector'?0:-2.4};}
    get bounds():[number,number,number,number]{return this.kind==='electric-deflection'||this.kind==='velocity-selector'?[-5.5,5.5,-3.2,3.2]:[-5.5,3.4,-3.2,3.9];}
    configure(values:Readonly<ParameterValues>,key:string):void{
        this.values={...values};if(key==='continuous')return;
        // Existing particles feel the new field, but only new-source particles enter its statistics.
        this.epoch++;this.emitted=0;this.detected=0;this.absorbed=0;this.escaped=0;this.passed=0;
        this.hits.length=0;this.completed.length=0;this.exitSamples.length=0;this.events.length=0;this.eventRevision++;this.magneticError=0;this.workError=0;
    }
    reset():void{
        this.time=0;this.epoch=0;this.emitted=0;this.detected=0;this.absorbed=0;this.escaped=0;this.passed=0;this.sequence=0;this.emitClock=.14;
        this.particles.length=0;this.hits.length=0;this.completed.length=0;this.exitSamples.length=0;this.events.length=0;this.eventRevision=0;this.magneticError=0;this.workError=0;
        if(this.values.sourceMode==='pulse')for(let i=0;i<3;i++)this.emit();
    }
    fieldAt(p:Point):{ey:number;b:number}{
        if(this.kind==='electric-deflection')return p.x>=-2.8&&p.x<=1.2&&Math.abs(p.y)<1.8?{ey:this.electric,b:0}:{ey:0,b:0};
        if(this.kind==='velocity-selector')return p.x>=-3&&p.x<=1&&Math.abs(p.y)<.75?{ey:this.electric,b:this.magnetic}:{ey:0,b:0};
        if(p.x>=-1.5)return{ey:0,b:-this.magnetic};
        if(this.kind==='mass-spectrometer'&&p.x>=-4.1&&p.x<=-2.2&&Math.abs(p.y-this.source.y)<.35)return{ey:this.launch*1.2,b:1.2};
        return{ey:0,b:0};
    }
    /** Directed side selection resolves a discontinuous ideal field without moving the real point. */
    private directedField(p:BeamParticle){return this.fieldAt({x:p.x+p.vx*1e-8,y:p.y+p.vy*1e-8});}
    step(dt:number):void{
        if(!Number.isFinite(dt)||!(dt>=0&&dt<=1/120+1e-12))throw new Error('Charged beams require a fixed step <= 1/120 s');
        let remaining=dt;
        while(remaining>1e-12){const stream=this.values.continuous!==false&&this.values.sourceMode!=='pulse';
            if(stream&&this.emitClock>=.14-1e-12){this.emitClock-=.14;if(this.particles.length<96)this.emit();}
            const h=stream?Math.min(remaining,.14-this.emitClock):remaining;
            for(let i=this.particles.length-1;i>=0;i--)if(this.advanceParticle(this.particles[i],h,this.time))this.particles.splice(i,1);
            this.time+=h;remaining-=h;if(stream)this.emitClock+=h;
        }
    }
    private advanceParticle(p:BeamParticle,dt:number,start:number):boolean{
        let remaining=dt,elapsed=0;const box=this.bounds,linear=this.kind==='electric-deflection'||this.kind==='velocity-selector';
        const xs=linear?(this.kind==='electric-deflection'?[-2.8,1.2,4.8]:[-3,1,1.2,4.8]):this.kind==='mass-spectrometer'?[-4.1,-2.2,-1.95,-1.5]:[-1.5];
        const ys=this.kind==='electric-deflection'?[-1.8,1.8]:this.kind==='velocity-selector'?[-.75,.75]:this.kind==='mass-spectrometer'?[this.source.y-.35,this.source.y+.35]:[];
        for(let iteration=0;remaining>1e-12;iteration++){
            if(iteration>=24)throw new Error('Beam interface event budget exhausted');
            const f=this.directedField(p),old={x:p.x,y:p.y},k0=energy(p);let h=remaining,plane=false;
            for(const x of [...xs,box[0],box[1]]){const t=firstBeamPlane(p,remaining,f.ey,f.b,'x',x);if(t<=h+1e-12){h=Math.min(h,t);plane=true;}}
            for(const y of [...ys,box[2],box[3]]){const t=firstBeamPlane(p,remaining,f.ey,f.b,'y',y);if(t<=h+1e-12){h=Math.min(h,t);plane=true;}}
            if(p.age+h>12)h=Math.max(0,12-p.age);
            propagateUniformField(p,h,f.ey,f.b);p.work+=p.charge*f.ey*(p.y-old.y);p.age+=h;elapsed+=h;remaining-=h;p.sample+=h;
            const k=energy(p);if(f.b&&f.ey===0)this.magneticError=Math.max(this.magneticError,Math.abs(k-k0)/Math.max(1e-9,k0));
            this.workError=Math.max(this.workError,Math.abs(k-p.energy0-p.work)/Math.max(1,p.energy0));
            if(p.sample>=1/50||plane){p.sample%=1/50;this.trace(p);}
            const time=start+elapsed,next=this.directedField(p),at=this.state(p,f),after=this.state(p,next);let result:''|'detected'|'absorbed'|'escaped'='',label='';
            if(this.kind==='electric-deflection'&&p.x>=-2.8-1e-9&&p.x<=1.2+1e-9&&Math.abs(p.y)>=1.8-1e-9){result='absorbed';label='撞上电场极板';}
            if(this.kind==='velocity-selector'){
                if(p.x>=-3-1e-9&&p.x<=1+1e-9&&Math.abs(p.y)>=.75-1e-9){result='absorbed';label='撞上交叉场极板';}
                if(!result&&old.x<1.2-1e-10&&p.x>=1.2-1e-9){if(Math.abs(p.y)>.12+1e-9){result='absorbed';label='未通过有限狭缝';}else if(!p.filtered){p.filtered=true;if(p.epoch===this.epoch)this.passed++;this.record(p,time,'slit','通过有限狭缝',at,after);}}
            }
            if(this.kind==='mass-spectrometer'){
                if(p.x>=-4.1-1e-9&&p.x<=-2.2+1e-9&&Math.abs(p.y-this.source.y)>=.35-1e-9){result='absorbed';label='预选器极板截获';}
                if(!result&&old.x< -1.95-1e-10&&p.x>=-1.95-1e-9){if(Math.abs(p.y-this.source.y)>.09+1e-9){result='absorbed';label='预选狭缝截获';}else if(!p.filtered){p.filtered=true;this.record(p,time,'slit','通过预选狭缝',at,after);}}
            }
            const crossesDetector=linear?old.x<4.8-1e-10&&p.x>=4.8-1e-9:old.x> -1.5+1e-10&&p.x<=-1.5+1e-9&&p.vx<0&&p.y>this.source.y+.2;
            if(!result&&crossesDetector){const low=linear?(this.kind==='velocity-selector'?-1.6:-2.9):-2.1,high=linear?(this.kind==='velocity-selector'?1.6:2.9):3.5;result=p.y>=low-1e-9&&p.y<=high+1e-9?'detected':'escaped';label=result==='detected'?'命中有限探测器':'越过探测器量程';}
            if(!result&&(p.x<=box[0]+1e-9||p.x>=box[1]-1e-9||p.y<=box[2]+1e-9||p.y>=box[3]-1e-9||p.age>=12-1e-10)){result='escaped';label=p.age>=12-1e-10?'达到 12τ 有限观察窗':'离开固定观察窗';}
            if(result){this.trace(p);this.record(p,time,result,label,at,{...after,active:false});
                if(p.epoch===this.epoch){if(result==='detected'){this.detected++;this.hits.push({y:p.y,species:p.species,time,speed:Math.hypot(p.vx,p.vy),mass:p.mass,particleId:p.id});if(this.hits.length>480)this.hits.shift();}
                    else if(result==='absorbed')this.absorbed++;else this.escaped++;
                    this.completed.push({species:p.species,points:p.trail.map(q=>({...q}))});if(this.completed.length>12)this.completed.shift();}return true;}
            if(next.ey!==f.ey||next.b!==f.b){const entering=next.ey!==0||next.b!==0,analysis=next.ey===0&&next.b!==0&&!linear;
                this.record(p,time,'field',analysis?'进入分析磁场':entering?'进入场区':'离开场区',at,after);
                if(!entering&&p.epoch===this.epoch){this.exitSamples.push({x:p.x,y:p.y,species:p.species});if(this.exitSamples.length>128)this.exitSamples.shift();}}
            if(h<1e-12&&remaining>1e-12)throw new Error('Beam interface made no physical progress');
        }return false;
    }
    private trace(p:BeamParticle):void{const last=p.trail[p.trail.length-1];if(!last||Math.hypot(last.x-p.x,last.y-p.y)>1e-11){p.trail.push({x:p.x,y:p.y});if(p.trail.length>180)p.trail.shift();}}
    private state(p:BeamParticle,f:{ey:number;b:number}):BeamState{return{x:p.x,y:p.y,vx:p.vx,vy:p.vy,energy:energy(p),work:p.work,ey:f.ey,b:f.b,active:true};}
    private record(p:BeamParticle,time:number,type:BeamEvent['type'],label:string,before:BeamState,after:BeamState):void{
        const event:BeamEvent={time,label,type,particleId:p.id,species:p.species,epoch:p.epoch,mass:p.mass,charge:p.charge,energy0:p.energy0,point:{x:p.x,y:p.y},before:{...before},after:{...after}};
        let i=this.events.length;while(i>0&&this.events[i-1].time>time)i--;this.events.splice(i,0,event);if(this.events.length>256)this.events.shift();this.eventRevision++;
    }
    private emit():void{
        const id=this.sequence,species=id%3,phase=id*2.399963229728653,source=this.source,mass=this.kind==='velocity-selector'?1:[1.6,1.2,.8][species],speed=this.launch*(this.kind==='velocity-selector'?[.72,1,1.28][species]:1),angle=this.n('spread',.006)*Math.sin(phase);
        const p:BeamParticle={...source,y:source.y+.012*Math.cos(phase*.73),id,vx:speed*Math.cos(angle),vy:speed*Math.sin(angle),mass,charge:this.n('charge',1),species,epoch:this.epoch,age:0,work:0,energy0:.5*mass*speed*speed,filtered:false,trail:[],sample:0};
        this.particles.push(p);this.emitted++;this.sequence++;this.trace(p);const state=this.state(p,{ey:0,b:0});this.record(p,this.time,'emission','源发射',state,state);
    }
    capture(){return clonePlainData({version:1,kind:this.kind,time:this.time,emitted:this.emitted,detected:this.detected,absorbed:this.absorbed,escaped:this.escaped,passed:this.passed,epoch:this.epoch,magneticError:this.magneticError,workError:this.workError,
        emitClock:this.emitClock,sequence:this.sequence,eventRevision:this.eventRevision,values:{...this.values},particles:this.particles,hits:this.hits,completed:this.completed,exitSamples:this.exitSamples,events:this.events},checkpointLimits);}
    restore(raw:unknown):void{
        const s=clonePlainData(raw,checkpointLimits) as ReturnType<ChargedParticleModel['capture']>,point=(p:Point)=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y),integer=(n:number)=>Number.isInteger(n)&&n>=0;
        if(!s||s.version!==1||s.kind!==this.kind||![s.time,s.emitClock,s.magneticError,s.workError].every(Number.isFinite)||s.time<0||s.emitClock< -1e-10||s.emitClock>.14+1e-9||![s.emitted,s.detected,s.absorbed,s.escaped,s.passed,s.epoch,s.sequence,s.eventRevision].every(integer)||!s.values||typeof s.values!=='object')throw new Error('Invalid beam checkpoint');
        if(!Array.isArray(s.particles)||s.particles.length>96||!Array.isArray(s.events)||s.events.length>256||!Array.isArray(s.hits)||s.hits.length>480||!Array.isArray(s.completed)||s.completed.length>12||!Array.isArray(s.exitSamples)||s.exitSamples.length>128)throw new Error('Invalid beam history');
        const species=(n:number)=>integer(n)&&n<3,state=(q:BeamState)=>point(q)&&[q.vx,q.vy,q.energy,q.work,q.ey,q.b].every(Number.isFinite)&&typeof q.active==='boolean';
        if(s.particles.some(p=>!point(p)||![p.vx,p.vy,p.mass,p.charge,p.age,p.energy0,p.work,p.sample].every(Number.isFinite)||!(p.mass>0)||p.age<0||p.age>12+1e-8||!integer(p.id)||!integer(p.epoch)||!species(p.species)||typeof p.filtered!=='boolean'||!Array.isArray(p.trail)||p.trail.length>180||p.trail.some(q=>!point(q)))||new Set(s.particles.map(p=>p.id)).size!==s.particles.length||
            s.events.some((e,i)=>!point(e.point)||!state(e.before)||!state(e.after)||!Number.isFinite(e.time)||e.time<0||e.time>s.time+1e-8||i>0&&e.time<s.events[i-1].time||!integer(e.particleId)||!integer(e.epoch)||!species(e.species)||!(e.mass>0)||![e.charge,e.energy0].every(Number.isFinite)||!['emission','field','slit','detected','absorbed','escaped'].includes(e.type)||typeof e.label!=='string'||e.label.length>100)||
            s.hits.some(h=>![h.y,h.time,h.speed,h.mass].every(Number.isFinite)||!species(h.species)||!integer(h.particleId))||s.completed.some(c=>!species(c.species)||!Array.isArray(c.points)||c.points.length>180||c.points.some(q=>!point(q)))||s.exitSamples.some(q=>!point(q)||!species(q.species)))throw new Error('Invalid beam geometry');
        for(const key of ['launch','magnetic','electric','spread','charge'])if(s.values[key]!==undefined&&(typeof s.values[key]!=='number'||!Number.isFinite(s.values[key])))throw new Error('Invalid beam conditions');
        Object.assign(this,{time:s.time,emitted:s.emitted,detected:s.detected,absorbed:s.absorbed,escaped:s.escaped,passed:s.passed,epoch:s.epoch,magneticError:s.magneticError,workError:s.workError,emitClock:s.emitClock,sequence:s.sequence,eventRevision:s.eventRevision,values:s.values});
        for(const key of ['particles','hits','completed','exitSamples','events'] as const)this[key].splice(0,this[key].length,...s[key] as never[]);
    }
}
