import { body,fixed,label,path,scene,vector } from '../../../animation/ExperimentScene';
import { analyticSignals } from '../analysis/MathObservations';
import type { LissajousViewState } from './LissajousTypes';
import {observe} from '../../../ui/experiment/ObservationFocus';

/** Pure composition: curves, actual history and mode semantics all come from one model snapshot. */
export function createLissajousScene(state:LissajousViewState){
    const s=scene('李萨如自由组合',state.formula,state.diagnostics,[-1.35,1.22,-1.2,1.35]),info=state.observation;
    s.note='紫点给出横坐标，金点给出纵坐标；浅紫是相位对照，金色拖尾才是当前模式的真实路径。';
    for(const curve of state.curves)path(s,[...curve.points],curve.echo?'purple':'cyan',curve.echo?.9:1.8,
        curve.echo?.13+(4-curve.echo)*.07:.72,false,curve.echo===0);
    if(state.marker){const p=state.marker,top={x:p.x,y:1.18},left={x:-1.18,y:p.y};
        path(s,[{x:-1,y:top.y},{x:1,y:top.y}],'purple',1.1,.75);path(s,[{x:left.x,y:-1},{x:left.x,y:1}],'amber',1.1,.75);
        path(s,[top,p],'purple',1,.4);path(s,[left,p],'amber',1,.4);path(s,[...state.trail],'amber',2.3,1,true,true);
        body(s,top,.027,'purple');body(s,left,.027,'amber');body(s,p,.035,'coral');
        label(s,'x(t)',top,'purple',0,16);label(s,'y(t)',left,'amber',-18,0);
        if(info){const wx=info.frequencyX+(info.mode==='combined'?1:0),wy=info.frequencyY,scale=.22/Math.max(wx,wy);
            vector(s,p,{x:p.x+wx*Math.cos(info.frequencyX*info.elapsed+info.phase)*scale,
                y:p.y+wy*Math.cos(wy*info.elapsed)*scale},'white',.65);}
        observe(s,{id:'lissajous-live',label:'两路实际运动的合成点',at:p,formula:state.formula,description:'金色路径按实际时间计算，白箭头是当前模式的真实导数。组合模式的横向时间频率为 m+1，冻结曲线本身仍用 m；两者不是同一条轨迹。',readoutLabels:['模型时间','当前相位差']},s.shapes.slice(-7));
    }
    s.readouts=[{label:'Preset',value:state.presetLabel}];
    if(info){const tau=2*Math.PI,phase=((info.elapsed%tau)+tau)%tau;
        s.detail=analyticSignals(info.mode==='trace'?`lissajous:${info.frequencyX}:${info.frequencyY}:${info.phase}`:undefined,[0,tau],phase,[
            {label:'横位移',ink:'purple',minimum:-1.05,maximum:1.05,sample:q=>Math.sin(info.frequencyX*q+info.phase)},
            {label:'纵位移',ink:'amber',minimum:-1.05,maximum:1.05,sample:q=>Math.sin(info.frequencyY*q)}],
            info.mode==='trace'?'同一曲线参数 · 两路振动同一位移刻度':'当前冻结构形的两路函数 · 相位在变化');
        if(!state.marker){s.detail.shapes=s.detail.shapes.filter(q=>q.kind!=='particle'&&!(q.kind==='path'&&q.ink==='white'&&q.opacity===.45));
            s.detail.labels.forEach(q=>{q.text=q.text.startsWith('横位移')?'横位移函数':'纵位移函数';});
            s.detail.caption='相位变形模式 · 仅比较函数，没有真实描绘点';}
        s.readouts.push({label:'横纵频率',value:`${info.frequencyX}∶${info.frequencyY}`},
            {label:'当前相位差',value:`${fixed(((info.phase%tau)+tau)%tau*180/Math.PI,1)}°`},
            {label:'冻结构形周期',value:`${fixed(info.period)} rad`},{label:'模型时间',value:`${fixed(info.elapsed,2)} s`});
        if(info.probeParameter!==undefined){const t=info.probeParameter,m=info.frequencyX,n=info.frequencyY,p={x:Math.sin(m*t+info.phase),y:Math.sin(n*t)},vx=m*Math.cos(m*t+info.phase),vy=n*Math.cos(n*t),ax=-m*m*p.x,ay=-n*n*p.y,speed=Math.hypot(vx,vy),start=s.shapes.length;
            path(s,[{x:p.x,y:1.18},p,{x:-1.18,y:p.y}],'white',1,.65);body(s,p,.045,'white');
            if(speed>1e-10)vector(s,p,{x:p.x+.24*vx/speed,y:p.y+.24*vy/speed},'cyan');
            s.handles=[{id:'LissajousProbe',at:p,ink:'white'}];
            s.readouts.push({label:'固定参数 q',value:fixed(t,6)},{label:'冻结曲线参数速度',value:fixed(speed,6)},
                {label:'冻结曲线有向曲率',value:speed>1e-10?fixed((vx*ay-vy*ax)/speed**3,6):'零速点不定义'});
            observe(s,{id:'lissajous-probe',label:'同一冻结构形上的参数与导数',at:p,formula:'P(q)=(sin(mq+φ),sin(nq))；κ=(x′y″−y′x″)/|P′|³',description:`q=${t.toFixed(6)}；P′=(${vx.toFixed(5)},${vy.toFixed(5)})，P″=(${ax.toFixed(5)},${ay.toFixed(5)})。白点用于检查当前冻结曲线，不是未来路径。相位变形时它会随真实相位改变；只有描线模式构形固定。零速时不补唯一切向或曲率。`,readoutLabels:['固定参数 q','冻结曲线参数速度','冻结曲线有向曲率']},s.shapes.slice(start));
        }
    }return s;
}
/** Frequency atlas uses the very same coordinate equations; cells are selectable native handles. */
export function createLissajousAtlas(phase:number,time:number){
    const s=scene('频率关系图 · 选择一个格子','x=sin(mt+φ) · y=sin(nt)','列是横向频率 m，行是纵向频率 n；点选格子回到完整实验。',[-5.2,5.2,-4.8,4.8]);
    s.handles=[];
    for(let m=1;m<=4;m++)for(let n=1;n<=4;n++){
        const center={x:(m-2.5)*2.5,y:(2.5-n)*2.2},points=Array.from({length:361},(_,i)=>({x:center.x+.85*Math.sin(m*i*Math.PI/180+phase),y:center.y+.85*Math.sin(n*i*Math.PI/180)}));
        path(s,points,m===n?'purple':'cyan',1.5,.75);body(s,{x:center.x+.85*Math.sin(m*time+phase),y:center.y+.85*Math.sin(n*time)},.035,'amber');
        label(s,`${m}∶${n}`,{x:center.x,y:center.y+.95},'white',0,0,true);s.handles=[...s.handles,{id:`ratio:${m}:${n}`,at:center,ink:'amber'}];
        observe(s,{id:`ratio:${m}:${n}`,label:`频率 ${m}∶${n}`,at:center,formula:`x=sin(${m}q+φ), y=sin(${n}q)`,description:'此格直接使用与完整实验相同的坐标方程。点选切换真实频率，不用颜色或预绘图片猜测对应关系。'},s.shapes.slice(-2));
    }return s;
}
