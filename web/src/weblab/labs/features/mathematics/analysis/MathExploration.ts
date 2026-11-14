import type {ParametricStudioSpec,StudioContext} from '../../../templates/ParametricStudioSpec';
import type {ParameterValues,NumberParameter} from '../../../parameters/ParameterSchema';
import {path,type Point} from '../../../animation/ExperimentScene';
import {curveFamily,segmentedCurve} from '../../../ui/experiment/GeometryLayers';

/** Adds direct object editing and phase inspection to legacy analytic views, preserving their equations and IDs. */
export function exploreMathSpec(spec:ParametricStudioSpec):ParametricStudioSpec{
    const numeric=(key:string)=>spec.schema.find(d=>d.key===key&&d.kind==='number') as NumberParameter|undefined;
    const e=numeric('eccentricity'),f=numeric('focal'),r=numeric('radius'),b=numeric('bend'),ratio=numeric('ratio');
    const isEllipse=!!e&&e.maximum<1,isHyperbola=!!e&&e.minimum>1;
    const hasFamily=isEllipse||isHyperbola||!!f;
    const fit=(key:string,value:number):ParameterValues=>{const d=numeric(key)!;return{[key]:Math.max(d.minimum,Math.min(d.maximum,value))};};
    const toContext=(c:StudioContext)=>({...c,time:c.values.manualPhase===true?Number(c.values.probeTime):c.time+Number(c.values.probeTime??0)});
    const extraHelp={manualPhase:{hint:'固定模型相位后可精确逐段观察，关闭后继续播放'},probeTime:{hint:'模型时间参数；固定相位时保持探针，播放时用作相位偏移',rangeLabels:['起始构形','后续构形'] as [string,string]},
        showFamily:{hint:'淡紫线为注明条件的几何对照，当前条件和测量不变'}};
    return{...spec,
        object:spec.object?{...spec.object,keys:[...spec.object.keys,'manualPhase','probeTime']}:undefined,
        schema:[...spec.schema,{kind:'toggle',key:'manualPhase',label:'固定相位 · 自由观察',defaultValue:false},
            {kind:'number',key:'probeTime',label:'观察相位 / 模型时间',defaultValue:0,minimum:0,maximum:30,step:.01,decimals:2},
            ...(hasFamily?[{kind:'toggle' as const,key:'showFamily',label:'显示邻近条件的曲线族',defaultValue:false}]:[])],
        parameters:{...spec.parameters,help:{...spec.parameters.help,...extraHelp}},
        actions:[...(spec.actions??[]),{id:'PhaseStep',label:'相位前进一步',run:c=>({manualPhase:true,probeTime:(Number(c.values.probeTime)+.25)%30})}],
        drag:(id,p,c):ParameterValues=>{
            if(id==='object-eccentricity')return fit('eccentricity',isEllipse?Math.abs(p.x)/2.6:Math.sqrt(1+p.y*p.y));
            if(id==='object-focal')return fit('focal',Math.abs(p.y));
            if(id==='object-radius')return fit('radius',Math.hypot(p.x,p.y));
            if(id==='object-bend')return fit('bend',Math.abs(p.y)/2);
            if(id==='object-ratio')return fit('ratio',Math.abs(p.y)/2.7);
            return spec.drag?.(id,p,toContext(c))??{};
        },
        frame:c=>{
            const context=toContext(c),s=spec.frame(context),handles=[...(s.handles??[])];
            if(isEllipse)handles.push({id:'object-eccentricity',at:{x:2.6*Number(c.values.eccentricity),y:0},ink:'purple'});
            else if(isHyperbola)handles.push({id:'object-eccentricity',at:{x:0,y:Math.sqrt(Number(c.values.eccentricity)**2-1)},ink:'purple'});
            if(f)handles.push({id:'object-focal',at:{x:0,y:Number(c.values.focal)},ink:'purple'});
            if(r)handles.push({id:'object-radius',at:{x:Number(c.values.radius),y:0},ink:'cyan'});
            if(b)handles.push({id:'object-bend',at:{x:0,y:2*Number(c.values.bend)},ink:'purple'});
            if(ratio&&spec.id.startsWith('conic-'))handles.push({id:'object-ratio',at:{x:0,y:2.7*Number(c.values.ratio)},ink:'purple'});
            s.handles=handles;
            if(hasFamily&&c.values.showFamily){
                const curves:Point[][]=[];
                if(isEllipse)for(const value of [.2,.5,.8])curves.push(Array.from({length:241},(_,i)=>{const t=i*Math.PI/120;return{x:2.6*Math.cos(t),y:2.6*Math.sqrt(1-value*value)*Math.sin(t)};}));
                if(f)for(const value of [f.minimum,f.defaultValue,f.maximum])curves.push(...segmentedCurve(x=>({x,y:x*x/(4*value)}),-3,3,240,8));
                if(isHyperbola)for(const value of [1.25,1.55,1.9])for(const sign of [-1,1])curves.push(...segmentedCurve(t=>({x:sign*Math.cosh(t),y:Math.sqrt(value*value-1)*Math.sinh(t)}),-2,2,180,8));
                curveFamily(s,curves,-1,'purple');
                s.note+=isEllipse?' · 淡紫：e=0.2/0.5/0.8':f?' · 淡紫：最小/初始/最大焦距':isHyperbola?' · 淡紫：e=1.25/1.55/1.9':' · 可保存当前条件作同相位对照';
            }
            if(c.values.manualPhase)s.note=`自由观察 · 模型时间 ${context.time.toFixed(2)} · ${s.note}`;
            return s;
        }};
}
