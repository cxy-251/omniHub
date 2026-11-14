import type { ExperimentScene } from '../../animation/ExperimentScene';

/** Pure composition: no extra clock, state or nodes. The caller owns common physical units. */
export function appendComparisonOverlay(current:ExperimentScene,baseline:ExperimentScene,alignedSignals=false):void{
    for(const shape of baseline.shapes)if(shape.history||['body','block','rod','spring'].includes(shape.kind))
        current.shapes.push({...shape,ink:'purple',opacity:.24,glow:false,history:true});
    const a=current.detail,b=baseline.detail;
    // Signal lanes already project values into lane coordinates. Overlay only when the caller
    // explicitly guarantees the same units/ranges, and both time axes actually coincide.
    if(!alignedSignals||!a||!b||!a.bounds.every((v,i)=>Math.abs(v-b.bounds[i])<1e-8))return;
    for(const shape of b.shapes)if(shape.kind==='path'&&shape.glow||shape.kind==='particle')
        a.shapes.push({...shape,ink:'purple',opacity:.5,glow:false});
}
