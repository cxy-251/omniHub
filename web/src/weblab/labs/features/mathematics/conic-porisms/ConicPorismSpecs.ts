import { body,circle,label,path,scene,type Ink } from '../../../animation/ExperimentScene';
import { plotLine } from '../../../animation/PlotClipping';
import type { ParametricStudioSpec } from '../../../templates/ParametricStudioSpec';
import { brianchonGeometry,finitePoint,homogeneous,pascalGeometry,ponceletGeometry,type HPoint } from './ConicPorismModel';
import { constructionFocus } from '../../../ui/experiment/GeometryLayers';
import {observe} from '../../../ui/experiment/ObservationFocus';
import {porismInquirySpec,porismPhase} from './PorismInquiry';
const colors:Ink[]=['cyan','amber','purple'];
export const conicPorismSpecs:readonly ParametricStudioSpec[]=[
    ['conic-pascal-line','帕斯卡共线','六点在动，三交点始终共线','三组对边的交点，连接成椭圆之外的隐藏直线。'],
    ['conic-brianchon-point','布里昂雄共点','六条切线，锁定一个交点','外切六边形与内接六边形，在点与线的对偶中相连。'],
    ['conic-poncelet-closure','彭斯列闭合','换一个起点，仍然完整闭合','从合法闭合构型出发，再比较偏离条件后的真实缺口。'],
].map(([id,tab,title,subtitle],variant):ParametricStudioSpec=>({id,tab,
    schema:[{kind:'number',key:'ratio',label:'椭圆短长轴比',defaultValue:.66,minimum:.45,maximum:.9,step:.01,decimals:2},
        {kind:'select',key:'focusGroup',label:'突出一组关联',defaultValue:'all',options:[{value:'all',label:'全部关系'},{value:'cyan',label:'青色关联'},{value:'amber',label:'金色关联'},{value:'purple',label:'紫色关联'}]},
        {kind:'number',key:'offset',label:'金色顶点角偏移',defaultValue:0,minimum:-.18,maximum:.18,step:.005,decimals:3},
        ...(variant===2?[{kind:'number' as const,key:'count',label:'闭合边数',defaultValue:7,minimum:3,maximum:9,step:1,decimals:0},
            {kind:'number' as const,key:'perturb',label:'偏离闭合半径',defaultValue:0,minimum:-.035,maximum:.035,step:.001,decimals:3}]:[]),
        {kind:'number',key:'speed',label:'播放倍率',defaultValue:1,minimum:.25,maximum:4,step:.25,decimals:2}],
    object:{id:'conic-porisms',label:'同一椭圆 · 点线关联',keys:['ratio','speed'],bounds:[-4.2,4.2,-3.1,3.1],chain:['椭圆','内接与外切','点线对偶','闭合条件']},
    parameters:{common:variant===2?['count','perturb','ratio']:['ratio','offset'],help:{
        ratio:{hint:'只改变椭圆形状，固定中心与科学相机',rangeLabels:['扁','圆']},
        focusGroup:{hint:'降低其他组的亮度，追踪这一组边、交点和关联；闭合页保留各起点对照'},
        offset:{hint:'沿椭圆调整金色点的位置，其他点继续按各自相位运动',rangeLabels:['顺向移动','逆向移动']},
        perturb:{hint:'零值为本构型族的精确闭合条件；偏离后不强行连接末点',rangeLabels:['内焦散缩小','内焦散增大']}}},
    presentation:{title,subtitle,readout:variant===2?'闭合缺口':'归一化关系误差',compactDetail:true,compactObservationHeight:144,compactControlsHeight:176,wideDetail:true,sideControls:true,controlColumns:1,observationFirst:true,metrics:true,compactPlotAspect:1.3,
        steps:[{title:'直接观察几何关系',description:variant===0?'青、金、紫标出三组对边。交点超出画面时沿真实直线裁剪，不把远处交点搬回主画面。':variant===1?'六条切线构成外切六边形，连接三组对顶点。三条对角线共享同一个交点，交点可能位于画外。':'正多边形与内切圆经过合法射影变换，产生一组可构造的闭合圆锥曲线。逐步作切线，再求下一交点。'},
            {title:'公式与边界',description:variant===2?'首版为闭合定理的可构造子族，不是任意两圆锥曲线的闭合求解器。金色突出末点与起点的真实缺口。':'齐次坐标同时处理有限交点与平行方向，测量归一化入射误差。金点可以沿允许弧段拖动，默认自动相位是构型演示。'}]},
    drag:variant===2?undefined:(_id,p,ctx)=>{const d=Math.atan2(p.y/(2.7*Number(ctx.values.ratio)),p.x/2.7)-ctx.time*.32-.1*Math.sin(ctx.time*.71);return{offset:Math.max(-.18,Math.min(.18,Math.atan2(Math.sin(d),Math.cos(d))))};},
    frame:ctx=>{
        const ratio=Number(ctx.values.ratio),phase=porismPhase(ctx),defect=Number(ctx.values.premiseDefect??0),s=scene(title,'点 × 点 = 直线；直线 × 直线 = 交点','竞赛几何 · 固定世界坐标',[-4.2,4.2,-3.1,3.1]);
        let error=0,outside=0;
        const drawLine=(line:HPoint,ink:Ink,width=1.6,opacity=.65,id?:string)=>{const n=line[0]**2+line[1]**2;if(n<1e-16)return;
            const clipped=plotLine({x:-line[0]*line[2]/n,y:-line[1]*line[2]/n},{x:-line[1],y:line[0]},s.bounds);if(clipped){path(s,clipped,ink,width,ctx.values.focusGroup&&ctx.values.focusGroup!=='all'&&ctx.values.focusGroup!==ink?.12:opacity);if(id)s.shapes[s.shapes.length-1].objectIds=[id];return clipped;}};
        if(variant===2){
            const q=ponceletGeometry(Number(ctx.values.count),phase,ratio,Number(ctx.values.perturb));error=q.error;
            path(s,q.outer,'white',2,.7);path(s,q.inner,'purple',2,.9);
            for(const offset of [2.4,4.8]){const other=ponceletGeometry(Number(ctx.values.count),phase+offset,ratio,Number(ctx.values.perturb));
                path(s,other.points,'purple',1.2,.24);constructionFocus(s,[[other.points[0],other.points[other.points.length-1]]],[], 'coral');}
            const selected=Math.max(0,Math.min(q.points.length-2,Number(ctx.values.porismStep??1)-1));for(let i=0;i<q.points.length-1;i++){path(s,[q.points[i],q.points[i+1]],colors[i%3],i===selected?3.5:2.1,i===selected?1:.6);
                observe(s,{id:`poncelet-edge:${i}`,label:`第 ${i+1} 条真实切边`,at:{x:(q.points[i].x+q.points[i+1].x)/2,y:(q.points[i].y+q.points[i+1].y)/2},formula:'Δθ=2 acosρ · 缺口=2|sin(n acosρ)|',description:`每一步都先向内圆作切线，再求外圆交点，之后才作同一个射影变换。源单位圆内半径 ρ=${q.rho.toFixed(6)}，不将末点插值补回起点。`,readoutLabels:['闭合缺口','解析步进预测缺口']},[s.shapes[s.shapes.length-1]]);}
            q.points.forEach((p,i)=>body(s,p,i===0?.095:.05,i===0?'amber':'cyan'));
            path(s,[q.points[0],q.points[q.points.length-1]],'coral',4,1,true,true);
            s.formula=`n = ${ctx.values.count} · 相切误差 ${q.tangentError.toExponential(2)} · 构造子族`;
            s.handles=[{id:'PonceletStart',at:q.points[0],ink:'amber'}];
            s.readouts.push({label:'解析步进预测缺口',value:(2*Math.abs(Math.sin(Number(ctx.values.count)*Math.acos(q.rho)))).toFixed(7)});
            s.readouts.push({label:'主图首末距离',value:Math.hypot(q.points[0].x-q.points[q.points.length-1].x,q.points[0].y-q.points[q.points.length-1].y).toFixed(7)});
        }else{
            const outline=Array.from({length:193},(_,i)=>({x:2.7*Math.cos(i*Math.PI/96),y:2.7*ratio*Math.sin(i*Math.PI/96)}));path(s,outline,'white',2,.6);
            if(variant===0){const q=pascalGeometry(phase,ratio,Number(ctx.values.offset),defect);error=q.error;
                q.lines.forEach((l,i)=>drawLine(l,colors[i%3],1.2,.55,`pascal-cross:${i%3}`));drawLine(q.line,'amber',3,1,'pascal-line');
                q.crossings.forEach((h,i)=>{const p=finitePoint(h),visible=!!p&&Math.abs(p.x)<4.1&&Math.abs(p.y)<3,at=visible?p!:{x:(q.points[i].x+q.points[(i+1)%6].x)/2,y:(q.points[i].y+q.points[(i+1)%6].y)/2};
                    observe(s,{id:`pascal-cross:${i}`,label:`第 ${i+1} 组对边交点${visible?'':'（画外或无穷远）'}`,at,formula:'Xᵢ=lᵢ×lᵢ₊₃ · XᵢᵀL=0',description:`来源是第 ${i+1} 和 ${i+4} 条对边。${visible?'观察柄位于真实交点。':'命中点放在实际源边中点，不把远处交点搬进来。'}${defect===0?'六点在同一椭圆上，才有共线结论。':'首点已经离开椭圆，按真实数据重新计算残差，不能继续宣称必然共线。'}`,readoutLabels:['归一化关系误差','成立条件偏离']},s.shapes.filter(shape=>shape.objectIds?.includes(`pascal-cross:${i}`)||shape.objectIds?.includes('pascal-line')));});
                for(const x of q.crossings){const p=finitePoint(x);if(p&&Math.abs(p.x)<4.1&&Math.abs(p.y)<3)body(s,p,.08,'amber');else outside++;}
                q.points.forEach((p,i)=>body(s,p,i===0?.085:.055,i===0?'amber':colors[i%3]));s.handles=[{id:'vertex',at:q.points[0],ink:'amber'}];
                s.readouts.push({label:'关系构造状态',value:Math.hypot(...q.line)>1e-8?'唯一有限或射影直线':'退化，不能唯一确定直线'});
            }else{const q=brianchonGeometry(phase,ratio,Number(ctx.values.offset),defect);error=q.error;
                q.tangents.forEach((l,i)=>drawLine(l,colors[i%3],1.2,.6,`brianchon-source:${i}`));q.diagonals.forEach((l,i)=>{const segment=drawLine(l,colors[i],2.2,.9,`brianchon-diagonal:${i}`);if(segment)observe(s,{id:`brianchon-diagonal:${i}`,label:`第 ${i+1} 组对顶点连线`,at:{x:(segment[0].x+segment[1].x)/2,y:(segment[0].y+segment[1].y)/2},formula:'Vᵢ=tᵢ×tᵢ₊₁ · dᵢ=Vᵢ×Vᵢ₊₃',description:`该线来自两对相邻支撑线的真实交点。${defect===0?'六条线全与同一椭圆相切，三条对角线才保证共点。':'第一条支撑线已平移，不再是椭圆切线；顶点和对角线全部重新求交，不能只移动标记。'}`,readoutLabels:['归一化关系误差','成立条件偏离']},s.shapes.filter(shape=>shape.objectIds?.includes(`brianchon-diagonal:${i}`)));});
                const point=finitePoint(q.point);if(point&&Math.abs(point.x)<4.1&&Math.abs(point.y)<3)body(s,point,.095,'amber');else outside++;
                q.vertices.forEach((v,i)=>{const p=finitePoint(v);if(p&&Math.abs(p.x)<4.1&&Math.abs(p.y)<3)body(s,p,.045,colors[i%3]);});
                body(s,q.points[0],.085,'amber');s.handles=[{id:'tangent',at:q.points[0],ink:'amber'}];
                s.readouts.push({label:'关系构造状态',value:Math.hypot(...q.point)>1e-8?'唯一有限或射影交点':'退化，不能唯一确定交点'});
            }
        }
        s.readouts=[{label:variant===2?'闭合缺口':'归一化关系误差',value:error.toExponential(3)},{label:'画外或无穷交点',value:String(outside)},{label:'构型相位',value:`${phase.toFixed(3)} τ`},...s.readouts,
            ...(variant<2?[{label:'成立条件偏离',value:defect.toFixed(3)}]:[])];
        if(variant<2&&defect!==0){s.formula=`成立条件已破坏 · 实际${variant===0?'共线':'共点'}残差 ${error.toExponential(3)}`;s.note+=' · 非零偏离是明确的数学反例，不是测量噪声。';}
        const detail=scene('单位圆构型','', '',[-1.6,1.6,-1.6,1.6]);circle(detail,{x:0,y:0},1,'white',.5);
        if(variant===2){const q=ponceletGeometry(Number(ctx.values.count),phase,ratio,Number(ctx.values.perturb));circle(detail,{x:0,y:0},q.rho,'purple',.8);
            path(detail,q.base,'cyan',1.5,.9);q.base.forEach(p=>body(detail,p,.035,'amber'));path(detail,[q.base[0],q.base[q.base.length-1]],'coral',3,.95);
            detail.caption='射影前的切线步进 · 末点未强制闭合';
        }else{const q=variant===0?pascalGeometry(phase,ratio,Number(ctx.values.offset),defect):brianchonGeometry(phase,ratio,Number(ctx.values.offset),defect),points=q.points.map(p=>({x:p.x/2.7,y:p.y/(2.7*ratio)}));
            points.forEach((p,i)=>body(detail,p,.04,colors[i%3]));
            if(variant===0)for(let i=0;i<6;i++)path(detail,[points[i],points[(i+1)%6]],colors[i%3],1.3,.8);
            else for(let i=0;i<6;i++){const t=q.tangents[i],x=t[0]*2.7,y=t[1]*2.7*ratio,n=x*x+y*y,line=plotLine({x:-t[2]*x/n,y:-t[2]*y/n},{x:-y,y:x},detail.bounds);if(line)path(detail,line,colors[i%3],1.2,.8);}
            detail.caption=defect===0?'同一六点/支撑线的单位圆坐标 · 点线关联保留':'单位圆坐标中也保留真实偏离，不悄悄恢复成立条件';
        }
        s.detail=detail;return s;
    },
})).map(porismInquirySpec);
