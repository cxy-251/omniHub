import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import type { MechanicsFamilyId } from './MechanicsModel';
import {LabCollectionModule} from '../../home/LabCollectionModule';
import {SimulationExhibitModule} from '../../../templates/SimulationExhibitModule';
import {mechanicsSpecs} from './MechanicsSpecs';

function defineMechanicsFamily(
    id: MechanicsFamilyId,
    title: string,
    description: string,
    subtitle: string,
    cover: string,
    order: number,
): VisibleModuleDefinition {
    return {
        id: `physics-${id}`,
        title,
        description,
        category: 'physics',
        labId: 'physics',
        catalog: { subtitle, cover },
        tags: ['mechanics', '2d', 'continuous-animation', 'pre-university'],
        capabilities: ['pause', 'reset'],
        status: 'ready',
        order,
        create: () => new LabCollectionModule(`mechanics:${id}`,mechanicsSpecs(id).map(spec=>({id:spec.id,label:spec.tab,moduleId:`physics-${id}`,create:()=>new SimulationExhibitModule(spec)}))),
    };
}

export const kineticTracksDefinition = defineMechanicsFamily(
    'kinetic-tracks',
    'Kinetic Tracks',
    'Integrated constrained beads, synchronized descent and repeated ballistic launches.',
    'rails · descent race · ballistic launches',
    'mechanics-kinetic-tracks',
    10,
);

export const oscillatorFieldsDefinition = defineMechanicsFamily(
    'oscillator-fields',
    'Oscillator Fields',
    'Pendulums, springs and driven systems that continuously exchange motion.',
    'pendulums · springs · resonance',
    'mechanics-oscillators',
    20,
);

export const collisionMachinesDefinition = defineMechanicsFamily(
    'collision-machines',
    'Collision Machines',
    'Ideal cradle, event-resolved elastic carts and interacting hard disks in a fixed chamber.',
    'elastic impacts · conservation · fixed walls',
    'mechanics-collisions',
    30,
);

export const mechanismMotionDefinition = defineMechanicsFamily(
    'mechanical-linkages', 'Mechanical Linkages',
    'Motor-driven slider-crank, Scotch yoke, four-bar and radial point-follower cam.',
    'cranks · linkages · geometric constraints', 'mechanical-linkages', 40,
);
