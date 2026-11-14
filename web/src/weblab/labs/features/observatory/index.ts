import type { VisibleModuleDefinition } from '../../contracts/InteractiveModule';
import { ArenaModule } from './ArenaModule';

export const boundaryWeaveDefinition: VisibleModuleDefinition = {
    id: 'mathematics-boundary-weave', title: 'Boundary Weave', category: 'mathematics', labId: 'mathematics',
    description: 'Fixed anchors trade curved threads between colliding balls; geometry evolves without a replay cycle.',
    catalog: { subtitle: 'collisions · thread capture · evolving geometry', cover: 'boundary-weave' },
    tags: ['geometry', '2d', 'emergent', 'continuous-animation'], capabilities: ['pause', 'reset'], status: 'ready', order: 10,
    create: () => new ArenaModule(true),
};
export const collisionArenaDefinition: VisibleModuleDefinition = {
    id: 'physics-collision-arena', title: 'Collision Arena', category: 'physics', labId: 'physics',
    description: 'Event-resolved elastic hard disks in a fixed circle, with obstacles and multi-body sensitivity.',
    catalog: { subtitle: 'hard disks · fixed obstacles · continuous dynamics', cover: 'collision-arena' },
    tags: ['mechanics', '2d', 'collisions', 'continuous-animation'], capabilities: ['pause', 'reset'], status: 'ready', order: 10,
    create: () => new ArenaModule(false),
};
