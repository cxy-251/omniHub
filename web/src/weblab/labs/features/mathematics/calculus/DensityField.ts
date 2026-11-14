import type { ExperimentScene } from '../../../animation/ExperimentScene';

const cache=new Map<string,NonNullable<ExperimentScene['field']>>();
/** A real planar density, or a genuine (x,y) slice at z; outside the disk is missing, never zero. */
export function densityField(radius:number,weight:number,height?:number,aspect=1):NonNullable<ExperimentScene['field']>{
    const key=height===undefined?`${radius}:${weight}:${aspect}`:undefined,previous=key?cache.get(key):undefined;if(previous)return previous;
    const columns=97,rows=97,values=new Float32Array(columns*rows),z=height??0,limit=radius*radius-z*z;
    for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
        const x=-3+6*i/(columns-1),y=-3+6*j/(rows-1),q=x*x+y*y/(aspect*aspect);
        values[j*columns+i]=limit>1e-12&&q<=limit?1+weight*(q+z*z)/(radius*radius):NaN;
    }
    const field={columns,rows,values,revision:`${radius}:${weight}:${height??0}:${aspect}`,minimum:1,maximum:3,bounds:[-3,3,-3,3] as [number,number,number,number]};
    if(key){if(cache.size>=32)cache.clear();cache.set(key,field);}return field;
}
