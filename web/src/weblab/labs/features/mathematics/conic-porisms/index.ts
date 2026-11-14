import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { ParametricStudioModule } from '../../../templates/ParametricStudioModule';
import { conicPorismSpecs } from './ConicPorismSpecs';
export const conicPorismsDefinition:VisibleModuleDefinition={id:'mathematics-conic-porisms',title:'圆锥的整体关系',description:'六点共线、六线共点与闭合构型族。',category:'mathematics',labId:'mathematics',catalog:{subtitle:'点线对偶与闭合条件',cover:'ellipse-studio'},tags:['geometry','2d'],status:'ready',capabilities:['pause','reset'],order:23,create:()=>new ParametricStudioModule(conicPorismSpecs[0])};
