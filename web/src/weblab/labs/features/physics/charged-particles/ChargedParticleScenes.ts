import { body, label, path, rail, scene, vector, type Ink } from '../../../animation/ExperimentScene';
import type { ParameterValues } from '../../../parameters/ParameterSchema';
import { detector, fieldRegion, sourceNozzle } from '../../../ui/experiment/ApparatusPrimitives';
import { ChargedParticleModel } from './ChargedParticleModel';
import {appendBeamInquiry} from './BeamInquiry';
const inks:readonly Ink[]=['cyan','amber','coral'];

export function chargedParticleScene(m:ChargedParticleModel,values:Readonly<ParameterValues>){
    const s=scene('', '', '',m.bounds),source=m.source,guides=values.showGuides!==false;
    sourceNozzle(s,source,{x:1,y:0},'cyan');
    label(s,m.values.sourceMode==='pulse'?'单组三束 · 重置可重发':m.values.continuous===false?'发射已关闭 · 在途粒子继续':'连续粒子源',source,'muted',0,-28);
    const plate=(x1:number,x2:number,y:number)=>rail(s,[{x:x1,y},{x:x2,y}],'white');
    if(m.kind==='electric-deflection'){
        if(guides)fieldRegion(s,[-2.8,1.2,-1.8,1.8],'electric',m.electric);
        plate(-2.8,1.2,-1.8);plate(-2.8,1.2,1.8);detector(s,4.8,-2.9,2.9);
        s.formula='F = qE · E 改变动能 · 三种质量，同速入射';
    }else if(m.kind==='velocity-selector'){
        if(guides){fieldRegion(s,[-3,1,-.75,.75],'electric',m.electric);fieldRegion(s,[-3,1,-.75,.75],'magnetic',m.magnetic);}
        plate(-3,1,-.75);plate(-3,1,.75);rail(s,[{x:1.2,y:-2.2},{x:1.2,y:-.12}],'muted');rail(s,[{x:1.2,y:.12},{x:1.2,y:2.2}],'muted');
        detector(s,4.8,-1.6,1.6);label(s,'狭缝',{x:1.2,y:.5},'muted',0,0);
        s.formula=`qE = qvB → v选 = E/B = ${(m.electric/m.magnetic).toFixed(2)} · 归一化单位`;
    }else{
        if(guides)fieldRegion(s,[-1.5,m.bounds[1],m.bounds[2],m.bounds[3]],'magnetic',-m.magnetic);
        rail(s,[{x:-1.5,y:m.bounds[2]},{x:m.bounds[1],y:m.bounds[2]},{x:m.bounds[1],y:m.bounds[3]},{x:-1.5,y:m.bounds[3]}],'muted');
        detector(s,-1.5,-2.1,3.5);
        if(m.kind==='mass-spectrometer'){
            if(guides)fieldRegion(s,[-4.1,-2.2,-2.75,-2.05],'electric',m.launch*1.2);
            plate(-4.1,-2.2,-2.75);plate(-4.1,-2.2,-2.05);
            rail(s,[{x:-1.95,y:-2.95},{x:-1.95,y:-2.49}],'muted');rail(s,[{x:-1.95,y:-2.31},{x:-1.95,y:-1.9}],'muted');
            label(s,'预选器 E/B = 发射速度',{x:-3.2,y:-1.65},'muted',0,0);
        }
        s.formula='r = mv / |q|B · 归一化教学模型，磁场垂直画面';
    }
    if(values.showHistory!==false){
        for(const trace of m.completed)path(s,trace.points,inks[trace.species],1.4,.27,true,true);
        for(const p of m.particles)path(s,p.trail,inks[p.species],1.9,.65,true,true);
    }
    for(const p of m.particles)body(s,p,.045,inks[p.species]);
    for(const hit of m.hits.slice(-15))body(s,{x:m.kind==='electric-deflection'||m.kind==='velocity-selector'?4.8:-1.5,y:hit.y},.04,inks[hit.species]);
    if(guides&&m.particles.length){
        const p=m.particles[Math.floor(m.particles.length/2)],f=m.fieldAt(p);
        vector(s,p,{x:p.x+p.vx*.12,y:p.y+p.vy*.12},'white',.6);
        vector(s,p,{x:p.x+p.charge/p.mass*p.vy*f.b*.09,y:p.y+p.charge/p.mass*(f.ey-p.vx*f.b)*.09},'purple',.55);
    }
    const bottom=m.kind==='velocity-selector'?-1.6:-2.8,top=m.kind==='velocity-selector'?1.6:3.6,bins=48;
    const detail=scene('探测落点 · 三束粒子','','',[bottom-.5,top+.15,-.15,1.25]);detail.independentAxes=true;
    detail.caption=`${m.time.toFixed(1)}τ · 命中 ${m.detected} · 截获 ${m.absorbed}`;
    path(detail,[{x:bottom,y:0},{x:top,y:0}],'muted',1,.5);
    for(let species=0;species<3;species++){
        const counts=Array.from({length:bins},()=>0);
        for(const hit of m.hits)if(hit.species===species){const i=Math.floor((hit.y-bottom)/(top-bottom)*bins);if(i>=0&&i<bins)counts[i]++;}
        // Fixed 40-hit scale. Saturation is visible, never normalized into fake equally tall peaks.
        for(let i=0;i<bins;i++)if(counts[i]){
            const x=bottom+(i+.5)*(top-bottom)/bins;
            path(detail,[{x,y:0},{x,y:Math.min(1,counts[i]/40)}],inks[species],2.1,.9);
        }
    }
    label(detail,'落点坐标',{x:top-.3,y:-.08},'muted',0,-10);
    label(detail,m.kind==='velocity-selector'?'青慢 · 金匹配 · 橙快':'青重 · 金中 · 橙轻',{x:(bottom+top)/2,y:1.15},'muted',0,0);
    label(detail,'计数 · 40 次封顶',{x:bottom+.7,y:.95},'muted',0,0);
    s.detail=detail;
    s.note=(m.values.sourceMode==='pulse'?'单组三束自零时刻发射，重置可重发。':'首次连续束流先真实积分预运行 18τ。')+'非相对论、无自场、无束流互碰；场接口按子步内求根。改场保留在途粒子，新条件统计只收新发射束。';
    s.readouts=[{label:'模拟时间',value:`${m.time.toFixed(2)} τ`},{label:'本条件已发射',value:String(m.emitted)},
        {label:'已命中 / 已截获',value:`${m.detected} / ${m.absorbed}`},{label:m.kind==='velocity-selector'?'通过狭缝':'观察窗外',value:String(m.kind==='velocity-selector'?m.passed:m.escaped)},
        {label:m.kind==='electric-deflection'?'电功—动能误差':'磁步动能相对误差',value:(m.kind==='electric-deflection'?m.workError:m.magneticError).toExponential(2)}];
    appendBeamInquiry(s,m,values);return s;
}
