import type {StudioContext} from '../../../templates/ParametricStudioSpec';
import {LloydModel} from './LloydModel';
const fallback=new Map<string,{key:string;value:unknown}>();
export function explorationMemo<T>(c:StudioContext,slot:string,key:string,create:()=>T):T{
    if(c.session)return c.session.memo(slot,key,create);const found=fallback.get(slot);if(found?.key===key)return found.value as T;
    const value=create();fallback.set(slot,{key,value});return value;
}
export const explorationNumber=(c:StudioContext,key:string,value:number):number=>Number(c.values[key]??value);
export function lloydFor(c:StudioContext):LloydModel{
    const n=explorationNumber,config=`${n(c,'count',20)}/${n(c,'density',0)}/${n(c,'seed',17)}`;
    return explorationMemo(c,'lloyd-model',config,()=>{const m=new LloydModel(n(c,'count',20),n(c,'seed',17));m.density=n(c,'density',0);m.history=[m.measure()];const saved=c.session?.data.lloyd as {config?:string;state?:unknown}|undefined;if(saved?.config===config)m.restore(saved.state);return m;});
}
