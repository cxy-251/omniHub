export interface PlanarVector {
    readonly x: number;
    readonly y: number;
}

export interface PlanarBodyState extends PlanarVector {
    readonly mass: number;
    readonly vx: number;
    readonly vy: number;
}

export interface PlanarThreeBodyParameters {
    readonly gravity: number;
    readonly softening: number;
}

export type PlanarThreeBodyPreset =
    | 'hierarchical-triple'
    | 'figure-eight'
    | 'rotating-triangle';

export interface PlanarThreeBodySnapshot {
    readonly elapsedTime: number;
    readonly bodies: readonly PlanarBodyState[];
}

export interface PlanarThreeBodyDiagnostics {
    readonly totalEnergy: number;
    readonly normalizedEnergyDrift: number;
    readonly momentum: PlanarVector;
    readonly momentumMagnitude: number;
    readonly barycenter: PlanarVector;
    readonly minimumDistance: number;
}

export interface PlanarTrailPoint extends PlanarVector {
    readonly time: number;
}

export interface ThreeBodyPairContribution {
    readonly left:number;
    readonly right:number;
    readonly distance:number;
    readonly forceOnLeft:PlanarVector;
    readonly potential:number;
    readonly virial:number;
    /** Half of each pair potential is assigned to each body; the opposite body has opposite power. */
    readonly localEnergyPower:number;
}
export interface ThreeBodyInvestigation {
    readonly pairs:readonly ThreeBodyPairContribution[];
    readonly localEnergy:readonly number[];
    readonly localPower:readonly number[];
    readonly kinetic:number;
    readonly potential:number;
    readonly kineticCM:number;
    readonly virial:number;
    readonly momentOfInertiaCM:number;
    readonly inertiaRateCM:number;
    readonly inertiaAccelerationCM:number;
    readonly angularMomentumCM:number;
}
export interface ThreeBodyNumerics {
    readonly attempts:number;
    readonly acceptedHalfSteps:number;
    readonly maximumLocalEstimate:number;
    readonly minimumInternalStep:number;
}
export interface ThreeBodyHistorySample {
    readonly time:number;
    readonly energy:readonly number[];
    readonly power:readonly number[];
    readonly distance:readonly number[];
}

export interface PlanarThreeBodyViewState {
    readonly snapshot: PlanarThreeBodySnapshot;
    readonly diagnostics: PlanarThreeBodyDiagnostics;
    readonly accelerations: readonly PlanarVector[];
    readonly trails: readonly (readonly PlanarTrailPoint[])[];
    readonly preset: PlanarThreeBodyPreset;
    readonly showVelocityVectors: boolean;
    readonly showBarycenter: boolean;
    readonly diagnosticsText: string;
    readonly modelSummary: string;
    readonly parameters?:PlanarThreeBodyParameters;
    readonly investigation?:ThreeBodyInvestigation;
    readonly numerics?:ThreeBodyNumerics;
    readonly history?:readonly ThreeBodyHistorySample[];
    readonly selectedBody?:number;
    readonly showForces?:boolean;
    readonly observation?:string;
    readonly energyScale?:number;
    readonly distanceScale?:number;
    readonly initialLocalEnergy?:readonly number[];
    readonly energyRange?:number;
    readonly distanceRange?:number;
}
