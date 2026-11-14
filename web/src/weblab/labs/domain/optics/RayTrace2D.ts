import type { Point } from '../../animation/ExperimentScene';
import type { Bounds } from '../geometry2d/PlanarRegions';

export type OpticalEdge={id:string;kind:'mirror'|'splitter'|'detector'|'hazard';a:Point;b:Point};
export type OpticalMedium={id:string;kind:'polygon';points:Point[];A:number;B:number}|{id:string;kind:'lens';center:Point;R:number;offset:number;A:number;B:number};
export interface OpticalWorld { bounds:Bounds;edges:OpticalEdge[];media:OpticalMedium[] }
export interface LightRay { origin:Point;direction:Point;wavelength:number;power:number }
export interface RaySegment { a:Point;b:Point;power:number;wavelength:number;distance:number;depth:number;sourceId?:number;segmentId?:number;parentId?:number|null }
export interface OpticalHit { id:string;point:Point;power:number;wavelength:number;kind:'detector'|'hazard';sourceId?:number;segmentId?:number }
export interface RayInteraction {sourceId:number;segmentId:number;parentId:number|null;depth:number;point:Point;normal:Point|null;incident:Point;reflected:Point|null;transmitted:Point|null;
    kind:'interface'|'mirror'|'splitter'|'detector'|'hazard'|'escape';objectId:string;wavelength:number;power:number;n1:number;n2:number;R:number;T:number}
export interface RayResult { segments:RaySegment[];hits:OpticalHit[];emitted:number;absorbed:number;escaped:number;untraced:number;error:number;interactions?:RayInteraction[] }
const dot=(a:Point,b:Point)=>a.x*b.x+a.y*b.y;
const sub=(a:Point,b:Point):Point=>({x:a.x-b.x,y:a.y-b.y});
const add=(a:Point,d:Point,t:number):Point=>({x:a.x+d.x*t,y:a.y+d.y*t});
export function unit(p:Point):Point{const n=Math.hypot(p.x,p.y);if(!Number.isFinite(n)||n<1e-12)throw new Error('Light direction must be nonzero');return{x:p.x/n,y:p.y/n};}
export function insideMedium(m:OpticalMedium,p:Point):boolean{
    if(m.kind==='lens')return Math.hypot(p.x-m.center.x-m.offset,p.y-m.center.y)<m.R&&Math.hypot(p.x-m.center.x+m.offset,p.y-m.center.y)<m.R;
    let inside=false;for(let i=0,j=m.points.length-1;i<m.points.length;j=i++){
        const a=m.points[i],b=m.points[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
    }return inside;
}
export function refractiveIndex(m:OpticalMedium|undefined,wavelength:number):number{return m?m.A+m.B/((wavelength/1000)**2):1;}
export function refract(direction:Point,outwardNormal:Point,n1:number,n2:number):{reflected:Point;transmitted:Point|null;R:number}{
    const d=unit(direction),normal=unit(outwardNormal),n=dot(d,normal)>0?{x:-normal.x,y:-normal.y}:normal;
    const ci=-dot(d,n),ratio=n1/n2,sin2=ratio*ratio*Math.max(0,1-ci*ci),reflected=unit(add(d,n,2*ci));
    if(sin2>=1)return{reflected,transmitted:null,R:1};
    const ct=Math.sqrt(1-sin2),rs=(n1*ci-n2*ct)/(n1*ci+n2*ct),rp=(n1*ct-n2*ci)/(n1*ct+n2*ci);
    return{reflected,transmitted:unit({x:ratio*d.x+(ratio*ci-ct)*n.x,y:ratio*d.y+(ratio*ci-ct)*n.y}),R:(rs*rs+rp*rp)/2};
}
export function raySegmentIntersection(origin:Point,d:Point,a:Point,b:Point):{t:number;normal:Point}|null{
    const e=sub(b,a),q=sub(a,origin),det=d.x*e.y-d.y*e.x;if(Math.abs(det)<1e-12)return null;
    const t=(q.x*e.y-q.y*e.x)/det,u=(q.x*d.y-q.y*d.x)/det;
    return t>1e-6&&u>=-1e-9&&u<=1+1e-9?{t,normal:unit({x:-e.y,y:e.x})}:null;
}
export function traceLight(world:OpticalWorld,rays:readonly LightRay[],maxSegments=2048,maxDepth=24):RayResult{
    const result:RayResult={segments:[],hits:[],emitted:rays.reduce((s,r)=>s+r.power,0),absorbed:0,escaped:0,untraced:0,error:0,interactions:[]};
    const queue=rays.map((r,sourceId)=>({...r,direction:unit(r.direction),distance:0,depth:0,sourceId,parentId:null as number|null}));
    while(queue.length){
        const ray=queue.shift()!;
        if(ray.power<.00005||ray.depth>=maxDepth||result.segments.length>=maxSegments){result.untraced+=ray.power;continue;}
        const o=ray.origin,d=ray.direction,[l,r,b,t]=world.bounds;
        const exits=[d.x>1e-12?(r-o.x)/d.x:Infinity,d.x< -1e-12?(l-o.x)/d.x:Infinity,d.y>1e-12?(t-o.y)/d.y:Infinity,d.y< -1e-12?(b-o.y)/d.y:Infinity];
        let best=Math.min(...exits.filter(x=>x>1e-6)),normal:Point|null=null,edge:OpticalEdge|null=null;
        const consider=(hit:{t:number;normal:Point}|null,e:OpticalEdge|null)=>{if(hit&&hit.t<best){best=hit.t;normal=hit.normal;edge=e;}};
        for(const e of world.edges)consider(raySegmentIntersection(o,d,e.a,e.b),e);
        for(const m of world.media){
            if(m.kind==='polygon')for(let i=0;i<m.points.length;i++)consider(raySegmentIntersection(o,d,m.points[i],m.points[(i+1)%m.points.length]),null);
            else for(const sign of [-1,1]){
                const center={x:m.center.x+sign*m.offset,y:m.center.y},q=sub(o,center),v=dot(q,d),disc=v*v-dot(q,q)+m.R*m.R;
                if(disc<0)continue;
                for(const time of [-v-Math.sqrt(disc),-v+Math.sqrt(disc)])if(time>1e-6){
                    const p=add(o,d,time),other={x:m.center.x-sign*m.offset,y:m.center.y};
                    if(Math.hypot(p.x-other.x,p.y-other.y)<=m.R+1e-8)consider({t:time,normal:unit(sub(p,center))},null);
                }
            }
        }
        if(!Number.isFinite(best)||best<=0){result.untraced+=ray.power;continue;}
        const point=add(o,d,best),segmentId=result.segments.length;result.segments.push({a:o,b:point,power:ray.power,wavelength:ray.wavelength,distance:ray.distance,depth:ray.depth,sourceId:ray.sourceId,segmentId,parentId:ray.parentId});
        const next=(direction:Point,power:number)=>{queue.push({...ray,origin:add(point,direction,2e-6),direction,power,distance:ray.distance+best,depth:ray.depth+1,parentId:segmentId});};
        // TypeScript cannot infer mutations performed inside the consider closure.
        const hitEdge=edge as OpticalEdge|null,hitNormal=normal as Point|null;
        const before=world.media.find(m=>insideMedium(m,add(point,d,-1e-5))),after=world.media.find(m=>insideMedium(m,add(point,d,1e-5))),n1=refractiveIndex(before,ray.wavelength),n2=refractiveIndex(after,ray.wavelength);
        const record=(kind:RayInteraction['kind'],reflected:Point|null,transmitted:Point|null,R:number,T:number,objectId='')=>{result.interactions!.push({sourceId:ray.sourceId,segmentId,parentId:ray.parentId,depth:ray.depth,point:{...point},normal:hitNormal?{...hitNormal}:null,incident:{...d},reflected:reflected?{...reflected}:null,transmitted:transmitted?{...transmitted}:null,kind,objectId,wavelength:ray.wavelength,power:ray.power,n1,n2,R,T});};
        if(!hitNormal){record('escape',null,null,0,0);result.escaped+=ray.power;continue;}
        if(hitEdge&&(hitEdge.kind==='detector'||hitEdge.kind==='hazard')){
            record(hitEdge.kind,null,null,0,0,hitEdge.id);result.hits.push({id:hitEdge.id,kind:hitEdge.kind,point,power:ray.power,wavelength:ray.wavelength,sourceId:ray.sourceId,segmentId});result.absorbed+=ray.power;continue;
        }
        if(hitEdge){const reflected=add(d,hitNormal,-2*dot(d,hitNormal));
            if(hitEdge.kind==='splitter'){record('splitter',reflected,d,.5,.5,hitEdge.id);next(reflected,ray.power*.5);next(d,ray.power*.5);}else{record('mirror',reflected,null,1,0,hitEdge.id);next(reflected,ray.power);}continue;
        }
        const split=refract(d,hitNormal,n1,n2);record('interface',split.reflected,split.transmitted,split.R,split.transmitted?1-split.R:0,`${before?.id??'air'} → ${after?.id??'air'}`);
        next(split.reflected,ray.power*split.R);if(split.transmitted)next(split.transmitted,ray.power*(1-split.R));
    }
    result.error=Math.abs(result.emitted-result.absorbed-result.escaped-result.untraced);return result;
}
export function wavelengthColor(nm:number):readonly number[]{
    if(nm<480)return[100,168,255];if(nm<520)return[87,224,221];if(nm<565)return[166,236,150];if(nm<600)return[255,219,120];if(nm<640)return[255,168,105];return[251,111,138];
}
