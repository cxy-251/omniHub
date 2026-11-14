import { MOTION_G as g, MotionScenario, rk4 } from '../shared/MotionScenario';
import { pairImpulse } from '../shared/EnergyLedger';
import type { ParameterValues } from '../../../parameters/ParameterSchema';
export type SpringKind='spring-carts'|'embedded-pendulum'|'spring-recoil';
export class SpringCollisionModel extends MotionScenario {
    constructor(readonly kind:SpringKind,v:Readonly<ParameterValues>){super(v);this.reset();}
    protected initialize():void{
        this.phase=this.kind==='embedded-pendulum'?'水平小球接近摆块':this.kind==='spring-recoil'?'压缩弹簧释放':'入射车接近弹簧双车';
        this.state={x1:-1.3,x2:1.3,x3:-4.5,v1:0,v2:0,v3:this.n('launch',3.4),x:-4.5,y:0,vx:0,vy:0,theta:0,w:0,joined:0,separated:0,hits:0};
        if(this.kind==='spring-recoil'){const d=2-this.n('compression',.8);this.state.x1=-d/2;this.state.x2=d/2;}
        if(this.kind==='embedded-pendulum'){this.state.x=-3.5;this.state.y=-.5;this.state.vx=this.n('launch',6.8);}
    }
    energy():number{
        const q=this.state,M=this.n('mass',1),k=this.n('stiffness',6);
        if(this.kind==='embedded-pendulum')return q.joined?.5*(M+.25)*(q.vx*q.vx+q.vy*q.vy)+(M+.25)*g*(q.y+.5):.5*.25*q.vx*q.vx;
        const rest=this.kind==='spring-recoil'?2:2.6,potential=q.separated?0:.5*k*(q.x2-q.x1-rest)**2;
        return .5*(q.v1*q.v1+M*q.v2*q.v2)+(this.kind==='spring-carts'?.5*q.v3*q.v3:0)+potential;
    }
    protected advance(h:number):void{
        const q=this.state,M=this.n('mass',1),k=this.n('stiffness',6),e=this.n('restitution',1);
        if(this.kind==='embedded-pendulum'){
            if(!q.joined){const t=-q.x/q.vx;
                if(t>=0&&t<=h){q.x=0;const before=q.vx,v=.25*before/(M+.25);this.heat+=.5*.25*before*before-.5*(M+.25)*v*v;
                    q.joined=1;q.theta=0;q.w=v/2;q.vx=v;q.vy=0;this.phase='嵌入后共同上摆';this.event('完全非弹性嵌入',{vx:before},-(h-t));this.swing(h-t);
                }else q.x+=q.vx*h;
            }else this.swing(h);
            if(this.elapsed>5)this.finish('碰撞损失与上摆过程已完成');return;
        }
        const rest=this.kind==='spring-recoil'?2:2.6;let remaining=h;
        for(let iteration=0;iteration<8&&remaining>1e-12;iteration++){
            const at=(dt:number)=>{
                if(q.separated)return{x1:q.x1+q.v1*dt,x2:q.x2+q.v2*dt,x3:q.x3+q.v3*dt,v1:q.v1,v2:q.v2};
                const w=Math.sqrt(k*(1+1/M)),u=q.x2-q.x1-rest,v=q.v2-q.v1,c=Math.cos(w*dt),sn=Math.sin(w*dt),
                    gap=rest+u*c+v/w*sn,relative=-u*w*sn+v*c,cm=(q.x1+M*q.x2)/(1+M)+(q.v1+M*q.v2)/(1+M)*dt,V=(q.v1+M*q.v2)/(1+M);
                return{x1:cm-M/(1+M)*gap,x2:cm+gap/(1+M),x3:q.x3+q.v3*dt,v1:V-M/(1+M)*relative,v2:V+relative/(1+M)};
            };
            type Pose=ReturnType<typeof at>;const end=at(remaining),candidates:{id:string;t:number}[]=[];
            const crossing=(id:string,distance:(p:Pose)=>number)=>{if(distance(end)>0)return;let lo=0,hi=remaining;
                for(let j=0;j<28;j++){const mid=(lo+hi)/2;if(distance(at(mid))>0)lo=mid;else hi=mid;}candidates.push({id,t:(lo+hi)/2});};
            if(this.kind==='spring-carts'){
                if(q.v3>q.v1||end.v1<q.v3)crossing('incoming',p=>p.x1-p.x3-.54);
                if(q.v1>q.v2||end.v1>end.v2)crossing('connected',p=>p.x2-p.x1-.54);
            }else{
                if(!q.separated)crossing('separate',p=>rest-(p.x2-p.x1));
                if(this.values.wall===true&&(q.v2>0||end.v2>0))crossing('wall',p=>2.8-p.x2);
            }
            const hit=candidates.sort((a,b)=>a.t-b.t)[0],dt=hit?.t??remaining,pose=at(dt);Object.assign(q,pose);remaining-=dt;
            if(!hit)break;
            const before={v1:q.v1,v2:q.v2,v3:q.v3},old=.5*(q.v1*q.v1+M*q.v2*q.v2+q.v3*q.v3);
            if(hit.id==='separate'){q.separated=1;this.phase='弹簧自然长，两车分离';this.event('弹簧与两车分离',{},-remaining);}
            else{
                if(hit.id==='incoming')[q.v3,q.v1]=pairImpulse(1,1,q.v3,q.v1,e);
                else if(hit.id==='connected')[q.v1,q.v2]=pairImpulse(1,M,q.v1,q.v2,e);
                else q.v2=-e*q.v2;
                this.heat+=Math.max(0,old-.5*(q.v1*q.v1+M*q.v2*q.v2+q.v3*q.v3));q.hits++;
                this.phase='碰撞后弹簧交换能量';this.event(hit.id==='wall'?'固定挡板提供外冲量':`第 ${q.hits} 次车间碰撞`,before,-remaining);
            }
        }
        if(remaining>1e-8)throw new Error('Spring contact event budget exhausted');
        q.x=q.x1;q.y=0;q.vx=q.v1;q.vy=0;q.aux=q.x2-q.x1-rest;
        if(Math.max(Math.abs(q.x1),Math.abs(q.x2),this.kind==='spring-carts'?Math.abs(q.x3):0)>5.1||this.elapsed>9)this.finish('小车到达观察边界');
    }
    private swing(h:number):void{const q=this.state,old=q.w;[q.theta,q.w]=rk4([q.theta,q.w],h,([a,w])=>[w,-g/2*Math.sin(a)]);
        q.x=2*Math.sin(q.theta);q.y=1.5-2*Math.cos(q.theta);q.vx=2*q.w*Math.cos(q.theta);q.vy=2*q.w*Math.sin(q.theta);q.aux=q.theta;
        if(old>0&&q.w<=0)this.event('到达最高摆角');}
    forces(){const q=this.state;if(this.kind==='embedded-pendulum'){
        if(!q.joined)return[];const mass=this.n('mass',1.2)+.25,T=mass*(2*q.w*q.w+g*Math.cos(q.theta));
        return[{at:this.position,force:{x:0,y:-mass*g},label:'合体重力'},
            {at:this.position,force:{x:-T*Math.sin(q.theta),y:T*Math.cos(q.theta)},label:'悬线张力'}];}
        const rest=this.kind==='spring-recoil'?2:2.6,F=q.separated?0:this.n('stiffness',6)*(q.x2-q.x1-rest);
        return[{at:{x:q.x1,y:0},force:{x:F,y:0},label:'弹簧对红车'},
            {at:{x:q.x2,y:0},force:{x:-F,y:0},label:'弹簧对金车'}];}
}
