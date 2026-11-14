import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { SimulationExhibitModule } from '../../../templates/SimulationExhibitModule';
import { partitionSpecs } from './PartitionSpecs';
export const planarPartitionsDefinition:VisibleModuleDefinition={id:'mathematics-planar-partitions',title:'动态分区与连接',description:'同一点集的最近点区域、空圆三角网和圆幂分区。',category:'mathematics',labId:'mathematics',catalog:{subtitle:'点、区域与连接的联动',cover:'conic-unified'},tags:['geometry','2d'],status:'ready',capabilities:['pause','reset'],order:11,create:()=>new SimulationExhibitModule(partitionSpecs[0])};
