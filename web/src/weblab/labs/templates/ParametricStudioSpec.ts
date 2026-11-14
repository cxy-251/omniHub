import type { ExperimentScene, Point } from '../animation/ExperimentScene';
import type { ParameterSchema, ParameterValues } from '../parameters/ParameterSchema';
import type { ParameterPresentation } from '../ui/experiment/ParameterPresentation';
import type { MathPresentation } from '../ui/experiment/MathExhibitStage';
import type { MathSession } from '../features/mathematics/analysis/MathSession';
import type {ExperimentTask} from '../animation/ExperimentTask';

export interface StudioContext { time:number; values:Readonly<ParameterValues>; outline?:readonly Point[];outlines?:readonly (readonly Point[])[];session?:MathSession;paused?:boolean }
/** An object is shared across views; a view's optional controls and display choices remain local. */
export interface StudioObject {
    readonly id:string; readonly label:string; readonly keys:readonly string[];
    readonly chain:readonly string[];
    readonly bounds?:ExperimentScene['bounds'];
    readonly compactPlotAspect?:number;
}
export interface ParametricStudioSpec {
    readonly id:string; readonly tab:string; readonly presentation:MathPresentation;
    readonly schema:ParameterSchema; readonly parameters:ParameterPresentation;
    readonly presets?:readonly {id:string;label:string;hint:string;values:ParameterValues}[];
    readonly sketch?:boolean;
    readonly object?:StudioObject;
    readonly sweep?:{key:string;minimum:number;maximum:number;period?:number};
    readonly actions?:readonly {id:string;label:string;run(context:StudioContext):ParameterValues|void}[];
    readonly snapshotComparison?:boolean;
    readonly tasks?:readonly ExperimentTask<StudioContext>[];
    /** Feature-owned dependent parameter updates, applied without rebuilding a captured slider. */
    readonly changed?:(key:string,context:StudioContext)=>ParameterValues;
    /** Feature-owned constraint mapping. The shared input never guesses the model's allowed geometry. */
    readonly drag?:(id:string,point:Point,context:StudioContext)=>ParameterValues;
    frame(context:StudioContext):ExperimentScene;
}
