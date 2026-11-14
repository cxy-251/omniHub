import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { SimulationExhibitModule } from '../../../templates/SimulationExhibitModule';
import { opticalBenchSpecs } from './OpticalBenchSpecs';
export const opticalBenchDefinition:VisibleModuleDefinition={id:'physics-optical-bench',title:'光路与器件',description:'逐界面二维几何光学与真实功率分支。',category:'physics',labId:'physics',catalog:{subtitle:'反射、全反射、色散与像差',cover:'light-waves'},tags:['optics','2d'],status:'ready',capabilities:['pause','reset'],order:86,create:()=>new SimulationExhibitModule(opticalBenchSpecs[0])};
