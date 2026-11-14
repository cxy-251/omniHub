export interface DoublePendulumState {
    readonly theta1: number;
    readonly theta2: number;
    readonly omega1: number;
    readonly omega2: number;
}

export interface DoublePendulumParameters {
    readonly gravity: number;
    readonly mass1: number;
    readonly mass2: number;
    readonly length1: number;
    readonly length2: number;
}

export interface DoublePendulumPoint {
    readonly x: number;
    readonly y: number;
}

export interface DoublePendulumPositions {
    readonly first: DoublePendulumPoint;
    readonly second: DoublePendulumPoint;
}

export interface DoublePendulumDiagnostics {
    readonly elapsedTime: number;
    readonly totalEnergy: number;
    readonly absoluteEnergyDrift: number;
    readonly normalizedEnergyDrift: number;
}

/** Signed rod forces: positive is tension; negative is compression, never a slack rope. */
export interface DoublePendulumDynamics {
    readonly velocity1: DoublePendulumPoint;
    readonly velocity2: DoublePendulumPoint;
    readonly acceleration1: DoublePendulumPoint;
    readonly acceleration2: DoublePendulumPoint;
    readonly e1: DoublePendulumPoint;
    readonly e2: DoublePendulumPoint;
    readonly alpha1: number;
    readonly alpha2: number;
    readonly tension1: number;
    readonly tension2: number;
    readonly energy1: number;
    readonly energy2: number;
    readonly powerIntoUpper: number;
    readonly momentum2Rate: number;
}

export interface DoublePendulumEnergySample {
    readonly time: number;
    readonly upper: number;
    readonly lower: number;
    readonly power: number;
}

export interface DoublePendulumViewState {
    readonly gravity: number;
    readonly speed: number;
    readonly totalEnergy: number;
    readonly companionEnergy: number;
    readonly framingEnergy: number;
    readonly energyDrift: number;
    readonly positions: DoublePendulumPositions;
    readonly trail: readonly DoublePendulumPoint[];
    readonly companionPositions: DoublePendulumPositions;
    readonly companionTrail: readonly DoublePendulumPoint[];
    readonly phaseTrail: readonly DoublePendulumPoint[];
    readonly companionPhaseTrail: readonly DoublePendulumPoint[];
    readonly phaseMomentumScale: number;
    readonly tipVelocity: DoublePendulumPoint;
    readonly companionTipVelocity: DoublePendulumPoint;
    readonly mass1: number;
    readonly mass2: number;
    readonly length1: number;
    readonly length2: number;
    readonly showTrail: boolean;
    readonly presetIndex: number;
    readonly elapsedTime: number;
    readonly divergence: number;
    readonly separationTrail?:readonly DoublePendulumPoint[];
    readonly showSeparation?:boolean;
    readonly initialDifference?:number;
    readonly diagnostics: string;
    readonly presetMatched?: boolean;
    readonly dynamics?: DoublePendulumDynamics;
    readonly energyTrail?: readonly DoublePendulumEnergySample[];
    readonly observation?: string;
    readonly selectedBody?: string;
    readonly showForces?: boolean;
}
