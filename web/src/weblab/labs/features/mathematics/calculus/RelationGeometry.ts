import type { Point } from '../../../animation/ExperimentScene';
import { derivativeChain } from './CalculusGeometry';

export function taylorValue(center:number,weight:number,h:number,order:number,family='sine'):number{
    const d=derivativeChain(center,weight,family);return d[0]+d[1]*h+(order>=2?d[2]*h*h/2:0)+(order>=3?d[3]*h*h*h/6:0);
}
export function affineMap(p:Point,sx:number,sy:number,shear:number):Point{return{x:sx*p.x+shear*p.y,y:sy*p.y};}
export function affineDeterminant(sx:number,sy:number):number{return sx*sy;}
export function fubiniExact(weight:number):number{return 1/6+weight/12;}
export function fubiniVertical(x:number,weight:number):number{return(1+weight*x)*(x-x*x);}
export function fubiniHorizontal(y:number,weight:number):number{return Math.sqrt(y)-y+weight*(y-y*y)/2;}
export function midpointSum(fn:(x:number)=>number,from:number,to:number,count:number):number{
    const h=(to-from)/count;let sum=0;for(let i=0;i<count;i++)sum+=fn(from+(i+.5)*h)*h;return sum;
}
export function constrainedQuadratic(p:Point,weight:number):number{return p.x*p.x+2*weight*p.x*p.y+2*p.y*p.y;}
export function quadraticGradient(p:Point,weight:number):Point{return{x:2*p.x+2*weight*p.y,y:2*weight*p.x+4*p.y};}
export function quadraticExtrema(radius:number,weight:number){
    const delta=Math.sqrt(1+4*weight*weight),angle=Math.atan2(2*weight,-1)/2;
    return{minimum:radius*radius*(3-delta)/2,maximum:radius*radius*(3+delta)/2,angle};
}
