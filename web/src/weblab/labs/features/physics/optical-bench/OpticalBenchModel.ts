import type { Point } from '../../../animation/ExperimentScene';
import type { ParameterValues } from '../../../parameters/ParameterSchema';
import { raySegmentIntersection,refract,refractiveIndex,traceLight,type LightRay,type OpticalEdge,type OpticalMedium,type OpticalWorld,type RayResult } from '../../../domain/optics/RayTrace2D';
/** An explicitly bounded subset of actual interactions, never a guessed point on a decorative ray. */
export function opticalContactList(result:RayResult,sourceId:number){return(result.interactions??[]).filter(q=>q.sourceId===sourceId&&q.kind!=='escape'&&q.power>=.0005);}
export class OpticalBenchModel{
    time=0;aim=0;selected=0;mirrors=[{x:-1.4,y:-1.25,angle:Math.PI/4},{x:-1.4,y:1.35,angle:Math.PI/4}];
    private values:Readonly<ParameterValues>;private cached:RayResult|null=null;private cachedWorld:OpticalWorld|null=null;
    private pendingInspection:ParameterValues|null=null;
    constructor(values:Readonly<ParameterValues>,readonly variant:number){this.values=values;this.aim=Number(values.aim??0)*Math.PI/180;if(variant===0)this.mirrors[0].angle=Number(values.angle??45)*Math.PI/180;}
    step(dt:number):void{this.time+=dt;}
    configure(values:Readonly<ParameterValues>,key:string):void{this.values=values;if(key==='aim')this.aim=Number(values.aim)*Math.PI/180;
        if(key==='inspectRay'||key==='inspectContact')return;
        if(key==='angle'&&this.variant===0)this.mirrors[this.selected].angle=Number(values.angle)*Math.PI/180;this.invalidate();}
    /** Reset restarts the illustration clock; an arranged optical bench is a condition, not discarded history. */
    reset():void{this.time=0;}
    invalidate():void{this.cached=null;this.cachedWorld=null;}
    world():OpticalWorld{
        if(this.cachedWorld)return this.cachedWorld;
        const edges:OpticalEdge[]=[{id:'screen',kind:'detector',a:{x:this.variant===3?Number(this.values.screen):4.65,y:-3.15},b:{x:this.variant===3?Number(this.values.screen):4.65,y:3.15}}];
        const media:OpticalMedium[]=[];
        if(this.variant===0)for(let i=0;i<this.mirrors.length;i++){const m=this.mirrors[i],dx=Math.cos(m.angle)*.9,dy=Math.sin(m.angle)*.9;
            edges.push({id:`mirror:${i}`,kind:'mirror',a:{x:m.x-dx,y:m.y-dy},b:{x:m.x+dx,y:m.y+dy}});}
        if(this.variant===1)media.push({id:'slab',kind:'polygon',A:Number(this.values.index),B:0,points:[{x:-1.7,y:-.8},{x:1.7,y:-.8},{x:1.7,y:.8},{x:-1.7,y:.8}]});
        if(this.variant===2){const h=2.8,w=h*Math.tan(Number(this.values.apex)*Math.PI/360),a=Number(this.values.angle)*Math.PI/180;
            const points=[{x:-w,y:-1.4},{x:w,y:-1.4},{x:0,y:1.4}].map(p=>({x:p.x*Math.cos(a)-p.y*Math.sin(a),y:p.x*Math.sin(a)+p.y*Math.cos(a)}));
            media.push({id:'prism',kind:'polygon',points,A:1.43,B:.009});}
        if(this.variant===3)media.push({id:'lens',kind:'lens',center:{x:0,y:0},R:2.6,offset:2.15,A:Number(this.values.index),B:0});
        this.cachedWorld={bounds:[-5,5,-3.2,3.2],edges,media};return this.cachedWorld;
    }
    source():Point{return this.variant===0?{x:-4.45,y:-1.25}:this.variant===1?{x:-.9,y:0}:{x:-4.45,y:this.variant===2?1.05:0};}
    rays():LightRay[]{
        if(this.values.source===false)return[];
        const source=this.source(),spectrum=[440,490,540,590,650],rays:LightRay[]=[];
        if(this.variant===3){const aperture=Number(this.values.aperture);for(let i=0;i<25;i++)rays.push({origin:{x:source.x,y:(i/24*2-1)*aperture},direction:{x:1,y:0},wavelength:i%2?490:590,power:1/25});}
        else for(let i=0;i<(this.variant===2?5:3);i++)rays.push({origin:{x:source.x,y:source.y+(this.variant===2?0:(i-1)*.025)},
            direction:{x:Math.cos(this.aim),y:Math.sin(this.aim)},wavelength:this.variant===2?spectrum[i]:490,power:1/(this.variant===2?5:3)});
        return rays;
    }
    result():RayResult{if(!this.cached)this.cached=traceLight(this.world(),this.rays());return this.cached;}
    firstBoundary(){
        const rays=this.rays(),ray=rays[Math.floor(rays.length/2)],medium=this.world().media[0];if(this.variant!==1||!ray||medium?.kind!=='polygon')return null;
        const hits=medium.points.map((p,i)=>raySegmentIntersection(ray.origin,ray.direction,p,medium.points[(i+1)%medium.points.length])).filter((h):h is NonNullable<typeof h>=>h!==null).sort((a,b)=>a.t-b.t),hit=hits[0];if(!hit)return null;
        const d=ray.direction,n=hit.normal,dot=d.x*n.x+d.y*n.y,normal=dot>0?{x:-n.x,y:-n.y}:n,index=refractiveIndex(medium,ray.wavelength);
        return{point:{x:ray.origin.x+hit.t*d.x,y:ray.origin.y+hit.t*d.y},normal,
            incidence:Math.acos(Math.max(-1,Math.min(1,-d.x*normal.x-d.y*normal.y)))*180/Math.PI,
            critical:Math.asin(1/index)*180/Math.PI,tir:refract(d,n,index,1).transmitted===null};
    }
    drag(id:string,p:Point):void{
        if(![p.x,p.y].every(Number.isFinite)||!['aim','move:0','move:1','rotate:0','rotate:1'].includes(id))return;
        if(id==='aim'){const s=this.source();this.aim=Math.max(-1.3,Math.min(1.3,Math.atan2(p.y-s.y,p.x-s.x)));}
        if(id.startsWith('move:')){const i=Number(id.split(':')[1]);if(!this.mirrors[i])return;this.selected=i;this.mirrors[i].x=Math.max(-3,Math.min(3,p.x));this.mirrors[i].y=Math.max(-2.3,Math.min(2.3,p.y));}
        if(id.startsWith('rotate:')){const i=Number(id.split(':')[1]),m=this.mirrors[i];if(!m)return;this.selected=i;m.angle=Math.atan2(p.y-m.y,p.x-m.x);}
        this.invalidate();
    }
    selectContact(id:string):boolean{if(!id.startsWith('optical-interface:'))return false;const interaction=this.result().interactions?.find(q=>q.segmentId===Number(id.slice('optical-interface:'.length)));if(!interaction)return false;
        const index=opticalContactList(this.result(),interaction.sourceId).findIndex(q=>q.segmentId===interaction.segmentId);if(index<0)return false;this.pendingInspection={inspectRay:String(interaction.sourceId),inspectContact:index};return true;}
    sync():ParameterValues{const selected=this.pendingInspection;this.pendingInspection=null;return{...(this.variant===0?{aim:this.aim*180/Math.PI,angle:this.mirrors[this.selected].angle*180/Math.PI}:this.variant===1?{aim:this.aim*180/Math.PI}:{}),...(selected??{})};}
    save():unknown{return{version:1,mirrors:this.mirrors.map(m=>({...m})),aim:this.aim};}
    restore(raw:unknown):void{const x=raw as {version?:number;mirrors?:{x:number;y:number;angle:number}[];aim?:number}|null;
        if(x?.version!==1||!Array.isArray(x.mirrors)||x.mirrors.length!==2||!x.mirrors.every(m=>m&&[m.x,m.y,m.angle].every(Number.isFinite)&&Math.abs(m.x)<=3&&Math.abs(m.y)<=2.3)||!Number.isFinite(x.aim)||Math.abs(x.aim!)>1.3)return;
        this.mirrors=x.mirrors.map(m=>({...m}));this.aim=x.aim!;this.invalidate();}
}
