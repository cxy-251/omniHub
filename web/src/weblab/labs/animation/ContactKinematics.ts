import type {Point} from './ExperimentScene';
/** Instantaneous contact data owned by the solver, not inferred from rendered motion. */
export interface ContactSnapshotData{
    readonly point:Point;readonly normal:Point;readonly before:Point;readonly after:Point;
    readonly counterpartBefore:Point;readonly counterpartAfter:Point;
    readonly mass:number;readonly impulse:number;readonly restitution:number;
    readonly kineticBefore:number;readonly kineticAfter:number;readonly heat:number;readonly work:number;
    readonly time:number;readonly exactTime:boolean;
}
export function contactAudit(q:ContactSnapshotData){const values=[q.point.x,q.point.y,q.normal.x,q.normal.y,q.before.x,q.before.y,q.after.x,q.after.y,q.counterpartBefore.x,q.counterpartBefore.y,q.counterpartAfter.x,q.counterpartAfter.y,q.mass,q.impulse,q.restitution,q.kineticBefore,q.kineticAfter,q.heat,q.work,q.time];
    const length=Math.hypot(q.normal.x,q.normal.y);if(!values.every(Number.isFinite)||Math.abs(length-1)>1e-6||q.mass<=0||q.restitution<0||q.restitution>1||q.impulse<0||q.heat< -1e-8)throw new Error('Invalid contact snapshot');
    const n=q.normal,t={x:-n.y,y:n.x},dot=(v:Point,w:Point)=>v.x*w.x+v.y*w.y,
        beforeNormal=dot({x:q.before.x-q.counterpartBefore.x,y:q.before.y-q.counterpartBefore.y},n),afterNormal=dot({x:q.after.x-q.counterpartAfter.x,y:q.after.y-q.counterpartAfter.y},n),dv={x:q.after.x-q.before.x,y:q.after.y-q.before.y};
    const subjectKChange=.5*q.mass*(q.after.x*q.after.x+q.after.y*q.after.y-q.before.x*q.before.x-q.before.y*q.before.y);
    return{beforeNormal,afterNormal,tangentChange:dot(dv,t),restitutionResidual:afterNormal+q.restitution*beforeNormal,
        impulseResidual:q.mass*dot(dv,n)-q.impulse,energyResidual:q.kineticAfter-q.kineticBefore+q.heat-q.work,
        subjectKChange,counterpartKChange:q.kineticAfter-q.kineticBefore-subjectKChange};
}
