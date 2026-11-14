import {circle,path,vector,label,fixed,type ExperimentScene} from '../../animation/ExperimentScene';
import {contactAudit,type ContactSnapshotData} from '../../animation/ContactKinematics';
import {observe} from './ObservationFocus';
/** Pure shared geometry: preserves the real contact point and world camera, allocates no native resources. */
export function appendContactSnapshot(s:ExperimentScene,q:ContactSnapshotData,id='contact-snapshot',description='',units:{speed:string;energy:string}={speed:'m/s',energy:'J'}):void{
    const a=contactAudit(q),start=s.shapes.length,p=q.point,n=q.normal,t={x:-n.y,y:n.x},counterMoves=Math.hypot(q.counterpartBefore.x,q.counterpartBefore.y)+Math.hypot(q.counterpartAfter.x,q.counterpartAfter.y)>1e-10,
        scale=Math.min(.18,.9/Math.max(1,Math.hypot(q.before.x,q.before.y),Math.hypot(q.after.x,q.after.y),Math.hypot(q.counterpartBefore.x,q.counterpartBefore.y),Math.hypot(q.counterpartAfter.x,q.counterpartAfter.y)));
    circle(s,p,.13,'purple',.9);path(s,[{x:p.x-.38*n.x,y:p.y-.38*n.y},{x:p.x+.38*n.x,y:p.y+.38*n.y}],'cyan',1.5,.9);
    path(s,[{x:p.x-.24*t.x,y:p.y-.24*t.y},{x:p.x+.24*t.x,y:p.y+.24*t.y}],'muted',1,.55);
    vector(s,{x:p.x-q.before.x*scale,y:p.y-q.before.y*scale},p,'muted',.8);vector(s,p,{x:p.x+q.after.x*scale,y:p.y+q.after.y*scale},'purple',.95);
    if(counterMoves){vector(s,{x:p.x-q.counterpartBefore.x*scale,y:p.y-q.counterpartBefore.y*scale},p,'cyan',.65);vector(s,p,{x:p.x+q.counterpartAfter.x*scale,y:p.y+q.counterpartAfter.y*scale},'amber',.75);}
    label(s,'接触快照',p,'purple',12,20);
    const rows=[{label:'碰前相对法向速度',value:a.beforeNormal.toFixed(6)+' '+units.speed},{label:'碰后相对法向速度',value:a.afterNormal.toFixed(6)+' '+units.speed},
        {label:'单球切向速度变化',value:a.tangentChange.toExponential(3)+' '+units.speed},{label:'恢复系数残差',value:a.restitutionResidual.toExponential(3)},
        {label:'接触动能收支残差',value:a.energyResidual.toExponential(3)+' '+units.energy}];s.readouts.push(...rows);
    observe(s,{id,label:'同一接触的冲量、相对速度与动能收支',at:p,formula:'(v⁺−u⁺)·n=−e(v⁻−u⁻)·n；ΔK+Q=W外',
        description:`t=${q.time.toFixed(6)} s，${q.exactTime?'按模型子步内求根记录的接触时刻':'自适应子步检测快照，不声称解析碰撞时刻'}。灰/紫为本球碰前/后，${counterMoves?'青/金为对侧碰前/后速度，':'对侧静止不画零速箭头，'}青细线为法向；所有速度箭头共同比例 ${scale.toFixed(5)} 世界单位/(${units.speed})。本球 ΔK=${fixed(a.subjectKChange,5)} ${units.energy}，对侧 ΔK=${fixed(a.counterpartKChange,5)} ${units.energy}，Q=${fixed(q.heat,5)} ${units.energy}，W外=${fixed(q.work,5)} ${units.energy}。切向检查的是本球惯性速度，转动从动件的相对切向速度不必保持。${description} 冲量残差 ${a.impulseResidual.toExponential(3)}。快照不是当前球，也不替代时间回看。`,readoutLabels:rows.map(r=>r.label)},s.shapes.slice(start));
}
