import type { ParametricStudioSpec } from '../../../templates/ParametricStudioSpec';
import type { GeometryFamilyId } from '../geometry-motion/GeometryModel';
import { geometryVariants } from '../geometry-motion/GeometryModel';
import { ellipseSpecs } from '../ellipse-studio/EllipseSpecs';
import { conicSpecs } from '../conic-studio/ConicSpecs';
import { formulaSpecs } from '../formula-studio/FormulaSpecs';
import { curveDesignSpecs } from '../curve-design/CurveDesignSpecs';
import { conicRelationSpecs } from '../conic-relations/ConicRelationSpecs';
import { calculusSpecs } from '../calculus/CalculusSpecs';
import { advancedGeometrySpecs } from '../advanced-geometry/AdvancedSpecs';
import { calculusRelationSpecs } from '../calculus/RelationSpecs';
import { circleNetworkSpecs } from '../circle-networks/CircleNetworkSpecs';
import { conicPorismSpecs } from '../conic-porisms/ConicPorismSpecs';
import { partitionSpecs } from '../planar-partitions/PartitionSpecs';
import type { SimulationExhibitSpec } from '../../../templates/SimulationExhibitSpec';
import { explorationSpecs } from '../exploration/ExplorationSpecs';
import { exploreMathSpec } from '../analysis/MathExploration';
import { investigateConicSpec } from '../analysis/ConicProbe';

export type MathView = {readonly id:string;readonly label:string;readonly moduleId:string}&(
    {readonly kind:'studio';readonly spec:ParametricStudioSpec}|
    {readonly kind:'geometry';readonly family:GeometryFamilyId;readonly variant:number}|
    {readonly kind:'simulation';readonly spec:SimulationExhibitSpec}|
    {readonly kind:'module'});
const studios=(specs:readonly ParametricStudioSpec[],moduleId:string):MathView[]=>specs.map(spec=>({id:spec.id,label:spec.tab,moduleId,kind:'studio',spec:explorationSpecs.includes(spec)?spec:exploreMathSpec(investigateConicSpec(spec))}));
const geometry=(family:GeometryFamilyId):MathView[]=>geometryVariants[family].map((label,variant)=>({id:`${family}:${variant}`,label,moduleId:`mathematics-${family}`,kind:'geometry',family,variant}));

/** Pure registration: adding a view changes feature data, never navigation or shared rendering. */
export const mathViews:readonly MathView[]=[
    ...geometry('triangle-motion'),...geometry('circle-motion'),...geometry('motion-curves'),
    ...studios(ellipseSpecs,'mathematics-ellipse-studio'),...studios(conicSpecs,'mathematics-conic-studio'),
    ...studios(formulaSpecs,'mathematics-formula-studio'),...studios(curveDesignSpecs,'mathematics-curve-design'),
    ...studios(conicRelationSpecs,'mathematics-object-relations'),...studios(calculusSpecs,'mathematics-object-relations'),
    ...studios(advancedGeometrySpecs,'mathematics-object-relations'),...studios(calculusRelationSpecs,'mathematics-object-relations'),
    ...studios(explorationSpecs,'mathematics-object-relations'),
    ...studios(circleNetworkSpecs,'mathematics-circle-networks'),...studios(conicPorismSpecs,'mathematics-conic-porisms'),
    ...partitionSpecs.map(spec=>({id:spec.id,label:spec.tab,moduleId:'mathematics-planar-partitions',kind:'simulation' as const,spec})),
    {id:'lissajous-curves',label:'李萨如自由组合',moduleId:'lissajous-curves',kind:'module'},
];
const viewsById=new Map(mathViews.map(view=>[view.id,view]));
if(viewsById.size!==mathViews.length)throw new Error('Duplicate mathematics view ID');
export function getMathView(id:string):MathView{
    const view=viewsById.get(id);if(!view)throw new Error(`Unknown mathematics view ${id}`);return view;
}

/** Inspect implemented affordances, rather than treating every shared toggle as a feature. */
export function mathViewCapabilities(id:string){
    const v=getMathView(id),s=v.kind==='studio'?v.spec:undefined;
    return{directEdit:!!s?.drag||(v.kind==='simulation'&&!!v.spec.editing)||(v.kind==='geometry'&&v.family!=='motion-curves'),
        sketch:s?.sketch===true,parameterSweep:!!s?.sweep,
        curveFamily:!!s?.schema.some(p=>p.key==='showFamily'),
        eventPlayback:v.kind==='simulation'&&v.spec.timeline===true,
        comparison:v.kind==='studio',
        iterationControl:!!s?.actions?.some(a=>a.id==='LloydStep')};
}
