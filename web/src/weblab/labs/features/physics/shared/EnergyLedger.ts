/** All quantities use the named model's inertial frame and declared system boundary. */
export function energyResidual(initial:number,current:number,externalWork:number,heat:number):number{
    return(current+heat-externalWork-initial)/Math.max(1,Math.abs(initial));
}
export function pairImpulse(m1:number,m2:number,u1:number,u2:number,e:number):[number,number]{
    const impulse=-(1+e)*(u2-u1)/(1/m1+1/m2);
    return[u1-impulse/m1,u2+impulse/m2];
}
