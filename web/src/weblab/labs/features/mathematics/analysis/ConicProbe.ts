import type {ParametricStudioSpec,StudioContext} from '../../../templates/ParametricStudioSpec';
import {conicInquiryTasks} from './ConicInquiryTasks';
export function conicProbeBranch(c:StudioContext):number{return c.values.probeBranch==='left'?-1:1;}

/** Manual probing changes a geometric coordinate, not the scene's animation clock. */
export function conicProbeValue(c:StudioContext,amplitude:number,frequency:number):number{
    return c.values.probeAutomatic===false?Number(c.values.probePosition??0):amplitude*Math.sin(c.time*frequency);
}
const motions:Readonly<Record<string,readonly[number,number]>>={
    'parabola-focus-directrix':[2.4,.9],'parabola-chord-tangent':[1.35,.9],
    'parabola-segment-quadrature':[1,.7],'parabola-normal-envelope':[1.2,.7],
    'hyperbola-distance-difference':[1.3,.8],'hyperbola-tangent-area':[.85,.8],
    'hyperbola-asymptotic-product':[.85,.8],'hyperbola-sector-logarithm':[.85,.8],
};
export function investigateConicSpec(spec:ParametricStudioSpec):ParametricStudioSpec{
    const motion=motions[spec.id];if(!motion)return spec;
    const parabola=spec.id.startsWith('parabola-'),limit=motion[0],chord=spec.id==='parabola-chord-tangent';
    return{...spec,object:spec.object?{...spec.object,keys:[...spec.object.keys,'probeAutomatic','probePosition']}:undefined,
        schema:[...spec.schema,{kind:'toggle',key:'probeAutomatic',label:'观察点自动巡游',defaultValue:true},
            {kind:'number',key:'probePosition',label:parabola?'曲线点横坐标 u':'双曲参数 u',defaultValue:0,minimum:-limit,maximum:limit,step:.01,decimals:2},
            ...(!parabola?[{kind:'select' as const,key:'probeBranch',label:'双曲线观察分支',defaultValue:'right',options:[{value:'right',label:'右支'},{value:'left',label:'左支'}]}]:[]),
            ...(chord?[{kind:'number' as const,key:'chordHalf',label:'横向半弦宽 h',defaultValue:.75,minimum:.25,maximum:1.2,step:.01,decimals:2}]:[])],
        changed:(key,c)=>({...spec.changed?.(key,c),...(key==='probePosition'?{probeAutomatic:false}:{})}),
        parameters:{...spec.parameters,common:[parabola?'focal':'eccentricity','probeAutomatic',!parabola?'probeBranch':chord?'chordHalf':'probePosition'],
            help:{...spec.parameters.help,probeAutomatic:{hint:'直接拖动红色曲线点后保持自由观察，光路等其他运动仍继续'},
                probePosition:{hint:'改变点的真实曲线坐标，同时退出自动巡游；同类 Tab 共享这个自由位置',rangeLabels:['负向位置','正向位置']},
                probeBranch:{hint:'切到真实左支；距离差、渐近坐标与有向面积保留符号，不把右支公式原样复制'},
                chordHalf:{hint:'改变实际两端点间距；斜率保持平行，竖间距按 h²/4f 改变',rangeLabels:['窄弦','宽弦']}}},
        drag:(id,p,c)=>{
            if(id==='ConicProbe')return{probeAutomatic:false,probePosition:Math.max(-limit,Math.min(limit,parabola?p.x:Math.asinh(p.y/Math.sqrt(Number(c.values.eccentricity)**2-1))))};
            if(id==='ConicChordEnd')return{chordHalf:Math.max(.25,Math.min(1.2,Math.abs(p.x-conicProbeValue(c,...motion))))};
            return spec.drag?.(id,p,c)??{};
        },
        actions:[...(spec.actions??[]),{id:'ConicVertex',label:'定位顶点 / 零参数',run:()=>({probeAutomatic:false,probePosition:0})},
            {id:'ConicOpposite',label:'观察对称位置',run:c=>({probeAutomatic:false,probePosition:Math.max(-limit,Math.min(limit,-conicProbeValue(c,...motion)))})}],
        frame:c=>{
            const s=spec.frame(c),u=conicProbeValue(c,...motion),f=Number(c.values.focal),b=Math.sqrt(Number(c.values.eccentricity)**2-1);
            const point=parabola?{x:u,y:u*u/(4*f)}:{x:conicProbeBranch(c)*Math.cosh(u),y:b*Math.sinh(u)};
            s.handles=[...(s.handles??[]),{id:'ConicProbe',at:point,ink:'coral'}];
            if(chord){const x=u+Number(c.values.chordHalf??.75);s.handles=[...s.handles,{id:'ConicChordEnd',at:{x,y:x*x/(4*f)},ink:'purple'}];}
            s.readouts.push({label:parabola?'自由点横坐标':'双曲参数 u',value:u.toFixed(3)});
            s.note+=` · ${c.values.probeAutomatic===false?'自由探针，其他运动按原时钟继续':'拖动红点，比较同一构型的不同位置'}`;
            return s;
        },tasks:[...(spec.tasks??[]),...conicInquiryTasks(spec.id)]};
}
