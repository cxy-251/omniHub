import { TAU } from './GeometryMath';
import { analyticSignals } from '../analysis/MathObservations';

export function rouletteVelocity(t:number,R:number,r:number,outside:boolean,pen=r){
    const d=outside?R+r:R-r,k=d/r,sign=outside?-1:1;
    return{x:-d*Math.sin(t)-sign*pen*k*Math.sin(k*t),y:d*Math.cos(t)-pen*k*Math.cos(k*t)};
}
export function curveVelocity(variant:number,t:number,parameter:number,pen=1){
    if(variant===4)parameter=Math.max(2.2,Math.min(7.2,parameter));
    if(variant===0)return{x:9.6*parameter*Math.cos(3*t+.6),y:4.2*parameter*Math.cos(2*t)};
    if(variant===3)return{x:parameter*(1-Math.cos(t)),y:parameter*Math.sin(t)};
    const R=variant===4?2.3:1.8*parameter,r=R/(variant===4?parameter:variant===1?4:3);
    return rouletteVelocity(t,R,r,variant===1,pen*r);
}
/** Exact generator contributions per unit input angle; camera motion is not included in world velocity. */
export function curveVelocityParts(variant:number,t:number,parameter:number,pen=1){
    const total=curveVelocity(variant,t,parameter,pen);
    if(variant===0)return{first:{x:total.x,y:0},second:{x:0,y:total.y},total,labels:['横振动','纵振动']};
    if(variant===3)return{first:{x:parameter,y:0},second:{x:-parameter*Math.cos(t),y:parameter*Math.sin(t)},total,labels:['圆心平移','轮缘转动']};
    const ratio=variant===4?Math.max(2.2,Math.min(7.2,parameter)):variant===1?4:3,R=variant===4?2.3:1.8*parameter,r=R/ratio,A=variant===1?R+r:R-r;
    const first={x:-A*Math.sin(t),y:A*Math.cos(t)};return{first,second:{x:total.x-first.x,y:total.y-first.y},total,labels:['轮心公转','笔尖自转']};
}
export function curveAcceleration(variant:number,t:number,parameter:number,pen=1){
    if(variant===0)return{x:-28.8*parameter*Math.sin(3*t+.6),y:-8.4*parameter*Math.sin(2*t)};
    if(variant===3)return{x:parameter*Math.sin(t),y:parameter*Math.cos(t)};
    const ratio=variant===4?Math.max(2.2,Math.min(7.2,parameter)):variant===1?4:3,R=variant===4?2.3:1.8*parameter,r=R/ratio,A=variant===1?R+r:R-r,k=A/r,d=pen*r;
    return{x:-A*Math.cos(t)+(variant===1?1:-1)*d*k*k*Math.cos(k*t),y:-A*Math.sin(t)+d*k*k*Math.sin(k*t)};
}
export function curveObservation(variant:number,t:number,parameter:number,pen=1){
    if(variant===4)parameter=Math.max(2.2,Math.min(7.2,parameter));
    if(variant===0)return analyticSignals(`harmonic:${parameter}`,[0,TAU],((t%TAU)+TAU)%TAU,[
        {label:'横坐标 x',ink:'purple',minimum:-3.3*parameter,maximum:3.3*parameter,sample:q=>3.2*parameter*Math.sin(3*q+.6)},
        {label:'纵坐标 y',ink:'amber',minimum:-3.3*parameter,maximum:3.3*parameter,sample:q=>2.1*parameter*Math.sin(2*q)}],
        '同一输入角 t · 3∶2 频率，两行同一长度刻度');
    const R=variant===4?2.3:1.8*parameter,r=R/(variant===4?parameter:variant===1?4:3);
    const limit=variant===3?2.1*parameter:1.05*(variant===1?R+r:R-r)*(1+pen);
    const phase=variant===4?0:((t%TAU)+TAU)%TAU,offset=variant===4?t:0,domain=variant===4?[-TAU,0] as const:[0,TAU] as const;
    return analyticSignals(variant===4?undefined:`roulette:${variant}:${parameter}:${pen}`,domain,phase,[
        {label:'速度 vₓ',ink:'purple',minimum:-limit,maximum:limit,sample:q=>curveVelocity(variant,q+offset,parameter,pen).x},
        {label:'速度 vᵧ',ink:'amber',minimum:-limit,maximum:limit,sample:q=>curveVelocity(variant,q+offset,parameter,pen).y},
        {label:'速率 |v|',ink:'cyan',minimum:-limit,maximum:limit,sample:q=>{const v=curveVelocity(variant,q+offset,parameter,pen);return Math.hypot(v.x,v.y);}}],
        variant===4?'前一圈输入角的解析速度 · 并非闭合周期':pen===1||variant===3
            ?'同一输入角 · 速度同刻度，轮缘接触时速率为零':'同一输入角 · 速度同刻度，内收笔尖不必停顿');
}
