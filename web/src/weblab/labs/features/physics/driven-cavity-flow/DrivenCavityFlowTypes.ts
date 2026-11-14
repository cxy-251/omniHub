export type CavityResolution = 'low' | 'medium' | 'high';
export type CavityDisplayMode = 'speed' | 'pressure' | 'vorticity' | 'tracers';

export interface DrivenCavityFlowParameters {
    readonly width: number;
    readonly height: number;
    readonly lidSpeed: number;
    readonly kinematicViscosity: number;
}

export interface CavityVelocity {
    readonly x: number;
    readonly y: number;
}

export interface CavityTracer {
    x: number;
    y: number;
}
export interface CavityProbeMeasurement {readonly at:CavityTracer;readonly velocity:CavityVelocity;readonly density:number;readonly pressure:number;readonly vorticity:number;
    readonly gradient:{duDx:number;duDy:number;dvDx:number;dvDy:number;divergence:number}|null}
export interface CavityMeasures {readonly kinetic:number;readonly enstrophy:number;readonly normalizedKinetic:number|null;readonly normalizedEnstrophy:number|null;readonly divergenceRMS:number|null;readonly maximumMach:number;readonly densityMinimum:number;readonly densityMaximum:number}
export interface CavityProbeSample {readonly steps:number;readonly time:number;readonly x:number;readonly y:number;readonly ux:number;readonly uy:number;readonly density:number;readonly vorticity:number}
export interface CavityConvergenceSample extends CavityMeasures {readonly steps:number;readonly time:number;readonly residual:number|null}
export type CavityObservation='profiles'|'probe'|'convergence';

export interface DrivenCavityFlowDiagnostics {
    readonly reynoldsNumber: number;
    readonly relaxationTime: number;
    readonly totalMass: number;
    readonly normalizedMassDrift: number;
    readonly maximumSpeed: number;
    readonly meanSpeed: number;
    readonly topMeanVelocityX: number;
}

export interface DrivenCavityFlowSnapshot {
    readonly width: number;
    readonly height: number;
    readonly elapsedSteps: number;
    readonly density: Float32Array;
    readonly velocityX: Float32Array;
    readonly velocityY: Float32Array;
    readonly vorticity: Float32Array;
}

export interface DrivenCavityFlowViewState {
    readonly warmupSteps?:number;readonly observation?:CavityObservation;readonly probe?:CavityProbeMeasurement;readonly measures?:CavityMeasures;
    readonly probeHistory?:readonly CavityProbeSample[];readonly convergenceHistory?:readonly CavityConvergenceSample[];
    readonly parameters?: DrivenCavityFlowParameters;
    readonly snapshot: DrivenCavityFlowSnapshot;
    readonly diagnostics: DrivenCavityFlowDiagnostics;
    readonly tracers: readonly CavityTracer[];
    readonly tracerTrails: readonly (readonly CavityTracer[])[];
    readonly displayMode: CavityDisplayMode;
    readonly showVectors: boolean;
    readonly showGrid: boolean;
    readonly diagnosticsText: string;
    readonly modelSummary: string;
}
