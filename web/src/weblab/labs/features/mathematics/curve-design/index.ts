import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { ParametricStudioModule } from '../../../templates/ParametricStudioModule';
import { curveDesignSpecs } from './CurveDesignSpecs';
export const curveDesignDefinition:VisibleModuleDefinition={
    id:'mathematics-curve-design',title:'Curve Design Studio',description:'de Casteljau constructions, Bernstein weights and Gielis superformula contours.',
    category:'mathematics',labId:'mathematics',catalog:{subtitle:'Bézier construction · superformula contours',cover:'curve-design'},
    tags:['geometry','parametric','2d','curve-design'],capabilities:['pause','reset'],status:'ready',order:36,
    create:()=>new ParametricStudioModule(curveDesignSpecs[0]),
};
