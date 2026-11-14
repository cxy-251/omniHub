import type { Point } from './ExperimentScene';

/** Liang–Barsky clipping in model coordinates. No artificial joining across excluded curve branches. */
export function clipPlotSegment(a:Point,b:Point,bounds:readonly number[]):[Point,Point]|null{
    if(![a.x,a.y,b.x,b.y].every(Number.isFinite))return null;
    const dx=b.x-a.x,dy=b.y-a.y;let lo=0,hi=1;
    for(const [p,q]of [[-dx,a.x-bounds[0]],[dx,bounds[1]-a.x],[-dy,a.y-bounds[2]],[dy,bounds[3]-a.y]]){
        if(Math.abs(p)<1e-14){if(q<0)return null;continue;}
        const r=q/p;if(p<0)lo=Math.max(lo,r);else hi=Math.min(hi,r);if(lo>hi)return null;
    }
    return[{x:a.x+dx*lo,y:a.y+dy*lo},{x:a.x+dx*hi,y:a.y+dy*hi}];
}
export function plotLine(point:Point,direction:Point,bounds:readonly number[]):[Point,Point]|null{
    const size=Math.hypot(bounds[1]-bounds[0],bounds[3]-bounds[2]),length=Math.hypot(direction.x,direction.y);
    if(length<1e-14)return null;
    const reach=(size+Math.hypot(point.x,point.y))*4/length;
    return clipPlotSegment({x:point.x-direction.x*reach,y:point.y-direction.y*reach},
        {x:point.x+direction.x*reach,y:point.y+direction.y*reach},bounds);
}
