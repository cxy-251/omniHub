import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { SimulationExhibitModule } from '../../../templates/SimulationExhibitModule';
import { motionChainSpecs } from './MotionChainSpecs';
export const motionChainsDefinition:VisibleModuleDefinition={
    id:'physics-motion-chains',title:'组合运动链',description:'Conveyor work, interacting slider and board, unilateral loop release and inelastic ballistic capture.',
    category:'physics',labId:'physics',catalog:{subtitle:'传送带、摩擦、离轨与接轨',cover:'motion-chains'},
    tags:['mechanics','2d','conservation','pre-university'],capabilities:['pause','reset'],status:'ready',order:12,
    create:()=>new SimulationExhibitModule(motionChainSpecs[0]),
};
