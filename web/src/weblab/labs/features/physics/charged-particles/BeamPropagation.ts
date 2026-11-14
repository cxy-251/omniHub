export interface LorentzParticle {x:number;y:number;vx:number;vy:number;mass:number;charge:number}
/** Exact constant fields, including the zero-B limit; no speed normalization. */
export function propagateUniformField(p:LorentzParticle,dt:number,ey:number,b:number):void{
    const qm=p.charge/p.mass,w=qm*b;
    if(Math.abs(w)<1e-10){p.x+=p.vx*dt;p.y+=p.vy*dt+.5*qm*ey*dt*dt;p.vy+=qm*ey*dt;return;}
    const drift=ey/b,ux=p.vx-drift,uy=p.vy,z=w*dt,c=Math.cos(z),sn=Math.sin(z),omc=Math.abs(z)<1e-5?z*z/2-z**4/24:1-c;
    p.x+=drift*dt+ux*sn/w+uy*omc/w;p.y+=-ux*omc/w+uy*sn/w;
    p.vx=drift+ux*c+uy*sn;p.vy=-ux*sn+uy*c;
}
/** Split at every analytic velocity zero, then find the first positive crossing on monotone intervals. */
export function firstBeamPlane(p:LorentzParticle,dt:number,ey:number,b:number,axis:'x'|'y',value:number):number{
    // Magnetic force does no work: this is a conservative bound even in crossed fields.
    if(Math.abs(p[axis]-value)>(Math.hypot(p.vx,p.vy)+Math.abs(p.charge/p.mass*ey)*dt)*dt+1e-10)return Infinity;
    const qm=p.charge/p.mass,w=qm*b,cuts=[0,dt];
    if(Math.abs(w)<1e-10){if(axis==='y'&&Math.abs(qm*ey)>1e-12){const t=-p.vy/(qm*ey);if(t>0&&t<dt)cuts.push(t);}}
    else{const drift=ey/b,ux=p.vx-drift,uy=p.vy,A=Math.hypot(ux,uy),offset=axis==='x'?drift:0,phase=axis==='x'?Math.atan2(uy,ux):Math.atan2(-ux,uy);
        if(A>1e-12&&Math.abs(offset)<=A){const a=Math.acos(Math.max(-1,Math.min(1,-offset/A)));for(const root of [phase-a,phase+a]){const lo=Math.floor((Math.min(0,w*dt)-root)/(2*Math.PI)),hi=Math.ceil((Math.max(0,w*dt)-root)/(2*Math.PI));
            for(let k=lo;k<=hi;k++){const t=(root+k*2*Math.PI)/w;if(t>1e-12&&t<dt-1e-12)cuts.push(t);}}}}
    cuts.sort((a,b)=>a-b);const at=(t:number)=>{const q={...p};propagateUniformField(q,t,ey,b);return q[axis]-value;};
    for(let i=1;i<cuts.length;i++){let lo=cuts[i-1],hi=cuts[i],a=at(lo),z=at(hi);if(Math.abs(z)<1e-11&&hi>1e-10)return hi;
        if(a*z>=0||Math.abs(a)<1e-11)continue;for(let n=0;n<42;n++){const mid=(lo+hi)/2,q=at(mid);if(a*q>0){lo=mid;a=q;}else hi=mid;}const t=(lo+hi)/2;if(t>1e-10)return t;}
    return Infinity;
}
