import type { Point } from '../../../animation/ExperimentScene';
import { ArcLengthTable } from '../../../animation/ArcLengthTable';
import { sampleCurve,TAU } from '../../../animation/CurveSampling';

export function superformulaExponents(style:string):[number,number]{
    return style==='petals'?[1.2,1.2]:style==='alternating'?[.4,2.4]:style==='rounded'?[8,8]:[.3,.3];
}
export function superformulaRadius(theta:number,m:number,n1:number,n2:number,n3:number):number{
    const angle=m*theta/4,cos=Math.abs(Math.cos(angle)),sin=Math.abs(Math.sin(angle));
    // Fractional exponents amplify roundoff at exact trig zeros; preserve the analytic closed seam.
    return((cos<1e-14?0:cos)**n2+(sin<1e-14?0:sin)**n3)**(-1/n1);
}
export interface SuperformulaCurve {outline:Point[];scale:number;table:ArcLengthTable;point(theta:number):Point}
const cache=new Map<string,SuperformulaCurve>();
export function superformulaCurve(style:string,m:number,n1:number):SuperformulaCurve{
    const key=`${style}:${m}:${n1}`;let result=cache.get(key);if(result)return result;
    const[n2,n3]=superformulaExponents(style),radius=(t:number)=>superformulaRadius(t,m,n1,n2,n3);
    // One scale per parameter configuration; the origin, axes and camera never move during playback.
    const maximum=Math.max(...Array.from({length:2049},(_,i)=>radius(i*TAU/2048))),scale=2.4/maximum;
    const point=(theta:number)=>{const r=radius(theta)*scale;return{x:r*Math.cos(theta),y:r*Math.sin(theta)};};
    result={outline:sampleCurve(point,1024),scale,point,table:new ArcLengthTable(point)};
    if(cache.size>=40)cache.clear();cache.set(key,result);return result;
}
