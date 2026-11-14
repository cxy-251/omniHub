import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { SimulationExhibitModule } from '../../../templates/SimulationExhibitModule';
import { chargedParticleSpecs } from './ChargedParticleSpecs';
export const chargedParticlesDefinition:VisibleModuleDefinition={
    id:'physics-charged-particles',title:'电磁粒子',description:'Normalized nonrelativistic particle beams in piecewise uniform electric and magnetic fields, selectors and mass spectra.',
    category:'physics',labId:'physics',catalog:{subtitle:'电场、磁场、速度选择与质谱分离',cover:'charged-particles'},
    tags:['electromagnetism','2d','particle-beams','pre-university'],capabilities:['pause','reset'],status:'ready',order:85,
    create:()=>new SimulationExhibitModule(chargedParticleSpecs[0]),
};
