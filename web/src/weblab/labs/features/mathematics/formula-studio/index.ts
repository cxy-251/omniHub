import type { VisibleModuleDefinition } from '../../../contracts/InteractiveModule';
import { ParametricStudioModule } from '../../../templates/ParametricStudioModule';
import { formulaSpecs } from './FormulaSpecs';

export const formulaStudioDefinition:VisibleModuleDefinition={
    id:'mathematics-formula-studio',title:'Formula Drawing Studio',description:'Fourier epicycles from preset or hand-drawn contours, polar roses and superellipses.',
    category:'mathematics',labId:'mathematics',catalog:{subtitle:'Fourier outlines · polar roses · superellipses',cover:'formula-studio'},
    tags:['geometry','fourier','2d','parametric'],capabilities:['pause','reset'],status:'ready',order:35,
    create:()=>new ParametricStudioModule(formulaSpecs[0]),
};
