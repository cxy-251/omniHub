import { label,path,polygon,scene,type ExperimentScene,type Ink } from '../../animation/ExperimentScene';
import { dimensionSegment } from './GeometryMeasurements';

export interface QuantityRow{readonly label:string;readonly value:number;readonly ink:Ink;
    readonly segments?:readonly {value:number;ink:Ink}[];}
/** Unlike a phase plot, these rows share one explicitly fixed physical-unit scale. Signed values are supported. */
export function quantityBars(rows:readonly QuantityRow[],range:readonly[number,number],caption:string):ExperimentScene{
    const [minimum,maximum]=range,span=maximum-minimum;
    if(!(span>0)||![minimum,maximum].every(Number.isFinite))throw new Error('Quantity range must be finite and increasing');
    for(const row of rows){
        if(!Number.isFinite(row.value)||row.value<minimum-1e-8||row.value>maximum+1e-8)throw new Error('Quantity value is outside its fixed range');
        if(row.segments&&(row.segments.some(p=>!Number.isFinite(p.value))||Math.abs(row.segments.reduce((v,p)=>v+p.value,0)-row.value)>1e-8*Math.max(1,Math.abs(row.value))))
            throw new Error('Quantity components must sum to the measured value');
    }
    const s=scene(caption,'','',[minimum-span*.5,maximum+span*.06,-.5,Math.max(1,rows.length)-.35]);
    s.independentAxes=true;s.caption=caption;
    for(let i=0;i<=4;i++){const x=minimum+span*i/4;path(s,[{x,y:-.2},{x,y:rows.length-.6}],'muted',1,.18);}
    if(minimum<=0&&maximum>=0)path(s,[{x:0,y:-.2},{x:0,y:rows.length-.6}],'white',1,.3);
    rows.forEach((row,i)=>{
        const y=rows.length-1-i;let cursor=0;
        for(const part of row.segments??[{value:row.value,ink:row.ink}]){
            if(!Number.isFinite(part.value))continue;const next=cursor+part.value;
            path(s,[{x:cursor,y},{x:next,y}],part.ink,4,.9,false,true);cursor=next;
        }
        s.shapes.push({kind:'particle',points:[{x:row.value,y}],pixelRadius:2,ink:row.ink});
        label(s,`${row.label} ${row.value.toFixed(2)}`,{x:minimum-span*.25,y},row.ink,0,0,true);
    });return s;
}

/** Genuine rectangles, one equal-unit camera and fixed slot sizes. Inputs are already in caller-declared units. */
export function productAreas(pairs:readonly{label:string;first:number;second:number;ink:Ink}[],maximumFactor:number,caption:string):ExperimentScene{
    if(!(maximumFactor>0)||!Number.isFinite(maximumFactor)||pairs.some(p=>![p.first,p.second].every(v=>Number.isFinite(v)&&v>=0&&v<=maximumFactor+1e-8)))
        throw new Error('Product factors must fit the supplied fixed geometry');
    const slot=maximumFactor+.6,s=scene(caption,'','',[-.22,slot*pairs.length-.3,-.65,maximumFactor+.3]);
    s.caption=caption;
    pairs.forEach((p,i)=>{
        const x=i*slot;
        polygon(s,[{x,y:0},{x:x+p.first,y:0},{x:x+p.first,y:p.second},{x,y:p.second}],p.ink,.13);
        path(s,[{x,y:0},{x:x+p.first,y:0},{x:x+p.first,y:p.second},{x,y:p.second},{x,y:0}],p.ink,2,.9,false,true);
        // Unit-square reference remains stationary while the measured factors change shape.
        path(s,[{x,y:0},{x:x+1,y:0},{x:x+1,y:1},{x,y:1},{x,y:0}],'white',1,.3);
        dimensionSegment(s,{x,y:0},{x:x+p.first,y:0},'',p.ink,-.12);
        dimensionSegment(s,{x,y:0},{x,y:p.second},'',p.ink,.12);
        // Fixed text slots stay legible when a phone makes the geometric rectangles small.
        label(s,`${p.first.toFixed(2)} × ${p.second.toFixed(2)}`,{x:x+maximumFactor/2,y:maximumFactor+.1},p.ink,0,0,true);
        label(s,`${p.label} ${(p.first*p.second).toFixed(3)}`,{x:x+maximumFactor/2,y:-.48},p.ink,0,0,true);
    });return s;
}
