import type { Point } from '../../../animation/ExperimentScene';

export function unit(p:Point):Point{const r=Math.hypot(p.x,p.y);return{x:p.x/r,y:p.y/r};}
export function reflectedRay(direction:Point,normal:Point):Point{
    const d=direction.x*normal.x+direction.y*normal.y;return{x:direction.x-2*d*normal.x,y:direction.y-2*d*normal.y};
}
export function parabolaPoint(focal:number,x:number){
    const point={x,y:x*x/(4*focal)},focus={x:0,y:focal},foot={x,y:-focal},normal=unit({x:-x/(2*focal),y:1});
    return{point,focus,foot,normal,reflected:reflectedRay({x:0,y:-1},normal)};
}
export function tiltedParabolaPath(focal:number,x:number,tilt:number){
    const q=parabolaPoint(focal,x),incoming={x:Math.sin(tilt),y:-Math.cos(tilt)},reflected=reflectedRay(incoming,q.normal),height=3.3;
    const source={x:x-(height-q.point.y)*Math.tan(tilt),y:height};
    const next=Math.abs(reflected.x)>1e-10?(4*focal*reflected.y-2*x*reflected.x)/(reflected.x*reflected.x):Infinity;
    const length=Math.min(3,next>1e-8?next:3),end={x:q.point.x+length*reflected.x,y:q.point.y+length*reflected.y},along=Math.max(0,(q.focus.x-x)*reflected.x+(q.focus.y-q.point.y)*reflected.y);
    return{source,point:q.point,end,incoming,reflected,miss:Math.hypot(q.focus.x-x-along*reflected.x,q.focus.y-q.point.y-along*reflected.y)};
}
export function hyperbolaPoint(eccentricity:number,u:number){
    const a=1,b=Math.sqrt(eccentricity*eccentricity-1);
    return{point:{x:a*Math.cosh(u),y:b*Math.sinh(u)},left:{x:-eccentricity,y:0},right:{x:eccentricity,y:0},a,b};
}
export function mirrorRay(radius:number,angle:number){
    const normal={x:Math.cos(angle),y:Math.sin(angle)},point={x:radius*normal.x,y:radius*normal.y};
    const reflected=reflectedRay({x:1,y:0},normal),length=radius*Math.cos(angle)/2;
    return{point,normal,reflected,length,caustic:{x:point.x+length*reflected.x,y:point.y+length*reflected.y}};
}
/** Model-space clipping, not a renderer-side change of ray direction. */
export function rayInBounds(start:Point,direction:Point,bounds:readonly[number,number,number,number]):Point{
    const candidates=[direction.x>1e-10?(bounds[1]-start.x)/direction.x:direction.x< -1e-10?(bounds[0]-start.x)/direction.x:Infinity,
        direction.y>1e-10?(bounds[3]-start.y)/direction.y:direction.y< -1e-10?(bounds[2]-start.y)/direction.y:Infinity];
    const t=Math.min(...candidates.filter(q=>q>=0));return{x:start.x+t*direction.x,y:start.y+t*direction.y};
}
export function firstReflectionEnd(radius:number,angle:number,bounds:readonly[number,number,number,number]):Point{
    const ray=mirrorRay(radius,angle),travel=2*radius*Math.cos(angle);
    const next={x:ray.point.x+travel*ray.reflected.x,y:ray.point.y+travel*ray.reflected.y};
    return next.x>=0?next:rayInBounds(ray.point,ray.reflected,bounds);
}
