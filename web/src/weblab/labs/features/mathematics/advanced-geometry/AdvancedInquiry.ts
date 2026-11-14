import type {ParametricStudioSpec,StudioContext} from '../../../templates/ParametricStudioSpec';
import {body,label,path,vector,type ExperimentScene,type Point} from '../../../animation/ExperimentScene';
import {constructionLine} from '../../../animation/PlotConstruction';
import {observe} from '../../../ui/experiment/ObservationFocus';
import {ellipseAxes} from '../ellipse-studio/EllipseGeometry';
import {ellipseProbeAngle} from '../ellipse-studio/EllipseInquiry';
import {conicPolar,conjugateDiameters,involute,causticParameter} from './AdvancedGeometry';
import {confocalOrbit} from './BilliardEnsemble';

const supported=new Set(['circle-polar-duality','ellipse-polar-duality','ellipse-conjugate-diameters','ellipse-confocal-billiard','circle-involute-unwinding']);
const visible=(s:ExperimentScene,p:Point)=>p.x>=s.bounds[0]&&p.x<=s.bounds[1]&&p.y>=s.bounds[2]&&p.y<=s.bounds[3];
/** A real point Q on P's polar. Symmetry is algebraic incidence, not an independently animated line. */
export function polarWitness(a:number,b:number,p:Point,offset:number){
    const polar=conicPolar(a,b,p);if(!polar.foot)return null;
    const n=Math.hypot(polar.direction.x,polar.direction.y),q={x:polar.foot.x+offset*polar.direction.x/n,y:polar.foot.y+offset*polar.direction.y/n},reciprocal=conicPolar(a,b,q);
    return{q,reciprocal,forward:polar.normal.x*q.x+polar.normal.y*q.y-1,reverse:reciprocal.normal.x*p.x+reciprocal.normal.y*p.y-1};
}
export function unwindingAngle(c:StudioContext):number{return c.values.unwindAutomatic===false?Number(c.values.unwindAngle??0):.15+4.05*(1+Math.sin(.5*c.time))/2;}
export function conjugateOffset(c:StudioContext):number{return c.values.conjugateAutomatic===false?Number(c.values.chordPosition??.3):.62*Math.sin(.37*c.time);}
/** Inspect a fixed, explicitly previewed collision. This does not stop or retime the flying ensemble. */
export function billiardCollision(c:StudioContext){
    const {a,b}=ellipseAxes(Number(c.values.eccentricity)),branch=String(c.values.causticBranch??'ellipse'),f=Number(c.values.caustic),
        lambda=branch==='critical'?b*b:branch==='hyperbola'?b*b+(a*a-b*b)*f:b*b*f,count=Math.round(Number(c.values.orbits??6)),selected=Math.max(0,Math.min(count-1,Math.round(Number(c.values.selectedOrbit??0)))),
        gap=lambda>b*b?Math.acos(Math.sqrt(Math.min(1,(lambda-b*b)/(a*a-b*b))))*.8:Math.PI,angle=Math.PI/2+(selected/(count-1)-.5)*gap*1.8,
        key=`${a}/${b}/${lambda}/${angle}`,build=()=>confocalOrbit(a,b,lambda,angle,26),orbit=c.session?c.session.memo('collision-inquiry',key,build):build(),index=Math.max(1,Math.min(24,Math.round(Number(c.values.collisionIndex??1)))),
        before=orbit.points[index-1],p=orbit.points[index],after=orbit.points[index+1],dl=Math.hypot(p.x-before.x,p.y-before.y),dr=Math.hypot(after.x-p.x,after.y-p.y),
        incoming={x:(p.x-before.x)/dl,y:(p.y-before.y)/dl},outgoing={x:(after.x-p.x)/dr,y:(after.y-p.y)/dr},nx=p.x/(a*a),ny=p.y/(b*b),length=Math.hypot(nx,ny),normal={x:nx/length,y:ny/length},dot=incoming.x*normal.x+incoming.y*normal.y,
        reflected={x:incoming.x-2*dot*normal.x,y:incoming.y-2*dot*normal.y};
    return{a,b,lambda,index,p,before,after,incoming,outgoing,normal,angle,orbit,error:Math.hypot(reflected.x-outgoing.x,reflected.y-outgoing.y),
        beforeLambda:causticParameter(a,b,p,incoming),afterLambda:causticParameter(a,b,p,outgoing)};
}

export function advancedInquirySpec(spec:ParametricStudioSpec):ParametricStudioSpec{
    if(!supported.has(spec.id))return spec;
    const polar=spec.id.endsWith('polar-duality'),conjugate=spec.id==='ellipse-conjugate-diameters',billiard=spec.id==='ellipse-confocal-billiard';
    const additions=polar?[{kind:'number' as const,key:'polarWitnessOffset',label:'极线上 Q 的有向位置',defaultValue:.6,minimum:-1.5,maximum:1.5,step:.01,decimals:2}]:
        conjugate?[{kind:'toggle' as const,key:'ellipseProbeAutomatic',label:'共轭直径自动转动',defaultValue:true},
            {kind:'number' as const,key:'ellipseProbeAngle',label:'共轭直径参数角',defaultValue:0,minimum:0,maximum:360,step:.1,decimals:1,unit:'°'},
            {kind:'toggle' as const,key:'conjugateAutomatic',label:'平行弦自动往复',defaultValue:true},
            {kind:'number' as const,key:'chordPosition',label:'弦中点位置 k',defaultValue:.3,minimum:-1,maximum:1,step:.01,decimals:2}]:
        billiard?[{kind:'toggle' as const,key:'inspectCollision',label:'展开一次真实反射',defaultValue:false},
            {kind:'number' as const,key:'collisionIndex',label:'预演轨道中的第几次反射',defaultValue:1,minimum:1,maximum:24,step:1,decimals:0}]:
        [{kind:'toggle' as const,key:'unwindAutomatic',label:'绳端自动放收',defaultValue:true},
            {kind:'number' as const,key:'unwindAngle',label:'展开角 t',defaultValue:0,minimum:0,maximum:4.25,step:.01,decimals:2,unit:'rad'}];
    const title=polar?'用一条极线检验互反关系':conjugate?'非垂直直径仍保持共轭':billiard?'反射前后保留同一个焦散':'找到放绳起点的真实奇异性';
    const description=polar?'固定 P，移动极线上的 Q，核验 P 同时位于 Q 的极线上。中心的极线在无穷远，不能用于有限点任务。':
        conjugate?'固定直径和弦，将椭圆调扁并令两直径的点积明显非零；弦中点仍在 OP 上，行列式仍为 ab。':
        billiard?'打开反射检查并选择双曲焦散，核对同一个预演碰撞前后的法向反射及 λ；飞行示踪继续按自己的真实弧长推进。':
        '将展开角固定在 0。此时笔尖与接触点重合、绳长为零，参数速度也为零；曲率没有有限值，不用零曲率冒充。';
    return{...spec,schema:[...spec.schema,...additions],
        parameters:{...spec.parameters,common:polar?['automatic','polarWitnessOffset','speed']:conjugate?['ellipseProbeAutomatic','conjugateAutomatic','chordPosition']:billiard?['causticBranch','inspectCollision','collisionIndex']:['unwindAutomatic','unwindAngle','radius'],
            help:{...spec.parameters.help,polarWitnessOffset:{hint:'Q 由 P 的真实极线构造；绿色线为 Q 的极线，必须回到 P，不是第二条任意摆线',rangeLabels:['沿极线反向','沿极线正向']},
                ellipseProbeAutomatic:{hint:'关闭或拖动 P 后保持直径方向；不会暗中冻结平行弦的独立往复'},ellipseProbeAngle:{hint:'单位圆参数角，按实际椭圆坐标投影拖动；与其他已接入的椭圆 Tab 共享',rangeLabels:['正长轴端','整圈回到起点']},
                conjugateAutomatic:{hint:'关闭后保留弦的有向中点位置 k；到 |k|=1 时弦真实缩成一个点'},chordPosition:{hint:'M=kP，弦端点为 kP±√(1−k²)Q；拖动白中点也会关闭弦巡游',rangeLabels:['负端退化','正端退化']},
                inspectCollision:{hint:'显示所选初值的预演反射点、单位来向/去向和法线；不把预演点假称当前小球'},collisionIndex:{hint:'从同一个初值逐次求交与反射；序号只指所选轨道的预演碰撞',rangeLabels:['第 1 次','第 24 次']},
                unwindAutomatic:{hint:'关闭后保持真实展开角；可以直接抓住接触点改变角度'},unwindAngle:{hint:'0 是零绳长和零参数速度的起点，曲率没有有限值；不夹成非零展开角',rangeLabels:['绳未展开','展开 4.25 弧度']}}},
        changed:(key,c)=>({...spec.changed?.(key,c),...(key==='poleX'||key==='poleY'?{automatic:false}:key==='ellipseProbeAngle'?{ellipseProbeAutomatic:false}:key==='chordPosition'?{conjugateAutomatic:false}:key==='unwindAngle'?{unwindAutomatic:false}:key==='orbits'?{selectedOrbit:Math.min(Number(c.values.selectedOrbit),Number(c.values.orbits)-1)}:{})}),
        actions:[...(spec.actions??[]),...(polar?[{id:'PolarBoundary',label:'定位边界切线',run:(c:StudioContext)=>{const {a}=spec.id==='circle-polar-duality'?{a:2}:ellipseAxes(Number(c.values.eccentricity));return{automatic:false,poleX:a,poleY:0};}},
            {id:'PolarCenter',label:'检验中心退化',run:()=>({automatic:false,poleX:0,poleY:0})}]:billiard?[{id:'NextCollision',label:'检查下一次反射',run:(c:StudioContext)=>({inspectCollision:true,collisionIndex:Math.round(Number(c.values.collisionIndex??1))%24+1})}]:
            conjugate?[{id:'CollapseChord',label:'将弦缩到切点',run:()=>({conjugateAutomatic:false,chordPosition:1})}]:[{id:'UnwindingStart',label:'定位零绳长起点',run:()=>({unwindAutomatic:false,unwindAngle:0})}])],
        drag:billiard?spec.drag:(id,p,c)=>{if(conjugate&&id==='EllipseProbe'){const {a,b}=ellipseAxes(Number(c.values.eccentricity));return{ellipseProbeAutomatic:false,ellipseProbeAngle:((Math.atan2(p.y/b,p.x/a)*180/Math.PI)%360+360)%360};}
            if(conjugate&&id==='ConjugateMidpoint'){const {a,b}=ellipseAxes(Number(c.values.eccentricity)),q=conjugateDiameters(a,b,ellipseProbeAngle(c));return{conjugateAutomatic:false,chordPosition:Math.max(-1,Math.min(1,(p.x*q.p.x+p.y*q.p.y)/(q.p.x*q.p.x+q.p.y*q.p.y)))};}
            if(!polar&&!conjugate&&!billiard&&id==='UnwindContact'){const t=Math.atan2(p.y,p.x);return{unwindAutomatic:false,unwindAngle:Math.max(0,Math.min(4.25,t<0?t+2*Math.PI:t))};}return spec.drag?.(id,p,c)??{};},
        frame:c=>{const s=spec.frame(c);
            if(polar){const P=s.handles?.find(h=>h.id==='pole')?.at;if(P){const {a,b}=spec.id==='circle-polar-duality'?{a:2,b:2}:ellipseAxes(Number(c.values.eccentricity)),w=polarWitness(a,b,P,Number(c.values.polarWitnessOffset??.6));
                if(w){const begin=s.shapes.length;if(w.reciprocal.foot)constructionLine(s,w.reciprocal.foot,w.reciprocal.direction,'cyan',.85,2.2);
                    if(visible(s,w.q)){body(s,w.q,.08,'cyan');label(s,'Q',w.q,'cyan',15,16);}
                    s.readouts.push({label:'Q 在 P 极线上残差',value:Math.abs(w.forward).toExponential(2)},{label:'P 在 Q 极线上残差',value:Math.abs(w.reverse).toExponential(2)});
                    if(visible(s,w.q))observe(s,{id:'polar-witness',label:'Q 的极线经过 P',at:w.q,formula:'PᵀA Q=1 ⇔ QᵀA P=1',description:'Q 不是独立动画点，它来自 P 的极线。对称二次型保证互反关联；Q 在画外时不将它搬回可见区域。',readoutLabels:['Q 在 P 极线上残差','P 在 Q 极线上残差']},s.shapes.slice(begin));
                }else s.readouts.push({label:'互反关联',value:'P=O，无有限 Q'});}}
            else if(billiard&&c.values.inspectCollision===true&&c.values.ensemble!==false){const q=billiardCollision(c),begin=s.shapes.length;
                path(s,[q.before,q.p,q.after],'white',2,.8);vector(s,q.p,{x:q.p.x-q.incoming.x*.6,y:q.p.y-q.incoming.y*.6},'purple');vector(s,q.p,{x:q.p.x+q.outgoing.x*.6,y:q.p.y+q.outgoing.y*.6},'amber');
                vector(s,q.p,{x:q.p.x-q.normal.x*.45,y:q.p.y-q.normal.y*.45},'coral');body(s,q.p,.08,'white');label(s,`预演反射 ${q.index}`,q.p,'white',15,-18);
                s.readouts.push({label:'所检反射方向误差',value:q.error.toExponential(2)},{label:'所检反射 λ 变化',value:Math.abs(q.beforeLambda-q.afterLambda).toExponential(2)});
                observe(s,{id:'billiard-collision',label:`所选轨道预演第 ${q.index} 次反射`,at:q.p,formula:'v出=v入−2(v入·n)n',description:`白点为预演碰撞而非当前示踪球；λ入=${q.beforeLambda.toFixed(6)}，λ出=${q.afterLambda.toFixed(6)}。紫箭头由碰撞点指回来路，金箭头指出路，红线为内法线。`,readoutLabels:['所检反射方向误差','所检反射 λ 变化','焦散参数 λ']},s.shapes.slice(begin));}
            return s;},
        tasks:[...(spec.tasks??[]),{id:`${spec.id}:inquiry`,label:title,description,sample:c=>{let pass=false,summary=title;
            if(polar){if(c.values.automatic!==false)return{status:'available',progress:0,summary:'先固定 P，避免自动构造替你完成'};const {a,b}=spec.id==='circle-polar-duality'?{a:2,b:2}:ellipseAxes(Number(c.values.eccentricity)),P={x:Number(c.values.poleX),y:Number(c.values.poleY)},q=polarWitness(a,b,P,Number(c.values.polarWitnessOffset));
                pass=!!q&&Math.abs(Number(c.values.polarWitnessOffset))>=.5&&Math.abs(q.forward)<1e-8&&Math.abs(q.reverse)<1e-8;summary=q?`两侧关联残差 ${Math.abs(q.forward).toExponential(2)} / ${Math.abs(q.reverse).toExponential(2)}`:'中心无有限互反点，不能完成有限点任务';}
            else if(conjugate){const {a,b}=ellipseAxes(Number(c.values.eccentricity)),q=conjugateDiameters(a,b,ellipseProbeAngle(c),conjugateOffset(c)),dot=q.p.x*q.q.x+q.p.y*q.q.y,error=Math.abs(q.midpoint.x*q.p.y-q.midpoint.y*q.p.x);pass=c.values.ellipseProbeAutomatic===false&&c.values.conjugateAutomatic===false&&Math.abs(dot)>.5&&Math.abs(conjugateOffset(c))<.9&&error<1e-8&&Math.abs(q.determinant-a*b)<1e-8;summary=`P·Q=${dot.toFixed(4)}；中点共线误差 ${error.toExponential(2)}；det=${q.determinant.toFixed(5)}`;}
            else if(billiard){const q=billiardCollision(c);pass=c.values.inspectCollision===true&&c.values.ensemble!==false&&c.values.causticBranch==='hyperbola'&&q.error<1e-8&&Math.abs(q.beforeLambda-q.lambda)<1e-8&&Math.abs(q.afterLambda-q.lambda)<1e-8;summary=`λ=${q.lambda.toFixed(5)}；反射误差 ${q.error.toExponential(2)}；并非轨道相互碰撞`;}
            else{const r=Number(c.values.radius),t=unwindingAngle(c),q=involute(r,t);pass=c.values.unwindAutomatic===false&&t===0&&q.length===0&&q.point.x===q.contact.x&&q.point.y===q.contact.y;summary=`t=${t.toFixed(3)}；参数速度 rt=${(r*t).toFixed(5)}；曲率 ${t>0?(1/(r*t)).toFixed(4):'无有限值'}`;}
            return{status:pass?'passed':'running',progress:pass?1:0,summary};}}]};
}
