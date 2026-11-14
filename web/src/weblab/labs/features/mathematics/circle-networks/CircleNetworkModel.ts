import type { Point } from '../../../animation/ExperimentScene';
export interface TangentCircle extends Point { r:number;depth:number;parents?:readonly TangentCircle[] }
export function invertDisk(c:TangentCircle,e:number):TangentCircle{
    if(e<1e-6)return{...c};const h=1/e,k=h*h-1,dx=c.x-h,d=dx*dx+c.y*c.y-c.r*c.r;
    return{...c,x:h+k*dx/d,y:k*c.y/d,r:k*c.r/d};
}
export function steinerChain(count:number,e:number,phase:number):TangentCircle[]{
    const n=Math.max(3,Math.round(count)),q=(1-Math.sin(Math.PI/n))/(1+Math.sin(Math.PI/n)),r=(1-q)/2,d=(1+q)/2;
    return[{x:0,y:0,r:-1,depth:0},invertDisk({x:0,y:0,r:q,depth:0},e),
        ...Array.from({length:n},(_,i)=>invertDisk({x:d*Math.cos(phase+2*Math.PI*i/n),y:d*Math.sin(phase+2*Math.PI*i/n),r,depth:1},e))];
}
export function tangencyError(a:TangentCircle,b:TangentCircle):number{return Math.abs(Math.hypot(a.x-b.x,a.y-b.y)-Math.abs(a.r+b.r));}
const packingCache=new Map<number,readonly TangentCircle[]>();
export function apollonianPacking(depth:number):readonly TangentCircle[]{
    const limit=Math.max(1,Math.min(6,Math.round(depth))),old=packingCache.get(limit);if(old)return old;
    const root:TangentCircle[]=[{x:0,y:0,r:-1,depth:0},{x:-.5,y:0,r:.5,depth:0},{x:.5,y:0,r:.5,depth:0},{x:0,y:2/3,r:1/3,depth:0}];
    const result=[...root],seen=new Set(root.map(c=>`${c.x.toFixed(7)}:${c.y.toFixed(7)}:${c.r.toFixed(7)}`));
    const queue=[{circles:root,level:0,last:-1}];
    while(queue.length&&result.length<400){const item=queue.shift()!;if(item.level>=limit)continue;
        for(let i=0;i<4&&result.length<400;i++)if(i!==item.last){
            const others=item.circles.filter((_,j)=>j!==i),previous=item.circles[i],k=2*others.reduce((s,c)=>s+1/c.r,0)-1/previous.r;
            if(k<1||k>180)continue;
            const c:TangentCircle={r:1/k,x:(2*others.reduce((s,c)=>s+c.x/c.r,0)-previous.x/previous.r)/k,
                y:(2*others.reduce((s,c)=>s+c.y/c.r,0)-previous.y/previous.r)/k,depth:item.level+1,parents:others};
            const key=`${c.x.toFixed(7)}:${c.y.toFixed(7)}:${c.r.toFixed(7)}`;if(seen.has(key))continue;seen.add(key);result.push(c);
            const next=[...item.circles];next[i]=c;queue.push({circles:next,level:item.level+1,last:i});
        }
    }
    if(packingCache.size>6)packingCache.clear();packingCache.set(limit,result);return result;
}
/** Outer diameter is six units; n=0 is the right-hand baseline circle. */
export function pappusChain(ratio:number,count:number):TangentCircle[]{
    const p=Math.max(.2,Math.min(.8,ratio));
    return Array.from({length:count},(_,n)=>{const r=3*p*(1-p)/(n*n*(1-p)*(1-p)+p);return{x:-3+(1+p)/(1-p)*r,y:-1.6+2*n*r,r,depth:n};});
}
