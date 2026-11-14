import type {
    PlanarBodyState,
    PlanarThreeBodyDiagnostics,
    PlanarThreeBodyParameters,
    PlanarThreeBodyPreset,
    PlanarThreeBodySnapshot,
    PlanarVector,
    ThreeBodyPairContribution,
    ThreeBodyInvestigation,
    ThreeBodyNumerics,
} from './RestrictedThreeBodyTypes';
import {clonePlainData} from '../../../parameters/PlainData';

interface BodyDerivative {
    readonly x: number;
    readonly y: number;
    readonly vx: number;
    readonly vy: number;
}
const LOCAL_TOLERANCE=1e-10;
const MAXIMUM_ADAPTIVE_ATTEMPTS=1023;
const MAXIMUM_ADAPTIVE_DEPTH=12;

const FIGURE_EIGHT_POSITIONS: readonly PlanarVector[] = [
    { x: -0.97000436, y: 0.24308753 },
    { x: 0.97000436, y: -0.24308753 },
    { x: 0, y: 0 },
];
const FIGURE_EIGHT_VELOCITIES: readonly PlanarVector[] = [
    { x: 0.466203685, y: 0.43236573 },
    { x: 0.466203685, y: 0.43236573 },
    { x: -0.93240737, y: -0.86473146 },
];

export class PlanarThreeBodyModel {
    private parameters: PlanarThreeBodyParameters;
    private bodies: PlanarBodyState[] = [];
    private elapsedTime = 0;
    private initialEnergy = 0;
    private initialBodies:PlanarBodyState[]=[];
    private numericalState:ThreeBodyNumerics={attempts:0,acceptedHalfSteps:0,maximumLocalEstimate:0,minimumInternalStep:0};
    private integrationPath:PlanarThreeBodySnapshot[]=[];

    constructor(parameters: PlanarThreeBodyParameters) {
        this.parameters = this.validateParameters(parameters);
        this.reset(PlanarThreeBodyModel.createPreset(
            'hierarchical-triple',
            [1, 1, 1],
            1,
            this.parameters.gravity,
        ));
    }

    static createPreset(
        preset: PlanarThreeBodyPreset,
        masses: readonly number[],
        velocityScale: number,
        gravity: number,
    ): readonly PlanarBodyState[] {
        if(!['hierarchical-triple','figure-eight','rotating-triangle'].includes(preset)||!Number.isFinite(velocityScale)||Math.abs(velocityScale)>1e6||!Number.isFinite(gravity)||gravity<=0||gravity>1e6)throw new Error('Invalid three-body preset conditions');
        if (!Array.isArray(masses)||masses.length !== 3 || masses.some((mass) => !Number.isFinite(mass) || mass < 1e-6||mass>1e6)) {
            throw new Error('Planar three-body presets require three positive finite masses');
        }
        const gravityVelocityScale = Math.sqrt(Math.max(1e-9, gravity));
        let bodies: PlanarBodyState[];

        if (preset === 'rotating-triangle') {
            const radius = 0.86;
            const totalMass = masses[0] + masses[1] + masses[2];
            const angularSpeed = Math.sqrt(
                Math.max(1e-9, gravity * totalMass / (3 * Math.sqrt(3) * radius ** 3)),
            );
            bodies = masses.map((mass, index) => {
                const angle = Math.PI / 2 + index * Math.PI * 2 / 3;
                const x = Math.cos(angle) * radius;
                const y = Math.sin(angle) * radius;
                return {
                    mass,
                    x,
                    y,
                    vx: -y * angularSpeed * velocityScale,
                    vy: x * angularSpeed * velocityScale,
                };
            });
        } else if (preset === 'figure-eight') {
            bodies = masses.map((mass, index) => ({
                mass,
                x: FIGURE_EIGHT_POSITIONS[index].x,
                y: FIGURE_EIGHT_POSITIONS[index].y,
                vx: FIGURE_EIGHT_VELOCITIES[index].x
                    * velocityScale
                    * gravityVelocityScale,
                vy: FIGURE_EIGHT_VELOCITIES[index].y
                    * velocityScale
                    * gravityVelocityScale,
            }));
        } else {
            const innerRadius = 0.28;
            const outerSeparation = 2.4;
            const pairMass = masses[0] + masses[1];
            const totalMass = pairMass + masses[2];
            const pairCenterX = -masses[2] / totalMass * outerSeparation;
            const outerX = pairMass / totalMass * outerSeparation;
            const innerAngularSpeed = Math.sqrt(
                Math.max(1e-9, gravity * pairMass / (8 * innerRadius ** 3)),
            );
            const outerAngularSpeed = Math.sqrt(
                Math.max(1e-9, gravity * totalMass / outerSeparation ** 3),
            );
            const pairCenterVy = -pairCenterX * outerAngularSpeed;
            const outerVy = -outerX * outerAngularSpeed;
            bodies = [
                {
                    mass: masses[0],
                    x: pairCenterX - innerRadius,
                    y: 0,
                    vx: 0,
                    vy: pairCenterVy + innerRadius * innerAngularSpeed,
                },
                {
                    mass: masses[1],
                    x: pairCenterX + innerRadius,
                    y: 0,
                    vx: 0,
                    vy: pairCenterVy - innerRadius * innerAngularSpeed,
                },
                {
                    mass: masses[2],
                    x: outerX,
                    y: 0,
                    vx: 0,
                    vy: outerVy,
                },
            ].map((body) => ({
                ...body,
                vx: body.vx * velocityScale,
                vy: body.vy * velocityScale,
            }));
        }

        return this.normalizeBarycentricState(bodies);
    }

    setParameters(parameters: PlanarThreeBodyParameters): void {
        this.parameters = this.validateParameters(parameters);
    }

    get modelParameters():PlanarThreeBodyParameters{return{...this.parameters};}
    get time():number{return this.elapsedTime;}
    get initial():readonly PlanarBodyState[]{return this.initialBodies.map(b=>({...b}));}
    get numerics():ThreeBodyNumerics{return{...this.numericalState};}
    get acceptedPath():readonly PlanarThreeBodySnapshot[]{return this.integrationPath.map(s=>({elapsedTime:s.elapsedTime,bodies:s.bodies.map(b=>({...b}))}));}
    capture(){return clonePlainData({version:1,parameters:this.parameters,bodies:this.bodies,initial:this.initialBodies,time:this.elapsedTime,referenceEnergy:this.initialEnergy,numerics:this.numericalState,path:this.integrationPath},{characters:2097152,nodes:60000,depth:7});}
    restore(raw:unknown):void{
        const q=clonePlainData(raw,{characters:2097152,nodes:60000,depth:7}) as ReturnType<PlanarThreeBodyModel['capture']>;
        if(!q||q.version!==1||!Number.isFinite(q.time)||q.time<0||q.time>1e6||!Number.isFinite(q.referenceEnergy)||!Array.isArray(q.bodies)||!Array.isArray(q.initial)||q.bodies.length!==3||q.initial.length!==3||!q.numerics||!Number.isInteger(q.numerics.attempts)||q.numerics.attempts<0||q.numerics.attempts>MAXIMUM_ADAPTIVE_ATTEMPTS||!Number.isInteger(q.numerics.acceptedHalfSteps)||q.numerics.acceptedHalfSteps<0||q.numerics.acceptedHalfSteps>2*MAXIMUM_ADAPTIVE_ATTEMPTS||!Number.isFinite(q.numerics.maximumLocalEstimate)||q.numerics.maximumLocalEstimate<0||q.numerics.maximumLocalEstimate>LOCAL_TOLERANCE*(1+1e-6)||!Number.isFinite(q.numerics.minimumInternalStep)||q.numerics.minimumInternalStep<0||q.numerics.minimumInternalStep>1e6)throw new Error('Invalid three-body checkpoint');
        const p=this.validateParameters(q.parameters),bodies=q.bodies.map(b=>this.validateBody(b)),initial=q.initial.map(b=>this.validateBody(b)),expected=this.totalEnergy(initial,p);
        if(bodies.some((b,i)=>b.mass!==initial[i].mass)||!Number.isFinite(expected)||!Number.isFinite(this.totalEnergy(bodies,p))||Math.abs(expected-q.referenceEnergy)>1e-9*Math.max(1,Math.abs(expected)))throw new Error('Inconsistent three-body energy/mass reference');
        if(!Array.isArray(q.path)||q.path.length>MAXIMUM_ADAPTIVE_ATTEMPTS+1||q.path.length!==q.numerics.acceptedHalfSteps||(q.numerics.attempts===0?q.path.length!==0:q.path.length!==q.numerics.attempts+1)||q.numerics.attempts>0&&q.numerics.minimumInternalStep<=0)throw new Error('Invalid three-body accepted path capacity');
        let time=-1;for(const sample of q.path){if(!sample||!Number.isFinite(sample.elapsedTime)||sample.elapsedTime<0||sample.elapsedTime<time||sample.elapsedTime>q.time+1e-8||!Array.isArray(sample.bodies)||sample.bodies.length!==3)throw new Error('Invalid three-body accepted path');for(let i=0;i<3;i++)if(this.validateBody(sample.bodies[i]).mass!==bodies[i].mass)throw new Error('Three-body path mass mismatch');if(!Number.isFinite(this.totalEnergy(sample.bodies,p)))throw new Error('Invalid three-body path energy');time=sample.elapsedTime;}
        if(q.path.length){const last=q.path[q.path.length-1];if(Math.abs(last.elapsedTime-q.time)>1e-8||last.bodies.some((b,i)=>(['x','y','vx','vy'] as const).some(k=>b[k]!==bodies[i][k])))throw new Error('Three-body path endpoint mismatch');}
        this.parameters=p;this.bodies=bodies;this.initialBodies=initial;this.initialEnergy=q.referenceEnergy;this.elapsedTime=q.time;this.numericalState={...q.numerics};this.integrationPath=q.path;
    }

    reset(bodies: readonly PlanarBodyState[]): void {
        if (!Array.isArray(bodies)||bodies.length !== 3) {
            throw new Error('Planar three-body model requires exactly three bodies');
        }
        const next=bodies.map(body=>this.validateBody(body)),energy=this.totalEnergy(next);
        if(!Number.isFinite(energy))throw new Error('Three-body initial energy is not finite');
        this.bodies = next;
        this.initialBodies=next.map(b=>({...b}));
        this.elapsedTime = 0;
        this.initialEnergy = energy;
        this.numericalState={attempts:0,acceptedHalfSteps:0,maximumLocalEstimate:0,minimumInternalStep:0};
        this.integrationPath=[];
    }

    step(dt: number): void {
        if (!Number.isFinite(dt) || dt <= 0) {
            throw new Error('Planar three-body step must be positive and finite');
        }
        if(this.elapsedTime+dt>1e6)throw new Error('Three-body time exceeded finite checkpoint domain');
        const budget={attempts:0,acceptedHalfSteps:0,maximumLocalEstimate:0,minimumInternalStep:dt,path:[] as PlanarThreeBodySnapshot[]},next=this.integrate(this.bodies,dt,0,budget);
        if(!Number.isFinite(this.totalEnergy(next)))throw new Error('Three-body energy diverged');
        this.bodies=next;const{path,...numerics}=budget;this.numericalState=numerics;this.integrationPath=path;
        this.elapsedTime += dt;
    }
    private rk4(bodies:readonly PlanarBodyState[],dt:number):PlanarBodyState[]{
        const k1 = this.derivative(bodies);
        const k2 = this.derivative(this.offset(bodies, k1, dt / 2));
        const k3 = this.derivative(this.offset(bodies, k2, dt / 2));
        const k4 = this.derivative(this.offset(bodies, k3, dt));
        return bodies.map((body, index) => ({
            mass: body.mass,
            x: body.x + dt * (
                k1[index].x + 2 * k2[index].x + 2 * k3[index].x + k4[index].x
            ) / 6,
            y: body.y + dt * (
                k1[index].y + 2 * k2[index].y + 2 * k3[index].y + k4[index].y
            ) / 6,
            vx: body.vx + dt * (
                k1[index].vx + 2 * k2[index].vx + 2 * k3[index].vx + k4[index].vx
            ) / 6,
            vy: body.vy + dt * (
                k1[index].vy + 2 * k2[index].vy + 2 * k3[index].vy + k4[index].vy
            ) / 6,
        })).map((body) => this.validateBody(body));
    }
    private integrate(bodies:readonly PlanarBodyState[],dt:number,depth:number,budget:{attempts:number;acceptedHalfSteps:number;maximumLocalEstimate:number;minimumInternalStep:number;path:PlanarThreeBodySnapshot[]},offset=0):PlanarBodyState[]{
        if(++budget.attempts>MAXIMUM_ADAPTIVE_ATTEMPTS)throw new Error('Three-body adaptive integration budget exhausted');
        const coarse=this.rk4(bodies,dt),middle=this.rk4(bodies,dt/2),half=this.rk4(middle,dt/2),mass=bodies.reduce((n,b)=>n+b.mass,0),cm={x:0,y:0,vx:0,vy:0};
        for(const b of bodies)for(const k of ['x','y','vx','vy'] as const)cm[k]+=b.mass*b[k]/mass;
        let positionScale=1,velocityScale=1;for(const b of bodies){positionScale=Math.max(positionScale,Math.hypot(b.x-cm.x,b.y-cm.y));velocityScale=Math.max(velocityScale,Math.hypot(b.vx-cm.vx,b.vy-cm.vy));}
        // RK4 local error scales as h^5. Two h/2 steps have 1/16 of the coarse
        // error, so (fine-coarse)/15 estimates the accepted fine local error.
        let error=0;for(let i=0;i<bodies.length;i++)for(const k of ['x','y','vx','vy'] as const)error=Math.max(error,Math.abs(half[i][k]-coarse[i][k])/(15*(k==='x'||k==='y'?positionScale:velocityScale)));
        if(error<=LOCAL_TOLERANCE){budget.acceptedHalfSteps+=2;budget.maximumLocalEstimate=Math.max(budget.maximumLocalEstimate,error);budget.minimumInternalStep=Math.min(budget.minimumInternalStep,dt/2);budget.path.push({elapsedTime:this.elapsedTime+offset+dt/2,bodies:middle},{elapsedTime:this.elapsedTime+offset+dt,bodies:half});return half;}
        if(depth>=MAXIMUM_ADAPTIVE_DEPTH)throw new Error('Three-body local error target cannot be resolved within its depth budget');
        const first=this.integrate(bodies,dt/2,depth+1,budget,offset);return this.integrate(first,dt/2,depth+1,budget,offset+dt/2);
    }

    snapshot(): PlanarThreeBodySnapshot {
        return {
            elapsedTime: this.elapsedTime,
            bodies: this.bodies.map((body) => ({ ...body })),
        };
    }

    accelerations(): readonly PlanarVector[] {
        return this.computeAccelerations(this.bodies);
    }

    /** Pair-resolved forces, a declared local energy convention, and the softened virial identity. */
    investigate(bodies:readonly PlanarBodyState[]=this.bodies):ThreeBodyInvestigation{
        if(bodies.length!==3)throw new Error('Three-body observation requires exactly three bodies');
        const pairs=this.pairContributions(bodies),mass=bodies.reduce((sum,b)=>sum+b.mass,0),center={x:0,y:0},velocity={x:0,y:0};
        for(const b of bodies){center.x+=b.mass*b.x/mass;center.y+=b.mass*b.y/mass;velocity.x+=b.mass*b.vx/mass;velocity.y+=b.mass*b.vy/mass;}
        const localEnergy=bodies.map(b=>.5*b.mass*(b.vx**2+b.vy**2)),localPower=[0,0,0];let kinetic=localEnergy.reduce((a,b)=>a+b,0),potential=0,virial=0,kineticCM=0,momentOfInertiaCM=0,inertiaRateCM=0,angularMomentumCM=0;
        for(const q of pairs){localEnergy[q.left]+=.5*q.potential;localEnergy[q.right]+=.5*q.potential;localPower[q.left]+=q.localEnergyPower;localPower[q.right]-=q.localEnergyPower;potential+=q.potential;virial+=q.virial;}
        for(const b of bodies){const x=b.x-center.x,y=b.y-center.y,vx=b.vx-velocity.x,vy=b.vy-velocity.y;kineticCM+=.5*b.mass*(vx*vx+vy*vy);momentOfInertiaCM+=b.mass*(x*x+y*y);inertiaRateCM+=2*b.mass*(x*vx+y*vy);angularMomentumCM+=b.mass*(x*vy-y*vx);}
        return{pairs,localEnergy,localPower,kinetic,potential,kineticCM,virial,momentOfInertiaCM,inertiaRateCM,inertiaAccelerationCM:4*kineticCM+2*virial,angularMomentumCM};
    }

    diagnostics(): PlanarThreeBodyDiagnostics {
        const totalMass = this.bodies.reduce((sum, body) => sum + body.mass, 0);
        const momentum = this.bodies.reduce(
            (sum, body) => ({
                x: sum.x + body.mass * body.vx,
                y: sum.y + body.mass * body.vy,
            }),
            { x: 0, y: 0 },
        );
        const barycenter = this.bodies.reduce(
            (sum, body) => ({
                x: sum.x + body.mass * body.x / totalMass,
                y: sum.y + body.mass * body.y / totalMass,
            }),
            { x: 0, y: 0 },
        );
        let minimumDistance = Number.POSITIVE_INFINITY;
        for (let left = 0; left < this.bodies.length; left += 1) {
            for (let right = left + 1; right < this.bodies.length; right += 1) {
                minimumDistance = Math.min(
                    minimumDistance,
                    Math.hypot(
                        this.bodies[right].x - this.bodies[left].x,
                        this.bodies[right].y - this.bodies[left].y,
                    ),
                );
            }
        }
        const totalEnergy = this.totalEnergy(this.bodies);
        return {
            totalEnergy,
            normalizedEnergyDrift: Math.abs(totalEnergy - this.initialEnergy)
                / Math.max(1, Math.abs(this.initialEnergy)),
            momentum,
            momentumMagnitude: Math.hypot(momentum.x, momentum.y),
            barycenter,
            minimumDistance,
        };
    }

    private derivative(bodies: readonly PlanarBodyState[]): readonly BodyDerivative[] {
        const accelerations = this.computeAccelerations(bodies);
        return bodies.map((body, index) => ({
            x: body.vx,
            y: body.vy,
            vx: accelerations[index].x,
            vy: accelerations[index].y,
        }));
    }

    private computeAccelerations(bodies: readonly PlanarBodyState[]): readonly PlanarVector[] {
        const result=bodies.map(()=>({x:0,y:0}));for(const q of this.pairContributions(bodies)){
            result[q.left].x+=q.forceOnLeft.x/bodies[q.left].mass;result[q.left].y+=q.forceOnLeft.y/bodies[q.left].mass;
            result[q.right].x-=q.forceOnLeft.x/bodies[q.right].mass;result[q.right].y-=q.forceOnLeft.y/bodies[q.right].mass;
        }return result;
    }
    private pairContributions(bodies:readonly PlanarBodyState[],parameters=this.parameters):ThreeBodyPairContribution[]{
        const out:ThreeBodyPairContribution[]=[];for(let left=0;left<bodies.length;left++)for(let right=left+1;right<bodies.length;right++){
            const a=bodies[left],b=bodies[right],dx=b.x-a.x,dy=b.y-a.y,r2=dx*dx+dy*dy,d2=r2+parameters.softening**2,k=parameters.gravity*a.mass*b.mass;
            if(!(d2>0)||!Number.isFinite(d2))throw new Error('Unsoftened three-body pair is singular');
            const scale=k*d2**-1.5,forceOnLeft={x:scale*dx,y:scale*dy},potential=-k/Math.sqrt(d2),virial=-scale*r2,localEnergyPower=.5*(forceOnLeft.x*(a.vx+b.vx)+forceOnLeft.y*(a.vy+b.vy));
            if(![forceOnLeft.x,forceOnLeft.y,potential,virial,localEnergyPower].every(Number.isFinite))throw new Error('Three-body pair diverged');
            out.push({left,right,distance:Math.sqrt(r2),forceOnLeft,potential,virial,localEnergyPower});
        }return out;
    }

    private offset(
        bodies: readonly PlanarBodyState[],
        derivative: readonly BodyDerivative[],
        scale: number,
    ): readonly PlanarBodyState[] {
        return bodies.map((body, index) => ({
            mass: body.mass,
            x: body.x + derivative[index].x * scale,
            y: body.y + derivative[index].y * scale,
            vx: body.vx + derivative[index].vx * scale,
            vy: body.vy + derivative[index].vy * scale,
        }));
    }

    private totalEnergy(bodies: readonly PlanarBodyState[],parameters=this.parameters): number {
        const kinetic = bodies.reduce(
            (sum, body) => sum + 0.5 * body.mass * (
                body.vx * body.vx + body.vy * body.vy
            ),
            0,
        );
        const potential=this.pairContributions(bodies,parameters).reduce((sum,q)=>sum+q.potential,0);
        return kinetic + potential;
    }

    private validateParameters(
        parameters: PlanarThreeBodyParameters,
    ): PlanarThreeBodyParameters {
        if (!parameters||!Number.isFinite(parameters.gravity) || parameters.gravity <= 0||parameters.gravity>1e6) {
            throw new Error('Planar three-body gravity must be positive and finite');
        }
        if (!Number.isFinite(parameters.softening) || parameters.softening < 0||parameters.softening>1e6) {
            throw new Error('Planar three-body softening must be finite and non-negative');
        }
        return { gravity:parameters.gravity,softening:parameters.softening };
    }

    private validateBody(body: PlanarBodyState): PlanarBodyState {
        if (!body||!Number.isFinite(body.mass) || body.mass < 1e-6||body.mass>1e6) {
            throw new Error('Planar three-body mass must be positive and finite');
        }
        for (const name of ['x','y','vx','vy'] as const) {const value=body[name];
            if (!Number.isFinite(value) || Math.abs(value) > 1e7) {
                throw new Error(`Planar three-body state ${name} diverged`);
            }
        }
        return {mass:body.mass,x:body.x,y:body.y,vx:body.vx,vy:body.vy};
    }

    private static normalizeBarycentricState(
        bodies: readonly PlanarBodyState[],
    ): readonly PlanarBodyState[] {
        const totalMass = bodies.reduce((sum, body) => sum + body.mass, 0);
        const center = bodies.reduce(
            (sum, body) => ({
                x: sum.x + body.mass * body.x / totalMass,
                y: sum.y + body.mass * body.y / totalMass,
            }),
            { x: 0, y: 0 },
        );
        const centerVelocity = bodies.reduce(
            (sum, body) => ({
                x: sum.x + body.mass * body.vx / totalMass,
                y: sum.y + body.mass * body.vy / totalMass,
            }),
            { x: 0, y: 0 },
        );
        return bodies.map((body) => ({
            ...body,
            x: body.x - center.x,
            y: body.y - center.y,
            vx: body.vx - centerVelocity.x,
            vy: body.vy - centerVelocity.y,
        }));
    }
}
