export function derivativeChain(x:number,weight:number,family='sine'):readonly number[]{
    if(family==='cubic')return[.05*x**3+weight*x,.15*x*x+weight,.3*x,.3];
    if(family==='exponential'){const e=.25*Math.exp(.6*x);return[e+weight*x*x,.6*e+2*weight*x,.36*e+2*weight,.216*e];}
    if(family==='absolute')return[Math.abs(x),x===0?NaN:Math.sign(x),x===0?NaN:0,x===0?NaN:0];
    return[Math.sin(x)+weight*x*x,Math.cos(x)+2*weight*x,-Math.sin(x)+2*weight,-Math.cos(x)];
}
export const diskDensity=(radius:number,weight:number,x:number,y:number)=>1+weight*(x*x+y*y)/(radius*radius);
export function diskChordMass(radius:number,weight:number,x:number):number{
    const h=Math.sqrt(Math.max(0,radius*radius-x*x));return 2*h*(1+weight*x*x/(radius*radius))+2*weight*h**3/(3*radius*radius);
}
export function diskCumulative(radius:number,weight:number,x:number):number{
    const u=Math.max(-1,Math.min(1,x/radius)),theta=Math.asin(u),r2=radius*radius;
    return r2*(u*Math.sqrt(Math.max(0,1-u*u))+theta+Math.PI/2)
        +weight*r2*(theta/2+Math.sin(2*theta)/6-Math.sin(4*theta)/24+Math.PI/4);
}
export const diskMass=(radius:number,weight:number)=>Math.PI*radius*radius*(1+weight/2);
export function ballSliceMass(radius:number,weight:number,z:number):number{
    const h=Math.max(-radius,Math.min(radius,z));
    return Math.PI*(radius*radius*(1+weight/2)-h*h-weight*h**4/(2*radius*radius));
}
export function ballCumulative(radius:number,weight:number,z:number):number{
    const h=Math.max(-radius,Math.min(radius,z));
    const primitive=(v:number)=>Math.PI*(radius*radius*(1+weight/2)*v-v**3/3-weight*v**5/(10*radius*radius));
    return primitive(h)-primitive(-radius);
}
export const ballMass=(radius:number,weight:number)=>4*Math.PI*radius**3/3*(1+3*weight/5);
export function midpointIntegral(fn:(x:number)=>number,from:number,to:number,count:number):number{
    const step=(to-from)/count;let sum=0;for(let i=0;i<count;i++)sum+=fn(from+(i+.5)*step);return sum*step;
}
/** Exact radial Jacobian, midpoint sampling of the density. The approximation is stated explicitly. */
export function polarDiskSum(radius:number,weight:number,rings:number,sectors:number):number{
    const dr=radius/rings,dtheta=2*Math.PI/sectors;let result=0;
    for(let i=0;i<rings;i++)for(let j=0;j<sectors;j++){
        const r=(i+.5)*dr,theta=(j+.5)*dtheta;
        result+=diskDensity(radius,weight,r*Math.cos(theta),r*Math.sin(theta))*r*dr*dtheta;
    }return result;
}
export function diskProbe(radius:number,rings:number,sectors:number,time:number){
    const angle=((time*.65)%(2*Math.PI)+2*Math.PI)%(2*Math.PI),fraction=.08+.84*(1+Math.sin(time*.45))/2,r=radius*fraction;
    return{point:{x:r*Math.cos(angle),y:r*Math.sin(angle)},angle,
        ring:Math.min(rings-1,Math.floor(fraction*rings)),sector:Math.min(sectors-1,Math.floor(angle/(2*Math.PI)*sectors))};
}
