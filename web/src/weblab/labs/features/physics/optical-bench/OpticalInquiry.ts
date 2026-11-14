import {circle,label,path,vector,type ExperimentScene,type Point,type SceneShape} from '../../../animation/ExperimentScene';
import type {RayInteraction,RayResult} from '../../../domain/optics/RayTrace2D';
import type {ParameterSchema,ParameterValues} from '../../../parameters/ParameterSchema';
import type {SimulationExhibitSpec} from '../../../templates/SimulationExhibitSpec';
import {observe} from '../../../ui/experiment/ObservationFocus';
import {OpticalBenchModel,opticalContactList} from './OpticalBenchModel';
const dot=(a:Point,b:Point)=>a.x*b.x+a.y*b.y,angle=(a:Point,b:Point)=>Math.acos(Math.max(-1,Math.min(1,Math.abs(dot(a,b))))),degrees=(a:number)=>a*180/Math.PI;
export function opticalMetrics(q:RayInteraction){const n=q.normal;if(!n)return{incidence:null,reflection:null,transmission:null,reflectionResidual:null,snellResidual:null};
    const incidence=angle(q.incident,n),reflection=q.reflected?angle(q.reflected,n):null,transmission=q.transmitted?angle(q.transmitted,n):null;
    return{incidence,reflection,transmission,reflectionResidual:reflection===null?null:reflection-incidence,snellResidual:transmission===null||q.kind!=='interface'?null:q.n1*Math.sin(incidence)-q.n2*Math.sin(transmission)};
}
export function opticalSpot(result:RayResult){const hits=result.hits.filter(h=>h.kind==='detector'),power=hits.reduce((a,h)=>a+h.power,0);if(power<=0)return null;
    const mean=hits.reduce((a,h)=>a+h.power*h.point.y,0)/power,rms=Math.sqrt(hits.reduce((a,h)=>a+h.power*(h.point.y-mean)**2,0)/power);return{power,mean,rms};}
/** Select the physically strongest direct two-interface transmitted path; ghosts remain separate branches. */
export function prismDirect(result:RayResult,sourceId:number){const list=result.interactions??[],entry=list.find(q=>q.sourceId===sourceId&&q.kind==='interface'&&q.depth===0&&q.n2>q.n1),exit=entry&&list.find(q=>q.sourceId===sourceId&&q.parentId===entry.segmentId&&q.kind==='interface'&&q.n1>q.n2&&q.transmitted);
    if(!entry||!exit||!entry.normal||!exit.normal||!exit.transmitted)return null;const a=opticalMetrics(entry),b=opticalMetrics(exit),wedge=Math.PI-Math.acos(Math.max(-1,Math.min(1,dot(entry.normal,exit.normal)))),deviation=Math.acos(Math.max(-1,Math.min(1,dot(entry.incident,exit.transmitted))));
    return{entry,exit,wedge,deviation,residual:deviation-(a.incidence!+b.transmission!-wedge)};
}
export function opticalInquirySchema(variant:number):ParameterSchema{const count=variant===3?25:variant===2?5:3;return[
    {kind:'select',key:'inspectRay',label:variant===2?'检查一个波长':variant===3?'检查一条入射线':'检查一条源光线',defaultValue:String(Math.floor(count/2)),options:Array.from({length:count},(_,i)=>({value:String(i),label:variant===2?`${[440,490,540,590,650][i]} nm`:variant===3?`孔径相对高度 ${((i/24*2-1)*100).toFixed(0)}%`:i===0?'下侧入射':i===1?'中央入射':'上侧入射'}))},
    {kind:'number',key:'inspectContact',label:'当前光路界面',defaultValue:-1,minimum:-1,maximum:2047,step:1,decimals:0},
];}
export function inspectedOpticalContact(m:OpticalBenchModel,v:Readonly<ParameterValues>){const list=opticalContactList(m.result(),Number(v.inspectRay??(m.variant===3?12:m.variant===2?2:1))),index=Number(v.inspectContact??-1);return{list,selected:list[index<0?0:Math.round(index)]};}
const names:Record<RayInteraction['kind'],string>={interface:'介质分光',mirror:'镜面反射',splitter:'分光镜',detector:'屏幕接收',hazard:'吸收器',escape:'观察窗截断'};
export function opticalInterfaceChoices(m:OpticalBenchModel,v:Readonly<ParameterValues>){return inspectedOpticalContact(m,v).list.map(q=>{const s=m.result().segments[q.segmentId];return{time:s.distance+Math.hypot(s.b.x-s.a.x,s.b.y-s.a.y),label:`${q.wavelength}nm·${names[q.kind]}·深度${q.depth}`};});}
export function appendOpticalInquiry(s:ExperimentScene,m:OpticalBenchModel,v:Readonly<ParameterValues>):void{
    const result=m.result(),{list,selected}=inspectedOpticalContact(m,v),paths=new Map<Point,SceneShape>();
    for(const shape of s.shapes)if(shape.kind==='path'&&shape.points.length===2)paths.set(shape.points[0],shape);
    const bySegment=new Map<number,SceneShape>();for(const seg of result.segments){const shape=paths.get(seg.a);if(shape&&shape.points[1]===seg.b){shape.objectIds=[`optical-source:${seg.sourceId}`];bySegment.set(seg.segmentId!,shape);}}
    for(const q of list){const metrics=opticalMetrics(q),linked=[bySegment.get(q.segmentId),...result.segments.filter(child=>child.parentId===q.segmentId).map(child=>bySegment.get(child.segmentId!))].filter((shape):shape is SceneShape=>!!shape),rows=q===selected;
        const start=s.shapes.length;circle(s,q.point,rows?.095:.055,rows?'purple':'muted',rows?.9:.4);
        if(rows){if(q.normal)path(s,[{x:q.point.x-.42*q.normal.x,y:q.point.y-.42*q.normal.y},{x:q.point.x+.42*q.normal.x,y:q.point.y+.42*q.normal.y}],'white',1.3,.7);
            vector(s,{x:q.point.x-.46*q.incident.x,y:q.point.y-.46*q.incident.y},q.point,'muted',.9);if(q.reflected&&q.R>0)vector(s,q.point,{x:q.point.x+.46*q.reflected.x,y:q.point.y+.46*q.reflected.y},'purple',.9);
            if(q.transmitted&&q.T>0)vector(s,q.point,{x:q.point.x+.46*q.transmitted.x,y:q.point.y+.46*q.transmitted.y},'cyan',.9);label(s,'界面检查',q.point,'purple',11,18);}
        observe(s,{id:`optical-interface:${q.segmentId}`,label:`${q.wavelength} nm · ${names[q.kind]}`,at:q.point,formula:q.kind==='interface'?'n₁sinθ₁=n₂sinθ₂；P反=R·P入，P透=(1−R)·P入':q.kind==='mirror'?'θ反=θ入；P反=P入':'每条分支携带自己的波长、功率与父路径',
            description:`源光线 ${q.sourceId+1}，真实路径深度 ${q.depth}，${q.objectId||names[q.kind]}。${q.kind==='interface'&&!q.transmitted?'全反射：没有透射方向，不补零角度或假透射线。':q.transmitted?'青色为该界面的透射分支，紫色为反射分支。':'该处没有透射分支。'} 入射功率 ${q.power.toFixed(6)}，反射 ${ (q.power*q.R).toFixed(6)}，透射 ${(q.power*q.T).toFixed(6)}。${q.kind==='detector'||q.kind==='hazard'?'终端接收的是入射功率，不把没有出射当能量丢失。':'低功率/深度截断进入“未继续追踪”账本，不算吸收。'} 这不是光子飞行事件；沿线亮点是演示方向标记。反射残差 ${metrics.reflectionResidual===null?'不适用':metrics.reflectionResidual.toExponential(3)}，Snell 残差 ${metrics.snellResidual===null?'无透射或不适用':metrics.snellResidual.toExponential(3)}。`,readoutLabels:rows?['所选光路界面','入射 / 反射 / 透射角','界面反射 / 透射功率']:[]},[...linked,...s.shapes.slice(start)]);
    }
    if(selected){const q=selected,a=opticalMetrics(q),format=(x:number|null)=>x===null?'无分支':degrees(x).toFixed(5)+'°';s.readouts.push({label:'所选光路界面',value:`${q.wavelength} nm · ${names[q.kind]} · 深度 ${q.depth}`},{label:'所选介质 n1 / n2',value:q.n1.toFixed(6)+' / '+q.n2.toFixed(6)},
        {label:'入射 / 反射 / 透射角',value:[a.incidence,a.reflection,a.transmission].map(format).join(' / ')},{label:'界面反射 / 透射功率',value:(q.power*q.R).toFixed(6)+' / '+(q.power*q.T).toFixed(6)},
        {label:'Snell 关系残差',value:a.snellResidual===null?'无透射或当前不是折射界面':a.snellResidual.toExponential(3)});
    }else s.readouts.push({label:'所选光路界面',value:'光源已关闭，或该条件不存在此分支；不补造光线'});
    if(m.variant===0){const powerBySource=new Map<number,number>();for(const h of result.hits)powerBySource.set(h.sourceId??-1,(powerBySource.get(h.sourceId??-1)??0)+h.power);s.readouts.push({label:'所选源光线实际屏幕功率',value:(powerBySource.get(Number(v.inspectRay??1))??0).toFixed(6)});}
    if(m.variant===1){const b=m.firstBoundary();s.readouts.push({label:'实际首面临界角',value:b?b.critical.toFixed(6)+'°':'当前无光线'},{label:'实际首面入射角',value:b?b.incidence.toFixed(6)+'°':'当前无光线'});}
    if(m.variant===2){const q=prismDirect(result,Number(v.inspectRay??2));s.readouts.push({label:'直接穿透路径偏向角',value:q?degrees(q.deviation).toFixed(6)+'°':'当前没有直接两界面透射路径'},{label:'偏向角关系残差',value:q?q.residual.toExponential(3):'全反射/不同路径，不套用该关系'});}
    if(m.variant===3){const q=opticalSpot(result);s.readouts.push({label:'屏幕功率加权 RMS 斑宽',value:q?q.rms.toFixed(6)+' cm':'无真实屏幕接收'},{label:'屏幕实际接收功率',value:q?q.power.toFixed(6):'0 · 无接收'});}
}
export function opticalInquiryTasks(variant:number):NonNullable<SimulationExhibitSpec['tasks']>{const labels=['让两次镜面反射后实际到屏','用真实首界面形成全反射','比较不同波长的真实偏向','调屏位置获得较小的真实光斑'];
    return[{id:`optical-inquiry:${variant}`,label:labels[variant],description:variant===3?'采用标准 n=1.5，先缩小孔径，再调屏位置，让接收功率超过 0.8 且功率加权 RMS 斑宽小于 0.03 cm。':'判据来自当前器件和逐界面追迹；光线颜色或演示时钟不会替代真实反射/透射。',sample:({model,values})=>{const m=model as OpticalBenchModel,result=m.result();let passed=false;
        if(variant===0)passed=result.hits.some(h=>(result.interactions??[]).filter(q=>q.sourceId===h.sourceId&&q.kind==='mirror').length>=2)&&result.error<1e-10;
        if(variant===1){const q=m.firstBoundary();passed=!!q&&q.tir&&(result.interactions??[]).some(i=>i.kind==='interface'&&i.n1>i.n2&&i.transmitted===null&&i.R===1);}
        if(variant===2){const paths=[0,1,2,3,4].map(i=>prismDirect(result,i)).filter((q):q is NonNullable<typeof q>=>!!q);passed=new Set(result.hits.map(h=>h.wavelength)).size>=2&&paths.length>=2&&Math.abs(paths[0].deviation-paths[paths.length-1].deviation)>.002&&paths.every(q=>Math.abs(q.residual)<1e-9);}
        if(variant===3){const q=opticalSpot(result);passed=!!q&&q.power>.8&&q.rms<.03&&Number(values.aperture)<.6;}
        return{status:passed?'passed':'running',progress:passed?1:0,summary:passed?'真实器件与光路满足当前目标':'继续调整器件或选入射线；没有对应路径时不伪造通过'};
    }}];
}
export const tirAtlas:NonNullable<SimulationExhibitSpec['atlas']>={id:'optical-tir-first-boundary',version:1,x:{key:'aim',label:'相对水平发射角',minimum:-72,maximum:72,samples:17},y:{key:'index',label:'介质折射率',minimum:1.2,maximum:1.8,samples:13},duration:.01,step:1/480,fixedValues:{source:true},description:'每格独立求当前矩形介质的首个真实界面。法线随命中上/下/侧面改变；分类是该首面的全反射或透射，不是所有后续光路结局。',create:v=>new OpticalBenchModel(v,1),outcome:source=>{const m=source as OpticalBenchModel,q=m.firstBoundary();return q?{kind:q.tir?1:0,label:q.tir?'首个真实界面全反射':'首个真实界面有透射',measure:q.incidence-q.critical}:null;}};
