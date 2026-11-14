import { collideDiscs, pendulumImpulse, reflectMovingBoundary, type ContactParticle } from '../../../animation/PlanarContacts';
import { closestOnSegment } from '../../../animation/SweptContacts';
import type { Point } from '../../../animation/ExperimentScene';
import type { ParameterValues } from '../../../parameters/ParameterSchema';
import type { ExhibitSimulation } from '../../../templates/SimulationExhibitSpec';
import {contactAudit,type ContactSnapshotData} from '../../../animation/ContactKinematics';
import {clonePlainData} from '../../../parameters/PlainData';

export type CollisionDeviceKind='peg-array'|'rotating-paddle'|'impact-pendulum'|'piston-chamber';
export interface ApparatusParticle extends ContactParticle {id:number;trail:Point[]}
export interface ApparatusContact extends Point {time:number;speed:number;impulse:number;kind:string;width:number;bodyId:number;otherId?:number;snapshot:ContactSnapshotData;
    angular?:{before:number;after:number;inertia:number;cross:number}}
export class CollisionDeviceModel implements ExhibitSimulation {
    time=0;impacts=0;work=0;heat=0;initialEnergy=0;theta=.12;omega=0;drivePhase=0;
    readonly pivot={x:0,y:2.15};readonly length=1.85;readonly bobRadius=.32;readonly bobMass=3;
    readonly particles:ApparatusParticle[]=[];
    readonly pegs:Point[]=[];
    readonly contacts:ApparatusContact[]=[];
    readonly events:{time:number;label:string}[]=[];
    readonly history:{time:number;total:number;expected:number;balls:number;pendulum:number}[]=[];
    private sampleClock=0;
    values:Readonly<ParameterValues>;
    constructor(readonly kind:CollisionDeviceKind,values:Readonly<ParameterValues>){this.values={...values};this.reset();}
    n(key:string,fallback:number):number {const v=this.values[key];return typeof v==='number'&&Number.isFinite(v)?v:fallback;}
    get restitution():number{return this.n('restitution',1);}
    get gravity():number{return this.kind==='impact-pendulum'?9.81:0;}
    get right():number{return this.kind==='piston-chamber'?3.9+this.n('amplitude',.6)*Math.cos(this.drivePhase):4.8;}
    get wallSpeed():number{return-this.n('amplitude',.6)*this.n('motor',1.1)*Math.sin(this.drivePhase);}
    get bob():Point{return{x:this.pivot.x+this.length*Math.sin(this.theta),y:this.pivot.y-this.length*Math.cos(this.theta)};}
    configure(values:Readonly<ParameterValues>,key:string):void {
        this.values={...values};
        if(key==='count'||key==='launch'||key==='amplitude'||key==='preset')this.reset();
    }
    reset():void {
        this.time=0;this.impacts=0;this.work=0;this.heat=0;this.theta=.12;this.omega=0;this.drivePhase=0;this.sampleClock=0;
        this.particles.length=0;this.contacts.length=0;this.events.length=0;this.history.length=0;this.pegs.length=0;
        let seed=82517;
        const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
        const count=Math.round(this.n('count',12)),launch=this.n('launch',3.6);
        for(let i=0;i<count;i++){
            const pendulum=this.kind==='impact-pendulum',angle=(random()-.5)*(pendulum?.6:1.9);
            // Start the gravity exhibit on both sides of the bob so its defining contact is visible early.
            // This only selects initial conditions; subsequent motion has no relaunch or hidden forcing.
            const x=pendulum?(i%2?1:-1)*(1.1+Math.floor(i/2)%3*1.25):-4.35+(i%2)*.45;
            this.particles.push({id:i,x,y:pendulum?.65-Math.floor(i/6)*.85:-1.95+Math.floor(i/2)*.45,
                vx:launch*Math.cos(angle)*(pendulum&&x>0?-1:1),vy:launch*Math.sin(angle),mass:1,radius:.13,trail:[]});
        }
        if(this.kind==='peg-array')for(let row=0;row<3;row++)for(let col=0;col<4;col++)this.pegs.push({
            x:-1.8+col*1.6+(row%2)*.55,y:-1.45+row*1.45});
        this.initialEnergy=this.energy().total;this.sample();
    }
    energy():{total:number;balls:number;pendulum:number} {
        const balls=this.particles.reduce((sum,p)=>sum+.5*p.mass*(p.vx*p.vx+p.vy*p.vy)+p.mass*this.gravity*(p.y+2.4),0);
        const pendulum=this.kind==='impact-pendulum'?.5*this.bobMass*this.length*this.length*this.omega*this.omega+
            this.bobMass*9.81*this.length*(1-Math.cos(this.theta)):0;
        return{balls,pendulum,total:balls+pendulum};
    }
    get balanceError():number{return(this.energy().total-this.initialEnergy-this.work+this.heat)/Math.max(1,this.initialEnergy);}
    get eventsRevision():number{return this.impacts;}
    capture(){return clonePlainData({version:1,kind:this.kind,time:this.time,impacts:this.impacts,work:this.work,heat:this.heat,initialEnergy:this.initialEnergy,
        theta:this.theta,omega:this.omega,drivePhase:this.drivePhase,sampleClock:this.sampleClock,values:this.values,particles:this.particles,pegs:this.pegs,contacts:this.contacts,events:this.events,history:this.history});}
    restore(raw:unknown):void{const d=clonePlainData(raw) as ReturnType<CollisionDeviceModel['capture']>;
        if(!d||d.version!==1||d.kind!==this.kind||![d.time,d.impacts,d.work,d.heat,d.initialEnergy,d.theta,d.omega,d.drivePhase,d.sampleClock].every(Number.isFinite)||d.time<0||!Number.isInteger(d.impacts)||d.impacts<0||d.initialEnergy<=0||d.heat<0||!d.values||typeof d.values!=='object')throw new Error('Invalid collision checkpoint');
        if(!Array.isArray(d.particles)||d.particles.length<4||d.particles.length>18||d.particles.some(p=>!p||![p.x,p.y,p.vx,p.vy,p.mass,p.radius,p.id].every(Number.isFinite)||p.mass<=0||p.radius<=0||!Number.isInteger(p.id)||p.id<0||p.id>17||!Array.isArray(p.trail)||p.trail.length>100||p.trail.some(q=>![q.x,q.y].every(Number.isFinite)))||new Set(d.particles.map(p=>p.id)).size!==d.particles.length)throw new Error('Invalid collision particles');
        if(!Array.isArray(d.contacts)||d.contacts.length>240||!Array.isArray(d.history)||d.history.length>600||!Array.isArray(d.events)||d.events.length>256||!Array.isArray(d.pegs)||d.pegs.length>12)throw new Error('Invalid collision observations');
        for(const[k,v]of Object.entries(d.values))if(!['number','string','boolean'].includes(typeof v)||(['count','launch','motor','amplitude','restitution'].includes(k)&&typeof v!=='number'))throw new Error('Invalid collision parameters');
        if((typeof d.values.count==='number'&&(!Number.isInteger(d.values.count)||d.values.count<4||d.values.count>18))||(typeof d.values.restitution==='number'&&(d.values.restitution<0||d.values.restitution>1))||(typeof d.values.motor==='number'&&(d.values.motor<0||d.values.motor>4))||(typeof d.values.amplitude==='number'&&(d.values.amplitude<0||d.values.amplitude>1))||d.sampleClock<0||d.sampleClock>1/60+1e-8)throw new Error('Invalid collision physical range');
        for(const c of d.contacts){if(![c.time,c.x,c.y,c.width,c.speed,c.impulse,c.bodyId].every(Number.isFinite)||!Number.isInteger(c.bodyId)||!d.particles.some(p=>p.id===c.bodyId)||!['wall','piston','peg','paddle','pendulum','disc'].includes(c.kind))throw new Error('Invalid collision contact');contactAudit(c.snapshot);
            if(c.angular&&![c.angular.before,c.angular.after,c.angular.inertia,c.angular.cross].every(Number.isFinite))throw new Error('Invalid angular impulse');}
        for(const e of d.events)if(!Number.isFinite(e.time)||typeof e.label!=='string'||e.label.length>80)throw new Error('Invalid collision event');
        if(d.history.some(h=>!h||![h.time,h.total,h.expected,h.balls,h.pendulum].every(Number.isFinite))||d.pegs.some(p=>![p.x,p.y].every(Number.isFinite)))throw new Error('Invalid collision history');
        for(const key of ['time','impacts','work','heat','initialEnergy','theta','omega','drivePhase','sampleClock','values'] as const)(this as unknown as Record<string,unknown>)[key]=d[key];
        this.particles.splice(0,this.particles.length,...d.particles);this.pegs.splice(0,this.pegs.length,...d.pegs);this.contacts.splice(0,this.contacts.length,...d.contacts);this.events.splice(0,this.events.length,...d.events);this.history.splice(0,this.history.length,...d.history);
    }
    step(dt:number):void {
        if(!(dt>=0&&dt<=1/120+1e-12))throw new Error('Collision devices require a fixed step <= 1/120 s');
        const speed=Math.max(1,...this.particles.map(p=>Math.hypot(p.vx,p.vy)),Math.abs(this.n('motor',1.1))*2.3);
        const steps=Math.max(1,Math.ceil(speed*dt/.045));
        if(steps>128)throw new Error('Contact traversal budget exceeded');
        for(let i=0;i<steps;i++)this.advance(dt/steps);
    }
    private advance(h:number):void {
        this.time+=h;
        this.drivePhase+=this.n('motor',1.1)*h;
        if(this.kind==='impact-pendulum'){
            this.omega-=9.81/this.length*Math.sin(this.theta)*h/2;this.theta+=this.omega*h;
            this.omega-=9.81/this.length*Math.sin(this.theta)*h/2;
        }
        for(const p of this.particles){
            p.x+=p.vx*h;
            if(this.gravity){
                // Resolve gravity-wall impact at its actual time; projecting an overshot ball upward adds false energy.
                let rest=h;
                for(let event=0;rest>1e-12&&event<8;event++){
                    const floor=-2.4+p.radius,ceiling=2.4-p.radius,g=this.gravity;
                    const floorTime=(p.vy+Math.sqrt(Math.max(0,p.vy*p.vy+2*g*Math.max(0,p.y-floor))))/g;
                    const disc=p.vy*p.vy-2*g*(ceiling-p.y);
                    const topTime=p.vy>0&&disc>=0?(p.vy-Math.sqrt(disc))/g:Infinity;
                    const t=Math.min(floorTime,topTime);
                    if(t>rest||t<0){p.y+=p.vy*rest-.5*g*rest*rest;p.vy-=g*rest;rest=0;break;}
                    p.y+=p.vy*t-.5*g*t*t;p.vy-=g*t;rest-=t;
                    p.y=topTime<floorTime?ceiling:floor;this.hit(p,0,topTime<floorTime?-1:1,0,0,'wall',-rest,{x:p.x-p.vx*rest,y:p.y},true);
                    if(rest>0&&Math.abs(p.vy)<1e-5&&p.y===floor){p.vy=0;rest=0;}
                }
            }else p.y+=p.vy*h;
            if(p.x< -4.8+p.radius){p.x=-4.8+p.radius;this.hit(p,1,0,0,0,'wall');}
            if(p.x>this.right-p.radius){p.x=this.right-p.radius;this.hit(p,-1,0,
                this.kind==='piston-chamber'?this.wallSpeed:0,0,this.kind==='piston-chamber'?'piston':'wall');}
            if(p.y< -2.4+p.radius){p.y=-2.4+p.radius;this.hit(p,0,1,0,0,'wall');}
            if(p.y>2.4-p.radius){p.y=2.4-p.radius;this.hit(p,0,-1,0,0,'wall');}
            for(const peg of this.pegs){
                const dx=p.x-peg.x,dy=p.y-peg.y,d=Math.hypot(dx,dy),r=.28+p.radius;
                if(d<r&&d>1e-9){p.x=peg.x+dx/d*r;p.y=peg.y+dy/d*r;this.hit(p,dx/d,dy/d,0,0,'peg');}
            }
            if(this.kind==='rotating-paddle'){
                const angle=this.drivePhase,ux=Math.cos(angle),uy=Math.sin(angle);
                const q=closestOnSegment(p,{x:-2.05*ux,y:.1-2.05*uy},{x:2.05*ux,y:.1+2.05*uy}),qx=q.x,qy=q.y;
                const dx=p.x-qx,dy=p.y-qy,d=Math.hypot(dx,dy),r=p.radius+.055;
                if(d<r&&d>1e-9){p.x=qx+dx/d*r;p.y=qy+dy/d*r;
                    this.hit(p,dx/d,dy/d,-this.n('motor',1.1)*(qy-.1),this.n('motor',1.1)*qx,'paddle');}
            }
            if(this.kind==='impact-pendulum'){
                const beforeVelocity={x:p.vx,y:p.vy},oldOmega=this.omega,bob=this.bob,dx=p.x-bob.x,dy=p.y-bob.y,d=Math.hypot(dx,dy),normal={x:dx/d,y:dy/d},rx=bob.x-this.pivot.x,ry=bob.y-this.pivot.y;
                const before=.5*p.mass*(p.vx*p.vx+p.vy*p.vy)+.5*this.bobMass*this.length*this.length*this.omega*this.omega;
                const result=pendulumImpulse(p,this.pivot,this.length,this.theta,this.omega,this.bobMass,this.bobRadius,this.restitution);
                this.omega=result.omega;
                if(result.impulse){
                    const after=.5*p.mass*(p.vx*p.vx+p.vy*p.vy)+.5*this.bobMass*this.length*this.length*this.omega*this.omega;
                    const heat=Math.max(0,before-after),snapshot:ContactSnapshotData={point:{x:p.x-normal.x*p.radius,y:p.y-normal.y*p.radius},normal,before:beforeVelocity,after:{x:p.vx,y:p.vy},
                        counterpartBefore:{x:-oldOmega*ry,y:oldOmega*rx},counterpartAfter:{x:-this.omega*ry,y:this.omega*rx},mass:p.mass,impulse:result.impulse,restitution:this.restitution,
                        kineticBefore:before,kineticAfter:after,heat,work:0,time:this.time,exactTime:false};
                    this.heat+=heat;this.record(p.id,'pendulum',result.impulse,Math.hypot(p.vx,p.vy),snapshot,undefined,{before:oldOmega,after:this.omega,inertia:this.bobMass*this.length*this.length,cross:rx*normal.y-ry*normal.x});
                }
            }
        }
        for(let i=0;i<this.particles.length;i++)for(let j=i+1;j<this.particles.length;j++){
            const a=this.particles[i],b=this.particles[j],before=.5*(a.mass*(a.vx*a.vx+a.vy*a.vy)+b.mass*(b.vx*b.vx+b.vy*b.vy)),av={x:a.vx,y:a.vy},bv={x:b.vx,y:b.vy},dx=a.x-b.x,dy=a.y-b.y,d=Math.hypot(dx,dy),normal={x:dx/d,y:dy/d};
            const impulse=collideDiscs(a,b,this.restitution);
            if(impulse){const after=.5*(a.mass*(a.vx*a.vx+a.vy*a.vy)+b.mass*(b.vx*b.vx+b.vy*b.vy)),heat=Math.max(0,before-after);this.heat+=heat;
                this.record(a.id,'disc',impulse,Math.hypot(a.vx-b.vx,a.vy-b.vy),{point:{x:a.x-normal.x*a.radius,y:a.y-normal.y*a.radius},normal,before:av,after:{x:a.vx,y:a.vy},counterpartBefore:bv,counterpartAfter:{x:b.vx,y:b.vy},mass:a.mass,
                    impulse,restitution:this.restitution,kineticBefore:before,kineticAfter:after,heat,work:0,time:this.time,exactTime:false},b.id);}
        }
        this.sampleClock+=h;if(this.sampleClock>=1/60){this.sampleClock%=1/60;this.sample();}
    }
    private hit(p:ApparatusParticle,nx:number,ny:number,wx:number,wy:number,kind:string,offset=0,at?:Point,exactTime=false):void {
        const vn=(p.vx-wx)*nx+(p.vy-wy)*ny;if(vn>=0)return;
        const before={x:p.vx,y:p.vy},kineticBefore=.5*p.mass*(p.vx*p.vx+p.vy*p.vy);
        const loss=.5*p.mass*(1-this.restitution*this.restitution)*vn*vn;
        const delta=reflectMovingBoundary(p,nx,ny,wx,wy,this.restitution);
        this.heat+=loss;if(wx||wy)this.work+=delta+loss;
        const impulse=-(1+this.restitution)*vn*p.mass,center=at??p;
        this.record(p.id,kind,impulse,-vn,{point:{x:center.x-nx*p.radius,y:center.y-ny*p.radius},normal:{x:nx,y:ny},before,after:{x:p.vx,y:p.vy},counterpartBefore:{x:wx,y:wy},counterpartAfter:{x:wx,y:wy},mass:p.mass,impulse,restitution:this.restitution,
            kineticBefore,kineticAfter:kineticBefore+delta,heat:loss,work:wx||wy?delta+loss:0,time:this.time+offset,exactTime});
    }
    private record(bodyId:number,kind:string,impulse:number,speed:number,snapshot:ContactSnapshotData,otherId?:number,angular?:ApparatusContact['angular']):void {
        this.impacts++;const contact={x:snapshot.point.x,y:snapshot.point.y,time:snapshot.time,impulse,speed,kind,width:this.right+4.8,bodyId,snapshot,...(otherId===undefined?{}:{otherId}),...(angular?{angular}:{})};
        let at=this.contacts.length;while(at>0&&this.contacts[at-1].time>snapshot.time)at--;this.contacts.splice(at,0,contact);
        const event={time:snapshot.time,label:({wall:'固定平壁',peg:'固定障碍',paddle:'电机拨片',pendulum:'摆锤',piston:'运动活塞',disc:'球—球'} as Record<string,string>)[kind]+'接触'};
        at=this.events.length;while(at>0&&this.events[at-1].time>event.time)at--;this.events.splice(at,0,event);if(this.events.length>256)this.events.shift();
        if(this.contacts.length>240)this.contacts.shift();
    }
    private sample():void {
        for(const p of this.particles){p.trail.push({x:p.x,y:p.y});if(p.trail.length>100)p.trail.shift();}
        const e=this.energy();this.history.push({time:this.time,total:e.total/Math.max(1,this.initialEnergy),
            expected:(this.initialEnergy+this.work-this.heat)/Math.max(1,this.initialEnergy),
            balls:e.balls/Math.max(1,this.initialEnergy),pendulum:e.pendulum/Math.max(1,this.initialEnergy)});
        if(this.history.length>600)this.history.shift();
    }
}
