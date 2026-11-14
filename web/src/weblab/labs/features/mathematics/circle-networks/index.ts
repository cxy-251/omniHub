import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { ParametricStudioModule } from '../../../templates/ParametricStudioModule';
import { circleNetworkSpecs } from './CircleNetworkSpecs';
export const circleNetworksDefinition:VisibleModuleDefinition={id:'mathematics-circle-networks',title:'圆链与填充',description:'相切圆族、合法反演与有限递归填圆。',category:'mathematics',labId:'mathematics',catalog:{subtitle:'圆链与相切的整体变化',cover:'geometry-circle-motion'},tags:['geometry','2d'],status:'ready',capabilities:['pause','reset'],order:22,create:()=>new ParametricStudioModule(circleNetworkSpecs[0])};
