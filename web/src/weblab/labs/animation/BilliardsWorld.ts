import type { Point } from './ExperimentScene';
import type {ContactSnapshotData} from './ContactKinematics';
import {contactAudit} from './ContactKinematics';
import {clonePlainData} from '../parameters/PlainData';

export interface Disk extends Point { vx: number; vy: number; radius: number; mass: number; ink: number }
export interface Bumper extends Point { radius: number }
export interface Impact extends Point {
    time: number; ink: number; normal: Point; incoming: Point; outgoing: Point; pair: boolean;
    /** Added data is optional for old v1 checkpoints; absence is not a zero-velocity contact. */
    snapshot?:ContactSnapshotData;subject?:number;counterpart?:number;
}
export interface BilliardsWorldState {
    version:1;box:readonly[number,number]|null;bumpers:Bumper[];disks:Disk[];
    time:number;collisions:number;initialEnergy:number;impacts:Impact[];contactHistory:Impact[];lastImpact:Impact|null;
}
type Contact = { time: number; a: number; b: number; bumper: number; nx: number; ny: number };
const EPS = 1e-10;
export function diskEnergy(disks: readonly Disk[]): number { return disks.reduce((e, b) => e + b.mass * (b.vx * b.vx + b.vy * b.vy) / 2, 0); }
/** First inward crossing of a circle in relative coordinates (disk or fixed obstacle). */
function entryTime(x: number, y: number, vx: number, vy: number, radius: number): number {
    const a = vx * vx + vy * vy, b = x * vx + y * vy, c = x * x + y * y - radius * radius;
    if (a < EPS || b >= 0) return Infinity;
    const d = b * b - a * c;
    if (d < 0) return Infinity;
    const t = (-b - Math.sqrt(d)) / a;
    return t >= -1e-8 ? Math.max(0, t) : Infinity;
}
/** Elastic impulse along the exact line of centers. No tangential impulse. */
export function collideDisks(a: Disk, b: Disk): void {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), nx = dx / d, ny = dy / d;
    const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (closing >= 0) return;
    const j = -2 * closing / (1 / a.mass + 1 / b.mass);
    a.vx -= j * nx / a.mass; a.vy -= j * ny / a.mass;
    b.vx += j * nx / b.mass; b.vy += j * ny / b.mass;
}

/** Event-resolved hard disks in a stationary circular wall. No scripted orbit or restart. */
export class BilliardsWorld {
    readonly radius = 4;
    readonly disks: Disk[] = [];
    readonly bumpers: Bumper[] = [];
    readonly impacts: Impact[] = [];
    /** Detached physical contacts outlive the half-second visual flashes, within a fixed budget. */
    readonly contactHistory:Impact[]=[];
    /** Most recent resolved event stays available after its short visual flash has faded. */
    lastImpact: Impact | null = null;
    time = 0;
    collisions = 0;
    initialEnergy: number;
    constructor(count = 3, bumper = false, seed = 81, readonly box?: readonly [number, number]) {
        if (!Number.isInteger(count) || count < 1 || count > 32) throw new Error('Disk count must be an integer from 1 to 32');
        if (box && (box.some(value => !Number.isFinite(value) || value < 1) || bumper)) throw new Error('Box requires positive extents and no circular bumper');
        if (bumper) this.bumpers.push({ x: 0.25, y: 0.25, radius: 0.8 });
        let state = seed >>> 0;
        const random = (): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
        for (let i = 0; i < count; i++) {
            const radius = count > 12 ? 0.16 : count > 5 ? 0.21 : 0.23;
            let x = 0, y = 0, valid = false;
            for (let attempt = 0; attempt < 10000 && !valid; attempt++) {
                if (box) { x = (random() * 2 - 1) * (box[0] - radius - 0.12); y = (random() * 2 - 1) * (box[1] - radius - 0.12); }
                else if (count === 3 && !bumper) [x, y] = [[-0.95, 1.48], [1.95, 0], [-0.95, -1.48]][i];
                else { const angle = random() * Math.PI * 2, r = Math.sqrt(random()) * (this.radius - radius - 0.12); x = r * Math.cos(angle); y = r * Math.sin(angle); }
                valid = this.disks.every(b => Math.hypot(x - b.x, y - b.y) > radius + b.radius + 0.12)
                    && this.bumpers.every(b => Math.hypot(x - b.x, y - b.y) > radius + b.radius + 0.12);
            }
            if (!valid) throw new Error('Cannot place disjoint disks');
            const angle = random() * Math.PI * 2, speed = 1.4 + random() * 0.65;
            this.disks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, radius, mass: 1, ink: i % 5 });
        }
        this.initialEnergy = diskEnergy(this.disks);
    }
    /** A condition is a new initial arrangement, not a time checkpoint or a replay. Validate atomically. */
    restoreInitial(raw:unknown):boolean{
        let candidate:unknown;try{candidate=clonePlainData(raw,{characters:32768,nodes:1024,depth:4});}catch{return false;}
        if(!Array.isArray(candidate)||candidate.length!==this.disks.length)return false;
        const disks=candidate as Disk[];
        if(disks.some(b=>!b||![b.x,b.y,b.vx,b.vy,b.radius,b.mass,b.ink].every(Number.isFinite)||b.radius<.05||b.radius>1||b.mass<=0||b.mass>100||!Number.isInteger(b.ink)||b.ink<0||b.ink>4||Math.hypot(b.vx,b.vy)>100))return false;
        for(let i=0;i<disks.length;i++){const b=disks[i];if(this.box?(Math.abs(b.x)+b.radius>this.box[0]+1e-7||Math.abs(b.y)+b.radius>this.box[1]+1e-7):Math.hypot(b.x,b.y)+b.radius>this.radius+1e-7)return false;
            // Nonzero tangent motion exactly on a circular wall has no isolated next collision.
            if(!this.box&&Math.abs(Math.hypot(b.x,b.y)-(this.radius-b.radius))<1e-10&&Math.hypot(b.vx,b.vy)>EPS&&Math.abs(b.x*b.vx+b.y*b.vy)<1e-10)return false;
            if(this.bumpers.some(p=>Math.hypot(b.x-p.x,b.y-p.y)<b.radius+p.radius-1e-7)||disks.slice(i+1).some(p=>Math.hypot(b.x-p.x,b.y-p.y)<b.radius+p.radius-1e-7))return false;}
        const energy=diskEnergy(disks);if(energy<1e-12)return false;
        this.disks.splice(0,this.disks.length,...disks.map(b=>({x:b.x,y:b.y,vx:b.vx,vy:b.vy,radius:b.radius,mass:b.mass,ink:b.ink})));this.initialEnergy=energy;this.time=0;this.collisions=0;this.impacts.length=0;this.contactHistory.length=0;this.lastImpact=null;return true;
    }
    advance(dt: number): void {
        if (!Number.isFinite(dt) || dt < 0 || this.time+dt>1e6) throw new Error('Time step must be finite, nonnegative and within the supported clock');
        if(dt===0)return;
        // Contact-budget failures must not leave half an external step or erase earlier flashes.
        const disks=this.disks.map(b=>({...b})),impacts=[...this.impacts],contacts=[...this.contactHistory],time=this.time,collisions=this.collisions,last=this.lastImpact;
        try{this.advanceContacts(dt);}catch(error){this.disks.forEach((b,i)=>Object.assign(b,disks[i]));this.impacts.splice(0,this.impacts.length,...impacts);this.contactHistory.splice(0,this.contactHistory.length,...contacts);this.time=time;this.collisions=collisions;this.lastImpact=last;throw error;}
    }
    private advanceContacts(dt:number):void{
        let remaining = dt, iterations = 0;
        while (remaining > EPS) {
            if (++iterations > 512) throw new Error('Hard-disk contact budget exhausted');
            const event: Contact = { time: remaining + 1, a: -1, b: -1, bumper: -1, nx: 0, ny: 0 };
            const offer = (time: number, a: number, b = -1, bumper = -1, nx = 0, ny = 0): void => {
                if (time >= -1e-8 && time < event.time) Object.assign(event, { time: Math.max(0, time), a, b, bumper, nx, ny });
            };
            this.disks.forEach((a, i) => {
                const speed2 = a.vx * a.vx + a.vy * a.vy, dot = a.x * a.vx + a.y * a.vy;
                if (this.box) {
                    if (Math.abs(a.vx) > EPS) offer(((a.vx > 0 ? 1 : -1) * (this.box[0] - a.radius) - a.x) / a.vx, i, -1, -1, Math.sign(a.vx), 0);
                    if (Math.abs(a.vy) > EPS) offer(((a.vy > 0 ? 1 : -1) * (this.box[1] - a.radius) - a.y) / a.vy, i, -1, -1, 0, Math.sign(a.vy));
                } else if (speed2 > EPS) {
                    const limit = this.radius - a.radius, d = dot * dot - speed2 * (a.x * a.x + a.y * a.y - limit * limit);
                    if (d >= 0) { const t = (-dot + Math.sqrt(d)) / speed2; if (t >= -1e-8) offer(Math.max(0, t), i); }
                }
                this.bumpers.forEach((b, j) => offer(entryTime(a.x - b.x, a.y - b.y, a.vx, a.vy, a.radius + b.radius), i, -1, j));
                for (let j = i + 1; j < this.disks.length; j++) {
                    const b = this.disks[j];
                    offer(entryTime(b.x - a.x, b.y - a.y, b.vx - a.vx, b.vy - a.vy, a.radius + b.radius), i, j);
                }
            });
            const step = Math.min(remaining, event.time);
            this.disks.forEach(b => { b.x += b.vx * step; b.y += b.vy * step; });
            remaining -= step; this.time += step;
            if (event.time > step || event.a < 0) break;
            const a = this.disks[event.a];
            const incoming = { x: a.vx, y: a.vy };
            let snapshot:ContactSnapshotData;
            if (event.b >= 0) {
                const b = this.disks[event.b], distance = Math.hypot(b.x - a.x, b.y - a.y);
                const counterpartBefore={x:b.vx,y:b.vy},kineticBefore=diskEnergy([a,b]);
                const normal = { x: (b.x - a.x) / distance, y: (b.y - a.y) / distance }; collideDisks(a, b);
                const point={x:(a.x*b.radius+b.x*a.radius)/(a.radius+b.radius),y:(a.y*b.radius+b.y*a.radius)/(a.radius+b.radius)},n={x:-normal.x,y:-normal.y};
                snapshot={point,normal:n,before:incoming,after:{x:a.vx,y:a.vy},counterpartBefore,counterpartAfter:{x:b.vx,y:b.vy},
                    mass:a.mass,impulse:a.mass*((a.vx-incoming.x)*n.x+(a.vy-incoming.y)*n.y),restitution:1,kineticBefore,kineticAfter:diskEnergy([a,b]),heat:0,work:0,time:this.time,exactTime:true};
                this.impacts.push({...point,time:this.time,ink:a.ink,normal,incoming,outgoing:{x:a.vx,y:a.vy},pair:true});
            } else {
                const kineticBefore=diskEnergy([a]);
                const c = event.bumper < 0 ? { x: 0, y: 0 } : this.bumpers[event.bumper];
                const x = a.x - c.x, y = a.y - c.y, length = Math.hypot(x, y);
                const nx = this.box ? event.nx : x / length, ny = this.box ? event.ny : y / length;
                const normal = a.vx * nx + a.vy * ny;
                a.vx -= 2 * normal * nx; a.vy -= 2 * normal * ny;
                const sign = event.bumper < 0 ? 1 : -1;
                const point={x:a.x+sign*a.radius*nx,y:a.y+sign*a.radius*ny},n={x:-sign*nx,y:-sign*ny};
                snapshot={point,normal:n,before:incoming,after:{x:a.vx,y:a.vy},counterpartBefore:{x:0,y:0},counterpartAfter:{x:0,y:0},
                    mass:a.mass,impulse:a.mass*((a.vx-incoming.x)*n.x+(a.vy-incoming.y)*n.y),restitution:1,kineticBefore,kineticAfter:diskEnergy([a]),heat:0,work:0,time:this.time,exactTime:true};
                this.impacts.push({ ...point, time: this.time, ink: a.ink,
                    normal: { x: nx, y: ny }, incoming, outgoing: { x: a.vx, y: a.vy }, pair: false });
            }
            this.lastImpact = this.impacts[this.impacts.length - 1];
            Object.assign(this.lastImpact,{snapshot,subject:event.a,...(event.b>=0?{counterpart:event.b}:{})});
            this.contactHistory.push(this.lastImpact);if(this.contactHistory.length>128)this.contactHistory.shift();
            this.collisions++;
        }
        while (this.impacts.length && this.time - this.impacts[0].time > 0.5) this.impacts.shift();
        if(this.impacts.length>512)this.impacts.splice(0,this.impacts.length-512);
    }
    captureState():BilliardsWorldState{return clonePlainData({version:1,box:this.box?[...this.box] as [number,number]:null,bumpers:this.bumpers,disks:this.disks,time:this.time,collisions:this.collisions,initialEnergy:this.initialEnergy,impacts:this.impacts,contactHistory:this.contactHistory,lastImpact:this.lastImpact});}
    /** Full state, not a rebased condition. Validate detached data completely before touching live disks. */
    restoreState(raw:unknown):void{
        const q=clonePlainData(raw,{characters:1048576,nodes:80000,depth:10}) as BilliardsWorldState,bad=():never=>{throw new Error('Invalid complete hard-disk state');};
        if(!q||q.version!==1||JSON.stringify(q.box)!==JSON.stringify(this.box??null)||JSON.stringify(q.bumpers)!==JSON.stringify(this.bumpers)||!Array.isArray(q.disks)||q.disks.length!==this.disks.length||!Number.isFinite(q.time)||q.time<0||q.time>1e6||!Number.isInteger(q.collisions)||q.collisions<0||q.collisions>1e9||!Number.isFinite(q.initialEnergy)||q.initialEnergy<=0)bad();
        // restoreInitial intentionally limits authored speeds to 100; a light body can legitimately leave a heavy-body encounter faster.
        const candidate=new BilliardsWorld(this.disks.length,false,81,this.box),originalBumpers=this.bumpers.map(b=>({...b}));candidate.bumpers.push(...originalBumpers);
        const maxSpeed=Math.max(1,...q.disks.map(b=>Math.hypot(b.vx,b.vy)));if(!Number.isFinite(maxSpeed)||maxSpeed>1e6)bad();
        const scaled=q.disks.map(b=>({...b,vx:b.vx/Math.max(1,maxSpeed/99),vy:b.vy/Math.max(1,maxSpeed/99)}));if(!candidate.restoreInitial(scaled))bad();
        const energy=diskEnergy(q.disks);if(!Number.isFinite(energy)||Math.abs(energy-q.initialEnergy)>1e-5*Math.max(1,energy,q.initialEnergy))bad();
        const vector=(v:Point):boolean=>!!v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Math.hypot(v.x,v.y)<=1e7;
        const contact=(p:Impact):void=>{if(!p||!vector(p)||!vector(p.normal)||Math.abs(Math.hypot(p.normal.x,p.normal.y)-1)>1e-6||!vector(p.incoming)||!vector(p.outgoing)||typeof p.pair!=='boolean'||!Number.isInteger(p.ink)||p.ink<0||p.ink>4||!Number.isFinite(p.time)||p.time<0||p.time>q.time+1e-8)bad();
            if(p.subject!==undefined&&(!Number.isInteger(p.subject)||p.subject<0||p.subject>=q.disks.length))bad();if(p.counterpart!==undefined&&(!p.pair||!Number.isInteger(p.counterpart)||p.counterpart<0||p.counterpart>=q.disks.length||p.counterpart===p.subject))bad();
            if(p.snapshot){const s=p.snapshot,a=contactAudit(s),scale=Math.max(1,Math.hypot(s.before.x,s.before.y),Math.hypot(s.after.x,s.after.y));if(s.exactTime!==true||Math.abs(s.time-p.time)>1e-9||Math.hypot(s.point.x-p.x,s.point.y-p.y)>1e-8||Math.hypot(s.before.x-p.incoming.x,s.before.y-p.incoming.y)>1e-8||Math.hypot(s.after.x-p.outgoing.x,s.after.y-p.outgoing.y)>1e-8||s.restitution!==1||s.heat!==0||s.work!==0||Math.abs(a.restitutionResidual)>1e-7*scale||Math.abs(a.tangentChange)>1e-7*scale||Math.abs(a.impulseResidual)>1e-7*Math.max(1,s.impulse)||Math.abs(a.energyResidual)>1e-7*Math.max(1,s.kineticBefore)||p.subject!==undefined&&(s.mass!==q.disks[p.subject].mass||p.ink!==q.disks[p.subject].ink))bad();
                if(p.pair&&p.counterpart!==undefined&&p.subject!==undefined){const ma=q.disks[p.subject].mass,mb=q.disks[p.counterpart].mass;for(const k of['x','y'] as const)if(Math.abs(ma*(s.after[k]-s.before[k])+mb*(s.counterpartAfter[k]-s.counterpartBefore[k]))>1e-7*Math.max(1,s.impulse))bad();}
            }};
        for(const list of[q.impacts,q.contactHistory]){if(!Array.isArray(list)||list.length>(list===q.impacts?512:128)||list.length>q.collisions)bad();let previous=-Infinity;for(const p of list){contact(p);if(p.time<previous-1e-9)bad();previous=p.time;}}
        if(q.impacts.some(p=>q.time-p.time>.5+1e-8))bad();if(q.collisions===0?(q.lastImpact!==null||q.contactHistory.length!==0):!q.lastImpact||q.contactHistory.length===0)bad();
        if(q.lastImpact){contact(q.lastImpact);if(JSON.stringify(q.lastImpact)!==JSON.stringify(q.contactHistory[q.contactHistory.length-1]))bad();}
        this.disks.splice(0,this.disks.length,...q.disks);this.time=q.time;this.collisions=q.collisions;this.initialEnergy=q.initialEnergy;this.impacts.splice(0,this.impacts.length,...q.impacts);this.contactHistory.splice(0,this.contactHistory.length,...q.contactHistory);this.lastImpact=q.lastImpact;
    }
}
