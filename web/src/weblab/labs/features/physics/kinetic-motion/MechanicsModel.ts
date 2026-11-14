import { BilliardsWorld } from '../../../animation/BilliardsWorld';
import type { Point } from '../../../animation/ExperimentScene';
import {clonePlainData} from '../../../parameters/PlainData';

export type MechanicsFamilyId = 'kinetic-tracks' | 'oscillator-fields' | 'collision-machines' | 'mechanical-linkages';
export const mechanicsVariants: Record<MechanicsFamilyId, readonly string[]> = {
    'kinetic-tracks': ['圆弧轨道', '闭环约束', '最速降线', '抛体分解'],
    'oscillator-fields': ['摆波', '耦合振子', '简正模', '受迫共振'],
    'collision-machines': ['理想牛顿摆', '等质量碰撞', '不同质量', '多球腔室'],
    'mechanical-linkages': ['曲柄行程', '滑槽正弦', '连杆定点', '径向升程'],
};
export interface PhysicalParameter { label: string; min: number; max: number; value: number; unit: string; digits: number; step?: number }
export function mechanicsParameter(family: MechanicsFamilyId, v: number): PhysicalParameter {
    if (family === 'kinetic-tracks') return { label: 'Gravity', min: 6, max: 14, value: 9.81, unit: ' m/s²', digits: 2 };
    if (family === 'oscillator-fields') return [
        { label: 'Gravity', min: 6, max: 14, value: 9.81, unit: ' m/s²', digits: 2 },
        { label: 'Coupling k', min: 0.3, max: 2, value: 0.8, unit: ' N/m', digits: 2 },
        { label: 'Mode', min: 1, max: 4, value: 2, unit: '', digits: 0, step: 1 },
        { label: 'Drive ω', min: 1, max: 4, value: 2.5, unit: ' rad/s', digits: 2 },
    ][v];
    if (family === 'collision-machines') return [
        { label: 'Release angle', min: 0.25, max: 0.85, value: 0.6, unit: ' rad', digits: 2 },
        { label: 'Initial speed', min: 0.5, max: 2.5, value: 1.4, unit: ' m/s', digits: 2 },
        { label: 'Mass ratio', min: 0.5, max: 3, value: 2, unit: '', digits: 2 },
        { label: 'Particles', min: 10, max: 24, value: 18, unit: '', digits: 0, step: 1 },
    ][v];
    return v === 0 ? { label: 'Rod / crank', min: 2.4, max: 4.5, value: 3.2, unit: '', digits: 2 }
        : { label: 'Motor ω', min: 0.4, max: 2.5, value: 1, unit: ' rad/s', digits: 2 };
}
export interface CollisionBody { x: number; v: number; mass: number; radius: number }
export interface CartContact {
    time: number; x: number; indices: number[]; masses: number[]; before: number[]; after: number[];
}
export interface CradleTransfer {time:number;from:number;to:number;velocity:number}
export function elasticVelocities(m1: number, m2: number, u1: number, u2: number): [number, number] {
    return [((m1 - m2) * u1 + 2 * m2 * u2) / (m1 + m2), ((m2 - m1) * u2 + 2 * m1 * u1) / (m1 + m2)];
}
export const kineticEnergy = (bodies: readonly CollisionBody[]): number => bodies.reduce((e, b) => e + 0.5 * b.mass * b.v * b.v, 0);
export const momentum = (bodies: readonly CollisionBody[]): number => bodies.reduce((p, b) => p + b.mass * b.v, 0);
/** RK4 for a lossless, point-mass circular constraint / ideal simple pendulum. */
export function pendulumStep(theta: number, omega: number, gravity: number, length: number, dt: number): [number, number] {
    const acceleration = (a: number): number => -gravity / length * Math.sin(a);
    const k1a = omega, k1w = acceleration(theta);
    const k2a = omega + k1w * dt / 2, k2w = acceleration(theta + k1a * dt / 2);
    const k3a = omega + k2w * dt / 2, k3w = acceleration(theta + k2a * dt / 2);
    const k4a = omega + k3w * dt, k4w = acceleration(theta + k3a * dt);
    return [theta + dt / 6 * (k1a + 2 * k2a + 2 * k3a + k4a), omega + dt / 6 * (k1w + 2 * k2w + 2 * k3w + k4w)];
}
export function pendulumEnergy(theta: number, omega: number, g: number, length: number): number {
    return 0.5 * length * length * omega * omega + g * length * (1 - Math.cos(theta));
}
/** Exact time-of-contact advancement: pair impulses conserve p/E; walls supply external impulse. */
export function advanceCollisions(bodies: CollisionBody[], dt: number, left = -4.3, right = 4.3,
    onContact?: (contact: CartContact) => void): number {
    let remaining = dt, impacts = 0;
    for (let iteration = 0; remaining > 1e-12 && iteration < 64; iteration++) {
        let eventTime = remaining + 1, first = -1, second = -1, side = 0;
        bodies.forEach((b, i) => {
            if (b.v < -1e-10) {
                const t = (left + b.radius - b.x) / b.v;
                if (t >= -1e-10 && t < eventTime) { eventTime = Math.max(0, t); first = i; second = -1; side = -1; }
            } else if (b.v > 1e-10) {
                const t = (right - b.radius - b.x) / b.v;
                if (t >= -1e-10 && t < eventTime) { eventTime = Math.max(0, t); first = i; second = -1; side = 1; }
            }
        });
        for (let i = 0; i < bodies.length - 1; i++) {
            const a = bodies[i], b = bodies[i + 1], closing = a.v - b.v;
            if (closing > 1e-10) {
                const t = (b.x - a.x - a.radius - b.radius) / closing;
                if (t >= -1e-10 && t < eventTime) { eventTime = Math.max(0, t); first = i; second = i + 1; }
            }
        }
        const step = Math.min(remaining, eventTime);
        bodies.forEach(b => { b.x += b.v * step; }); remaining -= step;
        if (eventTime > step + 1e-12 || first < 0) break;
        const indices = second >= 0 ? [first, second] : [first];
        const before = indices.map(index => bodies[index].v), masses = indices.map(index => bodies[index].mass);
        if (second >= 0) {
            const a = bodies[first], b = bodies[second]; [a.v, b.v] = elasticVelocities(a.mass, b.mass, a.v, b.v);
        } else { const b = bodies[first]; b.x = side < 0 ? left + b.radius : right - b.radius; b.v = -b.v; }
        onContact?.({ time: dt - remaining, x: second >= 0 ? bodies[first].x + bodies[first].radius : side < 0 ? left : right,
            indices, masses, before, after: indices.map(index => bodies[index].v) });
        impacts++;
    }
    if (remaining > 1e-9) throw new Error('Collision event budget exhausted');
    return impacts;
}
export class MechanicsModel {
    time = 0; theta = 0; omega = 0; parameter: number; energy0 = 0;
    activeEnd = 0; impacts = 0; bodies: CollisionBody[] = [];
    lastTransferTime = -Infinity;
    initialKineticEnergy = 0;
    readonly contacts: CartContact[] = [];
    readonly transfers:CradleTransfer[]=[];
    readonly history: { time: number; theta: number; omega: number; carts: number[] }[] = [];
    gas: BilliardsWorld | null = null;
    readonly gasTrails: Point[][] = [];
    private sampleTime = 0;
    constructor(readonly family: MechanicsFamilyId, readonly variant: number, value?: number) {
        this.parameter = value ?? mechanicsParameter(family, variant).value; this.reset();
    }
    setParameter(value: number): void {
        const p = mechanicsParameter(this.family, this.variant);
        this.parameter = Math.max(p.min, Math.min(p.max, p.step ? Math.round(value / p.step) * p.step : value)); this.reset();
    }
    /** Plain full-state checkpoint; no native resources and no interpolation through contacts. */
    capture(){
        return clonePlainData({version:1,family:this.family,variant:this.variant,parameter:this.parameter,time:this.time,theta:this.theta,omega:this.omega,
            energy0:this.energy0,activeEnd:this.activeEnd,impacts:this.impacts,lastTransferTime:Number.isFinite(this.lastTransferTime)?this.lastTransferTime:null,
            initialKineticEnergy:this.initialKineticEnergy,sampleTime:this.sampleTime,
            bodies:this.bodies.map(b=>({...b})),contacts:this.contacts.map(c=>({...c,indices:[...c.indices],masses:[...c.masses],before:[...c.before],after:[...c.after]})),transfers:this.transfers.map(e=>({...e})),
            history:this.history.map(h=>({...h,carts:[...h.carts]})),gasTrails:this.gasTrails.map(trail=>trail.map(p=>({...p}))),
            gas:this.gas?{time:this.gas.time,collisions:this.gas.collisions,initialEnergy:this.gas.initialEnergy,disks:this.gas.disks.map(d=>({...d})),contactHistory:this.gas.contactHistory.map(e=>({...e})),
                impacts:this.gas.impacts.map(i=>({...i,normal:{...i.normal},incoming:{...i.incoming},outgoing:{...i.outgoing}})),
                lastImpact:this.gas.lastImpact?{...this.gas.lastImpact,normal:{...this.gas.lastImpact.normal},incoming:{...this.gas.lastImpact.incoming},outgoing:{...this.gas.lastImpact.outgoing}}:null}:null}, {characters:2*1024*1024,nodes:150000,depth:20});
    }
    restore(raw:unknown):void{
        const s=clonePlainData(raw,{characters:2*1024*1024,nodes:150000,depth:20}) as ReturnType<MechanicsModel['capture']>,p=mechanicsParameter(this.family,this.variant);
        if(!s||s.version!==1||s.family!==this.family||s.variant!==this.variant||![s.parameter,s.time,s.theta,s.omega,s.energy0,s.activeEnd,s.impacts,s.initialKineticEnergy,s.sampleTime].every(Number.isFinite)||s.time<0||s.parameter<p.min||s.parameter>p.max||!Number.isInteger(s.impacts)||s.impacts<0||![0,4].includes(s.activeEnd)||
            !Array.isArray(s.history)||s.history.length>1200||!Array.isArray(s.contacts)||s.contacts.length>128||!Array.isArray(s.bodies)||s.bodies.length>24||!Array.isArray(s.gasTrails)||s.gasTrails.length>24)throw new Error('Invalid mechanics checkpoint');
        const point=(q:Point)=>q&&Number.isFinite(q.x)&&Number.isFinite(q.y);
        if(s.gasTrails.some(t=>!Array.isArray(t)||t.length>120||t.some(q=>!point(q)))||s.bodies.some(b=>!(b.radius>0&&b.mass>0)||![b.x,b.v].every(Number.isFinite))||
            s.history.some(h=>!Number.isFinite(h.time)||!Number.isFinite(h.theta)||!Number.isFinite(h.omega)||!Array.isArray(h.carts)||h.carts.length!==s.bodies.length)||
            s.contacts.some(c=>!Number.isFinite(c.time)||!Number.isFinite(c.x)||!Array.isArray(c.indices)||![1,2].includes(c.indices.length)||[c.masses,c.before,c.after].some(a=>!Array.isArray(a)||a.length!==c.indices.length||!a.every(Number.isFinite))||c.masses.some(m=>!(m>0))||c.indices.some(i=>!Number.isInteger(i)||i<0||i>=s.bodies.length))||
            (s.transfers!==undefined&&(!Array.isArray(s.transfers)||s.transfers.length>128||s.transfers.some(e=>![0,4].includes(e.from)||![0,4].includes(e.to)||e.from===e.to||!Number.isFinite(e.velocity)||!Number.isFinite(e.time))))||
            (this.gas&&(!s.gas||!Array.isArray(s.gas.disks)||s.gas.disks.length!==Math.round(s.parameter)||!Array.isArray(s.gas.impacts)||s.gas.impacts.length>512||!Number.isFinite(s.gas.time)||!Number.isInteger(s.gas.collisions)||s.gas.disks.some(d=>!point(d)||!(d.radius>0&&d.mass>0)||![d.vx,d.vy,d.ink].every(Number.isFinite))||
                s.gas.contactHistory!==undefined&&(!Array.isArray(s.gas.contactHistory)||s.gas.contactHistory.length>128))))throw new Error('Invalid mechanics checkpoint geometry');
        this.setParameter(s.parameter);this.time=s.time;this.theta=s.theta;this.omega=s.omega;this.energy0=s.energy0;this.activeEnd=s.activeEnd;this.impacts=s.impacts;
        this.lastTransferTime=s.lastTransferTime??-Infinity;this.initialKineticEnergy=s.initialKineticEnergy;this.sampleTime=s.sampleTime;this.bodies=s.bodies;
        this.contacts.splice(0,this.contacts.length,...s.contacts);this.transfers.splice(0,this.transfers.length,...(s.transfers??[]));this.history.splice(0,this.history.length,...s.history);this.gasTrails.splice(0,this.gasTrails.length,...s.gasTrails);
        if(this.gas){if(!s.gas||s.gas.disks.length!==this.gas.disks.length)throw new Error('Mismatched hard-disk checkpoint');
            this.gas.time=s.gas.time;this.gas.collisions=s.gas.collisions;this.gas.initialEnergy=s.gas.initialEnergy??this.gas.initialEnergy;this.gas.disks.splice(0,this.gas.disks.length,...s.gas.disks);
            this.gas.contactHistory.splice(0,this.gas.contactHistory.length,...(s.gas.contactHistory??s.gas.impacts));
            this.gas.impacts.splice(0,this.gas.impacts.length,...s.gas.impacts);this.gas.lastImpact=s.gas.lastImpact;}
    }
    reset(): void {
        this.time = 0; this.activeEnd = 0; this.impacts = 0; this.lastTransferTime = -Infinity; this.contacts.length = 0;this.transfers.length=0;
        this.history.length = 0; this.gasTrails.length = 0; this.sampleTime = 0;
        this.gas = this.family === 'collision-machines' && this.variant === 3
            ? new BilliardsWorld(Math.round(this.parameter), false, 81, [4, 2]) : null;
        this.gas?.disks.forEach(() => this.gasTrails.push([]));
        this.theta = this.family === 'collision-machines' ? -this.parameter : this.variant === 0 ? 1.15 : 0;
        this.omega = this.family === 'kinetic-tracks' && this.variant === 1 ? Math.sqrt(6 * this.parameter / 2.2) : 0;
        const gravity = this.family === 'kinetic-tracks' ? this.parameter : 9.81;
        this.energy0 = pendulumEnergy(this.theta, this.omega, gravity, this.family === 'collision-machines' ? 2.3 : 2.2);
        this.bodies = this.variant === 2 ? [
            { x: -2.2, v: 1.65, mass: this.parameter, radius: 0.23 * Math.sqrt(this.parameter) },
            { x: 1.1, v: -0.65, mass: 1, radius: 0.23 },
        ] : [-2.7, -0.9, 0.9, 2.7].map((x, i) => ({ x, v: (i % 2 ? -1 : 1) * this.parameter, mass: 1, radius: 0.23 }));
        this.initialKineticEnergy = kineticEnergy(this.bodies);
    }
    advance(dt: number): void {
        if (!Number.isFinite(dt) || dt < 0) throw new Error('Time step must be finite and nonnegative');
        const steps = Math.max(1, Math.ceil(dt * 240)), h = dt / steps;
        for (let i = 0; i < steps; i++) {
            this.time += h;
            if (this.family === 'kinetic-tracks' && this.variant < 2) {
                [this.theta, this.omega] = pendulumStep(this.theta, this.omega, this.parameter, 2.2, h);
            } else if (this.family === 'collision-machines' && this.variant === 0) {
                const old = this.theta;
                const next = pendulumStep(this.theta, this.omega, 9.81, 2.3, h);
                if (Math.abs(old) > 1e-12 && old * next[0] <= 0) {
                    let lo=0,hi=h;for(let j=0;j<42;j++){const mid=(lo+hi)/2;if(old*pendulumStep(old,this.omega,9.81,2.3,mid)[0]>0)lo=mid;else hi=mid;}
                    const crossing=(lo+hi)/2,velocity=pendulumStep(old,this.omega,9.81,2.3,crossing)[1],from=this.activeEnd;
                    this.activeEnd = this.activeEnd === 0 ? 4 : 0; this.impacts++;
                    this.lastTransferTime = this.time - h + crossing;
                    this.transfers.push({time:this.lastTransferTime,from,to:this.activeEnd,velocity:2.3*velocity});if(this.transfers.length>128)this.transfers.shift();
                    [this.theta, this.omega] = pendulumStep(0, velocity, 9.81, 2.3, h-crossing);
                } else [this.theta, this.omega] = next;
            } else if (this.family === 'collision-machines' && (this.variant === 1 || this.variant === 2)) {
                this.impacts += advanceCollisions(this.bodies, h, -4.3, 4.3, contact => {
                    this.contacts.push({ ...contact, time: this.time - h + contact.time });
                    if (this.contacts.length > 128) this.contacts.splice(0, 32);
                });
            } else if (this.gas) {
                this.gas.advance(h); this.impacts = this.gas.collisions;
            }
            if (this.time >= this.sampleTime) {
                this.sampleTime = this.time + 1 / 60;
                this.history.push({ time: this.time, theta: this.theta, omega: this.omega, carts: this.bodies.map(body => body.x) });
                if (this.history.length > 1200) this.history.splice(0, 120);
                this.gas?.disks.forEach((disk, index) => {
                    const trail = this.gasTrails[index]; trail.push({ x: disk.x, y: disk.y });
                    if (trail.length > 120) trail.splice(0, 12);
                });
            }
        }
    }
}
