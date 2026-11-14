import type { Point } from './ExperimentScene';

export const TAU=Math.PI*2;
export function sampleCurve(fn:(t:number)=>Point,count=720,from=0,to=TAU):Point[]{
    return Array.from({length:count+1},(_,i)=>fn(from+(to-from)*i/count));
}
/** Equal arc-length samples, without duplicating the first point. Degenerate strokes are rejected. */
export function resampleClosedCurve(source:readonly Point[],count=256):Point[]{
    const points=source.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
    if(points.length<2)throw new Error('请先画出一段轮廓');
    const lengths=[0];
    for(let i=0;i<points.length;i++){
        const a=points[i],b=points[(i+1)%points.length];lengths.push(lengths[i]+Math.hypot(b.x-a.x,b.y-a.y));
    }
    const total=lengths[lengths.length-1];if(total<1e-5)throw new Error('轮廓太短，请再画大一些');
    let segment=0;
    return Array.from({length:count},(_,i)=>{
        const target=total*i/count;
        while(segment<points.length-1&&lengths[segment+1]<target)segment++;
        const a=points[segment],b=points[(segment+1)%points.length],f=(target-lengths[segment])/Math.max(1e-12,lengths[segment+1]-lengths[segment]);
        return{x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};
    });
}
export function normalizeOutline(source:readonly Point[],radius=2.1):Point[]{
    const points=resampleClosedCurve(source,256);
    const cx=points.reduce((sum,p)=>sum+p.x,0)/points.length,cy=points.reduce((sum,p)=>sum+p.y,0)/points.length;
    const span=Math.max(...points.map(p=>Math.max(Math.abs(p.x-cx),Math.abs(p.y-cy))));
    return points.map(p=>({x:(p.x-cx)*radius/span,y:(p.y-cy)*radius/span}));
}
