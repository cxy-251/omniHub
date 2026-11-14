import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { SimulationExhibitModule } from '../../../templates/SimulationExhibitModule';
import { collisionDeviceSpecs } from './CollisionDeviceSpecs';
export const collisionDevicesDefinition:VisibleModuleDefinition={
    id:'physics-collision-devices',title:'弹珠装置',description:'Hard-disc scattering, motor-driven paddle, impulse-coupled pendulum and moving piston.',
    category:'physics',labId:'physics',catalog:{subtitle:'障碍、拨片、摆锤与活塞',cover:'collision-devices'},
    tags:['mechanics','2d','impulses','pre-university'],capabilities:['pause','reset'],status:'ready',order:32,
    create:()=>new SimulationExhibitModule(collisionDeviceSpecs[0]),
};
