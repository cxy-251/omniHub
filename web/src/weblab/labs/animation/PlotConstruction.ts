import { path,type ExperimentScene,type Ink,type Point } from './ExperimentScene';
import { clipPlotSegment,plotLine } from './PlotClipping';

/** Model-coordinate clipping shared by construction families, tangents and local polynomial graphs. */
export function constructionLine(s:ExperimentScene,point:Point,direction:Point,ink:Ink='muted',opacity=.5,width=1.2):boolean{
    const points=plotLine(point,direction,s.bounds);if(!points)return false;path(s,points,ink,width,opacity,false,width>2);return true;
}
export function clippedCurve(s:ExperimentScene,points:readonly Point[],ink:Ink='cyan',width=2.2,opacity=1,glow=false):void{
    let run:Point[]=[];
    const flush=()=>{if(run.length>1)path(s,run,ink,width,opacity,false,glow);run=[];};
    for(let i=1;i<points.length;i++){
        const segment=clipPlotSegment(points[i-1],points[i],s.bounds);if(!segment){flush();continue;}
        const end=run[run.length-1];if(end&&Math.hypot(end.x-segment[0].x,end.y-segment[0].y)>1e-8)flush();
        if(!run.length)run.push(segment[0]);run.push(segment[1]);
    }flush();
}
export function constructionAxes(s:ExperimentScene):void{
    constructionLine(s,{x:0,y:0},{x:1,y:0},'muted',.24);constructionLine(s,{x:0,y:0},{x:0,y:1},'muted',.24);
}
