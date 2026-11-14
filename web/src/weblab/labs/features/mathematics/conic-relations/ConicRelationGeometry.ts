import type { Point } from '../../../animation/ExperimentScene';
import { clipPlotSegment } from '../../../animation/PlotClipping';

const branchCache=new Map<string,Point[][]>();
/** Split at each asymptotic direction before clipping; never draw a bridge between conic branches. */
export function unifiedConicBranches(e:number,bounds:readonly number[]):readonly Point[][]{
    const key=`${e}:${bounds.join(':')}`;let cached=branchCache.get(key);if(cached)return cached;
    const runs:Point[][]=[];let run:Point[]=[];
    const flush=():void=>{if(run.length>1)runs.push(run);run=[];};
    for(let i=1;i<=800;i++){
        const first=(i-1)*Math.PI*2/800,last=i*Math.PI*2/800,a=1-e*Math.cos(first),b=1-e*Math.cos(last);
        if(a*b<=0||Math.min(Math.abs(a),Math.abs(b))<1e-7){flush();continue;}
        const segment=clipPlotSegment(unifiedConic(e,first),unifiedConic(e,last),bounds);
        if(!segment){flush();continue;}
        const previous=run[run.length-1];if(previous&&Math.hypot(previous.x-segment[0].x,previous.y-segment[0].y)>1e-7)flush();
        if(!run.length)run.push(segment[0]);run.push(segment[1]);
    }flush();if(branchCache.size>=96)branchCache.clear();branchCache.set(key,runs);return runs;
}

export function unifiedConic(e:number,theta:number,d=2):Point{
    const r=e*d/(1-e*Math.cos(theta));return{x:r*Math.cos(theta),y:r*Math.sin(theta)};
}
export function ellipseDirectrix(a:number,e:number,theta:number){
    const b=a*Math.sqrt(1-e*e),point={x:a*Math.cos(theta),y:b*Math.sin(theta)},focus={x:a*e,y:0},foot={x:a/e,y:point.y};
    return{a,b,point,focus,foot};
}
export function ellipseTangent(a:number,b:number,theta:number){
    const point={x:a*Math.cos(theta),y:b*Math.sin(theta)},normal={x:point.x/(a*a),y:point.y/(b*b)};
    const length=Math.hypot(normal.x,normal.y),tangent={x:-normal.y/length,y:normal.x/length};
    const gradientAngle=Math.atan2(normal.y,normal.x),support=Math.hypot(a*Math.cos(gradientAngle),b*Math.sin(gradientAngle));
    return{point,normal,tangent,gradientAngle,support};
}
/** Ellipse area from -a to x, evaluated as the exact antiderivative of its vertical chord. */
export function ellipseStripArea(a:number,b:number,x:number):number{
    const u=Math.max(-1,Math.min(1,x/a));return a*b*(u*Math.sqrt(Math.max(0,1-u*u))+Math.asin(u)+Math.PI/2);
}
export function parabolaChord(f:number,center:number,half=.75){
    const point=(x:number)=>({x,y:x*x/(4*f)}),a=point(center-half),b=point(center+half),mid={x:center,y:(a.y+b.y)/2},p=point(center);
    return{a,b,mid,point:p,slope:center/(2*f),gap:half*half/(4*f)};
}
export function hyperbolaTangent(a:number,b:number,u:number){
    const point={x:a*Math.cosh(u),y:b*Math.sinh(u)},first={x:a*Math.exp(u),y:b*Math.exp(u)},second={x:a*Math.exp(-u),y:-b*Math.exp(-u)};
    return{point,first,second,area:Math.abs(first.x*second.y-first.y*second.x)/2};
}
