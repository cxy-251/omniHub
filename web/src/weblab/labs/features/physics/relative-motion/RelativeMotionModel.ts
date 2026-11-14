import { MOTION_G as g, MotionScenario, positiveRoot } from '../shared/MotionScenario';
import type { ParameterValues } from '../../../parameters/ParameterSchema';

export type RelativeKind='cart-toss'|'river-crossing'|'moving-wedge';
export class RelativeMotionModel extends MotionScenario {
    constructor(readonly kind:RelativeKind,v:Readonly<ParameterValues>){super(v);this.reset();}
    protected initialize():void{
        this.phase=this.kind==='river-crossing'?'船相对水匀速航行':this.kind==='moving-wedge'?'接触斜面，交换水平动量':'车上释放';
        if(this.kind==='river-crossing'){
            const a=this.n('angle',90)*Math.PI/180,u=this.n('launch',1.6);
            this.state={x:-2,y:-2.2,vx:this.n('flow',.8)+u*Math.cos(a),vy:u*Math.sin(a)};
        }else if(this.kind==='cart-toss'){
            const a=this.n('angle',90)*Math.PI/180,u=this.n('launch',4);
            this.state={x:-3.8,y:.65,vx:this.n('cart',2)+u*Math.cos(a),vy:u*Math.sin(a),cartX:-3.8,cartV:this.n('cart',2)};
        }else{this.state={s:.25,v:0,cartX:0,cartV:0,x:0,y:0,vx:0,vy:0};this.wedgePosition();}
    }
    get wedgeAngle():number{return this.n('angle',30)*Math.PI/180;}
    private wedgePosition():void{
        const q=this.state,a=this.wedgeAngle;q.x=q.cartX-1.8+q.s*Math.cos(a)+.12*Math.sin(a);q.y=-.3+(4-q.s)*Math.sin(a)+.12*Math.cos(a);
        q.vx=q.cartV+q.v*Math.cos(a);q.vy=-q.v*Math.sin(a);
    }
    energy():number{
        const q=this.state;if(this.kind==='river-crossing')return 0;
        return .5*(q.vx*q.vx+q.vy*q.vy)+g*q.y+(this.kind==='moving-wedge'?.5*this.n('mass',3)*q.cartV*q.cartV:0);
    }
    protected advance(dt:number):void{
        const q=this.state;
        if(this.kind==='river-crossing'){
            const h=q.vy>0?Math.min(dt,(2.2-q.y)/q.vy):dt;q.x+=q.vx*h;q.y+=q.vy*h;q.aux=q.x+2;
            if(q.y>=2.2-1e-10)this.finish(Math.abs(q.x+2)<.08?'抵达正对岸':'抵达下游岸线');
            else if(Math.abs(q.x)>5||this.elapsed>10)this.finish('航向无法抵达当前目标岸段');return;
        }
        if(this.kind==='moving-wedge'&&this.phase!=='离开斜面后飞行'){
            const a=this.wedgeAngle,M=this.n('mass',3),acc=g*Math.sin(a)*(M+1)/(M+Math.sin(a)**2),ax=-acc*Math.cos(a)/(M+1);
            const event=positiveRoot(.5*acc,q.v,q.s-4,dt),h=event??dt;
            q.s+=q.v*h+.5*acc*h*h;q.v+=acc*h;q.cartX+=q.cartV*h+.5*ax*h*h;q.cartV+=ax*h;this.wedgePosition();
            if(event!==null){this.phase='离开斜面后飞行';this.event('斜面端点：接触解除',{},-(dt-h));this.free(dt-h);}
        }else if(this.kind==='cart-toss'){
            const crossing=positiveRoot(-g/2,q.vy,q.y-.65,dt),h=crossing??dt,brake=this.n('brake',0);
            const oldK=.5*q.vx*q.vx+.5*q.vy*q.vy;
            q.x+=q.vx*h;q.y+=q.vy*h-.5*g*h*h;q.vy-=g*h;
            const stop=brake>0?Math.min(h,q.cartV/brake):h;q.cartX+=q.cartV*stop-.5*brake*stop*stop;q.cartV=Math.max(0,q.cartV-brake*h);
            q.aux=q.x-q.cartX;
            if(crossing!==null&&q.vy<0){this.finish(Math.abs(q.aux)<=.5?'球回到接收窗':'球错过接收窗');}
            void oldK;
        }else this.free(dt);
        if(this.elapsed>10||q.y<-2.65||Math.abs(q.x)>5.3)this.finish('到达观察边界');
    }
    private free(h:number):void{const q=this.state;q.x+=q.vx*h;q.y+=q.vy*h-.5*g*h*h;q.vy-=g*h;if(this.kind==='moving-wedge')q.cartX+=q.cartV*h;}
    forces(){const at=this.position;if(this.kind==='river-crossing')return[];
        const result=[{at,force:{x:0,y:-g},label:'重力 mg'}];
        if(this.kind==='moving-wedge'&&this.phase!=='离开斜面后飞行'){const a=this.wedgeAngle,M=this.n('mass',3),N=g*Math.cos(a)*M/(M+Math.sin(a)**2);
            result.push({at,force:{x:N*Math.sin(a),y:N*Math.cos(a)},label:'斜面支持力 N'});}return result;}
}
