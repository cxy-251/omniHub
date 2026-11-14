import { label, path, type ExperimentScene, type Ink, type Point } from '../../animation/ExperimentScene';

const unit=(v:Point):Point|null=>{const d=Math.hypot(v.x,v.y);return d>1e-12?{x:v.x/d,y:v.y/d}:null;};
/** The smaller signed angle between two supplied rays; no renderer-owned rotation or timing. */
export function angleMark(s:ExperimentScene,at:Point,first:Point,second:Point,radius:number,ink:Ink='amber'):number{
    const a=unit(first),b=unit(second);if(!a||!b||!(radius>0))return 0;
    const start=Math.atan2(a.y,a.x),sweep=Math.atan2(a.x*b.y-a.y*b.x,a.x*b.x+a.y*b.y);
    path(s,Array.from({length:33},(_,i)=>({x:at.x+radius*Math.cos(start+sweep*i/32),y:at.y+radius*Math.sin(start+sweep*i/32)})),ink,1.7,.9);
    return sweep;
}
/** Refuse a false right-angle symbol. Arms are directions, not absolute endpoint coordinates. */
export function rightAngleMark(s:ExperimentScene,at:Point,first:Point,second:Point,size=.12,ink:Ink='white'):boolean{
    const a=unit(first),b=unit(second);if(!a||!b||Math.abs(a.x*b.x+a.y*b.y)>1e-7)return false;
    path(s,[{x:at.x+a.x*size,y:at.y+a.y*size},{x:at.x+(a.x+b.x)*size,y:at.y+(a.y+b.y)*size},
        {x:at.x+b.x*size,y:at.y+b.y*size}],ink,1.2,.8);return true;
}
/** Parallel dimension line and real end caps. The label is caller supplied, never inferred as a unit. */
export function dimensionSegment(s:ExperimentScene,a:Point,b:Point,text:string,ink:Ink='white',offset=.12):void{
    const u=unit({x:b.x-a.x,y:b.y-a.y});if(!u)return;const n={x:-u.y,y:u.x};
    const first={x:a.x+n.x*offset,y:a.y+n.y*offset},second={x:b.x+n.x*offset,y:b.y+n.y*offset};
    path(s,[first,second],ink,1.1,.65);
    for(const p of [first,second])path(s,[{x:p.x-n.x*.045,y:p.y-n.y*.045},{x:p.x+n.x*.045,y:p.y+n.y*.045}],ink,1.1,.8);
    if(text)label(s,text,{x:(first.x+second.x)/2,y:(first.y+second.y)/2},ink,n.x*12,n.y*12);
}
/** Distance along a fixed supplied optical/mechanical polyline. No modulo or jump is hidden here. */
export function pointAlongPath(points:readonly Point[],distance:number):Point{
    if(!points.length)throw new Error('A path requires at least one point');
    let remaining=Math.max(0,distance);
    for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i],length=Math.hypot(b.x-a.x,b.y-a.y);
        if(length>1e-12&&remaining<=length){const f=remaining/length;return{x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};}
        remaining-=length;
    }
    return {...points[points.length-1]};
}
