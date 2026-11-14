import type { Point } from '../../../animation/ExperimentScene';
import { TAU } from '../../../animation/CurveSampling';
import { rotate } from './MachiningGeometry';

export const involute=(t:number):number=>t-Math.atan(t);
export function gearDimensions(teeth:number,module:number,pressure=Math.PI/9){
    const pitch=teeth*module/2,base=pitch*Math.cos(pressure),root=pitch-1.25*module,tip=pitch+module;
    return{teeth,module,pressure,pitch,base,root,tip,minimum:Math.sqrt(Math.max(0,(root/base)**2-1)),maximum:Math.sqrt((tip/base)**2-1)};
}
export function gearProfile(teeth:number,module:number,pressure=Math.PI/9):Point[]{
    const d=gearDimensions(teeth,module,pressure),half=Math.PI/(2*teeth),atPitch=Math.tan(pressure)-pressure;
    const start=Math.max(d.root,d.base),parameter=(r:number)=>Math.sqrt(Math.max(0,(r/d.base)**2-1));
    const flank=(r:number)=>half+atPitch-involute(parameter(r));
    const result:Point[]=[],point=(r:number,a:number)=>result.push({x:r*Math.cos(a),y:r*Math.sin(a)});
    for(let k=0;k<teeth;k++){
        const phase=k*TAU/teeth;
        point(d.root,phase-flank(start));
        for(let j=0;j<=7;j++){const r=start+(d.tip-start)*j/7;point(r,phase-flank(r));}
        for(let j=1;j<=3;j++)point(d.tip,phase-flank(d.tip)+2*flank(d.tip)*j/3);
        for(let j=1;j<=7;j++){const r=d.tip-(d.tip-start)*j/7;point(r,phase+flank(r));}
        point(d.root,phase+flank(start));
        for(let j=1;j<=3;j++)point(d.root,phase+flank(start)+(TAU/teeth-2*flank(start))*j/3);
    }return result;
}
export function gearAt(profile:readonly Point[],center:Point,angle:number):Point[]{
    return profile.map(p=>{const q=rotate(p,angle);return{x:q.x+center.x,y:q.y+center.y};});
}
/** A translating straight rack flank, expressed in a fixed workpiece frame. Its envelope is an involute. */
export function rackEnvelope(pitch:number,pressure:number,parameter:number){
    const angle=parameter-Math.tan(pressure),sin=Math.sin(pressure),cos=Math.cos(pressure);
    const q=pitch*angle*sin;
    const onLine=(offset:number)=>rotate({x:-pitch*angle+offset*sin,y:pitch+offset*cos},-angle);
    const contact=onLine(q),direction=rotate({x:sin,y:cos},-angle);
    return{angle,contact,direction,onLine,base:pitch*cos};
}
export function planetPose(carrier:number,sunRatio:number,index=0,markerFraction=.68){
    const sunTeeth=24,planetTeeth=18,module=.09,sun=gearDimensions(sunTeeth,module),planet=gearDimensions(planetTeeth,module);
    const theta=carrier+index*TAU/3,sunAngle=sunRatio*carrier;
    const planetAngle=(1+sunTeeth/planetTeeth)*theta-sunTeeth/planetTeeth*sunAngle+Math.PI-Math.PI/planetTeeth;
    const center={x:(sun.pitch+planet.pitch)*Math.cos(theta),y:(sun.pitch+planet.pitch)*Math.sin(theta)};
    const marker={x:center.x+planet.pitch*markerFraction*Math.cos(planetAngle),y:center.y+planet.pitch*markerFraction*Math.sin(planetAngle)};
    return{sun,planet,theta,sunAngle,planetAngle,center,marker,
        planetRate:1+sunTeeth/planetTeeth-sunTeeth/planetTeeth*sunRatio};
}
