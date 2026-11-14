import type { ParameterValues } from '../../../parameters/ParameterSchema';
import type {ExperimentScene} from '../../../animation/ExperimentScene';

/** Per-mounted-view state. Cached geometry has no private animation clock or native resources. */
export class MathSession {
    data:Record<string,unknown>={};
    revision=0; selected=''; demonstration=false;
    baseline:Readonly<ParameterValues>|undefined;
    reference:ExperimentScene|undefined;
    private cache=new Map<string,{key:string;value:unknown}>();
    edit():void{this.revision++;this.demonstration=false;}
    remember(values:Readonly<ParameterValues>):void{this.baseline={...values};}
    memo<T>(slot:string,key:string,create:()=>T):T{
        const found=this.cache.get(slot);if(found?.key===key)return found.value as T;
        const value=create();this.cache.set(slot,{key,value});return value;
    }
    clear():void{this.cache.clear();this.baseline=undefined;this.reference=undefined;}
}
/** A declared parameter tour; manual edits opt out until explicitly enabled again. */
export function sweepValue(time:number,minimum:number,maximum:number,period=24):number{
    return minimum+(maximum-minimum)*(.5-.5*Math.cos(time*2*Math.PI/period));
}
