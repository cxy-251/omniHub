import type { LabManifest } from '../../contracts/InteractiveModule';
import { defineLabManifest } from '../../core/ManifestValidator';
import { collisionArenaDefinition } from '../observatory';
import { chaoticBilliardsDefinition } from './chaotic-billiards';
import { chargedParticlesDefinition } from './charged-particles';
import { collisionDevicesDefinition } from './collision-devices';
import { doublePendulumDefinition } from './double-pendulum';
import { drivenCavityFlowDefinition } from './driven-cavity-flow';
import {
  collisionMachinesDefinition,
  kineticTracksDefinition,
  mechanismMotionDefinition,
  oscillatorFieldsDefinition,
} from './kinetic-motion';
import { lorenzAttractorDefinition } from './lorenz-attractor';
import { machiningTracesDefinition, profileMachiningDefinition } from './machining-traces';
import { motionChainsDefinition } from './motion-chains';
import { motionScenarioDefinitions } from './objects/MotionScenarioDefinitions';
import { opticalBenchDefinition } from './optical-bench';
import { pendulumSwarmDefinition } from './pendulum-swarm';
import { restrictedThreeBodyDefinition } from './restricted-three-body';
import { rollingBodyRaceDefinition } from './rolling-body-race';
import { mechanicalLinkagesDefinition } from './slider-crank';
import { waveFieldDefinition } from './wave-field';

const titleOverrides: Record<string, string> = {
  'physics-collision-arena': '圆域碰撞',
  'double-pendulum': '混沌双摆',
  'kinetic-tracks': '轨道与抛体',
  'chaotic-billiards': '混沌台球',
  'restricted-three-body': '平面三体',
  'lorenz-attractor': 'Lorenz 状态流',
  'rolling-body-race': '滚动竞速',
  'mechanical-linkages': '经典机构',
  'driven-cavity-flow': '顶盖驱动流',
};

export const physicsLab: LabManifest = defineLabManifest({
  definition: {
    id: 'physics',
    title: '物理实验室',
    description: '碰撞、轨道、振动、机构、电磁粒子与非线性动力学；观察运动，也核验接触、外功与守恒。',
    order: 20,
    cover: 'physics',
  },
  modules: [
    { ...collisionArenaDefinition, order: 0 },
    { ...doublePendulumDefinition, order: 5 },
    { ...pendulumSwarmDefinition, order: 7 },
    kineticTracksDefinition,
    oscillatorFieldsDefinition,
    collisionMachinesDefinition,
    mechanismMotionDefinition,
    machiningTracesDefinition,
    profileMachiningDefinition,
    { ...mechanicalLinkagesDefinition, title: 'Mechanism Collection', order: 50 },
    { ...rollingBodyRaceDefinition, order: 60 },
    { ...chaoticBilliardsDefinition, order: 70 },
    { ...restrictedThreeBodyDefinition, order: 80 },
    { ...lorenzAttractorDefinition, order: 90 },
    { ...drivenCavityFlowDefinition, order: 100 },
    motionChainsDefinition,
    collisionDevicesDefinition,
    chargedParticlesDefinition,
    opticalBenchDefinition,
    waveFieldDefinition,
    ...motionScenarioDefinitions,
  ].map((definition) => ({
    ...definition,
    title: titleOverrides[definition.id] ?? definition.title,
  })),
});
