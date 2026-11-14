import type { ParametricStudioSpec } from '../../../templates/ParametricStudioSpec';
import { analyticSignals } from '../analysis/MathObservations';
/** Compatibility entry: all mathematics can now reuse the same bounded analytic sampler. */
export const conicSignals=analyticSignals;

/** Feature-specific presentation opt-in; IDs, models, object persistence and original parameter contracts are untouched. */
export function conicStudios(specs:readonly ParametricStudioSpec[]):readonly ParametricStudioSpec[]{
    return specs.map(spec=>spec.object&&['ellipse','parabola','hyperbola','unified-conic'].includes(spec.object.id)
        ||['circle-polar-duality','semicircle-caustic','circle-involute-unwinding'].includes(spec.id)?{
            ...spec,presentation:{...spec.presentation,observationFirst:true,detailPriority:true,wideDetail:true,explanationStepHeight:136},
        }:spec);
}
