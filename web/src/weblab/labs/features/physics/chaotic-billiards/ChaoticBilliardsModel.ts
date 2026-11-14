import type {
    BilliardCollisionMarker,
    BilliardContact,
    BilliardParticleState,
    BilliardVector,
    ChaoticBilliardsDiagnostics,
    ChaoticBilliardsParameters,
    ChaoticBilliardsSnapshot,
} from './ChaoticBilliardsTypes';
import {clonePlainData} from '../../../parameters/PlainData';

interface CollisionCandidate {
    readonly time: number;
    readonly point: BilliardVector;
    readonly normal: BilliardVector;
}

interface ParticleAdvanceResult {
    readonly state: BilliardParticleState;
    readonly collisionCount: number;
    readonly collision: BilliardCollisionMarker | null;
    readonly contacts: BilliardContact[];
}

const TIME_EPSILON = 1e-10;
const POSITION_EPSILON = 1e-9;
const MAXIMUM_COLLISIONS_PER_STEP = 8;

export class ChaoticBilliardsModel {
    private currentParameters: ChaoticBilliardsParameters;
    private primary: BilliardParticleState = { x: 0, y: 0, vx: 1, vy: 0 };
    private nearby: BilliardParticleState = { x: 0, y: 0, vx: 1, vy: 0 };
    private elapsedTime = 0;
    private primaryCollisionCount = 0;
    private nearbyCollisionCount = 0;
    private primaryCollision: BilliardCollisionMarker | null = null;
    private nearbyCollision: BilliardCollisionMarker | null = null;
    private initialLaunch={y:.18,angle:27*Math.PI/180,perturbation:.001*Math.PI/180};
    readonly primaryContacts: BilliardContact[] = [];
    readonly nearbyContacts: BilliardContact[] = [];
    /** Exact contact vertices from the last successful step, including multiple hits in one step. */
    readonly stepContacts: { primary: BilliardContact[]; nearby: BilliardContact[] } = { primary: [], nearby: [] };

    constructor(parameters: ChaoticBilliardsParameters) {
        this.currentParameters = this.validateParameters(parameters);
        this.reset(0.18, 27 * Math.PI / 180, 0.001 * Math.PI / 180);
    }

    get parameters(): ChaoticBilliardsParameters {
        return { ...this.currentParameters };
    }
    get time():number{return this.elapsedTime;}
    get launch():{y:number;angle:number;perturbation:number}{return{...this.initialLaunch};}

    capture(){return clonePlainData({version:1,parameters:this.parameters,initial:this.initialLaunch,snapshot:this.snapshot(),primaryContacts:this.primaryContacts,nearbyContacts:this.nearbyContacts,stepContacts:this.stepContacts},{characters:2097152,nodes:100000,depth:7});}
    /** All validation precedes mutation, including exact contact histories and the last-step vertices. */
    restore(raw:unknown):void{
        const q=clonePlainData(raw,{characters:2097152,nodes:100000,depth:7}) as ReturnType<ChaoticBilliardsModel['capture']>;
        if(!q||q.version!==1)throw new Error('Invalid billiard checkpoint');
        const p=this.validateParameters(q.parameters),s=q.snapshot,a=p.boundary==='circle'?0:p.straightHalfLength;
        if(!s||!Number.isFinite(s.elapsedTime)||s.elapsedTime<0||s.elapsedTime>1e6||!q.initial||![q.initial.y,q.initial.angle,q.initial.perturbation,q.initial.angle+q.initial.perturbation].every(Number.isFinite)||Math.abs(q.initial.y)>=p.radius||q.initial.perturbation<0)throw new Error('Invalid billiard time/initial conditions');
        const vector=(v:BilliardVector)=>!!v&&Number.isFinite(v.x)&&Number.isFinite(v.y),inside=(v:BilliardVector)=>vector(v)&&Math.hypot(Math.max(0,Math.abs(v.x)-a),v.y)<=p.radius+1e-6,
            speed=(v:BilliardVector)=>vector(v)&&Math.abs(Math.hypot(v.x,v.y)-p.particleSpeed)<1e-6*Math.max(1,p.particleSpeed),
            marker=(v:BilliardCollisionMarker|null)=>v!==null&&!!v&&vector(v.point)&&vector(v.normal)&&Math.abs(Math.hypot(v.normal.x,v.normal.y)-1)<1e-6&&Math.abs(Math.hypot(Math.max(0,Math.abs(v.point.x)-a),v.point.y)-p.radius)<1e-6&&Math.hypot(v.normal.x-(v.point.x-Math.max(-a,Math.min(a,v.point.x)))/p.radius,v.normal.y-v.point.y/p.radius)<1e-6;
        for(const[particle,count,last,history]of [[s.primary,s.primaryCollisionCount,s.primaryCollision,q.primaryContacts],[s.nearby,s.nearbyCollisionCount,s.nearbyCollision,q.nearbyContacts]] as const){
            if(!particle||!inside(particle)||!speed({x:particle.vx,y:particle.vy})||!Number.isInteger(count)||count<0||count>1e9||!Array.isArray(history)||history.length>1024||history.length>count||count>0&&!history.length||!(count===0?last===null:marker(last)))throw new Error('Invalid billiard particle/history');
            let previous=-1;for(const c of history){this.validateContact(c,marker,speed,s.elapsedTime,p);if(c.time<previous)throw new Error('Unordered billiard contacts');previous=c.time;}
            if(history.length&&last){const c=history[history.length-1];if(Math.hypot(c.point.x-last.point.x,c.point.y-last.point.y)>1e-8)throw new Error('Billiard latest marker mismatch');}
        }
        if(!q.stepContacts||!Array.isArray(q.stepContacts.primary)||!Array.isArray(q.stepContacts.nearby)||q.stepContacts.primary.length>MAXIMUM_COLLISIONS_PER_STEP||q.stepContacts.nearby.length>MAXIMUM_COLLISIONS_PER_STEP)throw new Error('Invalid billiard step vertices');
        for(const side of ['primary','nearby'] as const){const recent=q.stepContacts[side],history=side==='primary'?q.primaryContacts:q.nearbyContacts;if(recent.length>history.length)throw new Error('Missing billiard step history');for(let i=0;i<recent.length;i++){const c=recent[i],last=history[history.length-recent.length+i];this.validateContact(c,marker,speed,s.elapsedTime,p);if(Math.abs(c.time-last.time)>1e-8||(['point','normal','incoming','outgoing','section'] as const).some(k=>Math.hypot(c[k].x-last[k].x,c[k].y-last[k].y)>1e-8))throw new Error('Billiard step/history mismatch');}}
        this.currentParameters=p;this.initialLaunch={...q.initial};this.primary={...s.primary};this.nearby={...s.nearby};this.elapsedTime=s.elapsedTime;this.primaryCollisionCount=s.primaryCollisionCount;this.nearbyCollisionCount=s.nearbyCollisionCount;this.primaryCollision=s.primaryCollision;this.nearbyCollision=s.nearbyCollision;
        this.primaryContacts.splice(0,this.primaryContacts.length,...q.primaryContacts);this.nearbyContacts.splice(0,this.nearbyContacts.length,...q.nearbyContacts);this.stepContacts.primary=q.stepContacts.primary;this.stepContacts.nearby=q.stepContacts.nearby;
    }
    private validateContact(c:BilliardContact,marker:(v:BilliardCollisionMarker|null)=>boolean,speed:(v:BilliardVector)=>boolean,time:number,p:ChaoticBilliardsParameters):void{
        if(!c||!marker(c)||!speed(c.incoming)||!speed(c.outgoing)||!Number.isFinite(c.time)||c.time<0||c.time>time+1e-8||!c.section||!Number.isFinite(c.section.x)||!Number.isFinite(c.section.y)||c.section.x<0||c.section.x>1||Math.abs(c.section.y)>1+1e-6)throw new Error('Invalid billiard contact');
        const n=c.normal,d=c.incoming.x*n.x+c.incoming.y*n.y,tolerance=1e-6*Math.max(1,Math.hypot(c.incoming.x,c.incoming.y));
        if(d< -tolerance||Math.hypot(c.outgoing.x-c.incoming.x+2*d*n.x,c.outgoing.y-c.incoming.y+2*d*n.y)>tolerance)throw new Error('Invalid billiard reflection');
        const section=this.sectionCoordinate({time:c.time,point:c.point,normal:c.normal},{...c.point,vx:c.outgoing.x,vy:c.outgoing.y},p);if(Math.hypot(section.x-c.section.x,section.y-c.section.y)>1e-6)throw new Error('Invalid billiard section coordinates');
    }

    setParameters(parameters: ChaoticBilliardsParameters): void {
        this.currentParameters = this.validateParameters(parameters);
    }

    reset(
        initialY: number,
        launchAngleRadians: number,
        perturbationRadians: number,
    ): void {
        if (!Number.isFinite(initialY) || Math.abs(initialY) >= this.currentParameters.radius) {
            throw new Error('Billiard initial y must lie inside the table');
        }
        if (!Number.isFinite(launchAngleRadians)) {
            throw new Error('Billiard launch angle must be finite');
        }
        if (!Number.isFinite(perturbationRadians) || perturbationRadians < 0||!Number.isFinite(launchAngleRadians+perturbationRadians)) {
            throw new Error('Billiard perturbation must be finite and non-negative');
        }

        this.primary = this.createParticle(initialY, launchAngleRadians);
        this.nearby = this.createParticle(
            initialY,
            launchAngleRadians + perturbationRadians,
        );
        this.initialLaunch={y:initialY,angle:launchAngleRadians,perturbation:perturbationRadians};
        this.elapsedTime = 0;
        this.primaryCollisionCount = 0;
        this.nearbyCollisionCount = 0;
        this.primaryCollision = null;
        this.nearbyCollision = null;
        this.primaryContacts.length = 0; this.nearbyContacts.length = 0;
        this.stepContacts.primary = []; this.stepContacts.nearby = [];
    }

    step(dt: number): void {
        if (!Number.isFinite(dt) || dt <= 0) {
            throw new Error('Billiard step must be positive and finite');
        }
        if(this.elapsedTime+dt>1e6)throw new Error('Billiard time exceeded finite checkpoint domain');
        const primary = this.advanceParticle(
            this.primary,
            dt,
            this.primaryCollisionCount,
            this.primaryCollision,
        );
        const nearby = this.advanceParticle(
            this.nearby,
            dt,
            this.nearbyCollisionCount,
            this.nearbyCollision,
        );
        this.primary = primary.state;
        this.nearby = nearby.state;
        this.primaryCollisionCount = primary.collisionCount;
        this.nearbyCollisionCount = nearby.collisionCount;
        this.primaryCollision = primary.collision;
        this.nearbyCollision = nearby.collision;
        this.stepContacts.primary = primary.contacts; this.stepContacts.nearby = nearby.contacts;
        for (const [history, contacts] of [[this.primaryContacts, primary.contacts], [this.nearbyContacts, nearby.contacts]]) {
            history.push(...contacts);
            if (history.length > 1024) history.splice(0, history.length - 960);
        }
        this.elapsedTime += dt;
    }

    snapshot(): ChaoticBilliardsSnapshot {
        return {
            elapsedTime: this.elapsedTime,
            primary: { ...this.primary },
            nearby: { ...this.nearby },
            primaryCollisionCount: this.primaryCollisionCount,
            nearbyCollisionCount: this.nearbyCollisionCount,
            primaryCollision: this.primaryCollision
                ? {
                    point: { ...this.primaryCollision.point },
                    normal: { ...this.primaryCollision.normal },
                }
                : null,
            nearbyCollision: this.nearbyCollision
                ? {
                    point: { ...this.nearbyCollision.point },
                    normal: { ...this.nearbyCollision.normal },
                }
                : null,
        };
    }

    diagnostics(): ChaoticBilliardsDiagnostics {
        const separation = Math.hypot(
            this.primary.x - this.nearby.x,
            this.primary.y - this.nearby.y,
        );
        return {
            separation,
            logarithmicSeparation: Math.log10(Math.max(1e-9, separation)),
            primarySpeed: Math.hypot(this.primary.vx, this.primary.vy),
            nearbySpeed: Math.hypot(this.nearby.vx, this.nearby.vy),
        };
    }

    private createParticle(
        initialY: number,
        angleRadians: number,
    ): BilliardParticleState {
        const speed = this.currentParameters.particleSpeed;
        return {
            x: 0,
            y: initialY,
            vx: Math.cos(angleRadians) * speed,
            vy: Math.sin(angleRadians) * speed,
        };
    }

    private advanceParticle(
        initial: BilliardParticleState,
        dt: number,
        initialCollisionCount: number,
        previousCollision: BilliardCollisionMarker | null,
    ): ParticleAdvanceResult {
        let state = { ...initial };
        let remaining = dt;
        let collisionCount = initialCollisionCount;
        let collision = previousCollision;
        const contacts: BilliardContact[] = [];

        for (
            let iteration = 0;
            iteration < MAXIMUM_COLLISIONS_PER_STEP && remaining > TIME_EPSILON;
            iteration += 1
        ) {
            const candidate = this.findEarliestCollision(state);
            if (!candidate || candidate.time > remaining) {
                state = {
                    ...state,
                    x: state.x + state.vx * remaining,
                    y: state.y + state.vy * remaining,
                };
                remaining = 0;
                break;
            }

            state = {
                ...state,
                x: candidate.point.x,
                y: candidate.point.y,
            };
            remaining -= candidate.time;
            const normalVelocity = state.vx * candidate.normal.x
                + state.vy * candidate.normal.y;
            const incoming = { x: state.vx, y: state.vy };
            state = {
                x: state.x - candidate.normal.x * POSITION_EPSILON,
                y: state.y - candidate.normal.y * POSITION_EPSILON,
                vx: state.vx - 2 * normalVelocity * candidate.normal.x,
                vy: state.vy - 2 * normalVelocity * candidate.normal.y,
            };
            collisionCount += 1;
            collision = {
                point: candidate.point,
                normal: candidate.normal,
            };
            contacts.push({ ...collision, time: this.elapsedTime + dt - remaining, incoming,
                outgoing: { x: state.vx, y: state.vy }, section: this.sectionCoordinate(candidate, state) });
        }

        if (remaining > TIME_EPSILON) throw new Error('Billiard contact budget exhausted');

        return {
            state,
            collisionCount,
            collision,
            contacts,
        };
    }

    private sectionCoordinate(contact: CollisionCandidate, state: BilliardParticleState,parameters=this.currentParameters): BilliardVector {
        const { radius: r } = parameters;
        const a = parameters.boundary === 'circle' ? 0 : parameters.straightHalfLength;
        const { x, y } = contact.point, n = contact.normal, perimeter = 2 * Math.PI * r + 4 * a;
        let arc: number;
        if (a === 0) arc = r * ((Math.atan2(y, x) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI));
        else if (Math.abs(n.y - 1) < 1e-10 && Math.abs(n.x) < 1e-10) arc = Math.PI * r + a - x;
        else if (Math.abs(n.y + 1) < 1e-10 && Math.abs(n.x) < 1e-10) arc = 2 * Math.PI * r + 3 * a + x;
        else if (x >= a) arc = r * (Math.atan2(y, x - a) + Math.PI / 2);
        else {
            let angle = Math.atan2(y, x + a); if (angle < Math.PI / 2) angle += 2 * Math.PI;
            arc = Math.PI * r + 2 * a + r * (angle - Math.PI / 2);
        }
        return { x: Math.max(0, Math.min(1, arc / perimeter)),
            y: (-state.vx * n.y + state.vy * n.x) / Math.hypot(state.vx, state.vy) };
    }

    private findEarliestCollision(
        state: BilliardParticleState,
    ): CollisionCandidate | null {
        const candidates: CollisionCandidate[] = [];
        const { radius } = this.currentParameters;
        const halfLength = this.currentParameters.boundary === 'circle'
            ? 0
            : this.currentParameters.straightHalfLength;

        if (halfLength > 0) {
            if (state.vy > TIME_EPSILON) {
                const time = (radius - state.y) / state.vy;
                const x = state.x + state.vx * time;
                if (
                    time > TIME_EPSILON
                    && x >= -halfLength - POSITION_EPSILON
                    && x <= halfLength + POSITION_EPSILON
                ) {
                    candidates.push({
                        time,
                        point: { x, y: radius },
                        normal: { x: 0, y: 1 },
                    });
                }
            } else if (state.vy < -TIME_EPSILON) {
                const time = (-radius - state.y) / state.vy;
                const x = state.x + state.vx * time;
                if (
                    time > TIME_EPSILON
                    && x >= -halfLength - POSITION_EPSILON
                    && x <= halfLength + POSITION_EPSILON
                ) {
                    candidates.push({
                        time,
                        point: { x, y: -radius },
                        normal: { x: 0, y: -1 },
                    });
                }
            }
        }

        const centers = halfLength === 0
            ? [0]
            : [-halfLength, halfLength];
        for (const centerX of centers) {
            const candidate = this.circleCollision(state, centerX, radius, halfLength);
            if (candidate) {
                candidates.push(candidate);
            }
        }

        if (candidates.length === 0) {
            return null;
        }
        return candidates.reduce((earliest, candidate) => (
            candidate.time < earliest.time ? candidate : earliest
        ));
    }

    private circleCollision(
        state: BilliardParticleState,
        centerX: number,
        radius: number,
        halfLength: number,
    ): CollisionCandidate | null {
        const dx = state.x - centerX;
        const dy = state.y;
        const speedSquared = state.vx * state.vx + state.vy * state.vy;
        const linear = 2 * (dx * state.vx + dy * state.vy);
        const constant = dx * dx + dy * dy - radius * radius;
        const discriminant = linear * linear - 4 * speedSquared * constant;
        if (discriminant < 0) {
            return null;
        }

        const root = Math.sqrt(Math.max(0, discriminant));
        const times = [
            (-linear - root) / (2 * speedSquared),
            (-linear + root) / (2 * speedSquared),
        ];
        for (const time of times) {
            if (time <= TIME_EPSILON) {
                continue;
            }
            const point = {
                x: state.x + state.vx * time,
                y: state.y + state.vy * time,
            };
            const belongsToBoundary = halfLength === 0
                || (centerX > 0 && point.x >= halfLength - POSITION_EPSILON)
                || (centerX < 0 && point.x <= -halfLength + POSITION_EPSILON);
            if (!belongsToBoundary) {
                continue;
            }
            return {
                time,
                point,
                normal: {
                    x: (point.x - centerX) / radius,
                    y: point.y / radius,
                },
            };
        }
        return null;
    }

    private validateParameters(
        parameters: ChaoticBilliardsParameters,
    ): ChaoticBilliardsParameters {
        if (!parameters||(parameters.boundary !== 'stadium' && parameters.boundary !== 'circle')) {
            throw new Error('Billiard boundary must be stadium or circle');
        }
        if (!Number.isFinite(parameters.radius) || parameters.radius < 1e-6||parameters.radius>1e6) {
            throw new Error('Billiard radius must be positive and finite');
        }
        if (
            !Number.isFinite(parameters.straightHalfLength)
            || parameters.straightHalfLength < 0
            || parameters.straightHalfLength>1e6
        ) {
            throw new Error('Billiard straight length must be finite and non-negative');
        }
        if (!Number.isFinite(parameters.particleSpeed) || parameters.particleSpeed < 1e-6||parameters.particleSpeed>1e6) {
            throw new Error('Billiard particle speed must be positive and finite');
        }
        return { ...parameters };
    }
}
