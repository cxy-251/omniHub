import {vector,type ExperimentScene,type Point} from '../../../animation/ExperimentScene';
import {observe} from '../../../ui/experiment/ObservationFocus';
import {signalLanes} from '../../../ui/experiment/SignalLanes';
import type {ExperimentTask} from '../../../animation/ExperimentTask';
import type {DoublePendulumViewState} from './DoublePendulumTypes';

/** No extra solver: these are the current rigid-rod model's own Newton balances. */
export function appendDoublePendulumInquiry(scene:ExperimentScene,s:DoublePendulumViewState):void{
    const q=s.dynamics;if(!q)return;
    const upper=s.selectedBody!=='lower',selected=upper?'上摆头':'下摆头',mass=upper?s.mass1:s.mass2,
        velocity=upper?q.velocity1:q.velocity2,acceleration=upper?q.acceleration1:q.acceleration2,
        rows=[{label:'所选摆头速度 / 加速度',value:`${selected}：${Math.hypot(velocity.x,velocity.y).toFixed(6)} m/s / ${Math.hypot(acceleration.x,acceleration.y).toFixed(6)} m/s²`},
            {label:'刚杆轴向力 T₁ / T₂',value:`${q.tension1.toFixed(6)} / ${q.tension2.toFixed(6)} N；负号表示受压`},
            {label:'上下摆头各自机械能',value:`${q.energy1.toFixed(6)} / ${q.energy2.toFixed(6)} J`},
            {label:'下杆输入上摆头的瞬时功率',value:`${q.powerIntoUpper.toFixed(6)} W；下摆头为相反数`},
            {label:'所选摆头牛顿残差',value:(()=>{const f=upper?{x:-q.tension1*q.e1.x+q.tension2*q.e2.x,y:-q.tension1*q.e1.y+q.tension2*q.e2.y-mass*s.gravity}:{x:-q.tension2*q.e2.x,y:-q.tension2*q.e2.y-mass*s.gravity};return Math.hypot(f.x-mass*acceleration.x,f.y-mass*acceleration.y).toExponential(4)+' N';})()}];
    scene.readouts.push(...rows);
    for(const [id,at,name]of [['upper',s.positions.first,'金色上摆头'],['lower',s.positions.second,'橙色下摆头']] as const){
        if(s.selectedBody!=='pair'&&s.selectedBody!==undefined&&s.selectedBody!==id)continue;
        observe(scene,{id:'double-body:'+id,label:name,at,formula:id==='upper'?'m₁a₁=−T₁e₁+T₂e₂+m₁g；dE₁/dt=T₂e₂·v₁':'m₂a₂=−T₂e₂+m₂g；dE₂/dt=−T₂e₂·v₁',
            description:'e 沿对应杆从近端指向远端；T>0 为拉力、T<0 为压力。这是两根刚杆与点质量，不是可松弛的绳。每个摆头的机械能含自己的动能和重力势能（支点高度为零），可为负；上下之和是原总能量。下杆两端功率相反，非能量均分。受力箭头本帧统一比例、必要时整体压缩；真实 N 值在读数中，不是运动速度箭头。',readoutLabels:rows.map(r=>r.label)},scene.shapes.filter(sh=>sh.kind==='body'&&sh.points[0]===at));
    }
    if(s.showForces){const forces:{at:Point;f:Point;ink:'purple'|'amber'|'coral'}[]=[];
        if(s.selectedBody!=='lower')forces.push({at:s.positions.first,f:{x:0,y:-s.mass1*s.gravity},ink:'coral'},{at:s.positions.first,f:{x:-q.tension1*q.e1.x,y:-q.tension1*q.e1.y},ink:'purple'},{at:s.positions.first,f:{x:q.tension2*q.e2.x,y:q.tension2*q.e2.y},ink:'amber'});
        if(s.selectedBody!=='upper')forces.push({at:s.positions.second,f:{x:0,y:-s.mass2*s.gravity},ink:'coral'},{at:s.positions.second,f:{x:-q.tension2*q.e2.x,y:-q.tension2*q.e2.y},ink:'amber'});
        const max=Math.max(1,...forces.map(f=>Math.hypot(f.f.x,f.f.y)));let scale=Math.min(.08,Math.max(.45,.65*Math.min(s.length1,s.length2))/max);
        // The point-mass material marker must not swallow every arrow. Fit all actual forces with
        // ONE scale into the existing fixed camera; never move the anchor or scale each force alone.
        for(const f of forces)for(const axis of ['x','y'] as const){const value=f.f[axis],low=axis==='x'?scene.bounds[0]:scene.bounds[2],high=axis==='x'?scene.bounds[1]:scene.bounds[3];
            if(Math.abs(value)>1e-10)scale=Math.max(0,Math.min(scale,((value>0?high-.1:low+.1)-f.at[axis])/value));}
        for(const f of forces)if(Math.hypot(f.f.x,f.f.y)>1e-8)vector(scene,f.at,{x:f.at.x+scale*f.f.x,y:f.at.y+scale*f.f.y},f.ink);
    }
    if(s.observation==='energy'){
        const potentialScale=s.gravity*((s.mass1+s.mass2)*s.length1+s.mass2*s.length2),minimum=-potentialScale,maximum=s.framingEnergy+2*potentialScale,left=Math.max(0,s.elapsedTime-30);
        scene.detail=signalLanes([{label:'上摆能量 J',ink:'amber',points:(s.energyTrail??[]).map(p=>({x:p.time,y:p.upper})),current:q.energy1,minimum,maximum},
            {label:'下摆能量 J',ink:'coral',points:(s.energyTrail??[]).map(p=>({x:p.time,y:p.lower})),current:q.energy2,minimum,maximum}],
            [left,left+30],s.elapsedTime,'主双摆两摆头 / 相同固定 J 刻度 · 不是青色孪生对照');
    }
}
export const doublePendulumTasks:readonly ExperimentTask<DoublePendulumViewState>[]=[
    {id:'double-real-energy-flow',label:'找到能量传递反向的时段',description:'同一次真实演化记录中，杆功率既大于 +0.1 W 又小于 −0.1 W 才通过；改变图的配色或预设不算。',sample:s=>{const values=(s.energyTrail??[]).map(p=>p.power),pass=values.some(v=>v>.1)&&values.some(v=>v<-.1);return{status:pass?'passed':'running',progress:pass?1:0,summary:values.length?`实际杆功率范围 ${Math.min(...values).toFixed(4)} 至 ${Math.max(...values).toFixed(4)} W`:'尚无真实功率采样'};}},
    {id:'double-compressed-rod',label:'观察刚杆推着摆头，而不是拉着',description:'高处释放或甩动，使任一杆的真实轴向力小于 −0.1 N；压杆不改成松绳，不要求打开箭头。',sample:s=>{const q=s.dynamics,pass=!!q&&Math.min(q.tension1,q.tension2)<-.1;return{status:pass?'passed':q?'running':'unsupported',progress:pass?1:0,summary:q?`T₁=${q.tension1.toFixed(4)}，T₂=${q.tension2.toFixed(4)} N`:'缺少当前动力学观察'};}},
];
