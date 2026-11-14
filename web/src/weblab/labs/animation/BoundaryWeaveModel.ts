import { BilliardsWorld } from './BilliardsWorld';
import type { Point } from './ExperimentScene';
import {clonePlainData} from '../parameters/PlainData';

export interface Thread { anchor: Point; owner: number; changed: number; previousOwner: number }
export interface WeaveTransfer {thread:number;time:number;previousOwner:number;owner:number;anchor:Point;before:Point;after:Point;contact:Point;radius:number;distance:number}
export interface BoundaryWeaveState {version:1;weaving:boolean;preset:number;world:ReturnType<BilliardsWorld['captureState']>;threads:Thread[];trails:Point[][];transfers:number;transferHistory:WeaveTransfer[]}
export const WEAVE_PRESETS = ['Trio', 'Five-way', 'Bumper'] as const;
export const COLLISION_PRESETS = ['Circle', 'Bumper', 'Crowd'] as const;
/** The displayed curve is also the trigger geometry; threads exert no mechanical force. */
export function threadCurve(anchor: Point, owner: Point, segments = 32): Point[] {
    let cx = (anchor.x + owner.x) * 0.32 - (owner.y - anchor.y) * 0.16;
    let cy = (anchor.y + owner.y) * 0.32 + (owner.x - anchor.x) * 0.16;
    const length = Math.hypot(cx, cy);
    if (length > 3.7) { cx *= 3.7 / length; cy *= 3.7 / length; }
    return Array.from({ length: segments + 1 }, (_, i) => {
        const t = i / segments, s = 1 - t;
        return { x: s * s * anchor.x + 2 * s * t * cx + t * t * owner.x,
            y: s * s * anchor.y + 2 * s * t * cy + t * t * owner.y };
    });
}
export function segmentDistanceSquared(p: Point, a: Point, b: Point): number {
    const x = b.x - a.x, y = b.y - a.y, length = x * x + y * y;
    const t = length > 1e-15 ? Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / length)) : 0;
    return (p.x - a.x - t * x) ** 2 + (p.y - a.y - t * y) ** 2;
}
export class BoundaryWeaveModel {
    readonly transferHistory:WeaveTransfer[]=[];
    readonly world: BilliardsWorld;
    threads: Thread[] = [];
    curves: Point[][] = [];
    readonly trails: Point[][];
    transfers = 0;
    constructor(readonly weaving: boolean, readonly preset = 0, anchors = 128, ballCount?: number) {
        if (!Number.isInteger(preset) || preset < 0 || preset > 2) throw new Error('Unknown arena preset');
        const count = weaving ? [3, 5, 3][preset] : ballCount ?? [7, 9, 18][preset];
        this.world = new BilliardsWorld(count, weaving ? preset === 2 : preset === 1, 81 + preset * 73);
        this.trails = this.world.disks.map(b => [{ x: b.x, y: b.y }]);
        this.setAnchorCount(anchors);
    }
    setAnchorCount(count: number): void {
        const n = Math.max(64, Math.min(192, Math.round(count / 16) * 16)), old = this.threads;
        if (old.length === n) return;
        this.transferHistory.length=0;
        this.threads = Array.from({ length: n }, (_, i) => {
            const angle = Math.PI / 2 - i * Math.PI * 2 / n;
            const anchor = { x: 4 * Math.cos(angle), y: 4 * Math.sin(angle) };
            // Nearest initial owner gives each emitter a coherent fan. After release, only real contacts transfer it.
            const owner = old.length ? old[Math.min(old.length - 1, Math.floor(i * old.length / n))].owner
                : this.world.disks.reduce((best, ball, j, balls) =>
                    Math.hypot(ball.x - anchor.x, ball.y - anchor.y) < Math.hypot(balls[best].x - anchor.x, balls[best].y - anchor.y) ? j : best, 0);
            return { anchor, owner, previousOwner: owner, changed: -10 };
        });
        this.refreshCurves();
    }
    advance(dt: number): void {
        if (!Number.isFinite(dt) || dt < 0) throw new Error('Time step must be finite and nonnegative');
        const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
        for (let step = 0; step < n; step++) {
            this.world.advance(h);
            if (this.weaving) { this.refreshCurves(); this.capture(); }
            this.world.disks.forEach((b, i) => {
                const trail = this.trails[i]; trail.push({ x: b.x, y: b.y });
                if (trail.length > 180) trail.shift();
            });
        }
        this.refreshCurves();
    }
    refreshCurves(): void { this.curves = this.threads.map(t => threadCurve(t.anchor, this.world.disks[t.owner])); }
    saveCondition():unknown{return{version:1,weaving:this.weaving,preset:this.preset,disks:this.world.disks.map(b=>({...b})),owners:this.threads.map(t=>t.owner)};}
    restoreCondition(raw:unknown):boolean{
        let q:{version?:number;weaving?:boolean;preset?:number;disks?:unknown;owners?:number[]}|null;try{q=clonePlainData(raw,{characters:65536,nodes:2048,depth:5}) as typeof q;}catch{return false;}
        if(!q||q.version!==1||q.weaving!==this.weaving||q.preset!==this.preset||!Array.isArray(q.owners)||q.owners.length!==this.threads.length||q.owners.some(i=>!Number.isInteger(i)||i<0||i>=this.world.disks.length))return false;
        if(!this.world.restoreInitial(q.disks))return false;
        const owners=q.owners;this.threads.forEach((t,i)=>{t.owner=owners[i];t.previousOwner=t.owner;t.changed=-10;});this.transferHistory.length=0;this.transfers=0;
        this.trails.forEach((trail,i)=>{trail.length=0;trail.push({x:this.world.disks[i].x,y:this.world.disks[i].y});});this.refreshCurves();return true;
    }
    ownershipCounts():number[]{return this.world.disks.map((_,i)=>this.threads.filter(t=>t.owner===i).length);}
    /** Separate from capture(), whose established meaning is a real thread transfer. */
    captureState():BoundaryWeaveState{return clonePlainData({version:1,weaving:this.weaving,preset:this.preset,world:this.world.captureState(),threads:this.threads,trails:this.trails,transfers:this.transfers,transferHistory:this.transferHistory},{characters:2097152,nodes:120000,depth:12});}
    restoreState(raw:unknown):void{
        const q=clonePlainData(raw,{characters:2097152,nodes:120000,depth:12}) as BoundaryWeaveState,bad=():never=>{throw new Error('Invalid complete arena state');};
        if(!q||q.version!==1||q.weaving!==this.weaving||q.preset!==this.preset||!Array.isArray(q.threads)||q.threads.length<64||q.threads.length>192||q.threads.length%16||!Array.isArray(q.trails)||q.trails.length!==this.world.disks.length||!Number.isInteger(q.transfers)||q.transfers<0||q.transfers>1e9||!Array.isArray(q.transferHistory)||q.transferHistory.length>48||q.transferHistory.length>q.transfers||!this.weaving&&(q.transfers!==0||q.transferHistory.length!==0))bad();
        const candidate=new BoundaryWeaveModel(this.weaving,this.preset,q.threads.length,this.world.disks.length);candidate.world.restoreState(q.world);
        const finite=(p:Point):boolean=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.hypot(p.x,p.y)<=4+1e-6,owner=(v:number):boolean=>Number.isInteger(v)&&v>=0&&v<this.world.disks.length;
        for(let i=0;i<q.threads.length;i++){const t=q.threads[i],expected=candidate.threads[i].anchor;if(!t||!finite(t.anchor)||Math.hypot(t.anchor.x-expected.x,t.anchor.y-expected.y)>1e-9||!owner(t.owner)||!owner(t.previousOwner)||!Number.isFinite(t.changed)||t.changed< -10||t.changed>candidate.world.time+1e-8)bad();}
        for(let i=0;i<q.trails.length;i++){const trail=q.trails[i],b=candidate.world.disks[i];if(!Array.isArray(trail)||trail.length<1||trail.length>180||trail.some(p=>!finite(p))||Math.hypot(trail[trail.length-1].x-b.x,trail[trail.length-1].y-b.y)>1e-7)bad();}
        let previous=-Infinity;for(const e of q.transferHistory){if(!e||!Number.isInteger(e.thread)||e.thread<0||e.thread>=q.threads.length||!owner(e.owner)||!owner(e.previousOwner)||e.owner===e.previousOwner||!Number.isFinite(e.time)||e.time<0||e.time>candidate.world.time+1e-8||e.time<previous-1e-9||![e.anchor,e.before,e.after,e.contact].every(finite)||Math.hypot(e.anchor.x-q.threads[e.thread].anchor.x,e.anchor.y-q.threads[e.thread].anchor.y)>1e-9||!Number.isFinite(e.radius)||e.radius!==candidate.world.disks[e.owner].radius||!Number.isFinite(e.distance)||e.distance<0||e.distance>e.radius+1e-8||Math.abs(Math.hypot(e.after.x-e.contact.x,e.after.y-e.contact.y)-e.distance)>1e-7)bad();previous=e.time;}
        this.world.restoreState(q.world);this.threads=q.threads;this.trails.splice(0,this.trails.length,...q.trails);this.transfers=q.transfers;this.transferHistory.splice(0,this.transferHistory.length,...q.transferHistory);this.refreshCurves();
    }
    capture(): void {
        const balls = this.world.disks;
        this.threads.forEach((thread, index) => {
            if (this.world.time - thread.changed < 0.18) return;
            const curve = this.curves[index];
            for (let i = 0; i < balls.length; i++) {
                if (i === thread.owner) continue;
                const b = balls[i], radius2 = b.radius * b.radius;
                let best=Infinity,contact:Point|undefined;for(let j=1;j<curve.length;j++){const a=curve[j-1],p=curve[j],d=segmentDistanceSquared(b,a,p);if(d<=radius2){best=d;const dx=p.x-a.x,dy=p.y-a.y,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((b.x-a.x)*dx+(b.y-a.y)*dy)/l)):0;contact={x:a.x+t*dx,y:a.y+t*dy};break;}}
                if (contact&&best<=radius2) {
                    this.transferHistory.push({thread:index,time:this.world.time,previousOwner:thread.owner,owner:i,anchor:{...thread.anchor},before:{x:balls[thread.owner].x,y:balls[thread.owner].y},after:{x:b.x,y:b.y},contact,radius:b.radius,distance:Math.sqrt(best)});
                    if(this.transferHistory.length>48)this.transferHistory.shift();
                    thread.previousOwner = thread.owner; thread.owner = i; thread.changed = this.world.time; this.transfers++; break;
                }
            }
        });
    }
}
