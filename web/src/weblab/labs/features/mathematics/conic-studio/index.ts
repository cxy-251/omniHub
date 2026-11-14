import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { ParametricStudioModule } from '../../../templates/ParametricStudioModule';
import { conicSpecs } from './ConicSpecs';
export const conicStudioDefinition:VisibleModuleDefinition={
    id:'mathematics-conic-studio',title:'Conic & Caustic Studio',description:'Parabola focus/directrix, hyperbolic distance differences and real semicircle reflection envelopes.',
    category:'mathematics',labId:'mathematics',catalog:{subtitle:'parabolas · hyperbolas · caustics',cover:'conic-studio'},
    tags:['geometry','conics','2d','invariants'],capabilities:['pause','reset'],status:'ready',order:26,
    create:()=>new ParametricStudioModule(conicSpecs[0]),
};
