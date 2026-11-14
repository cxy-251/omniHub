import type { Ink,Point } from '../../animation/ExperimentScene';

/** Finite annular cells in caller units. Reference fixes the scale; no hidden per-frame normalization. */
export function annularPartition(center:Point,radius:number,thickness:number,
    parts:readonly{value:number;ink:Ink}[],reference:number,start=Math.PI/2){
    const total=parts.reduce((sum,p)=>sum+p.value,0);
    if(!(reference>0)||!(radius>thickness&&thickness>0)||![reference,radius,thickness,start,center.x,center.y].every(Number.isFinite)
        ||parts.some(p=>!Number.isFinite(p.value)||p.value<0)||total>reference+1e-8*Math.max(1,reference))
        throw new Error('Annular parts must be finite, nonnegative and fit a fixed reference');
    let angle=start;
    return parts.map(part=>{
        const from=angle,to=from-part.value/reference*Math.PI*2;angle=to;
        const points:Point[]=[],count=Math.max(2,Math.ceil(part.value/reference*160));
        if(part.value>0){for(let i=0;i<=count;i++){const t=from+(to-from)*i/count;points.push({x:center.x+radius*Math.cos(t),y:center.y+radius*Math.sin(t)});}
            for(let i=count;i>=0;i--){const t=from+(to-from)*i/count;points.push({x:center.x+(radius-thickness)*Math.cos(t),y:center.y+(radius-thickness)*Math.sin(t)});}}
        return {points,ink:part.ink,from,to};
    });
}
