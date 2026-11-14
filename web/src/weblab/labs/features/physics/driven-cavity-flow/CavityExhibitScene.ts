import { body, fixed, label, path, rail, scene, vector, type ExperimentScene } from '../../../animation/ExperimentScene';
import { scalarColor } from '../../../animation/ScalarPalette';
import type { DrivenCavityFlowViewState } from './DrivenCavityFlowTypes';
import { flowStreamlines, flowVelocity } from './FlowAnalysis';
import { signalLanes } from '../../../ui/experiment/SignalLanes';
import {appendCavityInquiry} from './CavityInquiry';

const flowCache=new WeakMap<Float32Array,{step:number;parameters?:DrivenCavityFlowViewState['parameters'];lines:ReturnType<typeof flowStreamlines>;values:Float32Array}>();

export function cavityExhibit(s:DrivenCavityFlowViewState):ExperimentScene{
    const {width,height,velocityX,velocityY,density,vorticity}=s.snapshot;
    let cache=flowCache.get(velocityX);
    if(!cache){cache={step:-Infinity,lines:[],values:new Float32Array(width*height)};flowCache.set(velocityX,cache);}
    if(s.snapshot.elapsedSteps<cache.step||s.snapshot.elapsedSteps-cache.step>=48||cache.parameters!==s.parameters){
        cache.lines=flowStreamlines(s.snapshot);cache.step=s.snapshot.elapsedSteps;cache.parameters=s.parameters;}
    const values=cache.values,U=Math.max(1e-8,Math.abs(s.parameters?.lidSpeed??s.diagnostics.topMeanVelocityX));
    const maximum=s.displayMode==='vorticity'?8:1;
    for(let i=0;i<values.length;i++){
        values[i]=s.displayMode==='pressure'?(density[i]-1)/(3*U*U):s.displayMode==='vorticity'?vorticity[i]*(height-1)/U:Math.hypot(velocityX[i],velocityY[i])/U;
    }
    const signed=s.displayMode==='pressure'||s.displayMode==='vorticity';
    const out=scene('Lid-driven cavity',`D2Q9 · ${s.snapshot.elapsedSteps} 步 · 播放 ${((s.snapshot.elapsedSteps-(s.warmupSteps??6000))/240).toFixed(2)} s`,
        `${(s.warmupSteps??6000)===0?'从静止冷启动':'真实 6000 步预热后播放'}；每播放秒 240 格子步，非物理秒换算。`,[-0.08,1.14,-0.08,1.13]);
    out.field={columns:width,rows:height,values,minimum:signed?-maximum:0,maximum,bounds:[0,1,0,1],diverging:signed};
    rail(out,[{x:0,y:1},{x:0,y:0},{x:1,y:0},{x:1,y:1}],'muted');
    path(out,[{x:0,y:1},{x:1,y:1}],'cyan',4,1,false,true);
    for(let i=0;i<5;i++)vector(out,{x:0.05+i*0.19,y:1.065},{x:0.17+i*0.19,y:1.065},'cyan');
    if(s.showGrid){
        for(let i=1;i<10;i++){
            path(out,[{x:i/10,y:0},{x:i/10,y:1}],'white',0.7,0.14);
            path(out,[{x:0,y:i/10},{x:1,y:i/10}],'white',0.7,0.14);
        }
    }
    if(s.showVectors){
        for(const line of cache.lines)path(out,line,'white',.8,s.displayMode==='tracers'?.12:.32);
        const stride=Math.max(4,Math.round(width/8)),scale=0.065/U;
        for(let y=stride;y<height-stride/2;y+=stride)for(let x=stride;x<width-stride/2;x+=stride){
            const i=y*width+x,p={x:x/(width-1),y:y/(height-1)};
            vector(out,p,{x:p.x+velocityX[i]*scale,y:p.y+velocityY[i]*scale},'white',0.58);
        }
    }
    if(s.displayMode==='tracers'){
        const stride=Math.max(1,Math.ceil(s.tracers.length/80));
        s.tracers.forEach((tracer,i)=>{
            if(i%stride===0)path(out,[...s.tracerTrails[i],tracer],i%3?'cyan':'amber',1.3,0.8,true,true);
            out.shapes.push({kind:'particle',points:[tracer],radius:0.0026,ink:i%3?'white':'amber',opacity:0.85});
        });
    }
    path(out,[{x:.5,y:0},{x:.5,y:1}],'cyan',1,.22);path(out,[{x:0,y:.5},{x:1,y:.5}],'purple',1,.22);
    const center=flowVelocity(s.snapshot,{x:.5,y:.5});
    out.detail=signalLanes([{label:'u / U',ink:'cyan',points:Array.from({length:81},(_,i)=>({x:i/80,y:flowVelocity(s.snapshot,{x:.5,y:i/80}).x/U})),
        current:center.x/U,minimum:-1.1,maximum:1.1},
        {label:'v / U',ink:'purple',points:Array.from({length:81},(_,i)=>({x:i/80,y:flowVelocity(s.snapshot,{x:i/80,y:.5}).y/U})),
        current:center.y/U,minimum:-1.1,maximum:1.1}], [0,1],.5,'青：竖中线 u(y) / 紫：横中线 v(x)');
    // A code-native color key uses exactly the same scalar range as the texture.
    const min=signed?-maximum:0;
    for(let i=0;i<32;i++)out.shapes.push({kind:'polygon',points:[{x:1.04,y:i/32},{x:1.065,y:i/32},{x:1.065,y:(i+1)/32},{x:1.04,y:(i+1)/32}],color:scalarColor(i/31,signed)});
    label(out,`≥${maximum}`,{x:1.075,y:1},'muted',2,0);label(out,`${signed?'≤':''}${min}`,{x:1.075,y:0},'muted',2,0);
    out.readouts=[{label:'Reynolds number',value:fixed(s.diagnostics.reynoldsNumber,1)},
        {label:'播放时间',value:`${((s.snapshot.elapsedSteps-(s.warmupSteps??6000))/240).toFixed(2)} s`},
        {label:'Solver steps',value:String(s.snapshot.elapsedSteps)},{label:'Maximum speed',value:`${fixed(s.diagnostics.maximumSpeed,4)} lu/step`},
        {label:'Mass drift',value:`${(s.diagnostics.normalizedMassDrift*100).toExponential(2)} %`},
        {label:'Field',value:({speed:'|u| / U',tracers:'|u| / U + 示踪',pressure:'(ρ−1) / (3U²)',vorticity:'ωL / U'})[s.displayMode]}];appendCavityInquiry(out,s);return out;
}
