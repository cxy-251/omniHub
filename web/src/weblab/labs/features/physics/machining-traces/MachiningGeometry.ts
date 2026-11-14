import type { Point } from '../../../animation/ExperimentScene';
import { sampleCurve,TAU } from '../../../animation/CurveSampling';

export const rotate=(p:Point,t:number):Point=>({x:p.x*Math.cos(t)-p.y*Math.sin(t),y:p.x*Math.sin(t)+p.y*Math.cos(t)});
const dot=(a:Point,b:Point)=>a.x*b.x+a.y*b.y;
export function reuleauxVertices(width:number):Point[]{
    return Array.from({length:3},(_,i)=>({x:width/Math.sqrt(3)*Math.cos(i*TAU/3),y:width/Math.sqrt(3)*Math.sin(i*TAU/3)}));
}
/** Exact support, not the extrema of a sampled polygon. Each boundary arc spans precisely π/3. */
export function reuleauxSupport(width:number,normal:Point):number{
    const vertices=reuleauxVertices(width),angle=Math.atan2(normal.y,normal.x);
    let value=Math.max(...vertices.map(p=>dot(p,normal)));
    vertices.forEach((v,i)=>{
        const middle=i*TAU/3+Math.PI,difference=Math.atan2(Math.sin(angle-middle),Math.cos(angle-middle));
        if(Math.abs(difference)<=Math.PI/6+1e-12)value=Math.max(value,dot(v,normal)+width);
    });return value;
}
/** Exact material support point; endpoints and circular arcs are tested, never polygon extrema. */
export function reuleauxContact(width:number,angle:number,normal:Point):Point{
    const n=rotate(normal,-angle),length=Math.hypot(n.x,n.y);
    if(!(width>0)||!Number.isFinite(width+angle+length)||length<1e-12)throw new Error('Invalid support direction');
    const unit={x:n.x/length,y:n.y/length},vertices=reuleauxVertices(width),candidates=[...vertices],direction=Math.atan2(unit.y,unit.x);
    vertices.forEach((v,i)=>{const middle=i*TAU/3+Math.PI,difference=Math.atan2(Math.sin(direction-middle),Math.cos(direction-middle));
        if(Math.abs(difference)<=Math.PI/6+1e-12)candidates.push({x:v.x+width*unit.x,y:v.y+width*unit.y});});
    const local=candidates.reduce((a,b)=>dot(a,unit)>=dot(b,unit)?a:b),p=rotate(local,angle),center=reuleauxPose(width,angle,false).center;
    return{x:p.x+center.x,y:p.y+center.y};
}
export function reuleauxPose(width:number,angle:number,includeBoundary=true){
    const support=(normal:Point)=>reuleauxSupport(width,rotate(normal,-angle));
    const center={x:(support({x:-1,y:0})-support({x:1,y:0}))/2,y:(support({x:0,y:-1})-support({x:0,y:1}))/2};
    const move=(p:Point)=>{const q=rotate(p,angle);return{x:q.x+center.x,y:q.y+center.y};};
    const boundary:Point[]=[];
    if(includeBoundary)reuleauxVertices(width).forEach((v,i)=>{
        for(let j=0;j<32;j++){
            const q=i*TAU/3+Math.PI-Math.PI/6+j/32*Math.PI/3;
            boundary.push(move({x:v.x+width*Math.cos(q),y:v.y+width*Math.sin(q)}));
        }
    });
    return{center,boundary,vertices:reuleauxVertices(width).map(move),
        widthX:support({x:1,y:0})+support({x:-1,y:0}),widthY:support({x:0,y:1})+support({x:0,y:-1})};
}
export function trammelPose(a:number,b:number,t:number){
    const d=a-b;
    return{horizontal:{x:d*Math.cos(t),y:0},vertical:{x:0,y:-d*Math.sin(t)},pen:{x:a*Math.cos(t),y:b*Math.sin(t)}};
}
export function inversorPose(t:number,arcDegrees=72){
    const long=3.2,side=2.1,k=long*long-side*side,theta=arcDegrees*Math.PI/180*Math.sin(t);
    const input={x:1+Math.cos(theta),y:Math.sin(theta)},r=Math.hypot(input.x,input.y);
    const output={x:input.x*k/(r*r),y:input.y*k/(r*r)},ux=input.x/r,uy=input.y/r;
    const midpoint={x:(input.x+output.x)/2,y:(input.y+output.y)/2};
    const height=Math.sqrt(side*side-(Math.hypot(input.x-output.x,input.y-output.y)/2)**2);
    return{input,output,a:{x:midpoint.x-uy*height,y:midpoint.y+ux*height},b:{x:midpoint.x+uy*height,y:midpoint.y-ux*height},k,long,side};
}
export function cutterLocus(width:number):Point[]{return sampleCurve(t=>reuleauxPose(width,t,false).vertices[0],720);}
