import type { Point } from './ExperimentScene';

/** Immutable inverse length table. A feature still evaluates its exact equation at the returned parameter. */
export class ArcLengthTable {
    readonly length:number;
    private readonly lengths:Float64Array;
    private readonly parameters:Float64Array;
    constructor(fn:(parameter:number)=>Point,from=0,to=Math.PI*2,samples=2048){
        if(!Number.isInteger(samples)||samples<4||!(to>from))throw new Error('Invalid arc-length interval');
        const parameters=[from],lengths=[0];let total=0,previous=fn(from);
        const append=(a:number,b:number,p:Point,q:Point,depth:number):void=>{
            const mid=(a+b)/2,m=fn(mid),left=Math.hypot(m.x-p.x,m.y-p.y),right=Math.hypot(q.x-m.x,q.y-m.y),chord=Math.hypot(q.x-p.x,q.y-p.y);
            if(!Number.isFinite(left+right+chord))throw new Error('Curve coordinates must be finite');
            // Refine cusp-like parameterizations as well as bends; linear angle interpolation must not cause feed jumps.
            if(depth<20&&parameters.length<65536&&(Math.abs(left-right)>(left+right)*.05||left+right-chord>1e-4)){
                append(a,mid,p,m,depth+1);append(mid,b,m,q,depth+1);return;
            }
            total+=chord;parameters.push(b);lengths.push(total);
        };
        for(let i=1;i<=samples;i++){const a=from+(to-from)*(i-1)/samples,b=from+(to-from)*i/samples,q=fn(b);append(a,b,previous,q,0);previous=q;}
        this.lengths=new Float64Array(lengths);this.parameters=new Float64Array(parameters);
        this.length=total;if(this.length<1e-9)throw new Error('Curve must have nonzero length');
    }
    parameter(fraction:number):number{
        const target=(((fraction%1)+1)%1)*this.length;let low=0,high=this.lengths.length-1;
        while(high-low>1){const mid=(low+high)>>1;if(this.lengths[mid]<=target)low=mid;else high=mid;}
        const ratio=(target-this.lengths[low])/Math.max(1e-12,this.lengths[high]-this.lengths[low]);
        return this.parameters[low]+(this.parameters[high]-this.parameters[low])*ratio;
    }
    /** Forward lookup on this same bounded table; endpoints remain 0 and 1 instead of wrapping the seam. */
    fraction(parameter:number):number{
        if(!Number.isFinite(parameter))throw new Error('Curve parameter must be finite');
        const value=Math.max(this.parameters[0],Math.min(this.parameters[this.parameters.length-1],parameter));let low=0,high=this.parameters.length-1;
        while(high-low>1){const mid=(low+high)>>1;if(this.parameters[mid]<=value)low=mid;else high=mid;}
        const ratio=(value-this.parameters[low])/(this.parameters[high]-this.parameters[low]);
        return(this.lengths[low]+(this.lengths[high]-this.lengths[low])*ratio)/this.length;
    }
}
