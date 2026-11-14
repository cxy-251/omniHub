import type {ExperimentTask} from '../../../animation/ExperimentTask';
import type {RollingBodyRaceViewState} from './RollingBodyRaceTypes';
export function rollingInvestigation(s:RollingBodyRaceViewState){const p=s.parameters,index=Math.max(0,s.snapshot.bodies.findIndex(b=>b.id===(s.inspectedBody??'solid-sphere'))),b=s.snapshot.bodies[index],omega=b.angularVelocity??b.velocity/p.radius,slip=b.velocity-p.radius*omega,heat=b.heatPerMass??0,energy=b.velocity*b.velocity/2+b.inertiaFactor*(p.radius*omega)**2/2+heat-p.gravity*b.distance*Math.sin(p.slopeAngleRadians),required=b.requiredStaticFriction??b.inertiaFactor/(1+b.inertiaFactor)*Math.tan(p.slopeAngleRadians),critical=p.contactMode==='finite'?Math.atan((p.staticFriction??0)*(1+b.inertiaFactor)/b.inertiaFactor):null;
    return{index,body:b,omega,slip,heat,energy,required,critical,formula:b.regime==='sliding'?'a=g(sinα−μk cosα)；ω̇=μk gcosα/(κr)；Q/m=μk gcosα(s−rφ)':'a=gsinα/(1+κ)；v=rω；μs,min=κ tanα/(1+κ)',
        description:`${b.finished?'该物体已经在终点捕获：速度/能量是到达前记录，画面不再移动或自转。':'此刻是同一次释放的真实状态。'}${p.contactMode==='finite'?'静摩擦足够才纯滚；不足则采用有效 μk=min(设定动摩擦,静摩擦) 的滑滚方程，从静止释放后不会在同一匀直斜面自行变成纯滚。摩擦热来自接触相对滑程，不把静摩擦做的平动负功全算成热。':'理想模式保留原充分静摩擦假设；所需摩擦阈值只是支持域，不谎称求过滑动。'} κ=I/(mr²)，力和能量均按单位质量表达。`,
        rows:[{label:'所选接触状态 / 到达记录',value:`${b.regime==='sliding'?'滑动（可同时自转）':'无滑动滚动'}${b.finished?' · 已捕获，以下是到达前值':''}`},
            {label:'接触相对速度 v−rω',value:slip.toFixed(7)+' m/s'},
            {label:'单位质量摩擦热 / 账本残差',value:`${heat.toFixed(7)} / ${energy.toExponential(3)} J/kg`},
            {label:'所需静摩擦 / 当前坡角界限',value:`μs,min=${required.toFixed(6)} · ${critical===null?'理想充分摩擦':`αcrit=${(critical*180/Math.PI).toFixed(4)}°`}`}],
    };
}
export const rollingTasks:readonly ExperimentTask<RollingBodyRaceViewState>[]=[{id:'rolling-friction-split',label:'让不同转动惯量跨过不同摩擦门槛',description:'采用有限摩擦、30° 斜坡、静摩擦约 0.20、动摩擦不超过 0.15；同次释放中让实心球纯滚而圆环滑动，并核对真实摩擦热。没有通过改颜色或隐藏箭头判定。',sample:s=>{const a=s.snapshot.bodies[0],b=s.snapshot.bodies[3],pass=s.parameters.contactMode==='finite'&&a.regime==='rolling'&&b.regime==='sliding'&&s.snapshot.elapsedTime>.2&&(b.heatPerMass??0)>0;return{status:pass?'passed':'running',progress:pass?1:0,summary:pass?'真实接触分支不同，圆环累计产生正摩擦热':'等待同一释放中的纯滚 / 滑滚分支与真实热量'};}}];
