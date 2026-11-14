import type {
    RollingBodyDefinition,
    RollingBodyState,
    RollingRaceDiagnostics,
    RollingRaceParameters,
    RollingRaceSnapshot,
} from './RollingBodyRaceTypes';
import {clonePlainData} from '../../../parameters/PlainData';

export const ROLLING_BODY_DEFINITIONS: readonly RollingBodyDefinition[] = [
    {
        id: 'solid-sphere',
        label: 'Solid sphere',
        inertiaFactor: 2 / 5,
    },
    {
        id: 'solid-cylinder',
        label: 'Solid cylinder',
        inertiaFactor: 1 / 2,
    },
    {
        id: 'hollow-sphere',
        label: 'Hollow sphere',
        inertiaFactor: 2 / 3,
    },
    {
        id: 'ring',
        label: 'Ring',
        inertiaFactor: 1,
    },
];

export class RollingBodyRaceModel {
    private currentParameters: RollingRaceParameters;
    private elapsedTime = 0;

    constructor(parameters: RollingRaceParameters) {
        this.currentParameters = this.validateParameters(parameters);
    }

    get parameters(): RollingRaceParameters {
        return {...this.currentParameters};
    }
    capture(){return clonePlainData({version:1,parameters:this.currentParameters,time:this.elapsedTime});}
    restore(raw:unknown):void{const q=clonePlainData(raw,{characters:4096,nodes:64,depth:4}) as ReturnType<RollingBodyRaceModel['capture']>;if(!q||q.version!==1||!Number.isFinite(q.time)||q.time<0||q.time>1e6||!q.parameters)throw new Error('Invalid rolling checkpoint');const p=this.validateParameters(q.parameters),candidate=new RollingBodyRaceModel(p);candidate.elapsedTime=q.time;clonePlainData(candidate.snapshot());this.currentParameters=p;this.elapsedTime=q.time;}

    get elapsedSeconds(): number { return this.elapsedTime; }

    setParameters(parameters: RollingRaceParameters): void {
        this.currentParameters = this.validateParameters(parameters);
    }

    reset(): void {
        this.elapsedTime = 0;
    }

    step(dt: number): void {
        if (!Number.isFinite(dt) || dt <= 0) {
            throw new Error('Rolling race step must be positive and finite');
        }
        this.elapsedTime += dt;
    }

    snapshot(): RollingRaceSnapshot {
        const bodies = ROLLING_BODY_DEFINITIONS.map((definition) => (
            this.createBodyState(definition)
        ));
        return {
            elapsedTime: this.elapsedTime,
            bodies,
            allFinished: bodies.every((body) => body.finished),
        };
    }

    diagnostics(): RollingRaceDiagnostics {
        const snapshot = this.snapshot();
        const sorted = [...snapshot.bodies]
            .sort((left, right) => left.finishTime - right.finishTime);
        const winner = sorted[0];
        const last = sorted[sorted.length - 1];
        return {
            winner: winner.id,
            winnerLabel: winner.label,
            winnerTime: winner.finishTime,
            lastFinishTime: last.finishTime,
            raceProgress: snapshot.bodies.reduce(
                (sum, body) => sum + body.progress,
                0,
            ) / snapshot.bodies.length,
        };
    }

    acceleration(inertiaFactor: number): number {
        return this.contact(inertiaFactor).acceleration;
    }
    contact(inertiaFactor:number){const p=this.currentParameters,g=p.gravity,angle=p.slopeAngleRadians,required=inertiaFactor/(1+inertiaFactor)*Math.tan(angle),rolling=p.contactMode!=='finite'||(p.staticFriction??0)>=required-1e-12,mu=Math.min(p.staticFriction??0,p.kineticFriction??0),friction=rolling?g*Math.sin(angle)*inertiaFactor/(1+inertiaFactor):mu*g*Math.cos(angle),acceleration=g*Math.sin(angle)-friction,angularAcceleration=friction/(inertiaFactor*p.radius);
        return{rolling,required,friction,acceleration,angularAcceleration};}

    private createBodyState(definition: RollingBodyDefinition): RollingBodyState {
        const { rampLength, radius } = this.currentParameters;
        const contact=this.contact(definition.inertiaFactor),acceleration = contact.acceleration;
        const finishTime = Math.sqrt(2 * rampLength / acceleration);
        const activeTime = Math.min(this.elapsedTime, finishTime);
        const distance = Math.min(
            rampLength,
            0.5 * acceleration * activeTime * activeTime,
        );
        const velocity = acceleration * activeTime;
        const angularVelocity=contact.angularAcceleration*activeTime,angularPosition=contact.angularAcceleration*activeTime*activeTime/2,slipDistance=Math.max(0,distance-radius*angularPosition),heat=contact.rolling?0:contact.friction*slipDistance,downhill=this.currentParameters.gravity*Math.sin(this.currentParameters.slopeAngleRadians);
        return {
            ...definition,
            distance,
            progress: distance / rampLength,
            velocity,
            angularPosition,
            finishTime,
            finished: this.elapsedTime >= finishTime,
            translationalEnergyFraction:acceleration/downhill,
            rotationalEnergyFraction:definition.inertiaFactor*radius*radius*contact.angularAcceleration**2/(acceleration*downhill),
            regime:contact.rolling?'rolling':'sliding',angularVelocity,angularAcceleration:contact.angularAcceleration,tangentialAcceleration:acceleration,frictionPerMass:contact.friction,requiredStaticFriction:contact.required,heatPerMass:heat,slipDistance,
        };
    }

    private validateParameters(parameters: RollingRaceParameters): RollingRaceParameters {
        if(parameters.contactMode!==undefined&&!['ideal','finite'].includes(parameters.contactMode))throw new Error('Invalid rolling contact mode');for(const key of ['staticFriction','kineticFriction'] as const)if(parameters[key]!==undefined&&(!Number.isFinite(parameters[key])||parameters[key]!<0||parameters[key]!>2))throw new Error('Invalid friction');
        if (!Number.isFinite(parameters.gravity) || parameters.gravity <= 0) {
            throw new Error('Rolling race gravity must be positive and finite');
        }
        if (
            !Number.isFinite(parameters.slopeAngleRadians)
            || parameters.slopeAngleRadians <= 0
            || parameters.slopeAngleRadians >= Math.PI / 2
        ) {
            throw new Error('Rolling race slope angle must be between 0 and 90 degrees');
        }
        if (!Number.isFinite(parameters.rampLength) || parameters.rampLength <= 0) {
            throw new Error('Rolling race ramp length must be positive and finite');
        }
        if (!Number.isFinite(parameters.radius) || parameters.radius <= 0) {
            throw new Error('Rolling body radius must be positive and finite');
        }
        return { ...parameters };
    }
}
