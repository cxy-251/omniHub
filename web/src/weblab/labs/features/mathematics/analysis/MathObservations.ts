import type { ParametricStudioSpec } from '../../../templates/ParametricStudioSpec';
import { sampleCurve } from '../../../animation/CurveSampling';
import { signalLanes,type SignalLane } from '../../../ui/experiment/SignalLanes';

export interface AnalyticChannel {label:string;ink:SignalLane['ink'];minimum:number;maximum:number;sample:(x:number)=>number}
const samples=new Map<string,readonly SignalLane[]>();
/** Equations and full-domain scales belong to mathematics; the reusable plot only projects samples. */
export function analyticSignals(key:string|undefined,domain:readonly[number,number],cursor:number,
    channels:readonly AnalyticChannel[],caption:string){
    let curves=key?samples.get(key):undefined;
    if(!curves){curves=channels.map(q=>({label:q.label,ink:q.ink,minimum:q.minimum,maximum:q.maximum,current:0,
        points:sampleCurve(x=>({x,y:q.sample(x)}),key?240:120,domain[0],domain[1])}));
        if(key){if(samples.size>=96)samples.clear();samples.set(key,curves);}}
    return signalLanes(curves.map((q,i)=>({...q,current:channels[i].sample(cursor)})),domain,cursor,caption);
}
export function observedStudios(specs:readonly ParametricStudioSpec[]):readonly ParametricStudioSpec[]{
    return specs.map(spec=>spec.presentation.observationFirst?spec:{...spec,presentation:{...spec.presentation,
        observationFirst:true,wideDetail:true,detailPriority:true,compactDetail:true,explanationStepHeight:136}});
}
