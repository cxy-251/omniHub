import type { Point } from '../../../animation/ExperimentScene';

const add=(p:Point,q:Point,k=1):Point=>({x:p.x+k*q.x,y:p.y+k*q.y});
const unit=(p:Point):Point=>{const d=Math.hypot(p.x,p.y);return{x:p.x/d,y:p.y/d};};
export const cross2=(p:Point,q:Point):number=>p.x*q.y-p.y*q.x;
export function signedPolygonArea(points:readonly Point[]):number{
    return points.reduce((sum,p,i)=>sum+cross2(p,points[(i+1)%points.length]),0)/2;
}
/** Diagonal conic polarity; the center has a projective polar at infinity, never a fake finite line. */
export function conicPolar(a:number,b:number,pole:Point){
    const q=pole.x**2/a**2+pole.y**2/b**2,n={x:pole.x/a**2,y:pole.y/b**2},norm=n.x*n.x+n.y*n.y;
    const foot=norm>1e-18?{x:n.x/norm,y:n.y/norm}:null;
    const contacts:Point[]=[];
    if(q>=1-1e-12){
        const x=pole.x/a,y=pole.y/b,k=Math.sqrt(Math.max(0,q-1));
        contacts.push({x:a*(x-y*k)/q,y:b*(y+x*k)/q});
        if(k>1e-8)contacts.push({x:a*(x+y*k)/q,y:b*(y-x*k)/q});
    }
    return{q,normal:n,foot,direction:{x:-n.y,y:n.x},contacts};
}
export function conjugateDiameters(a:number,b:number,t:number,offset=.45){
    const p={x:a*Math.cos(t),y:b*Math.sin(t)},q={x:-a*Math.sin(t),y:b*Math.cos(t)},k=Math.sqrt(1-offset*offset);
    const midpoint={x:p.x*offset,y:p.y*offset};
    // Translate the ab-area parallelogram to the center. Its four vertices stay inside the ellipse
    // for the complete cycle, unlike the corner P+Q of an origin-anchored construction.
    const parallelogram=[{x:(-p.x-q.x)/2,y:(-p.y-q.y)/2},{x:(p.x-q.x)/2,y:(p.y-q.y)/2},
        {x:(p.x+q.x)/2,y:(p.y+q.y)/2},{x:(-p.x+q.x)/2,y:(-p.y+q.y)/2}];
    return{p,q,midpoint,first:add(midpoint,q,k),second:add(midpoint,q,-k),determinant:cross2(p,q),parallelogram};
}
/** Exact line/ellipse intersection followed by specular reflection in its gradient normal. */
export function ellipseBounce(a:number,b:number,p:Point,v:Point){
    const denominator=v.x*v.x/(a*a)+v.y*v.y/(b*b);
    const length=-2*(p.x*v.x/(a*a)+p.y*v.y/(b*b))/denominator;
    let next=add(p,v,length);const correction=Math.sqrt(next.x*next.x/(a*a)+next.y*next.y/(b*b));
    next={x:next.x/correction,y:next.y/correction};
    const normal=unit({x:next.x/(a*a),y:next.y/(b*b)}),dot=v.x*normal.x+v.y*normal.y;
    return{point:next,direction:unit(add(v,normal,-2*dot)),length};
}
export function causticParameter(a:number,b:number,p:Point,v:Point):number{
    return a*a*v.y*v.y+b*b*v.x*v.x-cross2(p,v)**2;
}
/** A moving initial vertex generates a family of valid orbits with one fixed elliptic caustic. */
export function ellipseBilliard(a:number,b:number,lambda:number,t:number,count=48){
    const start={x:a*Math.cos(t),y:b*Math.sin(t)},aa=Math.sqrt(a*a-lambda),bb=Math.sqrt(b*b-lambda);
    const contact=conicPolar(aa,bb,start).contacts[0],initial=unit({x:contact.x-start.x,y:contact.y-start.y});
    const points=[start],parameters:number[]=[];let p=start,v=initial;
    for(let i=0;i<count;i++){
        parameters.push(causticParameter(a,b,p,v));
        const next=ellipseBounce(a,b,p,v);p=next.point;v=next.direction;points.push(p);
    }
    return{points,parameters,aa,bb};
}
export function parabolaSegment(f:number,u:number,h:number){
    const curve=(x:number):Point=>({x,y:x*x/(4*f)}),first=curve(u-h),second=curve(u+h),apex=curve(u);
    return{first,second,apex,triangleArea:h*h*h/(4*f),area:h*h*h/(3*f),
        chord:(x:number)=>u*x/(2*f)+(h*h-u*u)/(4*f)};
}
export function parabolicTriangles(f:number,u:number,h:number,depth:number):Point[][]{
    const q=parabolaSegment(f,u,h),triangles=[[q.first,q.apex,q.second]];
    if(depth>0)triangles.push(...parabolicTriangles(f,u-h/2,h/2,depth-1),...parabolicTriangles(f,u+h/2,h/2,depth-1));
    return triangles;
}
export function parabolaCurvature(f:number,u:number){
    const p={x:u,y:u*u/(4*f)},normal={x:-u/(2*f),y:1},factor=2*f+u*u/(2*f);
    const center=add(p,normal,factor);return{p,normal,center,radius:factor*Math.hypot(normal.x,normal.y)};
}
export function hyperbolicCoordinates(a:number,b:number,u:number,branch=1){
    const sign=branch<0?-1:1,p={x:sign*a*Math.cosh(u),y:b*Math.sinh(u)};
    return{p,U:p.x/a+p.y/b,V:p.x/a-p.y/b,sectorArea:sign*a*b*u/2};
}
export function involute(r:number,t:number){
    const contact={x:r*Math.cos(t),y:r*Math.sin(t)};
    return{contact,point:{x:r*(Math.cos(t)+t*Math.sin(t)),y:r*(Math.sin(t)-t*Math.cos(t))},length:r*t};
}
