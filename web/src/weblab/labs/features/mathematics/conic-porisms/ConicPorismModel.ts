import type { Point } from '../../../animation/ExperimentScene';
export type HPoint=readonly[number,number,number];
export function join(a:HPoint,b:HPoint):HPoint{
    const v=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],n=Math.hypot(...v);
    return n<1e-14?[0,0,0]:[v[0]/n,v[1]/n,v[2]/n];
}
export const homogeneous=(p:Point):HPoint=>[p.x,p.y,1];
export function finitePoint(p:HPoint):Point|null{return Math.abs(p[2])>1e-8?{x:p[0]/p[2],y:p[1]/p[2]}:null;}
export function incidence(p:HPoint,line:HPoint):number{return Math.abs(p[0]*line[0]+p[1]*line[1]+p[2]*line[2])/(Math.hypot(...p)*Math.hypot(...line)||1);}
export function conicSix(phase:number,ratio:number,offset=0):{points:Point[];tangents:HPoint[]}{
    const base=[0,.77,1.84,2.89,4.06,5.31],a=2.7,b=a*ratio;
    const angles=base.map((u,i)=>u+phase*.32+.1*Math.sin(phase*.71+i*1.73)+(i===0?offset:0));
    return{points:angles.map(t=>({x:a*Math.cos(t),y:b*Math.sin(t)})),tangents:angles.map(t=>[Math.cos(t)/a,Math.sin(t)/b,-1])};
}
export function pascalGeometry(phase:number,ratio:number,offset=0,radialDefect=0){
    const q=conicSix(phase,ratio,offset);q.points[0]={x:q.points[0].x*(1+radialDefect),y:q.points[0].y*(1+radialDefect)};
    const p=q.points.map(homogeneous),lines=p.map((a,i)=>join(a,p[(i+1)%6]));
    const crossings=[join(lines[0],lines[3]),join(lines[1],lines[4]),join(lines[2],lines[5])],line=join(crossings[0],crossings[1]);
    return{...q,lines,crossings,line,error:Math.max(...crossings.map(p=>incidence(p,line)))};
}
export function brianchonGeometry(phase:number,ratio:number,offset=0,supportDefect=0){
    const q=conicSix(phase,ratio,offset),first=q.tangents[0];q.tangents[0]=[first[0],first[1],-(1+supportDefect)];
    const vertices=q.tangents.map((a,i)=>join(a,q.tangents[(i+1)%6]));
    const diagonals=[0,1,2].map(i=>join(vertices[i],vertices[i+3])),point=join(diagonals[0],diagonals[1]);
    return{...q,vertices,diagonals,point,error:Math.max(...diagonals.map(l=>incidence(point,l)))};
}
export function ponceletGeometry(n:number,phase:number,ratio:number,perturb=0){
    const count=Math.max(3,Math.round(n)),rho=Math.max(.1,Math.min(.99,Math.cos(Math.PI/count)+perturb));
    const project=(p:Point):Point=>({x:2.35*p.x/(1+.19*p.x),y:2.35*ratio*p.y/(1+.19*p.x)});
    const base:Point[]=[{x:Math.cos(phase*.4),y:Math.sin(phase*.4)}];let tangentError=0;
    for(let i=0;i<count;i++){const p=base[i],q=Math.sqrt(1-rho*rho),normal={x:rho*p.x-q*p.y,y:rho*p.y+q*p.x};
        const next={x:2*rho*normal.x-p.x,y:2*rho*normal.y-p.y};base.push(next);
        tangentError=Math.max(tangentError,Math.abs(normal.x*p.x+normal.y*p.y-rho));}
    return{rho,base,points:base.map(project),outer:Array.from({length:193},(_,i)=>project({x:Math.cos(i*Math.PI/96),y:Math.sin(i*Math.PI/96)})),
        inner:Array.from({length:193},(_,i)=>project({x:rho*Math.cos(i*Math.PI/96),y:rho*Math.sin(i*Math.PI/96)})),
        error:Math.hypot(base[count].x-base[0].x,base[count].y-base[0].y),tangentError};
}
