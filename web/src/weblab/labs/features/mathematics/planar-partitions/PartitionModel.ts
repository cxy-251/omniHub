import type { Point } from '../../../animation/ExperimentScene';
import type { ParameterValues } from '../../../parameters/ParameterSchema';
import { delaunay,seededSites,type Site } from '../../../domain/geometry2d/PlanarRegions';
type Topology={signature:string;sites:Site[];triangles:readonly [number,number,number][];edges:Map<string,{ends:[number,number];count:number;around:number[]}>};
export type EdgeFlip={before:[Point,Point];after:[Point,Point];afterIds:[number,number];beforeQuad:Point[];quad:Point[];time:number};
export class PartitionModel{
    time=0;sites:Site[]=seededSites(16);selected=0;moving=true;seed=17;private nextId=16;private values:Readonly<ParameterValues>;
    probe:Point={x:.2,y:.1};showProbe=true;private motionOrigin:number|undefined;
    private topologyState?:Topology;lastFlip?:EdgeFlip;flipCount=0;
    constructor(values:Readonly<ParameterValues>,readonly variant:number){this.values=values;this.moving=values.moving===true;this.showProbe=values.showProbe!==false;this.configure(values,'count');}
    step(dt:number):void{this.time+=dt;}
    configure(values:Readonly<ParameterValues>,key:string):void{
        this.values=values;if(key==='count'){
            const count=Number(values.count);if(count<this.sites.length)this.sites.length=count;
            while(this.sites.length<count){const p=seededSites(1,this.seed+this.nextId*65537)[0];this.sites.push({...p,id:this.nextId++});}
            if(!this.sites.some(p=>p.id===this.selected))this.selected=this.sites[0].id;
        }
        if(key==='radius'){const p=this.sites.find(p=>p.id===this.selected);if(p)p.radius=Number(values.radius);}
        if(key==='moving')this.setMoving(values.moving===true);if(key==='showProbe')this.showProbe=values.showProbe!==false;
    }
    reset():void{this.time=0;this.sites=seededSites(Number(this.values.count),this.seed);this.nextId=this.sites.length;this.selected=0;this.moving=this.values.moving===true;this.motionOrigin=undefined;this.probe={x:.2,y:.1};this.clearTopology();}
    setMoving(moving:boolean):void{if(moving===this.moving)return;if(this.moving)this.sites=this.currentSites();this.moving=moving;this.motionOrigin=moving?this.time:undefined;}
    currentSites():Site[]{
        const reflect=(value:number,limit:number)=>{if(Math.abs(value)<=limit)return value;const span=2*limit,u=((value+limit)%(2*span)+2*span)%(2*span);return u<=span?-limit+u:limit-(u-span);};
        return this.sites.map(p=>{const x=this.moving?.24*(Math.sin(this.time*.47+p.id*1.8)-(this.motionOrigin===undefined?0:Math.sin(this.motionOrigin*.47+p.id*1.8))):0,
            y=this.moving?.19*(Math.cos(this.time*.39+p.id*2.1)-(this.motionOrigin===undefined?0:Math.cos(this.motionOrigin*.39+p.id*2.1))):0;
            return{...p,x:reflect(p.x+x,4.55),y:reflect(p.y+y,2.55)};});
    }
    query(){return this.currentSites().map(site=>{const squared=(site.x-this.probe.x)**2+(site.y-this.probe.y)**2;return{site,squared,metric:squared-(this.variant===2?site.radius**2:0)};}).sort((a,b)=>a.metric-b.metric||a.site.id-b.site.id);}
    select(id:number):boolean{if(!this.sites.some(p=>p.id===id)||this.selected===id)return false;this.selected=id;return true;}
    bisectorProbe():void{this.setMoving(false);let distance=Infinity,pair:[Site,Site]|undefined;for(let i=0;i<this.sites.length;i++)for(let j=i+1;j<this.sites.length;j++){
        const d=(this.sites[i].x-this.sites[j].x)**2+(this.sites[i].y-this.sites[j].y)**2;if(d>1e-10&&d<distance){distance=d;pair=[this.sites[i],this.sites[j]];}}
        if(pair)this.probe={x:(pair[0].x+pair[1].x)/2,y:(pair[0].y+pair[1].y)/2};this.showProbe=true;
    }
    example(kind:'flip'|'power'):void{
        this.sites=kind==='flip'?[{id:0,x:-1,y:-1,radius:.3},{id:1,x:1,y:-1,radius:.3},{id:2,x:1,y:1.2,radius:.3},{id:3,x:-1,y:1,radius:.3}]:
            [{id:0,x:-.3,y:0,radius:.1},{id:1,x:.4,y:0,radius:1.5},{id:2,x:-3,y:-2,radius:.1},{id:3,x:3,y:2,radius:.1}];
        this.moving=false;this.motionOrigin=undefined;this.time=0;this.nextId=4;this.selected=kind==='flip'?2:1;this.probe=kind==='flip'?{x:0,y:0}:{x:-.3,y:0};this.showProbe=true;this.clearTopology();if(kind==='flip')this.triangulation(this.currentSites());
    }
    /** Compare discrete legal triangulations. The old diagonal is only shown in an explicitly labelled inset. */
    triangulation(sites:Site[]):readonly [number,number,number][]{
        const signature=sites.map(p=>`${p.id}:${p.x}:${p.y}`).join(';');if(this.topologyState?.signature===signature)return this.topologyState.triangles;
        const triangles=delaunay(sites),edges:Topology['edges']=new Map();
        for(const t of triangles)for(let i=0;i<3;i++){const ends=[sites[t[i]].id,sites[t[(i+1)%3]].id].sort((a,b)=>a-b) as [number,number],key=ends.join(':');
            const edge=edges.get(key),around=t.map(i=>sites[i].id);if(edge){edge.count++;edge.around=[...new Set([...edge.around,...around])];}else edges.set(key,{ends,count:1,around});}
        const old=this.topologyState;
        if(old&&old.sites.length===sites.length&&old.sites.every(p=>sites.some(q=>q.id===p.id))){
            const removed=[...old.edges.entries()].filter(([k,e])=>e.count===2&&!edges.has(k)),added=[...edges.entries()].filter(([k,e])=>e.count===2&&!old.edges.has(k));
            for(const[,a]of removed)for(const[,b]of added){const ids=new Set([...a.ends,...b.ends]);if(ids.size!==4)continue;
                if(a.around.length!==4||b.around.length!==4||a.around.some(id=>!ids.has(id))||b.around.some(id=>!ids.has(id)))continue;
                // Only a convex quadrilateral with crossing diagonals is a local edge flip.
                const points=[...ids].map(id=>sites.find(p=>p.id===id)!);
                const pair=(ends:[number,number],from:Site[]):[Point,Point]=>[{...from.find(p=>p.id===ends[0])!},{...from.find(p=>p.id===ends[1])!}];
                const before=pair(a.ends,sites),after=pair(b.ends,sites);
                const cross=(p:Point,q:Point,r:Point)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
                if(cross(...before,after[0])*cross(...before,after[1])>=0||cross(...after,before[0])*cross(...after,before[1])>=0)continue;
                const center={x:points.reduce((n,p)=>n+p.x,0)/4,y:points.reduce((n,p)=>n+p.y,0)/4};
                const quad=points.sort((p,q)=>Math.atan2(p.y-center.y,p.x-center.x)-Math.atan2(q.y-center.y,q.x-center.x));
                this.lastFlip={before:pair(a.ends,old.sites),after,afterIds:[...b.ends],
                    beforeQuad:quad.map(p=>({...old.sites.find(q=>q.id===p.id)!})),quad,time:this.time};this.flipCount++;
            }
        }
        this.topologyState={signature,sites:sites.map(p=>({...p})),triangles,edges};return triangles;
    }
    private clearTopology():void{this.topologyState=undefined;this.lastFlip=undefined;this.flipCount=0;}
    drag(id:string,p:Point):void{if(id==='query'){this.probe={x:Math.max(-4.9,Math.min(4.9,p.x)),y:Math.max(-2.9,Math.min(2.9,p.y))};return;}
        if(!/^site:\d+$/.test(id))return;const i=Number(id.split(':')[1]);if(!this.sites.some(p=>p.id===i))return;this.setMoving(false);const site=this.sites.find(x=>x.id===i)!;this.selected=i;
        site.x=Math.max(-4.55,Math.min(4.55,p.x));site.y=Math.max(-2.55,Math.min(2.55,p.y));}
    add():void{if(this.sites.length>=32)return;const p=seededSites(1,this.seed+this.nextId*7349)[0];this.sites.push({...p,id:this.nextId++});this.selected=this.nextId-1;}
    remove():void{if(this.sites.length<=4)return;this.sites=this.sites.filter(p=>p.id!==this.selected);this.selected=this.sites[0].id;}
    save():unknown{return{version:2,time:this.time,sites:this.sites.map(p=>({...p})),selected:this.selected,moving:this.moving,nextId:this.nextId,probe:{...this.probe},showProbe:this.showProbe,...(this.motionOrigin===undefined?{}:{motionOrigin:this.motionOrigin})};}
    restore(raw:unknown):void{
        const x=raw as {version?:number;time?:number;sites?:Site[];selected?:number;moving?:boolean;nextId?:number;probe?:Point;showProbe?:boolean;motionOrigin?:number}|null;
        if(!x||(x.version!==1&&x.version!==2)||!Array.isArray(x.sites)||x.sites.length<4||x.sites.length>32)return;
        if(x.sites.some(p=>!p||![p.x,p.y,p.radius,p.id].every(Number.isFinite)||!Number.isSafeInteger(p.id)||p.id<0||p.id>1e6||Math.abs(p.x)>4.55||Math.abs(p.y)>2.55||p.radius<.1||p.radius>1.5)||new Set(x.sites.map(p=>p.id)).size!==x.sites.length)return;
        this.sites=x.sites.map(p=>({...p}));this.time=Number.isFinite(x.time)?Math.max(0,x.time!):0;
        this.selected=this.sites.some(p=>p.id===x.selected)?x.selected!:this.sites[0].id;this.moving=x.moving===true;this.nextId=Math.max(...this.sites.map(p=>p.id))+1;
        this.probe=x.probe&&[x.probe.x,x.probe.y].every(Number.isFinite)&&Math.abs(x.probe.x)<=4.9&&Math.abs(x.probe.y)<=2.9?{...x.probe}:{x:.2,y:.1};this.showProbe=x.showProbe!==false;
        this.motionOrigin=x.version===2&&Number.isFinite(x.motionOrigin)&&x.motionOrigin!>=0&&x.motionOrigin!<=this.time?x.motionOrigin:undefined;this.clearTopology();
    }
    sync():ParameterValues{return{count:this.sites.length,radius:this.sites.find(p=>p.id===this.selected)?.radius??.6,moving:this.moving,showProbe:this.showProbe};}
}
