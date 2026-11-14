import type {Point} from '../../../animation/ExperimentScene';
import {ellipseBounce,causticParameter} from './AdvancedGeometry';

/** Inward unit velocity with prescribed invariant, valid in both caustic branches. */
export function confocalOrbit(a:number,b:number,lambda:number,angle:number,count=128){
    const p={x:a*Math.cos(angle),y:b*Math.sin(angle)},u={x:b*Math.cos(angle),y:a*Math.sin(angle)},length=Math.hypot(u.x,u.y);
    if(lambda<0||lambda>length*length+1e-9)throw new Error('Initial point cannot support this caustic');
    const normal=Math.sqrt(Math.max(0,lambda))/length,tangent=Math.sqrt(Math.max(0,1-normal*normal));
    let v={x:(-u.x*normal-u.y*tangent)/length,y:(-u.y*normal+u.x*tangent)/length},point=p;
    const points=[p],parameters:number[]=[],lengths=[0];
    for(let i=0;i<count;i++){
        parameters.push(causticParameter(a,b,point,v));const next=ellipseBounce(a,b,point,v);
        lengths.push(lengths[lengths.length-1]+Math.hypot(next.point.x-point.x,next.point.y-point.y));points.push(next.point);point=next.point;v=next.direction;
    }return{points,parameters,lengths,a,b,lambda,angle};
}
export function ensemblePoint(orbit:ReturnType<typeof confocalOrbit>,distance:number):Point{
    const d=Math.max(0,distance);
    if(d<orbit.lengths[0])Object.assign(orbit,confocalOrbit(orbit.a,orbit.b,orbit.lambda,orbit.angle));
    while(d>orbit.lengths[orbit.lengths.length-1]){
        const points=orbit.points,p=points[points.length-1],before=points[points.length-2],length=Math.hypot(p.x-before.x,p.y-before.y),incoming={x:(p.x-before.x)/length,y:(p.y-before.y)/length},nx=p.x/(orbit.a**2),ny=p.y/(orbit.b**2),dot=(incoming.x*nx+incoming.y*ny)/(nx*nx+ny*ny),v={x:incoming.x-2*dot*nx,y:incoming.y-2*dot*ny};
        const next=ellipseBounce(orbit.a,orbit.b,p,v);orbit.parameters.push(causticParameter(orbit.a,orbit.b,p,v));orbit.points.push(next.point);orbit.lengths.push(orbit.lengths[orbit.lengths.length-1]+next.length);
        if(orbit.points.length>257){orbit.points.shift();orbit.lengths.shift();orbit.parameters.shift();}
    }
    let i=1;while(i<orbit.lengths.length-1&&orbit.lengths[i]<d)i++;
    const a=orbit.points[i-1],b=orbit.points[i],t=(d-orbit.lengths[i-1])/(orbit.lengths[i]-orbit.lengths[i-1]);return{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
}
