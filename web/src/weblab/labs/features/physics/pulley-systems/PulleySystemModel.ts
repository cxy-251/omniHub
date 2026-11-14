import { MOTION_G as g, MotionScenario, positiveRoot } from '../shared/MotionScenario';
import type { ParameterValues } from '../../../parameters/ParameterSchema';
export type PulleyKind='table-pulley'|'moving-pulley'|'rope-release';
export class PulleySystemModel extends MotionScenario {
    constructor(readonly kind:PulleyKind,v:Readonly<ParameterValues>){super(v);this.reset();}
    protected initialize():void{
        this.state={q:this.kind==='moving-pulley'?this.n('offset',0):0,v:0,x:0,y:0,vx:0,vy:0,slack:0,tension:0,currentLength:0};
        if(this.kind==='moving-pulley'&&this.values.drive!=='force')this.state.v=this.n('launch',.8);
        const M=this.n('mass',.6),mu=this.n('friction',.2);
        this.state.tension=this.kind==='moving-pulley'?(this.values.drive==='force'?this.n('force',7):M*g/2):M<=1.15*mu?M*g:M*g*(1+mu)/(1+M);
        this.phase=this.kind==='moving-pulley'?'两段支承绳，位移联动':'绳保持绷紧';this.place();
    }
    private place():void{const q=this.state;
        if(this.kind==='moving-pulley'){q.x=-1;q.y=.3+q.q/2;q.vx=0;q.vy=q.v/2;q.aux=q.q/2;}
        else{q.x=-2.8+q.q;q.y=.18;q.vx=q.v;q.vy=0;q.aux=q.slack?0:q.v;}
    }
    energy():number{
        const q=this.state,M=this.n('mass',.6);
        if(this.kind==='moving-pulley')return .5*M*(q.v/2)**2+M*g*(.3+q.q/2);
        const hang=Math.min(q.q,this.kind==='rope-release'?this.n('height',1.3):3);
        return .5*q.v*q.v+(q.slack?0:.5*M*q.v*q.v)-M*g*hang;
    }
    protected advance(dt:number):void{
        const q=this.state,M=this.n('mass',.6),mu=this.n('friction',.2);
        if(this.kind==='moving-pulley'){
            const before=this.energy(),force=this.n('force',7),a=this.values.drive==='force'?(4*force-2*M*g)/M:0;
            const old=q.q;q.q+=q.v*dt+.5*a*dt*dt;q.v+=a*dt;
            q.tension=this.values.drive==='force'?force:M*g/2;this.place();
            this.work+=this.values.drive==='force'?force*(q.q-old):this.energy()-before;
            if(q.q>2.5||q.q<-.7||this.elapsed>5)this.finish('到达绳端行程界限');return;
        }
        const old=q.q;
        if(q.slack){
            const h=mu>0?Math.min(dt,q.v/(mu*g)):dt;q.q+=q.v*h-.5*mu*g*h*h;q.v=Math.max(0,q.v-mu*g*h);
            this.heat+=mu*g*(q.q-old);q.tension=0;
            if(q.v<1e-9)this.finish('悬挂物落地后，滑块停下');
        }else{
            if(q.v<1e-9&&M<=mu*1.15){q.v=0;q.tension=M*g;this.phase='静摩擦平衡，系统保持静止';if(this.elapsed>2)this.finish('静摩擦足够，不能启动');return;}
            const acc=(M*g-mu*g)/(1+M),limit=this.kind==='rope-release'?this.n('height',1.3):3;
            const root=positiveRoot(acc/2,q.v,q.q-limit,dt),h=root??dt;
            q.q+=q.v*h+.5*acc*h*h;q.v+=acc*h;q.tension=M*(g-acc);this.heat+=mu*g*(q.q-old);
            if(root!==null){
                if(this.kind==='rope-release'){const before={v:q.v,tension:q.tension};this.heat+=.5*M*q.v*q.v;q.slack=1;q.tension=0;this.phase='悬挂物落地，绳松弛';this.place();this.event('落地：悬挂动能耗散，台面物块继续',before,-(dt-h));}
                else this.finish('悬挂物到达支承面');
            }
        }
        this.place();if(q.q>5.1||this.elapsed>10)this.finish('本轮观察结束');
    }
    forces(){const q=this.state;
        return this.kind==='moving-pulley'?[{at:this.position,force:{x:0,y:2*q.tension},label:'两段张力 2T'},
            {at:this.position,force:{x:0,y:-this.n('mass',.6)*g},label:'重力 Mg'}]:[
                {at:this.position,force:{x:q.tension,y:0},label:'绳张力 T'},
                {at:this.position,force:{x:q.v<1e-9&&!q.slack?-q.tension:-this.n('friction',.2)*g,y:0},label:'接触摩擦'}];}
}
