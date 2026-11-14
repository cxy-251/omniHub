import { body, circle, label, path, polygon, rail, rod, rotor, vector, type ExperimentScene, type Ink, type Point } from '../../animation/ExperimentScene';

/** World-space apparatus parts. No clock, model rules, nodes or renderer-owned motion. */
export function conveyor(s:ExperimentScene,a:Point,b:Point,travel:number):void {
    const length=Math.hypot(b.x-a.x,b.y-a.y);if(!(length>0)||![a.x,a.y,b.x,b.y,travel].every(Number.isFinite))return;
    const ux=(b.x-a.x)/length,uy=(b.y-a.y)/length,nx=-uy,ny=ux,r=.16;
    const p=(along:number,normal:number)=>({x:a.x+ux*along+nx*normal,y:a.y+uy*along+ny*normal});
    rail(s,[p(0,-r),p(length,-r)],'muted');
    for(const x of [0,length])rotor(s,p(x,-r),r,travel/r,'cyan');
    path(s,[a,b],'cyan',3);
    const spacing=Math.max(.35,length/40);
    for(let x=((travel%spacing)+spacing)%spacing;x<length;x+=spacing)path(s,[p(x,-.03),p(Math.max(0,x-.08),-.13)],'cyan',1.5,.6);
}
export function sourceNozzle(s:ExperimentScene,at:Point,direction:Point,ink:Ink='cyan'):void {
    const length=Math.hypot(direction.x,direction.y);if(!(length>0)||![at.x,at.y,direction.x,direction.y].every(Number.isFinite))return;
    const ux=direction.x/length,uy=direction.y/length,nx=-uy,ny=ux;
    const p=(x:number,y:number)=>({x:at.x+ux*x+nx*y,y:at.y+uy*x+ny*y});
    polygon(s,[p(-.45,-.23),p(.05,-.15),p(.05,.15),p(-.45,.23)],'muted',.28);
    rail(s,[p(-.42,-.23),p(.05,-.15)],ink);rail(s,[p(-.42,.23),p(.05,.15)],ink);
    rod(s,p(-.45,-.28),p(-.45,.28),'white');
}
export function collector(s:ExperimentScene,at:Point,width=.65,ink:Ink='cyan'):void {
    if(![at.x,at.y,width].every(Number.isFinite)||width<=0)return;
    rail(s,[{x:at.x-width/2,y:at.y+.25},{x:at.x-width/2,y:at.y-.2},
        {x:at.x+width/2,y:at.y-.2},{x:at.x+width/2,y:at.y+.25}],ink);
}
export function fieldRegion(s:ExperimentScene,bounds:readonly[number,number,number,number],kind:'electric'|'magnetic',strength:number):void {
    const[l,r,b,t]=bounds;if(![...bounds,strength].every(Number.isFinite)||r<=l||t<=b)return;
    const ink:Ink=kind==='electric'?'purple':'cyan';
    polygon(s,[{x:l,y:b},{x:r,y:b},{x:r,y:t},{x:l,y:t}],ink,.045);
    const spacing=Math.max(.65,(r-l)/14,(t-b)/12);
    for(let x=l+spacing/2;x<r-.12;x+=spacing)for(let y=b+spacing/2;y<t-.12;y+=spacing){
        if(kind==='electric')vector(s,{x,y:y-.14*Math.sign(strength)},{x,y:y+.14*Math.sign(strength)},ink,.28);
        else if(strength<0){path(s,[{x:x-.045,y:y-.045},{x:x+.045,y:y+.045}],ink,1,.3);
            path(s,[{x:x-.045,y:y+.045},{x:x+.045,y:y-.045}],ink,1,.3);}
        else circle(s,{x,y},.025,ink,.35);
    }
}
export function impactPulse(s:ExperimentScene,at:Point,age:number,ink:Ink='amber'):void {
    if(age<0||age>.32||!Number.isFinite(age))return;
    circle(s,at,.06+age*.55,ink,(1-age/.32)*.65);
}
export function mountedPivot(s:ExperimentScene,at:Point,width=.65):void {
    if(![at.x,at.y,width].every(Number.isFinite)||width<=0)return;
    rod(s,{x:at.x-width/2,y:at.y},{x:at.x+width/2,y:at.y},'white');body(s,at,.065,'white');
}
export function detector(s:ExperimentScene,x:number,bottom:number,top:number):void {
    if(![x,bottom,top].every(Number.isFinite)||top<=bottom)return;
    rail(s,[{x,y:bottom},{x,y:top}],'white');
    for(let y=bottom+.2;y<top;y+=Math.max(.28,(top-bottom)/64))path(s,[{x:x-.08,y},{x:x+.08,y}],'cyan',1,.45);
    label(s,'探测器',{x,y:top},'muted',-28,14);
}
