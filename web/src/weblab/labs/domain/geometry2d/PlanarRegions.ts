import type { Point } from '../../animation/ExperimentScene';

export interface Site extends Point { id:number; radius:number; owner?:number }
export interface Region { site:Site; points:Point[]; area:number }
export type Bounds=readonly[number,number,number,number];
export const cross=(a:Point,b:Point,c:Point):number=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
export function polygonArea(points:readonly Point[]):number {
    return Math.abs(points.reduce((s,p,i)=>{const q=points[(i+1)%points.length];return s+p.x*q.y-q.x*p.y;},0))/2;
}
export function clipHalfPlane(poly:readonly Point[],nx:number,ny:number,c:number):Point[]{
    const result:Point[]=[];
    for(let i=0;i<poly.length;i++){
        const a=poly[i],b=poly[(i+1)%poly.length],da=nx*a.x+ny*a.y-c,db=nx*b.x+ny*b.y-c;
        if(da<=1e-10)result.push({...a});
        if((da<0&&db>0)||(da>0&&db<0)){const t=da/(da-db);result.push({x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y)});}
    }
    return result;
}
export function regions(sites:readonly Site[],bounds:Bounds,weighted=false):Region[]{
    const [l,r,b,t]=bounds;
    return sites.map((site,i)=>{
        let poly:Point[]=[{x:l,y:b},{x:r,y:b},{x:r,y:t},{x:l,y:t}];
        for(let j=0;j<sites.length&&poly.length;j++)if(j!==i){
            const q=sites[j],nx=2*(q.x-site.x),ny=2*(q.y-site.y);
            const c=q.x*q.x+q.y*q.y-site.x*site.x-site.y*site.y-(weighted?q.radius*q.radius-site.radius*site.radius:0);
            if(Math.abs(nx)+Math.abs(ny)<1e-12){if(c< -1e-10 || (Math.abs(c)<=1e-10&&q.id<site.id))poly=[];}
            else poly=clipHalfPlane(poly,nx,ny,c);
        }
        return{site,points:poly,area:polygonArea(poly)};
    });
}
export function convexIntersection(subject:readonly Point[],clip:readonly Point[]):Point[]{
    if(subject.length<3||clip.length<3||polygonArea(clip)<1e-12)return[];
    let p=[...subject];
    const signed=clip.reduce((s,a,i)=>{const b=clip[(i+1)%clip.length];return s+a.x*b.y-a.y*b.x;},0);
    for(let i=0;i<clip.length&&p.length;i++){const a=clip[i],b=clip[(i+1)%clip.length],sign=signed>=0?1:-1;
        const nx=(b.y-a.y)*sign,ny=-(b.x-a.x)*sign;p=clipHalfPlane(p,nx,ny,nx*a.x+ny*a.y);}
    return p;
}
export function circumcircle(a:Point,b:Point,c:Point):{center:Point;radius:number}|null{
    const d=2*cross(a,b,c);if(Math.abs(d)<1e-11)return null;
    const aa=a.x*a.x+a.y*a.y,bb=b.x*b.x+b.y*b.y,cc=c.x*c.x+c.y*c.y;
    const center={x:(aa*(b.y-c.y)+bb*(c.y-a.y)+cc*(a.y-b.y))/d,y:(aa*(c.x-b.x)+bb*(a.x-c.x)+cc*(b.x-a.x))/d};
    return{center,radius:Math.hypot(center.x-a.x,center.y-a.y)};
}
/** Incremental Bowyer–Watson; sorted IDs make cocircular tie choices repeatable. */
export function delaunay(input:readonly Site[]):readonly[number,number,number][]{
    const unique=input.filter((p,i)=>!input.slice(0,i).some(q=>Math.hypot(p.x-q.x,p.y-q.y)<1e-8));
    if(unique.length<3)return[];
    const order=[...unique].sort((a,b)=>a.id-b.id),scale=Math.max(1,...order.map(p=>Math.max(Math.abs(p.x),Math.abs(p.y))))*32;
    const pts:Point[]=[...order,{x:-scale,y:-scale},{x:scale,y:-scale},{x:0,y:scale}];
    let tris:[number,number,number][]=[[order.length,order.length+1,order.length+2]];
    for(let i=0;i<order.length;i++){
        const edges=new Map<string,{a:number;b:number;count:number}>();
        tris=tris.filter(tri=>{
            const circ=circumcircle(pts[tri[0]],pts[tri[1]],pts[tri[2]]);
            if(!circ||Math.hypot(pts[i].x-circ.center.x,pts[i].y-circ.center.y)>circ.radius+1e-9)return true;
            for(let k=0;k<3;k++){const a=tri[k],b=tri[(k+1)%3],key=[Math.min(a,b),Math.max(a,b)].join(':');
                const e=edges.get(key);if(e)e.count++;else edges.set(key,{a,b,count:1});}
            return false;
        });
        for(const e of edges.values())if(e.count===1&&Math.abs(cross(pts[e.a],pts[e.b],pts[i]))>1e-10)tris.push([e.a,e.b,i]);
    }
    return tris.filter(t=>t.every(i=>i<order.length)).map(t=>t.map(i=>input.indexOf(order[i])) as [number,number,number]);
}
export function seededSites(count:number,seed=17):Site[]{
    let state=seed>>>0;const random=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
    return Array.from({length:count},(_,id)=>({id,x:-4.1+8.2*random(),y:-2.25+4.5*random(),radius:.35+random()*.7}));
}
