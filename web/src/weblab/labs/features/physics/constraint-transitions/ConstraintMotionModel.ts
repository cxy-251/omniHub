import { MOTION_G as g, MotionScenario, rk4 } from '../shared/MotionScenario';
import type { ParameterValues } from '../../../parameters/ParameterSchema';
export class ConstraintMotionModel extends MotionScenario {
    constructor(readonly kind:'peg-pendulum'|'string-rod',v:Readonly<ParameterValues>){super(v);this.reset();}
    protected initialize():void{
        const peg=this.kind==='peg-pendulum',a=-this.n('angle',75)*Math.PI/180,w=this.n('launch',9.4)/2;
        this.phase=peg?'原支点摆动':'柔绳与刚杆，同速出发';
        this.state={theta:peg?a:0,w:peg?0:w,theta2:0,w2:w,peg:0,free:0,x:0,y:0,vx:0,vy:0,tension:0};this.place();
    }
    get radius():number{return this.state.peg?2-this.n('peg',1):2;}
    get pivotY():number{return 1.5-(this.state.peg?this.n('peg',1):0);}
    private place():void{const q=this.state,r=this.radius;q.x=r*Math.sin(q.theta);q.y=this.pivotY-r*Math.cos(q.theta);
        q.vx=r*q.w*Math.cos(q.theta);q.vy=r*q.w*Math.sin(q.theta);q.tension=r*q.w*q.w+g*Math.cos(q.theta);q.aux=q.tension;}
    energy():number{const q=this.state;return .5*(q.vx*q.vx+q.vy*q.vy)+g*q.y;}
    protected advance(h:number):void{
        const q=this.state;
        if(this.kind==='string-rod'){
            [q.theta2,q.w2]=rk4([q.theta2,q.w2],h,([a,w])=>[w,-g/2*Math.sin(a)]);
            if(q.theta2>=Math.PI&&q.theta2-q.w2*h<Math.PI)this.event('刚杆通过最高点');
        }
        if(q.free)this.flight(h);
        else{
            const old=q.theta,oldW=q.w,r=this.radius,oldT=q.tension;
            [q.theta,q.w]=rk4([q.theta,q.w],h,([a,w])=>[w,-g/r*Math.sin(a)]);this.place();
            if(this.kind==='peg-pendulum'&&((!q.peg&&old<0&&q.theta>=0)||(q.peg&&old>0&&q.theta<=0))){
                const increasing=old<0;let lo=0,hi=h;
                for(let i=0;i<28;i++){const mid=(lo+hi)/2,a=rk4([old,oldW],mid,([a,w])=>[w,-g/r*Math.sin(a)])[0];if((a<0)===increasing)lo=mid;else hi=mid;}
                const hit=(lo+hi)/2,at=rk4([old,oldW],hit,([a,w])=>[w,-g/r*Math.sin(a)]),v=r*at[1];
                q.theta=0;q.peg=q.peg?0:1;q.w=v/this.radius;this.place();
                this.phase=q.peg?'绕固定钉摆动':'绳离开固定钉';this.event(q.peg?'绳碰钉，支点改变':'回到最低点，恢复原支点',{vx:v,vy:0},-(h-hit));
                [q.theta,q.w]=rk4([q.theta,q.w],h-hit,([a,w])=>[w,-g/this.radius*Math.sin(a)]);this.place();
            }
            if(q.tension<-1e-9){
                let hit=h;
                if(oldT>=0&&q.peg===0){let lo=0,hi=h;for(let i=0;i<28;i++){const mid=(lo+hi)/2,[a,w]=rk4([old,oldW],mid,([a,w])=>[w,-g/r*Math.sin(a)]);
                    if(r*w*w+g*Math.cos(a)>=0)lo=mid;else hi=mid;}hit=(lo+hi)/2;[q.theta,q.w]=rk4([old,oldW],hit,([a,w])=>[w,-g/r*Math.sin(a)]);this.place();}
                q.free=1;this.phase='张力到零，松绳飞行';q.tension=0;this.event('T = 0，柔绳不再约束',{},-(h-hit));this.flight(h-hit);
            }
            if(q.peg&&Math.abs(q.theta)>=2*Math.PI)this.finish('完成绕钉一周');
        }
        if(q.y<-2.65||Math.abs(q.x)>3.4||this.elapsed>8)this.finish('本轮运动结束');
    }
    private flight(h:number):void{const q=this.state,r=this.radius,cy=this.pivotY,old=Math.hypot(q.x,q.y-cy),
        at=(dt:number)=>({x:q.x+q.vx*dt,y:q.y+q.vy*dt-.5*g*dt*dt});let dt=h,p=at(h),boundary=false;
        if(old<r-1e-10&&Math.hypot(p.x,p.y-cy)>=r){let lo=0,hi=h;for(let i=0;i<28;i++){const mid=(lo+hi)/2,p=at(mid);if(Math.hypot(p.x,p.y-cy)<r)lo=mid;else hi=mid;}
            dt=(lo+hi)/2;p=at(dt);boundary=true;}
        q.x=p.x;q.y=p.y;q.vy-=g*dt;q.tension=0;q.aux=0;
        if(boundary)this.finish('到达重新绷紧边界；本轮在绳冲量前结束');
    }
    forces(){const q=this.state,at=this.position;
        return[{at,force:{x:0,y:-g},label:'重力 mg'},...(!q.free?[{at,force:{x:-q.tension*Math.sin(q.theta),y:q.tension*Math.cos(q.theta)},label:'绳张力 T'}]:[])];}
}
