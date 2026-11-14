import type { ParameterValues } from '../../../parameters/ParameterSchema';
import type { ExhibitSimulation } from '../../../templates/SimulationExhibitSpec';
import type { Point } from '../../../animation/ExperimentScene';
import { copyData,positiveRoot,rk4,type MotionEvent } from '../shared/MotionScenario';

export type MotionChainKind='belt-spring'|'sliding-board'|'loop-release'|'projectile-catch';
export const CHAIN_GRAVITY=9.81;
export const CHAIN_RADIUS=.14;
export const catchRail={a:{x:-.2,y:-.35},b:{x:4.4,y:-1.9}};
export class MotionChainModel implements ExhibitSimulation {
    time=0;elapsed=0;trial=1;phase='';finished=false;endElapsed=0;
    x=0;y=0;vx=0;vy=0;s=0;v=0;theta=0;omega=0;boardX=-1.3;boardV=0;
    heat=0;work=0;springEnergy=0;normal=0;impactLoss=0;initialEnergy=0;initialMomentum=0;
    detach:Point|null=null;lastEvent='';eventAt=-Infinity;
    readonly trail:Point[]=[];
    events:MotionEvent[]=[];beltTravel=0;
    readonly history:{time:number;k:number;u:number;elastic:number;heat:number;work:number;v:number;vx:number;boardV:number;normal:number}[]=[];
    private sampleClock=0;
    values:Readonly<ParameterValues>;
    constructor(readonly kind:MotionChainKind,values:Readonly<ParameterValues>){this.values={...values};this.reset();}
    n(key:string,fallback:number):number {const v=this.values[key];return typeof v==='number'&&Number.isFinite(v)?v:fallback;}
    get repeat():boolean{return this.values.repeat!==false;}
    get boardMass():number{return this.n('mass',3);}
    get slope():number{return this.n('incline',20)*Math.PI/180;}
    get boardWidth():number{return this.n('travel',3.1)+.9;}
    get beltSpeed():number{return this.n('belt',3.5)*(this.values.direction==='reverse'||this.values.direction==='switch'&&this.elapsed>=7?-1:1);}
    get rail():typeof catchRail{const offset=this.n('railAngle',0)*Math.PI/180,c=Math.cos(offset),sn=Math.sin(offset),dx=catchRail.b.x-catchRail.a.x,dy=catchRail.b.y-catchRail.a.y;
        const a={x:catchRail.a.x+this.n('target',0),y:catchRail.a.y};return{a,b:{x:a.x+dx*c-dy*sn,y:a.y+dx*sn+dy*c}};}
    get position():Point{return{x:this.x,y:this.y};}
    configure(values:Readonly<ParameterValues>,key:string):void {
        this.values={...values};if(key==='repeat')return;
        this.trial++;this.beginTrial();this.lastEvent='参数更新 · 重新释放';this.eventAt=this.time;
    }
    reset():void{this.time=0;this.trial=1;this.events=[];this.beginTrial();}
    capture():unknown{return copyData(Object.fromEntries(['time','elapsed','trial','phase','finished','endElapsed','x','y','vx','vy','s','v','theta','omega','boardX','boardV','heat','work','springEnergy','normal','impactLoss','initialEnergy','initialMomentum','detach','lastEvent','eventAt','trail','history','sampleClock','values','events','beltTravel'].map(k=>[k,(this as unknown as Record<string,unknown>)[k]])));}
    restore(value:unknown):void{const data=copyData(value) as Record<string,unknown>;for(const[k,v]of Object.entries(data)){
        if(k==='trail'||k==='history'){const a=(this as unknown as Record<string,unknown[]>)[k];a.splice(0,a.length,...v as unknown[]);}else(this as unknown as Record<string,unknown>)[k]=v;}}
    private event(text:string,offset=0,before:Record<string,number>={},after:Record<string,number>={}):void{this.lastEvent=text;this.eventAt=this.time+offset;
        this.events.push({time:this.eventAt,trial:this.trial,label:text,before,after:{x:this.x,y:this.y,vx:this.vx,vy:this.vy,boardV:this.boardV,normal:this.normal,...after}});if(this.events.length>256)this.events.shift();}
    private beginTrial():void {
        this.elapsed=0;this.finished=false;this.endElapsed=0;this.heat=0;this.work=0;this.impactLoss=0;
        this.springEnergy=0;this.detach=null;this.trail.length=0;this.history.length=0;this.sampleClock=0;
        this.lastEvent='释放初态';this.eventAt=this.time;this.beltTravel=0;
        if(this.kind==='belt-spring'){this.s=.55;this.v=0;this.phase='传送带加速';this.beltPosition();}
        else if(this.kind==='sliding-board'){
            this.x=-2.5;this.y=.42;this.vx=this.n('launch',4.5);this.vy=0;this.boardX=-3.3+this.boardWidth/2;this.boardV=0;this.phase='相对滑动';
        }else if(this.kind==='loop-release'){
            this.theta=0;this.omega=this.n('launch',7.1)/1.7;this.phase='轨道约束';this.loopPosition();
            this.normal=this.vx*this.vx/1.7+CHAIN_GRAVITY;
        }else{
            const a=this.n('angle',20)*Math.PI/180,v=this.n('launch',7.8);
            this.x=-4.6;this.y=.8;this.vx=v*Math.cos(a);this.vy=v*Math.sin(a);this.phase='自由飞行';
        }
        this.initialEnergy=this.energy().total;this.initialMomentum=this.vx+this.boardMass*this.boardV;
        this.event('释放初态');
        this.sample();
    }
    step(dt:number):void {
        if(!(dt>=0&&dt<=1/120+1e-12))throw new Error('Motion chains require a fixed step <= 1/120 s');
        this.time+=dt;
        if(this.finished){
            this.endElapsed+=dt;if(this.repeat&&this.endElapsed>=.55){this.trial++;this.beginTrial();}return;
        }
        this.elapsed+=dt;
        if(this.kind==='belt-spring')this.beltStep(dt);
        else if(this.kind==='sliding-board')this.boardStep(dt);
        else if(this.kind==='loop-release')this.loopStep(dt);
        else this.projectileStep(dt);
        this.sampleClock+=dt;if(this.sampleClock>=1/60){this.sampleClock%=1/60;this.sample();}
    }
    energy():{k:number;u:number;elastic:number;total:number} {
        const k=.5*(this.vx*this.vx+this.vy*this.vy)+(this.kind==='sliding-board'?.5*this.boardMass*this.boardV*this.boardV:0);
        const u=this.kind==='sliding-board'?CHAIN_GRAVITY*(this.y-.42):CHAIN_GRAVITY*(this.y+3.2);
        return{k,u,elastic:this.springEnergy,total:k+u+this.springEnergy};
    }
    get balanceError():number{return(this.energy().total+this.heat-this.work-this.initialEnergy)/Math.max(1,this.initialEnergy);}
    private finish(text:string):void{if(this.finished)return;this.finished=true;this.phase='本轮收集';this.event(text);}
    private sample():void {
        this.trail.push(this.position);if(this.trail.length>280)this.trail.shift();
        const e=this.energy();this.history.push({time:this.elapsed,k:e.k,u:e.u,elastic:e.elastic,heat:this.heat,work:this.work,
            v:Math.hypot(this.vx,this.vy),vx:this.vx,boardV:this.boardV,normal:this.normal});
        if(this.history.length>480)this.history.shift();
    }
    private beltPosition():void{
        const a=this.slope,tx=Math.cos(a),ty=-Math.sin(a);this.x=-4.65+tx*this.s+Math.sin(a)*CHAIN_RADIUS;
        this.y=2.05+ty*this.s+Math.cos(a)*CHAIN_RADIUS;this.vx=tx*this.v;this.vy=ty*this.v;
        this.springEnergy=.5*this.n('stiffness',14)*Math.max(0,this.s-7.15)**2;
    }
    private beltStep(dt:number):void {
        const g=CHAIN_GRAVITY,a=this.slope,belt=this.beltSpeed,limit=this.n('friction',.22)*g*Math.cos(a);this.beltTravel+=belt*dt;
        const relative=this.v-belt,onBelt=this.s<2.65;
        let f=onBelt?-Math.sign(relative)*limit:0;
        if(onBelt&&Math.abs(relative)<limit*dt&&g*Math.sin(a)<=limit)f=-g*Math.sin(a);
        const k=this.n('stiffness',14),force=(s:number)=>g*Math.sin(a)-k*Math.max(0,s-7.15)+f;
        const oldV=this.v,acc=force(this.s),newS=this.s+this.v*dt+.5*acc*dt*dt;
        this.v+=.5*(acc+force(newS))*dt;this.s=newS;
        this.work+=f*belt*dt;this.heat+=Math.max(0,f*(belt-(oldV+this.v)/2)*dt);
        if(this.s<0){this.s=-this.s;this.v=Math.abs(this.v);this.event('导向端反射');}
        if(this.s>9.65){this.s=19.3-this.s;this.v=-Math.abs(this.v);this.event('末端限位反射');}
        const next=this.s>7.15?'弹簧储能 / 释放':this.s<2.65?'传送带摩擦驱动':'光滑斜面滑行';
        if(next!==this.phase)this.event(next);this.phase=next;this.beltPosition();
        if(this.elapsed>=14)this.finish('14 s 试验结束 · 释放器准备下一轮');
    }
    private boardStep(dt:number):void {
        if(this.phase==='滑出木板'){
            this.x+=this.vx*dt;this.y+=this.vy*dt-.5*CHAIN_GRAVITY*dt*dt;this.vy-=CHAIN_GRAVITY*dt;this.boardX+=this.boardV*dt;
            if(this.y<-2.2)this.finish('滑块落入收集区');return;
        }
        const relative=this.vx-this.boardV,mu=this.n('friction',.25),a=mu*CHAIN_GRAVITY,m=this.boardMass;
        const commonTime=a>0?Math.abs(relative)/(a*(1+1/m)):Infinity;
        const edge=this.boardWidth/2-.1,local=this.x-this.boardX,arel=-Math.sign(relative)*a*(1+1/m);
        const edgeTime=relative>1e-8?positiveRoot(.5*arel,relative,local-edge,Math.min(dt,commonTime)):null;
        const h=Math.min(dt,commonTime,edgeTime??Infinity);
        const ax=-Math.sign(relative)*a,ab=-ax/m,oldK=.5*this.vx*this.vx+.5*m*this.boardV*this.boardV;
        this.x+=this.vx*h+.5*ax*h*h;this.boardX+=this.boardV*h+.5*ab*h*h;
        this.vx+=ax*h;this.boardV+=ab*h;
        const leaving=edgeTime!==null&&edgeTime<commonTime-1e-5;
        if(h<dt&&!leaving){const before={vx:this.vx,boardV:this.boardV},common=(this.vx+m*this.boardV)/(1+m);this.vx=common;this.boardV=common;
            if(this.phase!=='共同匀速'){this.phase='共同匀速';this.event('共同匀速',-(dt-h),before);}
            this.x+=common*(dt-h);this.boardX+=common*(dt-h);}
        this.heat+=Math.max(0,oldK-.5*this.vx*this.vx-.5*m*this.boardV*this.boardV);
        const now=Math.abs(this.vx-this.boardV)<1e-7?'共同匀速':'相对滑动';
        if(now!==this.phase)this.event(now);this.phase=now;
        if(leaving){this.phase='滑出木板';this.event('失去支撑，进入自由落体',-(dt-h));const rest=dt-h;
            this.x+=this.vx*rest;this.y-=.5*CHAIN_GRAVITY*rest*rest;this.vy=-CHAIN_GRAVITY*rest;this.boardX+=this.boardV*rest;}
        if(this.boardX+this.boardWidth/2>5||this.elapsed>7)this.finish('到达观察区终点 · 明确重新释放');
    }
    private loopPosition():void {
        const r=1.7;this.x=-.5+r*Math.sin(this.theta);this.y=.1-r*Math.cos(this.theta);
        this.vx=r*this.omega*Math.cos(this.theta);this.vy=r*this.omega*Math.sin(this.theta);
        this.normal=r*this.omega*this.omega+CHAIN_GRAVITY*Math.cos(this.theta);
    }
    private loopStep(dt:number):void {
        if(this.phase==='脱离后飞行'){
            this.x+=this.vx*dt;this.y+=this.vy*dt-.5*CHAIN_GRAVITY*dt*dt;this.vy-=CHAIN_GRAVITY*dt;
            if(this.y<-2.65||Math.abs(this.x)>5.1)this.finish('离轨抛体已到收集边界');return;
        }
        const oldA=this.theta,oldW=this.omega,oldN=this.normal,g=CHAIN_GRAVITY,r=1.7;
        const pose=(h:number)=>rk4([oldA,oldW],h,([a,w])=>[w,-g/r*Math.sin(a)]);
        [this.theta,this.omega]=pose(dt);this.loopPosition();
        if(this.normal<0&&oldN>=0){
            let lo=0,hi=dt;for(let i=0;i<28;i++){const mid=(lo+hi)/2,[a,w]=pose(mid);if(r*w*w+g*Math.cos(a)>=0)lo=mid;else hi=mid;}
            const hit=(lo+hi)/2;[this.theta,this.omega]=pose(hit);
            const v2=this.n('launch',7.1)**2-2*g*r*(1-Math.cos(this.theta));
            this.omega=Math.sign(oldW)*Math.sqrt(Math.max(0,v2))/r;this.loopPosition();this.normal=0;
            const rest=dt-hit;this.phase='脱离后飞行';this.detach=this.position;this.event('N = 0，轨道不再能提供拉力',-rest,{vx:this.vx,vy:this.vy,normal:0});
            this.x+=this.vx*rest;this.y+=this.vy*rest-.5*g*rest*rest;this.vy-=g*rest;
        }else if(oldW>0&&this.omega<0){
            let lo=0,hi=dt;for(let i=0;i<28;i++){const mid=(lo+hi)/2;if(pose(mid)[1]>0)lo=mid;else hi=mid;}const hit=(lo+hi)/2,[a]=pose(hit);
            this.event('上摆返回，未离轨',-(dt-hit),{}, {x:-.5+r*Math.sin(a),y:.1-r*Math.cos(a),vx:0,vy:0,normal:g*Math.cos(a)});
        }else if(Math.floor((oldA-Math.PI)/(2*Math.PI))<Math.floor((this.theta-Math.PI)/(2*Math.PI))){
            const target=Math.PI+2*Math.PI*Math.floor((this.theta-Math.PI)/(2*Math.PI));let lo=0,hi=dt;for(let i=0;i<28;i++){const mid=(lo+hi)/2;if(pose(mid)[0]<target)lo=mid;else hi=mid;}const hit=(lo+hi)/2,[a,w]=pose(hit);
            this.event('越过最高点，支持力仍非负',-(dt-hit),{}, {x:-.5+r*Math.sin(a),y:.1-r*Math.cos(a),vx:r*w*Math.cos(a),vy:r*w*Math.sin(a),normal:r*w*w-g});
        }
        if(!this.repeat&&this.elapsed>=12)this.finish('12 s 观察结束');
    }
    private projectileStep(dt:number):void {
        const a=this.rail.a,b=this.rail.b,len=Math.hypot(b.x-a.x,b.y-a.y),tx=(b.x-a.x)/len,ty=(b.y-a.y)/len,nx=-ty,ny=tx;
        if(this.phase==='接轨滑行'){
            const ac=-CHAIN_GRAVITY*ty;this.s+=this.v*dt+.5*ac*dt*dt;this.v+=ac*dt;
            this.x=a.x+tx*this.s+nx*CHAIN_RADIUS;this.y=a.y+ty*this.s+ny*CHAIN_RADIUS;this.vx=tx*this.v;this.vy=ty*this.v;
            if(this.s>len)this.finish('滑入末端收集器');return;
        }
        const d0=(this.x-a.x)*nx+(this.y-a.y)*ny-CHAIN_RADIUS,vn0=this.vx*nx+this.vy*ny,
            hit=d0>=-1e-9?(Math.abs(d0)<1e-10&&vn0<0?0:positiveRoot(-.5*CHAIN_GRAVITY*ny,vn0,d0,dt)):null,
            at=hit===null?null:{x:this.x+this.vx*hit,y:this.y+this.vy*hit-.5*CHAIN_GRAVITY*hit*hit},along=at?(at.x-a.x)*tx+(at.y-a.y)*ty:NaN;
        if(hit!==null&&at&&along>=0&&along<=len){
            this.x=at.x;this.y=at.y;this.vy-=CHAIN_GRAVITY*hit;const before={vx:this.vx,vy:this.vy};
            this.s=along;this.v=this.vx*tx+this.vy*ty;const vn=this.vx*nx+this.vy*ny;this.impactLoss=.5*vn*vn;this.heat+=this.impactLoss;
            this.x=a.x+tx*along+nx*CHAIN_RADIUS;this.y=a.y+ty*along+ny*CHAIN_RADIUS;this.vx=tx*this.v;this.vy=ty*this.v;this.phase='接轨滑行';
            const rest=dt-hit;this.event('接轨：切向速度保留，法向动能耗散',-rest,before);const ac=-CHAIN_GRAVITY*ty;
            this.s+=this.v*rest+.5*ac*rest*rest;this.v+=ac*rest;this.x=a.x+tx*this.s+nx*CHAIN_RADIUS;this.y=a.y+ty*this.s+ny*CHAIN_RADIUS;this.vx=tx*this.v;this.vy=ty*this.v;
            if(this.s>len)this.finish('滑入末端收集器');
        }else{this.x+=this.vx*dt;this.y+=this.vy*dt-.5*CHAIN_GRAVITY*dt*dt;this.vy-=CHAIN_GRAVITY*dt;}
        if(!this.finished&&this.phase!=='接轨滑行'&&(this.y<-2.65||this.x>5.1))this.finish('未接入轨道 · 落入下方收集区');
    }
}
