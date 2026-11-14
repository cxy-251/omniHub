import type {MechanicalLinkageSample,MechanismPoint} from './SliderCrankTypes';
const TAU=2*Math.PI,wrap=(x:number)=>((x%TAU)+TAU)%TAU;
const cameras=new Map<string,readonly[number,number,number,number]>();
/** Full-cycle, all-material-domain camera. It does not depend on the current phase or selected material point. */
export function fourBarCamera(q:Extract<MechanicalLinkageSample,{mechanism:'four-bar'}>):[number,number,number,number]{
    const key=[q.inputLength,q.couplerLength,q.outputLength,q.groundLength].join(':');let bounds=cameras.get(key);
    if(!bounds){let left=0,right=q.groundLength,bottom=0,top=0;const include=(x:number,y:number)=>{left=Math.min(left,x);right=Math.max(right,x);bottom=Math.min(bottom,y);top=Math.max(top,y);};
        for(let i=0;i<720;i++){const angle=i*TAU/720,b={x:q.inputLength*Math.cos(angle),y:q.inputLength*Math.sin(angle)},dx=q.groundLength-b.x,dy=-b.y,d=Math.hypot(dx,dy),a=(q.couplerLength*q.couplerLength-q.outputLength*q.outputLength+d*d)/(2*d),h=Math.sqrt(Math.max(0,q.couplerLength*q.couplerLength-a*a)),c={x:b.x+dx*a/d-dy*h/d,y:b.y+dy*a/d+dx*h/d},u={x:c.x-b.x,y:c.y-b.y};include(b.x,b.y);include(c.x,c.y);
            for(const along of [0,1])for(const normal of [-.4,.4])include(b.x+along*u.x-normal*u.y,b.y+along*u.y+normal*u.x);}
        // Uniform padding includes mount depth and a conservative sub-sample extremum margin.
        const pad=.45*q.inputLength/.8;bounds=[left-pad,right+pad,bottom-pad,top+pad];if(cameras.size>=36)cameras.clear();cameras.set(key,bounds);}
    return[...bounds];
}
export function smootherLaw(x:number){const u=Math.max(0,Math.min(1,x));return{position:u*u*u*(10+u*(-15+6*u)),first:30*u*u*(1-u)**2,second:60*u*(1-u)*(1-2*u)};}
export function camLaw(phase:number,lift:number){const a=wrap(phase),lo=45*Math.PI/180,rise=105*Math.PI/180,hi=210*Math.PI/180,fall=120*Math.PI/180;
    if(a<lo||a>=hi+fall)return{position:0,first:0,second:0};if(a<lo+rise){const q=smootherLaw((a-lo)/rise);return{position:lift*q.position,first:lift*q.first/rise,second:lift*q.second/(rise*rise)};}if(a<hi)return{position:lift,first:0,second:0};const q=smootherLaw((a-hi)/fall);return{position:lift*(1-q.position),first:-lift*q.first/fall,second:-lift*q.second/(fall*fall)};
}
export function genevaDerivatives(phase:number,radius:number,distance:number,slots:number){const local=phase-Math.round(phase/TAU)*TAU,edge=Math.PI/2-Math.PI/slots,den=distance*distance-2*distance*radius*Math.cos(local)+radius*radius,inside=Math.abs(local)<edge,defined=Math.abs(Math.abs(local)-edge)>1e-9;
    return{first:inside?radius*(distance*Math.cos(local)-radius)/den:0,second:inside?-radius*distance*(distance*distance-radius*radius)*Math.sin(local)/(den*den):0,defined};}
export function mechanismTracePoint(q:MechanicalLinkageSample):MechanismPoint{switch(q.mechanism){case'four-bar':return q.couplerPoint;case'geneva':return{x:q.wheelCenter.x+q.wheelRadius*.7*Math.cos(Math.PI-q.output),y:q.wheelCenter.y+q.wheelRadius*.7*Math.sin(Math.PI-q.output)};case'ratchet':return{x:q.wheelCenter.x+q.wheelRadius*.57*Math.cos(q.output),y:q.wheelCenter.y+q.wheelRadius*.57*Math.sin(q.output)};case'cam-follower':return q.followerPoint;case'elliptic-gears':return{x:q.outputCenter.x+q.semiMajor*.52*Math.cos(q.output),y:q.outputCenter.y+q.semiMajor*.52*Math.sin(q.output)};default:return q.sliderPin;}}
