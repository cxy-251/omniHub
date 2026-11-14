import type { Point } from '../../../animation/ExperimentScene';

export const TAU=2*Math.PI;
export const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
export function ellipseOffset(a:number,b:number,t:number,d:number){
    const p={x:a*Math.cos(t),y:b*Math.sin(t)},dx=-a*Math.sin(t),dy=b*Math.cos(t),speed=Math.hypot(dx,dy);
    const normal={x:-dy/speed,y:dx/speed},curvature=a*b/speed**3;
    return{p,normal,point:{x:p.x+d*normal.x,y:p.y+d*normal.y},curvature,factor:1-d*curvature};
}
export function bezierOffset(t:number,d:number){
    const ps=[{x:-2,y:-1.2},{x:-1.2,y:2.2},{x:1.2,y:-2.2},{x:2,y:1.2}],u=1-t;
    const p={x:u**3*ps[0].x+3*u*u*t*ps[1].x+3*u*t*t*ps[2].x+t**3*ps[3].x,y:u**3*ps[0].y+3*u*u*t*ps[1].y+3*u*t*t*ps[2].y+t**3*ps[3].y};
    const derivative=(axis:'x'|'y')=>3*(u*u*(ps[1][axis]-ps[0][axis])+2*u*t*(ps[2][axis]-ps[1][axis])+t*t*(ps[3][axis]-ps[2][axis]));
    const second=(axis:'x'|'y')=>6*(u*(ps[2][axis]-2*ps[1][axis]+ps[0][axis])+t*(ps[3][axis]-2*ps[2][axis]+ps[1][axis]));
    const dx=derivative('x'),dy=derivative('y'),speed=Math.hypot(dx,dy),normal={x:-dy/speed,y:dx/speed},curvature=(dx*second('y')-dy*second('x'))/speed**3;
    return{p,normal,curvature,point:{x:p.x+d*normal.x,y:p.y+d*normal.y},factor:1-d*curvature};
}
/** Includes even-multiplicity contacts. A sign-change-only scan misses the exact first offset cusp. */
export function boundedScalarRoots(fn:(t:number)=>number,from:number,to:number,count=720):number[]{
    const roots:number[]=[],step=(to-from)/count,values=Array.from({length:count+1},(_,i)=>fn(from+i*step));
    const append=(t:number)=>{if(!roots.some(u=>Math.abs(u-t)<1e-7))roots.push(t);};
    for(let i=0;i<=count;i++)if(Math.abs(values[i])<1e-12)append(from+i*step);
    for(let i=0;i<count;i++)if(values[i]*values[i+1]<0){let a=from+i*step,b=a+step,fa=values[i];for(let j=0;j<40;j++){const m=(a+b)/2,fm=fn(m);if(fa*fm<=0)b=m;else{a=m;fa=fm;}}append((a+b)/2);}
    for(let i=1;i<count;i++)if(Math.abs(values[i])<Math.abs(values[i-1])&&Math.abs(values[i])<Math.abs(values[i+1])){
        let a=from+(i-1)*step,b=from+(i+1)*step;for(let j=0;j<48;j++){const l=a+(b-a)/3,r=b-(b-a)/3;if(Math.abs(fn(l))<Math.abs(fn(r)))b=r;else a=l;}const t=(a+b)/2;if(Math.abs(fn(t))<1e-9)append(t);
    }return roots.sort((a,b)=>a-b);
}
export function ellipseOffsetSingularities(a:number,b:number,d:number):number[]{
    if(d<=0)return[];const value=(Math.pow(d*a*b,2/3)-b*b)/(a*a-b*b);if(value< -1e-12||value>1+1e-12)return[];
    const angle=Math.asin(Math.sqrt(Math.max(0,Math.min(1,value)))),roots=[angle,Math.PI-angle,Math.PI+angle,TAU-angle].map(t=>t===TAU?0:t);
    return roots.filter((t,i)=>roots.findIndex(u=>Math.abs(u-t)<1e-7)===i);
}
/** Exact polar branches; no marching-square ambiguity at the lemniscate crossing. */
export function cassiniPoint(a:number,b:number,t:number,branch=1):Point|null{
    const disc=b**4-a**4*Math.sin(2*t)**2;if(disc< -1e-12)return null;
    const r2=a*a*Math.cos(2*t)+branch*Math.sqrt(Math.max(0,disc));if(r2< -1e-12)return null;
    const r=Math.abs(r2)<1e-12*Math.max(a*a,b*b)?0:Math.sqrt(Math.max(0,r2));return{x:r*Math.cos(t),y:r*Math.sin(t)};
}
export function rationalWeights(w:number,t:number):[number,number,number]{const a=(1-t)**2,b=2*w*t*(1-t),c=t*t,q=a+b+c;return[a/q,b/q,c/q];}
export function rationalBezier(p:readonly Point[],w:number,t:number):Point{
    const [a,b,c]=rationalWeights(w,t);return{x:a*p[0].x+b*p[1].x+c*p[2].x,y:a*p[0].y+b*p[1].y+c*p[2].y};
}
export function reuleaux(width:number,count=240):Point[]{
    const r=width/Math.sqrt(3),vertices=Array.from({length:3},(_,i)=>({x:r*Math.cos(Math.PI/2+i*TAU/3),y:r*Math.sin(Math.PI/2+i*TAU/3)}));
    const points:Point[]=[];
    for(let k=0;k<3;k++){
        const center=vertices[k],a=vertices[(k+1)%3],angle=Math.atan2(a.y-center.y,a.x-center.x);
        for(let j=0;j<=count/3;j++){const t=angle+j/(count/3)*Math.PI/3;points.push({x:center.x+width*Math.cos(t),y:center.y+width*Math.sin(t)});}
    }return points;
}
export function rotate(p:Point,t:number):Point{return{x:p.x*Math.cos(t)-p.y*Math.sin(t),y:p.x*Math.sin(t)+p.y*Math.cos(t)};}
/** Exact support over the three circular arcs, not the extrema of a sampled polygon. */
export function reuleauxSupport(width:number,direction:Point){
    const length=Math.hypot(direction.x,direction.y);if(!(length>0))throw new Error('Nonzero support direction required');
    const n={x:direction.x/length,y:direction.y/length},r=width/Math.sqrt(3),vertices=Array.from({length:3},(_,i)=>({x:r*Math.cos(Math.PI/2+i*TAU/3),y:r*Math.sin(Math.PI/2+i*TAU/3)})),candidates=[...vertices];
    for(let k=0;k<3;k++){const c=vertices[k],first=vertices[(k+1)%3],start=Math.atan2(first.y-c.y,first.x-c.x),angle=((Math.atan2(n.y,n.x)-start)%TAU+TAU)%TAU;
        if(angle<=Math.PI/3+1e-12)candidates.push({x:c.x+width*n.x,y:c.y+width*n.y});}
    let point=candidates[0],value=point.x*n.x+point.y*n.y;for(const p of candidates){const q=p.x*n.x+p.y*n.y;if(q>value){value=q;point=p;}}return{point,value};
}
export function mobius(p:Point,k:number):Point|null{
    // w=z/(1+kz), determinant 1. Pole -1/k is explicit.
    const x=1+k*p.x,y=k*p.y,d=x*x+y*y;if(d<1e-28)return null;
    return{x:(p.x*x+p.y*y)/d,y:(p.y*x-p.x*y)/d};
}
export function mobiusDerivative(p:Point,k:number):Point|null{
    const x=1+k*p.x,y=k*p.y,d=x*x+y*y;if(d<1e-28)return null;return{x:(x*x-y*y)/(d*d),y:-2*x*y/(d*d)};
}
/** Roots of f' for the actual complex cubic product; the repeated critical point is retained. */
export function newtonCriticalPoints(roots:readonly Point[]):Point[]{
    const multiply=(a:Point,b:Point)=>({x:a.x*b.x-a.y*b.y,y:a.x*b.y+a.y*b.x}),sum=roots.reduce((a,p)=>({x:a.x+p.x,y:a.y+p.y}),{x:0,y:0}),squared=multiply(sum,sum),pairs=[multiply(roots[0],roots[1]),multiply(roots[0],roots[2]),multiply(roots[1],roots[2])].reduce((a,p)=>({x:a.x+p.x,y:a.y+p.y}),{x:0,y:0}),
        real=squared.x-3*pairs.x,imaginary=squared.y-3*pairs.y,magnitude=Math.hypot(real,imaginary),square={x:Math.sqrt(Math.max(0,(magnitude+real)/2)),y:(imaginary<0?-1:1)*Math.sqrt(Math.max(0,(magnitude-real)/2))};
    return[-1,1].map(sign=>({x:(sum.x+sign*square.x)/3,y:(sum.y+sign*square.y)/3}));
}
export interface NewtonResult {root:number;steps:number;path:Point[];status:'root'|'derivative'|'limit'|'overflow'}
export function newtonOrbit(start:Point,roots:readonly Point[],maximum=48):NewtonResult{
    let p={...start};const path=[p];
    for(let step=0;step<maximum;step++){
        const root=roots.findIndex(r=>Math.hypot(p.x-r.x,p.y-r.y)<1e-6);if(root>=0)return{root,steps:step,path,status:'root'};
        // f'/f=Σ1/(z-r). Equivalent Newton update without expanding coefficients.
        let x=0,y=0;for(const r of roots){const a=p.x-r.x,b=p.y-r.y,d=a*a+b*b;x+=a/d;y-=b/d;}
        const d=x*x+y*y;if(!Number.isFinite(d)||Math.hypot(p.x,p.y)>1e7)return{root:-1,steps:step,path,status:'overflow'};
        if(d<1e-20)return{root:-1,steps:step,path,status:'derivative'};
        p={x:p.x-x/d,y:p.y+y/d};path.push(p);
    }return{root:-1,steps:maximum,path,status:'limit'};
}
export function kernel(t:number,width:number,kind:string):number{
    if(Math.abs(t)>width)return 0;if(kind==='ramp')return(t+width)/(2*width*width);return kind==='box'?1/(2*width):Math.max(0,1-Math.abs(t)/width)/width;
}
export function signal(t:number,kind:string,levels?:readonly number[]):number{
    if(kind==='custom'&&levels){if(t< -2||t>2)return 0;const i=Math.min(3,Math.floor(t+2)),f=t+2-i;return levels[i]*(1-f)+levels[i+1]*f;}
    if(kind==='triangle')return Math.max(0,1-Math.abs(t)/1.2);
    if(kind==='double')return Math.abs(t-.9)<.45||Math.abs(t+.9)<.45?1:0;
    return Math.abs(t)<=1?1:0;
}
export function convolution(t:number,width:number,kind:string,input:string,count=600,levels?:readonly number[]):number{
    const step=6/count;let result=0;for(let i=0;i<count;i++){const x=-3+(i+.5)*step;result+=signal(x,input,levels)*kernel(t-x,width,kind)*step;}return result;
}
