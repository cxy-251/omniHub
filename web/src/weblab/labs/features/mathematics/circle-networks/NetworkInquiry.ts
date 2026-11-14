import type {ParametricStudioSpec,StudioContext} from '../../../templates/ParametricStudioSpec';
import {body,type Point} from '../../../animation/ExperimentScene';
import {observe} from '../../../ui/experiment/ObservationFocus';
import {dimensionSegment} from '../../../ui/experiment/GeometryMeasurements';
import {apollonianPacking,invertDisk,pappusChain,steinerChain,tangencyError,type TangentCircle} from './CircleNetworkModel';
export function networkPhase(c:StudioContext):number{return c.values.chainAutomatic===false?Number(c.values.chainPhase??0)*Math.PI/180:c.time*.45;}
export function networkConfiguration(c:StudioContext,variant:number){
    const phase=networkPhase(c),low=variant===2?.25:.12,high=variant===2?.75:.68,e=Math.max(low,Math.min(high,Number(c.values.shape)+(variant===0?0:Number(c.values.amplitude??0)*Math.sin(phase*.63)))),
        source=variant===1?apollonianPacking(Number(c.values.depth)):variant===2?pappusChain(e,28):steinerChain(Number(c.values.count),0,phase),
        circles=variant===2?source:variant===1?source.map(q=>invertDisk(q,e)):steinerChain(Number(c.values.count),e,phase),index=Math.max(1,Math.min(circles.length-1,Math.round(Number(c.values.selectedCircle??4)))),scale=variant===2?1:2.8,
        world=circles.map(q=>({...q,x:q.x*scale,y:q.y*scale,r:q.r*scale})),selected=world[index];
    let parents:number[]=[];
    if(variant===1)parents=(source[index].parents??source.filter((_,i)=>i!==index).slice(0,3)).map(q=>source.indexOf(q));
    else if(variant===0&&index>=2)parents=[0,1,index===2?circles.length-1:index-1,index===circles.length-1?2:index+1];
    else if(variant===2)parents=[index-1];
    const contacts=parents.map(i=>world[i]),localError=Math.max(0,...contacts.map(q=>tangencyError(selected,q))),curvatures=[selected,...contacts.slice(0,3)].map(q=>1/q.r),sum=curvatures.reduce((a,b)=>a+b,0),squares=curvatures.reduce((a,b)=>a+b*b,0),descartes=variant===1?Math.abs(sum*sum-2*squares)/(2*squares):null;
    return{phase,e,source,circles,world,index,selected,parents,localError,descartes};
}
export function networkInquirySpec(spec:ParametricStudioSpec,variant:number):ParametricStudioSpec{
    return{...spec,schema:[...spec.schema,...(variant===0?[{kind:'toggle' as const,key:'chainAutomatic',label:'闭合圆链自动移动',defaultValue:true},
        {kind:'number' as const,key:'chainPhase',label:'反演前圆链相位',defaultValue:0,minimum:0,maximum:360,step:.1,decimals:1,unit:'°'}]:[])],
        parameters:{...spec.parameters,common:variant===0?['count','chainAutomatic','selectedCircle']:variant===1?['depth','selectedCircle','amplitude']:['shape','selectedCircle','amplitude'],help:{...spec.parameters.help,
            chainAutomatic:{hint:'关闭后固定同一个闭合圆链构型；内外边界与反演参数不跟着相位漂移'},chainPhase:{hint:'这里是反演前同心圆链的相位；反演后各圆心不是匀速绕圈',rangeLabels:['源构型起点','完整相位周']},
            selectedCircle:{hint:'观察真实编号和生成来源，选中圆、父圆及相切残差一起更新；超过当前圆数时截到当前末圆',rangeLabels:['前面的圆','更后面的圆']}}},
        changed:(key,c)=>({...spec.changed?.(key,c),...(key==='chainPhase'?{chainAutomatic:false}:key==='count'||key==='depth'?{selectedCircle:networkConfiguration(c,variant).index}:{})}),
        actions:[...(spec.actions??[]),...(variant===1?[{id:'InspectGeneratedCircle',label:'观察一个二层填圆',run:(c:StudioContext)=>{const depth=Math.max(3,Number(c.values.depth)),source=apollonianPacking(depth);return{depth,amplitude:0,selectedCircle:Math.max(1,source.findIndex(q=>q.depth>=2))};}}]:
            variant===2?[{id:'InspectSmallPappus',label:'观察第 8 个链圆',run:()=>({selectedCircle:8,amplitude:0})}]:[{id:'FreezeChain',label:'固定当前圆链相位',run:(c:StudioContext)=>({chainAutomatic:false,chainPhase:((networkPhase(c)*180/Math.PI)%360+360)%360})}])],
        drag:(id,p,c)=>id==='shape'||/^circle:\d+$/.test(id)?spec.drag?.(id,p,c)??{}:{},
        frame:c=>{const s=spec.frame(c),q=networkConfiguration(c,variant),current=q.selected,byId=new Map<string,typeof s.shapes>();
            for(const shape of s.shapes)for(const id of shape.objectIds??[]){const list=byId.get(id)??[];list.push(shape);byId.set(id,list);}
            const owned=(i:number)=>byId.get(`network-circle:${i}`)??[];
            q.world.forEach((circle,i)=>{if(i<1||variant===2&&i===0)return;const source=q.source[i],parents=variant===1?(source.parents??[]):[],isSelected=i===q.index;
                observe(s,{id:`network-circle:${i}`,label:variant===2?`帕普斯第 ${i} 圆`:variant===0&&i===1?'反演后的内边界圆':`第 ${i} 圆 · 深度 ${source.depth}`,
                    at:{x:circle.x,y:circle.y},formula:variant===2?'hₙ=2nrₙ':variant===1?'(Σκᵢ)²=2Σκᵢ² · κ外<0':'q源=(1−sin(π/n))/(1+sin(π/n))',
                    description:variant===2?`n=${i}，主图半径 r=${circle.r.toFixed(6)}，基线以上圆心高度 h=${(circle.y+1.6).toFixed(6)}；h/(2r)=${((circle.y+1.6)/(2*circle.r)).toFixed(6)}。编号零是基线上的右内圆。`:
                        variant===1?`主图有向半径 ${circle.r.toFixed(6)}。${parents.length?'来自三个实际父圆；选择生成关系可同时突出它们。':'这是初始相切种子组中的圆，不伪称由递归生成。'}外包圆半径符号为负，Descartes 关系不能全部取绝对值。`:
                        i===1?'这是内边界，不是链珠。闭合比例由反演前同心构型决定；反演后半径随位置改变但相切保持。':`此链珠同时接触内外边界及左右相邻链珠。相位来自源圆链，反演后不等于圆心匀速绕圈。`,
                    readoutLabels:isSelected?['选中圆实际编号','选中圆主图半径','选中生成相切误差','有向曲率关系残差','高度 / 直径']:[]},[...owned(i),
                        ...(variant===1?parents.flatMap(parent=>owned(q.source.indexOf(parent))):variant===0&&i>=2?[0,1,i===2?q.world.length-1:i-1,i===q.world.length-1?2:i+1].flatMap(owned):variant===2?[...owned(i-1),...(byId.get('network-boundary:outer')??[]),...(byId.get('network-boundary:left')??[])]:[])]);});
            s.readouts.push({label:'选中圆实际编号',value:String(q.index)},{label:'选中圆主图半径',value:Math.abs(current.r).toFixed(6)},{label:'选中生成相切误差',value:q.localError.toExponential(2)});
            if(variant===1)s.readouts.push({label:'有向曲率关系残差',value:q.descartes!.toExponential(2)});
            else if(variant===2){s.readouts.push({label:'高度 / 直径',value:((current.y+1.6)/(2*current.r)).toFixed(6)});dimensionSegment(s,{x:current.x,y:-1.6},current,'hₙ','amber',-.11);}
            else s.readouts.push({label:'反演前半径比 q',value:((1-Math.sin(Math.PI/Number(c.values.count)))/(1+Math.sin(Math.PI/Number(c.values.count)))).toFixed(6)});
            body(s,{x:current.x,y:current.y},.032,'amber');s.shapes[s.shapes.length-1].objectIds=[`network-circle:${q.index}`];return s;},
        tasks:[...(spec.tasks??[]),{id:`${spec.id}:inquiry`,label:variant===0?'固定偏心构型核验闭合相切':variant===1?'三个父圆决定一个有向曲率':'用小圆验证整数高度关系',
            description:variant===0?'使用至少 8 个链珠并固定源相位，选中一颗真实链珠，核验它与内外圆及两侧邻圆的四个相切约束。':variant===1?'固定构型并选中一个二层或更深的生成圆，核验三个父圆相切和带负外包曲率的 Descartes 等式。':'固定构型，选中编号至少为 8 的圆；按真实圆心高度与半径核验 h/(2r)=n，而不是按画面像素估计。',sample:c=>{
                const q=networkConfiguration(c,variant);let pass=false,summary='';
                if(variant===0){pass=c.values.chainAutomatic===false&&Number(c.values.count)>=8&&q.index>=2&&q.parents.length===4&&q.localError<1e-8;summary=`四个接触约束最大残差 ${q.localError.toExponential(2)}；边界半径不随相位改变`;}
                else if(variant===1){pass=Number(c.values.amplitude)===0&&q.source[q.index].depth>=2&&q.source[q.index].parents?.length===3&&q.localError<1e-8&&q.descartes!<1e-8;summary=`深度 ${q.source[q.index].depth}；相切误差 ${q.localError.toExponential(2)}；曲率关系 ${q.descartes!.toExponential(2)}`;}
                else{const ratio=(q.selected.y+1.6)/(2*q.selected.r);pass=Number(c.values.amplitude)===0&&q.index>=8&&Math.abs(ratio-q.index)<1e-8;summary=`n=${q.index}；h/(2r)=${ratio.toFixed(7)}；半径 ${q.selected.r.toFixed(6)}`;}
                return{status:pass?'passed':'running',progress:pass?1:0,summary};}}]};
}
