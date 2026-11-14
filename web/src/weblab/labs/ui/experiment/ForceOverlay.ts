import { label,vector,type ExperimentScene,type Point } from '../../animation/ExperimentScene';
export interface ForceGlyph {at:Point;force:Point;label:string}
/** Constant scale within the scene. Force data belongs to the model; impulses use event snapshots. */
export function forceOverlay(s:ExperimentScene,forces:readonly ForceGlyph[]):void{
    for(const f of forces){const length=Math.hypot(f.force.x,f.force.y);if(length<1e-6)continue;
        const scale=Math.min(.07,1.25/length),to={x:f.at.x+f.force.x*scale,y:f.at.y+f.force.y*scale};
        vector(s,f.at,to,'purple');label(s,f.label+(scale<.07?'（箭长压缩）':''),to,'purple',6,12);}
}
