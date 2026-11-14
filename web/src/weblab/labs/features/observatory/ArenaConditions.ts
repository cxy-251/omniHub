import type {ParameterSchema} from '../../parameters/ParameterSchema';
import {ExperimentTaskSession} from '../../animation/ExperimentTask';
import type {BoundaryWeaveModel} from '../../animation/BoundaryWeaveModel';
import {collisionArenaTasks} from './CollisionArenaInquiry';
export const arenaConditionSchema:ParameterSchema=[{kind:'number',key:'preset',label:'构型',defaultValue:0,minimum:0,maximum:2,step:1},
    {kind:'number',key:'anchors',label:'圆周接线点',defaultValue:128,minimum:64,maximum:192,step:16},
    {kind:'number',key:'count',label:'小球数',defaultValue:7,minimum:3,maximum:18,step:1},
    {kind:'number',key:'speed',label:'播放倍率',defaultValue:1.5,minimum:.25,maximum:4,step:.25},{kind:'toggle',key:'trails',label:'运动轨迹',defaultValue:false}];
export function arenaTasks(weaving:boolean){return new ExperimentTaskSession<BoundaryWeaveModel>([{id:weaving?'weave-contact':'arena-contact',label:weaving?'核对一次真实触线转移':'观察真实碰撞与能量',
    description:weaving?'追踪最近一次夺线：接触点在实际绘制的折线段上，接触距离不大于该球半径；线只改变归属，不施力。历史仅保留最近 48 次，不冒充可寻址回放。':'至少发生一次真实接触，核对总动能与初态。完全弹性不等于把动能平均分配给每一个球。',sample:m=>{
        const e=m.transferHistory[m.transferHistory.length-1],error=Math.abs(m.world.disks.reduce((n,b)=>n+b.mass*(b.vx*b.vx+b.vy*b.vy)/2,0)/m.world.initialEnergy-1),pass=weaving?!!e&&e.previousOwner!==e.owner&&e.distance<=e.radius+1e-9:m.world.collisions>0&&error<1e-8;
        return{status:pass?'passed':'running',progress:pass?1:0,summary:weaving?e?`接触距离 ${e.distance.toFixed(6)} ≤ 半径 ${e.radius.toFixed(6)}；历史 48 条上限`:'等待真实触线':`接触 ${m.world.collisions} 次；相对能量差 ${error.toExponential(3)}`};}},...(!weaving?collisionArenaTasks:[])]);}
