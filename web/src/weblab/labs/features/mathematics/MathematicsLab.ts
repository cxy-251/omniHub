import type { LabManifest } from '../../contracts/InteractiveModule';
import { defineLabManifest } from '../../core/ManifestValidator';
import { boundaryWeaveDefinition } from '../observatory';
import { circleNetworksDefinition } from './circle-networks';
import { conicPorismsDefinition } from './conic-porisms';
import { objectRelationsDefinition } from './conic-relations';
import { conicStudioDefinition } from './conic-studio';
import { curveDesignDefinition } from './curve-design';
import { ellipseStudioDefinition } from './ellipse-studio';
import { formulaStudioDefinition } from './formula-studio';
import { circleMotionDefinition, motionCurvesDefinition, triangleMotionDefinition } from './geometry-motion';
import { lissajousDefinition } from './lissajous';
import { planarPartitionsDefinition } from './planar-partitions';

export const mathematicsLab: LabManifest = defineLabManifest({
  definition: {
    id: 'mathematics',
    title: '数学实验室',
    description: '按数学对象组织的动态几何、圆锥曲线、参数曲线与微积分关联视图。',
    order: 10,
    cover: 'mathematics',
  },
  modules: [
    {
      ...boundaryWeaveDefinition,
      title: '圆域连线场',
      catalog: { ...boundaryWeaveDefinition.catalog, subtitle: '小球碰撞、夺线与持续演化的圆域结构' },
      order: 0,
    },
    triangleMotionDefinition,
    circleMotionDefinition,
    ellipseStudioDefinition,
    conicStudioDefinition,
    objectRelationsDefinition,
    circleNetworksDefinition,
    conicPorismsDefinition,
    planarPartitionsDefinition,
    motionCurvesDefinition,
    formulaStudioDefinition,
    curveDesignDefinition,
    { ...lissajousDefinition, order: 40 },
  ],
});
