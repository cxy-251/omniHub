import type { Point } from '../../../animation/ExperimentScene';

export function ellipseAxes(eccentricity:number,a=2.6):{a:number;b:number;c:number}{
    return {a,b:a*Math.sqrt(1-eccentricity*eccentricity),c:a*eccentricity};
}
export function ellipsePoint(a:number,b:number,t:number):Point{return {x:a*Math.cos(t),y:b*Math.sin(t)};}
export function ellipseSample(a:number,b:number,t:number){
    const point=ellipsePoint(a,b,t),c=Math.sqrt(a*a-b*b);
    const gradient={x:point.x/(a*a),y:point.y/(b*b)},length=Math.hypot(gradient.x,gradient.y);
    const normal={x:gradient.x/length,y:gradient.y/length};
    const tangent={x:-normal.y,y:normal.x};
    const radius=(a*a*Math.sin(t)**2+b*b*Math.cos(t)**2)**1.5/(a*b);
    const center={x:(a*a-b*b)/a*Math.cos(t)**3,y:(b*b-a*a)/b*Math.sin(t)**3};
    return {point,normal,tangent,radius,center,left:{x:-c,y:0},right:{x:c,y:0}};
}
export function reflect(direction:Point,normal:Point):Point{
    const projection=direction.x*normal.x+direction.y*normal.y;
    return {x:direction.x-2*projection*normal.x,y:direction.y-2*projection*normal.y};
}
