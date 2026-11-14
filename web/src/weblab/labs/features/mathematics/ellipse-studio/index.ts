import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { ParametricStudioModule } from '../../../templates/ParametricStudioModule';
import { ellipseSpecs } from './EllipseSpecs';

export const ellipseStudioDefinition:VisibleModuleDefinition={
    id:'mathematics-ellipse-studio',title:'Ellipse Studio',description:'Foci, affine parameter circle, reflection and curvature from the same ellipse equation.',
    category:'mathematics',labId:'mathematics',catalog:{subtitle:'foci · parameter circle · reflection · curvature',cover:'ellipse-studio'},
    tags:['geometry','ellipse','2d','invariants'],capabilities:['pause','reset'],status:'ready',order:25,
    create:()=>new ParametricStudioModule(ellipseSpecs[0]),
};
