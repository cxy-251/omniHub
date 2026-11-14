import type { Point } from '../../../animation/ExperimentScene';

export function rosePoint(petals:number,t:number,radius=2.5):Point{
    const r=radius*Math.cos(petals*t);return {x:r*Math.cos(t),y:r*Math.sin(t)};
}
export function superellipsePoint(a:number,b:number,power:number,t:number):Point{
    const rawCos=Math.cos(t),rawSin=Math.sin(t),cos=Math.abs(rawCos)<1e-14?0:rawCos,sin=Math.abs(rawSin)<1e-14?0:rawSin;
    return {x:a*Math.sign(cos)*Math.abs(cos)**(2/power),y:b*Math.sign(sin)*Math.abs(sin)**(2/power)};
}
export function roseSweptArea(n:number,angle:number,radius=2.5):number{return radius*radius*(angle/4+Math.sin(2*n*angle)/(8*n));}
export function superellipseNormal(a:number,b:number,power:number,p:Point):Point|null{
    if(power<=1&&(p.x===0||p.y===0))return null;
    const x=p.x===0?0:Math.sign(p.x)*Math.abs(p.x/a)**(power-1)/a,y=p.y===0?0:Math.sign(p.y)*Math.abs(p.y/b)**(power-1)/b,length=Math.hypot(x,y);
    return length>0?{x:x/length,y:y/length}:null;
}
