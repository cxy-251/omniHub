import type { ExperimentScene, Point } from '../animation/ExperimentScene';
import type { ParameterSchema, ParameterValues } from '../parameters/ParameterSchema';
import type { ParameterPresentation } from '../ui/experiment/ParameterPresentation';
import type { MathPresentation } from '../ui/experiment/MathExhibitStage';
import type {TrialAtlasSpec} from '../animation/TrialAtlas';
import type {ExperimentTask} from '../animation/ExperimentTask';

/** Feature models own every force, contact, emitter and sample; the host only owns playback. */
export interface ExhibitSimulation {
    readonly time: number;
    step(dt: number): void;
    configure(values: Readonly<ParameterValues>, key: string): void;
    reset(): void;
}
export interface SimulationExhibitSpec {
    readonly id: string;
    readonly tab: string;
    readonly presentation: MathPresentation;
    readonly schema: ParameterSchema;
    readonly parameters: ParameterPresentation;
    readonly warmup?: number;
    /** Opt-in full-state recording. Model implements capture/restore; old hosts stay unchanged. */
    readonly timeline?:boolean;
    /** Original solver lattice for exact seek/step controls; this does not change host integration budgets. */
    readonly recordingStep?:number;
    readonly recreateOn?:readonly string[];
    readonly displayOnly?:readonly string[];
    /** Existing live drives retain phase/state; start a new recording at the change, not a new trial. */
    readonly liveParameters?:readonly string[];
    /** Mixed legacy adapters may keep a drive live only for one actual model regime. */
    liveWhen?(model:ExhibitSimulation,key:string):boolean;
    /** A feature supplies real event names; selection is presentation-only, never a model seek. */
    readonly eventInspection?:{readonly key:string;readonly filterKey?:string;readonly label?:string;readonly hint?:string;readonly unit?:string;readonly latestLabel?:string;readonly refreshLabel?:string;
        events(model:ExhibitSimulation,values:Readonly<ParameterValues>):readonly {readonly time:number;readonly label:string}[]};
    readonly critical?:{readonly key:string;readonly label:string;value(values:Readonly<ParameterValues>):number;readonly sweepRange:readonly[number,number];readonly duration:number};
    readonly atlas?:TrialAtlasSpec;
    readonly tasks?:readonly ExperimentTask<{readonly model:ExhibitSimulation;readonly values:Readonly<ParameterValues>}>[];
    readonly timeUnit?: 's' | 'τ';
    readonly presets?: readonly {id:string;label:string;hint:string;values:ParameterValues}[];
    /** Structured editing is opt-in. Existing simulations keep their schema-only lifecycle. */
    readonly editing?: {
        readonly storageKey:string;
        save(model:ExhibitSimulation):unknown;
        restore(model:ExhibitSimulation,value:unknown):void;
        drag(model:ExhibitSimulation,id:string,point:Point):void;
        /** Selection may change the inspected object, never its scientific coordinates. */
        select?(model:ExhibitSimulation,objectId:string):boolean;
        sync?(model:ExhibitSimulation):ParameterValues;
        /** Display rounding must not be written back over exact structured editor state. */
        readonly preserveExactOnSync?:readonly string[];
        /** Structured edits can retain current dynamics while creating a new full-state recording branch on release. */
        readonly recordingOnEdit?:'branch';
        readonly actions?:readonly {id:string;label:string;run(model:ExhibitSimulation):void}[];
    };
    create(values: Readonly<ParameterValues>): ExhibitSimulation;
    frame(model: ExhibitSimulation, values: Readonly<ParameterValues>): ExperimentScene;
    drag?(id: string, point: Point, values: Readonly<ParameterValues>): ParameterValues;
}
