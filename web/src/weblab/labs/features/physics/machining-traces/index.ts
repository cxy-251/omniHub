import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { ParametricStudioModule } from '../../../templates/ParametricStudioModule';
import { machiningSpecs } from './MachiningSpecs';
import { generationSpecs } from './GenerationSpecs';

export const machiningTracesDefinition:VisibleModuleDefinition={
    id:'physics-machining-traces',title:'Machining & Tracers',description:'Constant-width cutter, exterior-point elliptic trammel and Peaucellier straight-line inversor.',
    category:'physics',labId:'physics',catalog:{subtitle:'rotary cutter · ellipse trammel · straight-line linkage',cover:'machining-traces'},
    tags:['mechanics','kinematics','2d','geometric-constraints'],capabilities:['pause','reset'],status:'ready',order:45,
    create:()=>new ParametricStudioModule(machiningSpecs[0]),
};
export const profileMachiningDefinition:VisibleModuleDefinition={
    id:'physics-profile-machining',title:'Profile Machining & Gearing',description:'Offset milling paths, rack-generated involute envelopes and open planetary gearing.',
    category:'physics',labId:'physics',catalog:{subtitle:'milling paths · involute envelopes · planetary tracers',cover:'profile-machining'},
    tags:['mechanics','kinematics','2d','gearing'],capabilities:['pause','reset'],status:'ready',order:46,
    create:()=>new ParametricStudioModule(generationSpecs[0]),
};
