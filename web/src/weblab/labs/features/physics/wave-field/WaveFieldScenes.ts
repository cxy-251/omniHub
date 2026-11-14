import { body,label,path,scene } from '../../../animation/ExperimentScene';
import type { WaveFieldModel } from './WaveFieldModel';
export function waveFieldScene(m:WaveFieldModel){
        const titles=['两处振源，织出整片干涉','穿过狭缝，波前向外展开','选中频率，让节点显现','前方压密，后方疏开'];
        const range=m.variant===1?.25:1.2;
        const s=scene(titles[m.variant],`标量波动方程 · 位移色阶 ±${range} cm${m.variant===1?'（超范围饱和）':''}`,'标量波 · x,y：m · t：s · 固定色阶',[-4.8,4.8,-3.2,3.2]);
        s.field={columns:m.nx,rows:m.ny,values:m.samples(),minimum:-range,maximum:range,bounds:[-4.8,4.8,-3.2,3.2],diverging:true};
        const sources=m.variant===0?m.sources:m.variant===1?[{x:-3.6,y:0}]:[m.variant===2?{x:-1.1,y:.5}:m.sourcePosition()];
        sources.forEach((p,i)=>{body(s,p,.08,i?'amber':'cyan');});
        if(m.variant===0)s.handles=m.sources.map((p,i)=>({id:`source:${i}`,at:p,ink:i?'amber':'cyan'}));
        if(m.variant===1){for(let j=1;j<m.ny-1;j++){const i=Math.round(4.1/m.h);if(m.isObstacle(i,j))path(s,[{x:-.7,y:-3.2+j*m.hy},{x:-.7,y:-3.2+(j+1)*m.hy}],'white',3,.8);}}
        if(m.variant===2){const y=m.cavityHalfHeight;path(s,[{x:-4,y:-y},{x:4,y:-y},{x:4,y},{x:-4,y},{x:-4,y:-y}],'white',3,.7);}
        body(s,m.probe,.055,'coral');label(s,m.probeSample()===null?'探针在障碍上':'探针 · 可拖动',m.probe,'coral',0,-20);
        const e=m.energy();s.readouts=[{label:'模拟时间',value:`${m.time.toFixed(2)} s`},{label:'实际驱动频率',value:`${m.frequency.toFixed(3)} Hz`},{label:'CFL 平方和',value:m.courantSquared.toFixed(4)},
            {label:'离散场能量',value:e.toFixed(4)},{label:'输入减耗散',value:(m.work-m.heat).toFixed(4)}];
        const d=scene('探针位移','', '',[Math.max(0,m.time-12),Math.max(12,m.time),-3,3]);d.independentAxes=true;path(d,m.history,'coral',1.8,.95);
        if(m.variant===3){const f=m.probeFrequency();s.readouts.splice(2,0,{label:'探针周期估计',value:f.measured===null?'等待完整周期':`${f.measured.toFixed(3)} Hz`},{label:'匀速参考频率',value:f.reference===null?'转向 / 建立中':`${f.reference.toFixed(3)} Hz`});
            d.caption=`${m.time.toFixed(1)} s · ${f.measured===null?'等待完整周期':`${f.measured.toFixed(2)} Hz`} · ${f.phase}`;
        }else d.caption=`${m.time.toFixed(1)} s · 固定色阶 / 真实探针历史`;s.detail=d;return s;
    }
