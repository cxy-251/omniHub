import type {
    DoublePendulumDiagnostics,
    DoublePendulumParameters,
    DoublePendulumPositions,
    DoublePendulumState,
    DoublePendulumDynamics,
} from './DoublePendulumTypes';
import {clonePlainData} from '../../../parameters/PlainData';

interface StateDerivative {
    readonly theta1: number;
    readonly theta2: number;
    readonly omega1: number;
    readonly omega2: number;
}

const DEFAULT_STATE: DoublePendulumState = {
    theta1: 100 * Math.PI / 180,
    theta2: 65 * Math.PI / 180,
    omega1: 0,
    omega2: 0,
};

export class DoublePendulumModel {
    private currentState: DoublePendulumState = { ...DEFAULT_STATE };
    private initialState: DoublePendulumState = { ...DEFAULT_STATE };
    private currentParameters: DoublePendulumParameters;
    private referenceEnergy = 0;
    private time = 0;

    constructor(parameters: DoublePendulumParameters) {
        this.currentParameters = this.validateParameters(parameters);
        this.reset();
    }

    get parameters(): DoublePendulumParameters {
        return { ...this.currentParameters };
    }
    capture(){return{version:1,state:{...this.currentState},initial:{...this.initialState},parameters:{...this.currentParameters},time:this.time,energy:this.referenceEnergy};}
    restore(raw:unknown):void{
        const s=clonePlainData(raw,{characters:8192,nodes:96,depth:4}) as ReturnType<DoublePendulumModel['capture']>;
        if(!s||(s.version!==undefined&&s.version!==1)||!Number.isFinite(s.time)||s.time<0||s.time>1e6||!Number.isFinite(s.energy))throw new Error('Invalid double pendulum checkpoint');
        const state=this.validateState(s.state),initial=this.validateState(s.initial),p=this.validateParameters(s.parameters),expected=this.energyFor(initial,p);
        if(!Number.isFinite(this.energyFor(state,p))||Math.abs(s.energy-expected)>1e-9*Math.max(1,Math.abs(expected)))throw new Error('Invalid double pendulum energy reference');
        this.currentState=state;this.initialState=initial;this.currentParameters=p;this.time=s.time;this.referenceEnergy=s.energy;
    }

    setParameters(parameters: DoublePendulumParameters): void {
        const candidate=new DoublePendulumModel(parameters);candidate.reset(this.initialState);this.restore(candidate.capture());
    }

    reset(state: DoublePendulumState = this.initialState): void {
        const initial=this.validateState(state),energy=this.energyFor(initial,this.currentParameters);
        if(!Number.isFinite(energy))throw new Error('Invalid double pendulum energy');
        this.initialState = initial;
        this.currentState = { ...this.initialState };
        this.time = 0;
        this.referenceEnergy = energy;
    }

    step(dt: number): void {
        if (!Number.isFinite(dt) || dt <= 0) {
            throw new Error('Double pendulum step must be a positive finite number');
        }

        const state = this.currentState;
        const k1 = this.derivative(state);
        const k2 = this.derivative(this.offset(state, k1, dt / 2));
        const k3 = this.derivative(this.offset(state, k2, dt / 2));
        const k4 = this.derivative(this.offset(state, k3, dt));

        const next = this.validateState({
            theta1: this.wrapAngle(state.theta1 + dt * (
                k1.theta1 + 2 * k2.theta1 + 2 * k3.theta1 + k4.theta1
            ) / 6),
            theta2: this.wrapAngle(state.theta2 + dt * (
                k1.theta2 + 2 * k2.theta2 + 2 * k3.theta2 + k4.theta2
            ) / 6),
            omega1: state.omega1 + dt * (
                k1.omega1 + 2 * k2.omega1 + 2 * k3.omega1 + k4.omega1
            ) / 6,
            omega2: state.omega2 + dt * (
                k1.omega2 + 2 * k2.omega2 + 2 * k3.omega2 + k4.omega2
            ) / 6,
        });
        if(!Number.isFinite(this.energy(next))||!Number.isFinite(this.time+dt)||this.time+dt>1e6)throw new Error('Double pendulum step exceeded finite state domain');
        this.currentState = next;
        this.time += dt;
    }

    positions(state: DoublePendulumState = this.currentState): DoublePendulumPositions {
        const { length1, length2 } = this.currentParameters;
        const first = {
            x: length1 * Math.sin(state.theta1),
            y: -length1 * Math.cos(state.theta1),
        };
        const second = {
            x: first.x + length2 * Math.sin(state.theta2),
            y: first.y - length2 * Math.cos(state.theta2),
        };
        return { first, second };
    }

    energy(state: DoublePendulumState = this.currentState): number {
        return this.energyFor(state,this.currentParameters);
    }
    private energyFor(state:DoublePendulumState,p:DoublePendulumParameters):number{
        const { gravity, mass1, mass2, length1, length2 } = p;
        const delta = state.theta1 - state.theta2;
        const kinetic = 0.5 * (mass1 + mass2) * length1 * length1
            * state.omega1 * state.omega1
            + 0.5 * mass2 * length2 * length2 * state.omega2 * state.omega2
            + mass2 * length1 * length2 * state.omega1 * state.omega2 * Math.cos(delta);
        const potential = -(mass1 + mass2) * gravity * length1 * Math.cos(state.theta1)
            - mass2 * gravity * length2 * Math.cos(state.theta2);
        return kinetic + potential;
    }

    /** Cartesian Newton balances and local mechanical energy, from the very same RK4 derivative. */
    dynamics(state:DoublePendulumState=this.currentState):DoublePendulumDynamics{
        const p=this.currentParameters,d=this.derivative(state),e1={x:Math.sin(state.theta1),y:-Math.cos(state.theta1)},e2={x:Math.sin(state.theta2),y:-Math.cos(state.theta2)},
            velocity1={x:p.length1*state.omega1*(-e1.y),y:p.length1*state.omega1*e1.x},
            velocity2={x:velocity1.x+p.length2*state.omega2*(-e2.y),y:velocity1.y+p.length2*state.omega2*e2.x},
            acceleration1={x:p.length1*(-d.omega1*e1.y-state.omega1**2*e1.x),y:p.length1*(d.omega1*e1.x-state.omega1**2*e1.y)},
            acceleration2={x:acceleration1.x+p.length2*(-d.omega2*e2.y-state.omega2**2*e2.x),y:acceleration1.y+p.length2*(d.omega2*e2.x-state.omega2**2*e2.y)},
            tension2=p.mass2*(p.gravity*Math.cos(state.theta2)-acceleration2.x*e2.x-acceleration2.y*e2.y),
            tension1=p.mass1*(p.gravity*Math.cos(state.theta1)+p.length1*state.omega1**2)+tension2*Math.cos(state.theta1-state.theta2),
            energy1=.5*p.mass1*(velocity1.x**2+velocity1.y**2)-p.mass1*p.gravity*p.length1*Math.cos(state.theta1),
            energy2=.5*p.mass2*(velocity2.x**2+velocity2.y**2)-p.mass2*p.gravity*(p.length1*Math.cos(state.theta1)+p.length2*Math.cos(state.theta2)),
            powerIntoUpper=tension2*(e2.x*velocity1.x+e2.y*velocity1.y),
            momentum2Rate=p.mass2*p.length2**2*d.omega2+p.mass2*p.length1*p.length2*(d.omega1*Math.cos(state.theta1-state.theta2)-state.omega1*Math.sin(state.theta1-state.theta2)*(state.omega1-state.omega2));
        return{velocity1,velocity2,acceleration1,acceleration2,e1,e2,alpha1:d.omega1,alpha2:d.omega2,tension1,tension2,energy1,energy2,powerIntoUpper,momentum2Rate};
    }

    /** Read-only kinematics and canonical momentum, using the same mass matrix as RK4. */
    observe(state: DoublePendulumState = this.currentState): { angle: number; momentum: number; tipVelocity: { x: number; y: number } } {
        const { mass2, length1, length2 } = this.currentParameters;
        return {
            angle: Math.atan2(Math.sin(state.theta2), Math.cos(state.theta2)),
            momentum: mass2 * length2 * length2 * state.omega2
                + mass2 * length1 * length2 * state.omega1 * Math.cos(state.theta1 - state.theta2),
            tipVelocity: {
                x: length1 * state.omega1 * Math.cos(state.theta1) + length2 * state.omega2 * Math.cos(state.theta2),
                y: length1 * state.omega1 * Math.sin(state.theta1) + length2 * state.omega2 * Math.sin(state.theta2),
            },
        };
    }

    diagnostics(): DoublePendulumDiagnostics {
        const totalEnergy = this.energy();
        const absoluteEnergyDrift = Math.abs(totalEnergy - this.referenceEnergy);
        const energyScale = this.characteristicEnergyScale();

        return {
            elapsedTime: this.time,
            totalEnergy,
            absoluteEnergyDrift,
            normalizedEnergyDrift: absoluteEnergyDrift / Math.max(
                1e-9,
                Math.abs(this.referenceEnergy),
                energyScale,
            ),
        };
    }

    private derivative(state: DoublePendulumState): StateDerivative {
        const { gravity, mass1, mass2, length1, length2 } = this.currentParameters;
        const delta = state.theta1 - state.theta2;
        const sinDelta = Math.sin(delta);
        const cosDelta = Math.cos(delta);

        const m11 = (mass1 + mass2) * length1 * length1;
        const m12 = mass2 * length1 * length2 * cosDelta;
        const m22 = mass2 * length2 * length2;
        const rhs1 = -mass2 * length1 * length2 * sinDelta
            * state.omega2 * state.omega2
            - (mass1 + mass2) * gravity * length1 * Math.sin(state.theta1);
        const rhs2 = mass2 * length1 * length2 * sinDelta
            * state.omega1 * state.omega1
            - mass2 * gravity * length2 * Math.sin(state.theta2);
        const determinant = m11 * m22 - m12 * m12;

        if (determinant <= Number.EPSILON) {
            throw new Error('Double pendulum mass matrix is singular');
        }

        const alpha1 = (rhs1 * m22 - m12 * rhs2) / determinant;
        const alpha2 = (m11 * rhs2 - m12 * rhs1) / determinant;

        return {
            theta1: state.omega1,
            theta2: state.omega2,
            omega1: alpha1,
            omega2: alpha2,
        };
    }

    private offset(
        state: DoublePendulumState,
        derivative: StateDerivative,
        scale: number,
    ): DoublePendulumState {
        return {
            theta1: state.theta1 + derivative.theta1 * scale,
            theta2: state.theta2 + derivative.theta2 * scale,
            omega1: state.omega1 + derivative.omega1 * scale,
            omega2: state.omega2 + derivative.omega2 * scale,
        };
    }

    private characteristicEnergyScale(): number {
        const { gravity, mass1, mass2, length1, length2 } = this.currentParameters;
        return (mass1 + mass2) * gravity * length1 + mass2 * gravity * length2;
    }

    private validateParameters(parameters: DoublePendulumParameters): DoublePendulumParameters {
        if(!parameters||typeof parameters!=='object')throw new Error('Missing double pendulum parameters');
        for (const name of ['gravity','mass1','mass2','length1','length2'] as const) {
            const value=parameters[name];if (!Number.isFinite(value) || value < 1e-6 || value>1e6) {
                throw new Error(`Double pendulum parameter ${name} must be positive`);
            }
        }
        return { ...parameters };
    }

    private validateState(state: DoublePendulumState): DoublePendulumState {
        if(!state||typeof state!=='object')throw new Error('Missing double pendulum state');
        for (const name of ['theta1','theta2','omega1','omega2'] as const) {
            const value=state[name];if (!Number.isFinite(value)||Math.abs(value)>1e6) {
                throw new Error(`Double pendulum state ${name} must be finite`);
            }
        }
        return { ...state };
    }

    private wrapAngle(angle: number): number {
        return Math.atan2(Math.sin(angle), Math.cos(angle));
    }
}
