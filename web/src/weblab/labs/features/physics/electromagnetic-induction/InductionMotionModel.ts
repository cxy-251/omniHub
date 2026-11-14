import { MOTION_G as g, MotionScenario } from '../shared/MotionScenario';
import type { ParameterValues } from '../../../parameters/ParameterSchema';
export type InductionKind='induction-rod'|'induction-loop'|'two-conducting-rods';
export function dampedTranslation(v:number,force:number,mass:number,damping:number,h:number):{v:number;dx:number}{
    if(damping<1e-12)return{v:v+force/mass*h,dx:v*h+force/mass*h*h/2};
    const lambda=damping/mass,e=Math.exp(-lambda*h),terminal=force/damping;
    return{v:terminal+(v-terminal)*e,dx:terminal*h+(v-terminal)*(-Math.expm1(-lambda*h))/lambda};
}
export class InductionMotionModel extends MotionScenario {
    constructor(readonly kind:InductionKind,v:Readonly<ParameterValues>){super(v);this.reset();}
    get magnetic():number{return this.n('magnetic',1);}
    get resistance():number{return this.n('resistance',.5);}
    get length():number{return this.n('length',.5);}
    protected initialize():void{
        this.phase=this.kind==='induction-rod'?'外力驱动导体棒':this.kind==='induction-loop'?'线框接近磁场':'相对速度产生电流';
        this.state={x:this.kind==='induction-loop'?-3.3:-2.5,y:0,v:this.kind==='induction-rod'?(this.values.drive==='uniform'?this.n('launch',.6):0):this.n('launch',2),
            x2:1.8,v2:this.n('other',.1),current:0,flux:0,force:0,aux:0,slope:0};
    }
    energy():number{const q=this.state,m=this.n('mass',.2);
        return .5*m*q.v*q.v+(this.kind==='two-conducting-rods'?.5*this.n('otherMass',.4)*q.v2*q.v2:0)
            +(this.kind==='induction-rod'&&this.values.drive==='incline'?-m*g*Math.sin(Math.PI/12)*(q.x+2.5):0);}
    overlap(x=this.state.x):number{const width=this.n('width',1.2),end=this.n('fieldWidth',2);
        return Math.max(0,Math.min(x+width,end)-Math.max(x,0));}
    protected advance(dt:number):void{
        const q=this.state,B=this.magnetic,R=this.resistance,l=this.length,m=this.n('mass',.2),c=B*B*l*l/R;
        if(this.kind==='induction-rod'){
            const before=this.energy(),force=this.values.drive==='incline'?m*g*Math.sin(Math.PI/12):this.n('force',.3);
            if(this.values.drive==='uniform'){
                q.x+=q.v*dt;q.force=c*q.v;const work=c*q.v*q.v*dt;this.work+=work;this.heat+=work;
            }else{
                const next=dampedTranslation(q.v,force,m,c,dt),oldK=.5*m*q.v*q.v;
                q.x+=next.dx;q.v=next.v;q.force=force;
                const heat=force*next.dx-(.5*m*q.v*q.v-oldK);this.heat+=Math.max(0,heat);
                if(this.values.drive!=='incline')this.work+=force*next.dx;
                void before;
            }
            q.current=B*l*q.v/R;q.flux=B*l*(q.x+3);q.aux=q.current;
            if(q.x>3.2)this.finish('导体棒到达轨道终点');
        }else if(this.kind==='two-conducting-rods'){
            const M=this.n('otherMass',.4),cm=(m*q.v+M*q.v2)/(m+M),u=q.v-q.v2,lambda=c*(1/m+1/M),z=lambda*dt,
                u1=u*Math.exp(-z),ds=lambda<1e-12?u*dt:u*(-Math.expm1(-z))/lambda,old=this.energy();
            q.x+=cm*dt+M/(m+M)*ds;q.x2+=cm*dt-m/(m+M)*ds;q.v=cm+M/(m+M)*u1;q.v2=cm-m/(m+M)*u1;
            this.heat+=Math.max(0,old-this.energy());q.current=B*l*u1/R;q.aux=q.current;q.flux=B*l*(q.x2-q.x);
            if(q.x2-q.x<.5)this.finish('两杆接近：在机械接触前结束本轮');
            else if(q.x2>4.8||q.x<-4.8||this.elapsed>10)this.finish('双杆感应观察完成');
        }else{
            let remaining=dt;
            for(let j=0;j<5&&remaining>1e-12;j++){
                const w=this.n('width',1.2),end=this.n('fieldWidth',2),probe=q.x+1e-9,
                    slope=Number(probe+w>0&&probe+w<end)-Number(probe>0&&probe<end),damping=c*slope*slope;
                const nextBoundary=[-w,0,end-w,end].filter(x=>x>q.x+1e-9).sort((a,b)=>a-b)[0];
                let h=remaining;
                if(nextBoundary!==undefined&&q.v>0){const dist=nextBoundary-q.x,lambda=damping/m,ratio=lambda*dist/q.v;
                    const t=lambda<1e-12?dist/q.v:ratio<1?-Math.log1p(-ratio)/lambda:Infinity;h=Math.min(h,t);}
                const oldK=.5*m*q.v*q.v,next=dampedTranslation(q.v,0,m,damping,h);q.x+=next.dx;q.v=next.v;
                this.heat+=Math.max(0,oldK-.5*m*q.v*q.v);q.current=-B*l*slope*q.v/R;q.slope=slope;q.aux=q.current;remaining-=h;
                if(h<1e-12)break;
                if(h<remaining+h-1e-10){q.x=nextBoundary;this.event('线框边穿过磁场边界',{},-remaining);}
            }
            q.flux=B*l*this.overlap();const overlap=this.overlap();
            this.phase=overlap<1e-9?(q.x>0?'完全出场':'尚未入场'):Math.abs(overlap-this.n('width',1.2))<1e-8?'完全在匀强磁场内，电流为零':'穿越边界，磁通变化';
            if(q.x>this.n('fieldWidth',2)+.3)this.finish('线框完整穿出');
            else if(q.v<.01&&this.elapsed>2)this.finish('速度低于 0.01 m/s 观察阈值');
        }
        if(this.elapsed>15)this.finish('本轮观察时间结束');
    }
    forces(){const q=this.state,B=this.magnetic,l=this.length;
        return[{at:this.position,force:{x:this.kind==='induction-loop'?B*l*q.slope*q.current:-B*l*q.current,y:0},label:'安培力'},
            ...(this.kind==='induction-rod'?[{at:this.position,force:{x:q.force,y:0},label:'驱动力'}]:[])];}
}
