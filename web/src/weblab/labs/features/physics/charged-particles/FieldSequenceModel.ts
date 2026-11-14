import { MotionScenario } from '../shared/MotionScenario';
import { advanceUniformField } from './ChargedParticleModel';
import type { ParameterValues } from '../../../parameters/ParameterSchema';
export type FieldSequenceKind='magnetic-window'|'electric-magnetic-chain'|'switched-field';
export interface ParticleField {id:string;ex:number;ey:number;b:number}
export class FieldSequenceModel extends MotionScenario {
    constructor(readonly kind:FieldSequenceKind,v:Readonly<ParameterValues>){super(v);this.reset();}
    protected initialize():void{
        const angle=this.n('angle',this.kind==='magnetic-window'?15:0)*Math.PI/180,v=this.n('launch',3.8);
        this.phase='粒子从入射口释放';this.state={x:-4.6,y:this.kind==='magnetic-window'?-1.3:0,vx:v*Math.cos(angle),vy:v*Math.sin(angle),aux:0};
    }
    energy():number{return .5*(this.state.vx*this.state.vx+this.state.vy*this.state.vy);}
    fieldAt(x:number,y:number,t=this.elapsed):ParticleField{
        const empty={id:'自由区',ex:0,ey:0,b:0},B=-this.n('magnetic',this.kind==='magnetic-window'?2.2:.8),E=this.n('electric',1.2),w=this.n('width',1.5);
        if(this.kind==='magnetic-window'){
            const inside=this.values.shape==='circle'?(x-.8)**2+y*y<4:x>-.5&&x<3.5&&Math.abs(y)<2;
            return inside?{...empty,id:'有界磁场',b:B}:empty;
        }
        if(this.kind==='electric-magnetic-chain'&&x>-3.8&&x<-2.8&&Math.abs(y)<2.5)return{...empty,id:'加速电场',ex:1.8};
        if(x>-1.6-w/2&&x<-1.6+w/2&&Math.abs(y)<1.6){
            const sign=this.kind==='switched-field'?(Math.floor((t/this.n('period',1)+this.n('phase',0))*2)%2===0?1:-1):1;
            return{...empty,id:sign>0?'向上电场':'向下电场',ey:E*sign};
        }
        if(x>.5&&x<2.7&&Math.abs(y)<2.8)return{...empty,id:'分析磁场',b:B};return empty;
    }
    private moved(h:number,f:ParticleField):{x:number;y:number;vx:number;vy:number}{
        const q=this.state,p={x:q.x,y:q.y,vx:q.vx,vy:q.vy,mass:1,charge:1};
        if(f.ex){p.x+=p.vx*h+.5*f.ex*h*h;p.y+=p.vy*h;p.vx+=f.ex*h;}
        else advanceUniformField(p,h,f.ey,f.b);return p;
    }
    protected advance(dt:number):void{
        const q=this.state;let remaining=dt;
        for(let n=0;n<8&&remaining>1e-12;n++){
            const t=this.elapsed-remaining,probe=this.fieldAt(q.x+q.vx*1e-8,q.y+q.vy*1e-8,t+1e-8);
            let h=remaining,switchAt:number|undefined;
            if(this.kind==='switched-field'){
                const period=this.n('period',1),phase=this.n('phase',0),next=(Math.floor((t/period+phase)*2+1e-9)+1)/2;
                switchAt=(next-phase)*period;h=Math.min(h,switchAt-t);
            }
            const end=this.moved(h,probe),next=this.fieldAt(end.x+end.vx*1e-8,end.y+end.vy*1e-8,t+h-1e-10);
            let boundary=false;
            if(next.id!==probe.id){
                let lo=0,hi=h;
                for(let j=0;j<26;j++){const mid=(lo+hi)/2,p=this.moved(mid,probe),field=this.fieldAt(p.x+p.vx*1e-8,p.y+p.vy*1e-8,t+mid);
                    if(field.id===probe.id)lo=mid;else hi=mid;}
                h=Math.max(1e-10,(lo+hi)/2);boundary=true;
            }
            const p=this.moved(h,probe),before={vx:q.vx,vy:q.vy};this.work+=probe.ex*(p.x-q.x)+probe.ey*(p.y-q.y);
            Object.assign(q,p);remaining-=h;q.aux=Math.hypot(q.vx,q.vy);this.phase=probe.id;
            if(boundary){
                const label=`${probe.id} → ${next.id}`,last=this.events[this.events.length-1];
                // The one-sided field probe can meet the same surface again within nanoseconds.
                // Keep one physical crossing, not two near-identical marks in the timeline.
                if(last?.label!==label||Math.abs(last.time-(this.time-remaining))>1e-6)this.event(label,before,-remaining);
            }
            if(switchAt!==undefined&&Math.abs(this.elapsed-remaining-switchAt)<1e-9){const old=this.fieldAt(q.x,q.y,switchAt-1e-8),next=this.fieldAt(q.x,q.y,switchAt+1e-8);
                if(old.ey!==0&&next.ey===-old.ey){this.phase=next.id;this.event(`电源换向：${old.id} → ${next.id}`,{vx:q.vx,vy:q.vy,ey:old.ey},-remaining,{ey:next.ey});}}
            const width=this.n('width',1.5);
            if(this.kind!=='magnetic-window'&&Math.abs(Math.abs(q.y)-1.6)<1e-6&&q.x>=-1.6-width/2&&q.x<=-1.6+width/2){
                this.finish('命中偏转极板：保留入射瞬间');remaining=0;break;
            }
            if(h<1e-9){const tiny=Math.min(remaining,1e-9),p2=this.moved(tiny,this.fieldAt(q.x+q.vx*1e-7,q.y+q.vy*1e-7,t+h+1e-8));Object.assign(q,p2);remaining-=tiny;}
        }
        if(remaining>1e-8)throw new Error('Field boundary event budget exhausted');
        if(this.kind!=='magnetic-window'&&q.x>4.6)this.finish(Math.abs(q.y-1.1)<.55?'到达目标探测窗':'到达其他探测位置');
        else if(Math.abs(q.y)>3||q.x<-5.1||q.x>5.1||this.elapsed>8)this.finish('粒子到达观察边界');
    }
    forces(){const q=this.state,f=this.fieldAt(q.x,q.y);return[{at:this.position,force:{x:f.ex+q.vy*f.b,y:f.ey-q.vx*f.b},label:'洛伦兹力 q(E + v×B)'}];}
}
