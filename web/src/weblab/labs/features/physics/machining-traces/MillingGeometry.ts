import type { Point } from '../../../animation/ExperimentScene';
import { ArcLengthTable } from '../../../animation/ArcLengthTable';
import { sampleCurve,TAU } from '../../../animation/CurveSampling';

export interface MillingContour {a:number;b:number;power:number;outline:Point[];table:ArcLengthTable}
const contours=new Map<number,MillingContour>();
const offsetTables=new Map<string,ArcLengthTable>();
function contactAt(a:number,b:number,power:number,t:number):Point{
    const cos=Math.cos(t),sin=Math.sin(t),r=(Math.abs(cos/a)**power+Math.abs(sin/b)**power)**(-1/power);
    return{x:r*cos,y:r*sin};
}
export function millingContour(power:number):MillingContour{
    let cached=contours.get(power);
    if(!cached){const a=2.15,b=1.45,fn=(t:number)=>contactAt(a,b,power,t);
        cached={a,b,power,outline:sampleCurve(fn,768),table:new ArcLengthTable(fn)};
        if(contours.size>=48)contours.clear();contours.set(power,cached);
    }return cached;
}
function atParameter(contour:MillingContour,radius:number,t:number){
    const {a,b,power}=contour,contact=contactAt(a,b,power,t);
    const gradient={x:Math.sign(contact.x)*Math.abs(contact.x/a)**(power-1)/a,y:Math.sign(contact.y)*Math.abs(contact.y/b)**(power-1)/b};
    const length=Math.hypot(gradient.x,gradient.y),normal={x:gradient.x/length,y:gradient.y/length};
    const center={x:contact.x+radius*normal.x,y:contact.y+radius*normal.y};
    return{contact,center,normal,parameter:t,contour};
}
export function millingPose(power:number,radius:number,phase:number){
    const contour=millingContour(power),key=`${power}:${radius}`;let table=offsetTables.get(key);
    if(!table){table=new ArcLengthTable(t=>atParameter(contour,radius,t).center);if(offsetTables.size>=64)offsetTables.clear();offsetTables.set(key,table);}
    return{...atParameter(contour,radius,table.parameter(phase/TAU)),toolPathLength:table.length};
}
