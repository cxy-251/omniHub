import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { DrivenCavityFlowModule } from './DrivenCavityFlowModule';

export const drivenCavityFlowDefinition: VisibleModuleDefinition = {
    id: 'driven-cavity-flow',
    title: '顶盖驱动流',
    description: '移动上壁驱动封闭方腔：比较真实冷启动与原预热流场，拖固定探针读取流速、压力与涡量，再用同网格固定时间滞后观察变化；完整运行状态可在本机保存继续。',
    category: 'physics',
    labId: 'physics',
    catalog: {
        subtitle: '静止启动、固定探针与流场趋稳',
        cover: 'driven-cavity-flow',
    },
    tags: ['fluid-dynamics', 'lattice-boltzmann', 'viscosity', 'vorticity', 'reynolds-number'],
    capabilities: ['pause', 'reset', 'settings'],
    status: 'ready',
    order: 50,
    create: () => new DrivenCavityFlowModule(),
};
