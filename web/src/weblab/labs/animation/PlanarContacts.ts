/** Pure frictionless normal impulses, shared by apparatus models; positions remain feature-owned. */
export interface ContactParticle {x:number;y:number;vx:number;vy:number;mass:number;radius:number}
export function reflectMovingBoundary(p:ContactParticle,nx:number,ny:number,wx:number,wy:number,restitution=1):number {
    const vn=(p.vx-wx)*nx+(p.vy-wy)*ny;
    if(vn>=0)return 0;
    const before=.5*p.mass*(p.vx*p.vx+p.vy*p.vy),j=-(1+restitution)*vn;
    p.vx+=j*nx;p.vy+=j*ny;
    return .5*p.mass*(p.vx*p.vx+p.vy*p.vy)-before;
}
export function collideDiscs(a:ContactParticle,b:ContactParticle,restitution=1):number {
    const dx=a.x-b.x,dy=a.y-b.y,d=Math.hypot(dx,dy),r=a.radius+b.radius;
    if(d>=r||d<1e-10)return 0;
    const nx=dx/d,ny=dy/d,depth=r-d,invA=1/a.mass,invB=1/b.mass,inv=invA+invB;
    a.x+=nx*depth*invA/inv;a.y+=ny*depth*invA/inv;b.x-=nx*depth*invB/inv;b.y-=ny*depth*invB/inv;
    const v=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;if(v>=0)return 0;
    const j=-(1+restitution)*v/inv;
    a.vx+=j*nx*invA;a.vy+=j*ny*invA;b.vx-=j*nx*invB;b.vy-=j*ny*invB;return j;
}
export function pendulumImpulse(p:ContactParticle,pivot:{x:number;y:number},length:number,theta:number,omega:number,mass:number,
    bobRadius:number,restitution=1):{omega:number;impulse:number} {
    const rx=length*Math.sin(theta),ry=-length*Math.cos(theta),dx=p.x-pivot.x-rx,dy=p.y-pivot.y-ry,d=Math.hypot(dx,dy);
    if(d>=bobRadius+p.radius||d<1e-10)return{omega,impulse:0};
    const nx=dx/d,ny=dy/d,vn=(p.vx+omega*ry)*nx+(p.vy-omega*rx)*ny;
    p.x+=nx*(bobRadius+p.radius-d);p.y+=ny*(bobRadius+p.radius-d);
    if(vn>=0)return{omega,impulse:0};
    const cross=rx*ny-ry*nx,inertia=mass*length*length,j=-(1+restitution)*vn/(1/p.mass+cross*cross/inertia);
    p.vx+=j*nx/p.mass;p.vy+=j*ny/p.mass;return{omega:omega-j*cross/inertia,impulse:j};
}
