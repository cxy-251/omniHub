import type { Point } from '../../../animation/ExperimentScene';
/** Galilean display transform; the model and its inertial energy ledger remain unchanged. */
export function relativePoint(point:Point,origin:Point):Point{return{x:point.x-origin.x,y:point.y-origin.y};}
export function relativeVelocity(velocity:Point,frameVelocity:Point):Point{return{x:velocity.x-frameVelocity.x,y:velocity.y-frameVelocity.y};}
export function brakingCart(t:number,speed:number,deceleration:number):{x:number;v:number}{
    const h=deceleration>0?Math.min(t,speed/deceleration):t;return{x:-3.8+speed*h-.5*deceleration*h*h,v:Math.max(0,speed-deceleration*t)};
}
