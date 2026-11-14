import { block,body,path,rail,rotor,support,type ExperimentScene,type Point,type Ink } from '../../animation/ExperimentScene';
/** Exact authored rope centerlines; wheel art never substitutes for the length constraint. */
export function pulley(s:ExperimentScene,center:Point,radius:number,travel:number,ink:Ink='amber'):void{
    rotor(s,center,radius,travel/radius,ink,'ring');body(s,center,.045,'white');
}
export function ropeArc(s:ExperimentScene,center:Point,r:number,start:number,end:number,ink:Ink='amber'):void{
    path(s,Array.from({length:33},(_,i)=>({x:center.x+r*Math.cos(start+(end-start)*i/32),y:center.y+r*Math.sin(start+(end-start)*i/32)})),ink,2.3,.95);
}
export function railCart(s:ExperimentScene,x:number,y:number,ink:Ink='coral',width=.5,travel=x):void{
    block(s,{x,y:y+.08},width,.27,ink);
    for(const dx of [-width*.3,width*.3])rotor(s,{x:x+dx,y:y-.1},.085,travel/.085,'white','ring');
}
export function movingPulleyApparatus(s:ExperimentScene,q:number):void{
    const r=.28,m={x:-1,y:.3+q/2},fixed={x:-.44,y:2.3},end={x:-.16,y:1.4-q};
    support(s,{x:-1.8,y:2.65},{x:.4,y:2.65});rail(s,[{x:-1.28,y:2.65},{x:-1.28,y:m.y}],'cyan');
    ropeArc(s,m,r,Math.PI,2*Math.PI,'cyan');rail(s,[{x:-.72,y:m.y},{x:-.72,y:2.3}],'cyan');
    ropeArc(s,fixed,r,Math.PI,0,'amber');rail(s,[{x:-.16,y:2.3},end],'amber');
    pulley(s,m,r,q/2,'cyan');pulley(s,fixed,r,-q,'amber');
    rail(s,[m,{x:m.x,y:m.y-.48}],'white');block(s,{x:m.x,y:m.y-.67},.65,.38,'cyan');body(s,end,.11,'amber');
}
