import { MOTION_G as g, MotionScenario, rk4 } from '../shared/MotionScenario';
import type { ParameterValues } from '../../../parameters/ParameterSchema';
export class DrivenMotionModel extends MotionScenario {
    constructor(readonly kind:'impact-oscillator'|'variable-length-swing',v:Readonly<ParameterValues>){super(v);this.reset();}
    length(t=this.elapsed):{l:number;dl:number;ddl:number}{
        const a=this.n('amplitude',.06),w=this.n('frequency',4.6),p=this.n('phase',0)*Math.PI*2,z=w*t+p;
        return{l:1.8*(1+a*Math.sin(z)),dl:1.8*a*w*Math.cos(z),ddl:-1.8*a*w*w*Math.sin(z)};
    }
    protected initialize():void{
        this.phase=this.kind==='impact-oscillator'?'周期外力驱动，遇挡块碰撞':'连续变长驱动，绳保持绷紧';
        this.state={x:this.kind==='impact-oscillator'?-.8:0,y:0,v:0,vx:0,vy:0,theta:this.n('angle',45)*Math.PI/180,w:0,tension:0,hits:0,cycles:0};
        if(this.kind==='variable-length-swing')this.place();
    }
    private place():void{const q=this.state,{l,dl,ddl}=this.length();
        q.x=l*Math.sin(q.theta);q.y=1.6-l*Math.cos(q.theta);q.vx=dl*Math.sin(q.theta)+l*q.w*Math.cos(q.theta);
        q.vy=-dl*Math.cos(q.theta)+l*q.w*Math.sin(q.theta);q.tension=g*Math.cos(q.theta)+l*q.w*q.w-ddl;q.aux=q.tension;
    }
    energy():number{const q=this.state;return this.kind==='impact-oscillator'?.5*q.v*q.v+.5*this.n('stiffness',8)*q.x*q.x:
        .5*(q.vx*q.vx+q.vy*q.vy)+g*q.y;}
    protected advance(h:number):void{
        const q=this.state,t=this.elapsed-h;
        if(this.kind==='impact-oscillator'){
            const k=this.n('stiffness',8),d=this.n('damping',.08),F=this.n('force',3),w=this.n('frequency',2.6),stop=this.n('stop',.6);
            const derivative=([x,v,_W,_Q,time]:readonly number[])=>{const drive=F*Math.cos(w*time);return[v,-k*x-d*v+drive,drive*v,d*v*v,1];};
            let remaining=h;
            for(let count=0;count<12&&remaining>1e-13;count++){
                const now=this.elapsed-remaining;
                if(q.x>=stop-1e-10&&Math.abs(q.v)<1e-4&&F*Math.cos(w*now)-k*stop>=0){
                    this.heat+=.5*q.v*q.v;q.x=stop;q.v=0;remaining=0;break;
                }
                const initial=[q.x,q.v,this.work,this.heat,now],next=rk4(initial,remaining,derivative);
                if(next[0]>stop&&next[1]>0){let lo=0,hi=remaining;
                    for(let i=0;i<24;i++){const mid=(lo+hi)/2;if(rk4(initial,mid,derivative)[0]>stop)hi=mid;else lo=mid;}
                    const hit=(lo+hi)/2,at=rk4(initial,hit,derivative),e=this.n('restitution',.85),before={v:at[1]};
                    q.x=stop;q.v=-e*at[1];this.work=at[2];this.heat=at[3]+.5*at[1]*at[1]*(1-e*e);remaining-=hit;q.hits++;
                    this.event(`第 ${q.hits} 次限位碰撞`,before,-remaining);
                }else{[q.x,q.v,this.work,this.heat]=next;remaining=0;}
            }
            if(remaining>1e-10){
                if(q.x>=stop-1e-6&&Math.abs(q.v)<.005&&F*Math.cos(w*this.elapsed)-k*stop>=0){this.heat+=.5*q.v*q.v;q.x=stop;q.v=0;}
                else throw new Error('Driven contact event budget exhausted');
            }
            q.vx=q.v;q.aux=q.v;
            const cycle=Math.floor(this.elapsed*w/(2*Math.PI));if(cycle>q.cycles){q.cycles=cycle;this.event('驱动同相位采样');}
        }else{
            const next=rk4([q.theta,q.w,this.work,t],h,([theta,w,_W,time])=>{
                const {l,dl,ddl}=this.length(time),T=g*Math.cos(theta)+l*w*w-ddl;
                return[w,-2*dl/l*w-g/l*Math.sin(theta),-T*dl,1];});
            [q.theta,q.w,this.work]=next;this.place();
            if(q.tension<0)this.finish('张力条件失效：本轮在松绳边界结束');
            const cycle=Math.floor(this.elapsed*this.n('frequency',4.6)/(2*Math.PI));if(cycle>q.cycles){q.cycles=cycle;this.event('完成一个变长驱动周期');}
        }
        if(this.elapsed>=45)this.finish('45 s 驱动观察完成');
    }
    forces(){return this.kind==='impact-oscillator'?[{at:this.position,force:{x:-this.n('stiffness',8)*this.state.x,y:0},label:'弹簧力 −kx'},
        {at:this.position,force:{x:this.n('force',3)*Math.cos(this.n('frequency',2.6)*this.elapsed),y:0},label:'周期驱动力'}]:[
            {at:this.position,force:{x:0,y:-g},label:'重力 mg'},
            {at:this.position,force:{x:-this.state.tension*Math.sin(this.state.theta),y:this.state.tension*Math.cos(this.state.theta)},label:'张力 T'}];}
}
