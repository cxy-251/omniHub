import { body,label,path,polygon,rail,rod,rotor,support, type ExperimentScene,type Point } from '../../animation/ExperimentScene';
import { sourceNozzle } from './ApparatusPrimitives';
import { insideMedium,wavelengthColor, type OpticalWorld,type RayResult } from '../../domain/optics/RayTrace2D';

/** Exact model outlines; shared by the optical bench and routing game. */
export function opticalApparatus(s:ExperimentScene,world:OpticalWorld):void{
    for(const m of world.media){
        let points:Point[];
        if(m.kind==='polygon')points=m.points;
        else{
            const h=Math.sqrt(m.R*m.R-m.offset*m.offset),a=Math.asin(h/m.R);points=[];
            for(let i=0;i<=64;i++){const u=-a+2*a*i/64;points.push({x:m.center.x-m.offset+m.R*Math.cos(u),y:m.center.y+m.R*Math.sin(u)});}
            for(let i=0;i<=64;i++){const u=Math.PI-a+2*a*i/64;points.push({x:m.center.x+m.offset+m.R*Math.cos(u),y:m.center.y+m.R*Math.sin(u)});}
        }
        polygon(s,points,'cyan',.09);path(s,[...points,points[0]],'white',1.7,.7);
    }
    for(const e of world.edges){
        path(s,[e.a,e.b],e.kind==='hazard'?'coral':e.kind==='detector'?'amber':'white',e.kind==='mirror'?5:3,.8);
        if(e.kind==='mirror'||e.kind==='splitter'){
            const center={x:(e.a.x+e.b.x)/2,y:(e.a.y+e.b.y)/2};body(s,center,.065,'muted');
            support(s,{x:center.x,y:center.y-.18},{x:center.x,y:center.y-.4});
        }
    }
}
/** Mechanical mounts are a background illustration, not additional optical interfaces. */
export function opticalBenchMounts(s:ExperimentScene,world:OpticalWorld,source:Point,direction:Point):void{
    const floor=-3.12;
    rail(s,[{x:-4.8,y:floor},{x:4.82,y:floor}],'muted');
    const mount=(x:number,y:number)=>{rod(s,{x,y:floor},{x,y:y-.12},'muted');rod(s,{x:x-.24,y:floor},{x:x+.24,y:floor},'white');rotor(s,{x,y:y-.12},.095,0,'muted','ring');};
    if(!world.media.some(m=>insideMedium(m,source))){sourceNozzle(s,source,direction,'muted');mount(source.x-.25,source.y-.2);}
    for(const m of world.media){
        if(m.kind==='polygon'){const x=m.points.reduce((v,p)=>v+p.x,0)/m.points.length,y=Math.min(...m.points.map(p=>p.y));mount(x,y);}
        else mount(m.center.x,m.center.y-Math.sqrt(m.R*m.R-m.offset*m.offset));
    }
    for(const e of world.edges)if(e.kind==='detector'){
        const width=.1;polygon(s,[e.a,{x:e.a.x+width,y:e.a.y},{x:e.b.x+width,y:e.b.y},e.b],'white',.12);
        path(s,[e.a,e.b],'white',4,.55);rod(s,{x:e.a.x-.12,y:floor},{x:e.a.x+.2,y:floor},'muted');
    }
}
export function opticalRays(s:ExperimentScene,result:RayResult,time:number,markers=true):void{
    for(const segment of result.segments){
        const p=Math.min(1,Math.sqrt(segment.power)*2),color=wavelengthColor(segment.wavelength);
        s.shapes.push({kind:'path',points:[segment.a,segment.b],width:1.3+p,opacity:.95*p,glow:true,glowStrength:.4,color});
        if(markers&&segment.power>.003){
            const length=Math.hypot(segment.b.x-segment.a.x,segment.b.y-segment.a.y),spacing=1.1;
            const phase=((time*2.8-segment.distance)%spacing+spacing)%spacing;
            for(let d=phase;d<length;d+=spacing){const t=d/length;
                s.shapes.push({kind:'body',points:[{x:segment.a.x+(segment.b.x-segment.a.x)*t,y:segment.a.y+(segment.b.y-segment.a.y)*t}],radius:.035,color,opacity:p});}
        }
    }
    for(const hit of result.hits)if(hit.power>.0002)s.shapes.push({kind:'body',points:[hit.point],radius:.035+Math.sqrt(hit.power)*.09,color:wavelengthColor(hit.wavelength)});
}
