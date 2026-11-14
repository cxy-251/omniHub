import { mix,type Point } from '../../../animation/ExperimentScene';

export function bezierControls(kind:string,bend:number):Point[]{
    if(kind==='arch')return[{x:-2.6,y:-1.1},{x:-1.7,y:2.1*bend},{x:1.7,y:2.1*bend},{x:2.6,y:-1.1}];
    if(kind==='loop')return[{x:-1.8,y:-1.1},{x:3,y:2.1*bend},{x:-3,y:2.1*bend},{x:1.8,y:-1.1}];
    return[{x:-2.6,y:-1.1},{x:-1.3,y:2.1*bend},{x:1.3,y:-2.1*bend},{x:2.6,y:1.1}];
}
export function bernsteinWeights(t:number):number[]{return[(1-t)**3,3*(1-t)**2*t,3*(1-t)*t*t,t**3];}
/** Monotone hull, without reordering or modifying the editable control polygon. */
export function bezierHull(control:readonly Point[]):Point[]{
    const points=control.map(p=>({...p})).sort((a,b)=>a.x-b.x||a.y-b.y),turn=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    const half=(source:readonly Point[])=>{const result:Point[]=[];for(const p of source){while(result.length>=2&&turn(result[result.length-2],result[result.length-1],p)<=0)result.pop();result.push(p);}return result;};
    return [...half(points).slice(0,-1),...half([...points].reverse()).slice(0,-1)];
}
export function bezierConstruction(control:readonly Point[],t:number){
    const first=control.slice(0,3).map((p,i)=>mix(p,control[i+1],t)),second=first.slice(0,2).map((p,i)=>mix(p,first[i+1],t));
    const point=mix(second[0],second[1],t),weights=bernsteinWeights(t);
    const direct={x:control.reduce((sum,p,i)=>sum+p.x*weights[i],0),y:control.reduce((sum,p,i)=>sum+p.y*weights[i],0)};
    const derivative={x:3*(second[1].x-second[0].x),y:3*(second[1].y-second[0].y)};
    return{first,second,point,direct,weights,derivative};
}
export function bezierSecondDerivative(control:readonly Point[],t:number):Point{
    return{x:6*((1-t)*(control[2].x-2*control[1].x+control[0].x)+t*(control[3].x-2*control[2].x+control[1].x)),
        y:6*((1-t)*(control[2].y-2*control[1].y+control[0].y)+t*(control[3].y-2*control[2].y+control[1].y))};
}
export function joinedBezier(control:readonly Point[],mode:string){
    const end=control[3],v={x:end.x-control[2].x,y:end.y-control[2].y},length=Math.max(1e-9,Math.hypot(v.x,v.y)),scale=mode==='g1'?.5:1;
    const first=mode==='corner'?{x:end.x+.4,y:end.y+1.1}:{x:end.x+v.x*scale,y:end.y+v.y*scale};
    const second=mode==='c2'?{x:2*first.x-end.x+end.x-2*control[2].x+control[1].x,y:2*first.y-end.y+end.y-2*control[2].y+control[1].y}:{x:end.x+2.2,y:end.y-1.5};
    const next=[end,first,second,{x:end.x+3*v.x/length+.5,y:end.y+3*v.y/length+.7}],a=bezierConstruction(control,1).derivative,b=bezierConstruction(next,0).derivative;
    return{control:next,derivativeError:Math.hypot(a.x-b.x,a.y-b.y),tangentCross:a.x*b.y-a.y*b.x};
}
