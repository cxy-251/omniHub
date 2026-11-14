import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { SimulationExhibitModule } from '../../../templates/SimulationExhibitModule';
import { getPhysicsSimulationSpecs,motionScenarioGroups } from './PhysicsViewRegistry';
export const motionScenarioDefinitions:readonly VisibleModuleDefinition[]=motionScenarioGroups.map(group=>({
    id:`physics-scenarios-${group.id}`,title:group.title,description:'可布置题设、回看真实事件、比较临界条件的二维运动工作台。',
    category:'physics',labId:'physics',catalog:{subtitle:group.title,cover:group.cover},
    tags:['motion','events','2d','pre-university'],capabilities:['pause','reset'],status:'ready',order:group.order,
    create:()=>new SimulationExhibitModule(getPhysicsSimulationSpecs(`physics-scenarios-${group.id}`)![0]),
}));
