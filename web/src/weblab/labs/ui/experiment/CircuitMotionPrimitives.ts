import { path,rail,rod,type ExperimentScene,type Point,type Ink } from '../../animation/ExperimentScene';
export function circuitResistor(s:ExperimentScene,a:Point,b:Point,ink:Ink='amber'):void{
    const dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy),nx=-dy/L,ny=dx/L;
    const points=Array.from({length:13},(_,i)=>{const t=i/12,w=i===0||i===12?0:(i%2?1:-1)*.09;return{x:a.x+dx*t+nx*w,y:a.y+dy*t+ny*w};});path(s,points,ink,2.5);
}
export function conductorRails(s:ExperimentScene,left:number,right:number,halfHeight=.8):void{
    rail(s,[{x:left,y:halfHeight},{x:right,y:halfHeight}],'white');rail(s,[{x:left,y:-halfHeight},{x:right,y:-halfHeight}],'white');
    circuitResistor(s,{x:left,y:halfHeight},{x:left,y:-halfHeight});
}
/** Current direction is qualitative. Its moving markers are not electron-speed measurements. */
export function currentDirection(s:ExperimentScene,a:Point,b:Point,current:number,time:number):void{
    if(Math.abs(current)<1e-7)return;const t=((time*Math.sign(current)*.7)%1+1)%1,dx=b.x-a.x,dy=b.y-a.y;
    for(let i=0;i<3;i++){const q=(t+i/3)%1,p={x:a.x+dx*q,y:a.y+dy*q};
        rod(s,p,{x:p.x+Math.sign(current)*dx*.025,y:p.y+Math.sign(current)*dy*.025},'amber');}
}
