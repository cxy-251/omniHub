import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { ParametricStudioModule } from '../../../templates/ParametricStudioModule';
import { conicRelationSpecs } from './ConicRelationSpecs';

/** One source group can supply views to several mathematical objects without adding a module per theorem. */
export const objectRelationsDefinition:VisibleModuleDefinition={
    id:'mathematics-object-relations',title:'数学对象关联公式',description:'按对象注册的圆锥曲线、导数链与区域积分视图。',category:'mathematics',labId:'mathematics',
    catalog:{subtitle:'共享对象、公式联系与区域分割',cover:'conic-unified'},tags:['geometry','2d','relations'],capabilities:['pause','reset'],status:'ready',order:27,
    create:()=>new ParametricStudioModule(conicRelationSpecs[0]),
};
