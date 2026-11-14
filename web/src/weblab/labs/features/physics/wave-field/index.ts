import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { SimulationExhibitModule } from '../../../templates/SimulationExhibitModule';
import { waveFieldSpecs } from './WaveFieldSpecs';
export const waveFieldDefinition:VisibleModuleDefinition={id:'physics-wave-field',title:'二维波场',description:'带驱动和明确边界的二维标量波动方程。',category:'physics',labId:'physics',catalog:{subtitle:'相干、衍射、驻波与移动波源',cover:'light-waves'},tags:['waves','2d'],status:'ready',capabilities:['pause','reset'],order:87,create:()=>new SimulationExhibitModule(waveFieldSpecs[0])};
