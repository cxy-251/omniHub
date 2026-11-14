import type { Point } from './ExperimentScene';
import type { ContactParticle } from './PlanarContacts';
export interface ContactSegment {a:Point;b:Point;id:string}
export function closestOnSegment(p:Point,a:Point,b:Point):Point{
    const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
    return{x:a.x+dx*t,y:a.y+dy*t};
}
/** Exact straight-drift time against a finite segment expanded by the disc radius. */
export function sweepDiscSegment(p:ContactParticle,a:Point,b:Point,maximum:number):{time:number;normal:Point}|null{
    const ex=b.x-a.x,ey=b.y-a.y,length=Math.hypot(ex,ey);if(length<1e-12)return null;
    const ux=ex/length,uy=ey/length,nx=-uy,ny=ux,s=(p.x-a.x)*nx+(p.y-a.y)*ny,v=p.vx*nx+p.vy*ny;
    let best=maximum+1,normal:Point|null=null;
    if(Math.abs(v)>1e-12)for(const sign of [-1,1]){
        if(v*sign>=0)continue;const t=(sign*p.radius-s)/v,x=p.x+p.vx*t-a.x,y=p.y+p.vy*t-a.y,along=x*ux+y*uy;
        if(t>=-1e-10&&t<=maximum&&along>=0&&along<=length&&t<best){best=Math.max(0,t);normal={x:sign*nx,y:sign*ny};}
    }
    const speed=p.vx*p.vx+p.vy*p.vy;
    if(speed>1e-14)for(const q of [a,b]){
        const x=p.x-q.x,y=p.y-q.y,dot=x*p.vx+y*p.vy,disc=dot*dot-speed*(x*x+y*y-p.radius*p.radius);
        if(disc<0||dot>=0)continue;const t=(-dot-Math.sqrt(disc))/speed;
        if(t>=-1e-10&&t<=maximum&&t<best){best=Math.max(0,t);const px=x+p.vx*best,py=y+p.vy*best,n=Math.hypot(px,py);normal={x:px/n,y:py/n};}
    }
    return normal?{time:best,normal}:null;
}
export function sweepDiscCircle(p:ContactParticle,center:Point,radius:number,maximum:number):{time:number;normal:Point}|null{
    const x=p.x-center.x,y=p.y-center.y,v2=p.vx*p.vx+p.vy*p.vy,dot=x*p.vx+y*p.vy,r=p.radius+radius,disc=dot*dot-v2*(x*x+y*y-r*r);
    if(v2<1e-14||disc<0||dot>=0)return null;const time=(-dot-Math.sqrt(disc))/v2;if(time< -1e-10||time>maximum)return null;
    const xx=x+p.vx*time,yy=y+p.vy*time,n=Math.hypot(xx,yy);return{time:Math.max(0,time),normal:{x:xx/n,y:yy/n}};
}
