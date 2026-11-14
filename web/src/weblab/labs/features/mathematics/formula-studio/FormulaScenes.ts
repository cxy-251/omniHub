import { body,circle,fixed,label,path,polygon,scene,vector,type ExperimentScene,type Ink,type Point } from '../../../animation/ExperimentScene';
import { sampleCurve,TAU } from '../../../animation/CurveSampling';
import type { StudioContext } from '../../../templates/ParametricStudioSpec';
import { approximateOutline,fourierChain,fourierPoint,outlinePoint,presetOutline,transformOutline,editFourier,type FourierApproximation,type FourierOutline } from './FourierGeometry';
import { resampleClosedCurve,normalizeOutline } from '../../../animation/CurveSampling';
import { rosePoint,superellipsePoint,roseSweptArea,superellipseNormal } from './FormulaGeometry';
import { observationCloud } from '../../../ui/experiment/ObservationPlots';
import { quantityBars } from '../../../ui/experiment/RelationDiagrams';
import { analyticSignals } from '../analysis/MathObservations';
import {curvePhase,curveProgress} from '../analysis/CurveInquiry';
import {observe} from '../../../ui/experiment/ObservationFocus';

const presetTransforms=new Map<string,FourierOutline>(),customTransforms=new WeakMap<readonly Point[],FourierOutline>();
const approximations=new Map<FourierOutline,Map<number,FourierApproximation>>();
export function fourierData(c:StudioContext):FourierApproximation{
    const key=String(c.values.outlinePreset),index=Math.min(Math.max(0,Number(c.values.stroke??0)),Math.max(0,(c.outlines?.length??1)-1)),custom=key==='custom'?(c.outlines?.[index]??c.outline):undefined;
    let transformed=custom?customTransforms.get(custom):presetTransforms.get(key);
    if(!transformed){transformed=transformOutline(custom??presetOutline(key),!!custom);if(custom)customTransforms.set(custom,transformed);else presetTransforms.set(key,transformed);}
    const editKey=`${key}/${index}/${c.session?.revision}/${c.values.order}/${c.values.frequency}/${c.values.gain}/${c.values.phase}/${c.values.morph}/${c.values.morphTarget}`;
    const create=()=>{
        let value=transformed!;const amount=Number(c.values.morph??0),target=String(c.values.morphTarget??'none');
        if(amount>0&&target!=='none'){
            const original=normalizeOutline(value.source),other=normalizeOutline(presetOutline(target));
            const signed=(ps:readonly Point[])=>ps.reduce((v,p,i)=>{const q=ps[(i+1)%ps.length];return v+p.x*q.y-p.y*q.x;},0);
            if(signed(original)*signed(other)<0)other.reverse();
            let best=0,error=Infinity;for(let shift=0;shift<256;shift++){let sum=0;for(let i=0;i<256;i++)sum+=(original[i].x-other[(i+shift)%256].x)**2+(original[i].y-other[(i+shift)%256].y)**2;if(sum<error){error=sum;best=shift;}}
            const aligned=transformOutline(other.map((_,i)=>other[(i+best)%256]),true),base=transformOutline(original,true),terms=base.terms.map(term=>{
                const b=aligned.terms.find(q=>q.frequency===term.frequency)!,real=term.real*(1-amount)+b.real*amount,imaginary=term.imaginary*(1-amount)+b.imaginary*amount;
                return{...term,real,imaginary,amplitude:Math.hypot(real,imaginary)};});
            const source=original.map((p,i)=>({x:p.x*(1-amount)+other[(i+best)%256].x*amount,y:p.y*(1-amount)+other[(i+best)%256].y*amount}));
            terms.sort((a,b)=>b.amplitude-a.amplitude);value={source,center:{x:0,y:0},terms};
        }
        return editFourier(value,Number(c.values.frequency??1),Number(c.values.gain??1),Number(c.values.phase??0),String(c.values.order??'amplitude'));
    };
    if(c.session)transformed=c.session.memo('fourier-edit',editKey+`/${transformed.source[0].x}/${transformed.source[0].y}`,create);
    else transformed=create();
    let cache=approximations.get(transformed);
    if(!cache){if(approximations.size>10)approximations.clear();cache=new Map();approximations.set(transformed,cache);}
    const count=Number(c.values.terms);let data=cache.get(count);
    if(!data){data=approximateOutline(transformed,count);if(cache.size>=12)cache.clear();cache.set(count,data);}return data;
}
export function fourierScene(c:StudioContext):ExperimentScene{
    const data=fourierData(c),count=data.terms.length,t=curvePhase(c,.65),chain=fourierChain(data.outline,count,t),pen=chain[chain.length-1];
    const s=scene('让一组转轮，重建任意闭合轮廓','z(θ) ≈ c₀ + Σ cₖeⁱᵏᶿ · 系数来自轮廓的离散傅里叶变换',
        '白线是等弧长采样的原轮廓，青线是有限转轮的重建。尖角会有逼近误差；在下方画自己的闭合轮廓。',data.bounds);
    const target=[...data.outline.source,data.outline.source[0]];
    path(s,target,'white',1.3,.28);
    if(c.values.compareTerms===true)for(const budget of [8,24,64])if(budget!==count){
        const preview=c.session?.memo(`fourier-budget-${budget}`,`${data.outline.terms.map(t=>t.real+','+t.imaginary).join(';')}`,()=>approximateOutline(data.outline,budget))??approximateOutline(data.outline,budget);
        path(s,preview.curve,budget===8?'purple':budget===24?'coral':'white',1,.25);
    }
    if(c.values.outlinePreset==='custom'&&c.outlines?.length){
        const active=Math.min(Number(c.values.stroke??0),c.outlines.length-1);
        c.outlines.forEach((outline,i)=>{if(i===active)return;let transformed=customTransforms.get(outline);if(!transformed){transformed=transformOutline(outline,true);customTransforms.set(outline,transformed);}
            const q=transformed,curve=c.session?.memo(`fourier-contour-${i}`,`${outline.length}/${outline[0].x}/${outline[0].y}/${count}`,()=>sampleCurve(t=>fourierPoint(q,count,t),360))??sampleCurve(t=>fourierPoint(q,count,t),360);
            path(s,curve,i%2?'purple':'cyan',2,.65);body(s,fourierPoint(q,count,t),.045,'amber');
            for(const p of outline){s.bounds[0]=Math.min(s.bounds[0],p.x-.3);s.bounds[1]=Math.max(s.bounds[1],p.x+.3);s.bounds[2]=Math.min(s.bounds[2],p.y-.3);s.bounds[3]=Math.max(s.bounds[3],p.y+.3);}
        });
    }
    if(c.values.showHistory){path(s,data.curve,'cyan',2.1,.65,false,true);
        path(s,sampleCurve(q=>fourierPoint(data.outline,count,q),120,t-.7,t),'amber',3.6,1,true,true);}
    const inks:Ink[]=['purple','cyan','amber'];
    data.terms.forEach((term,i)=>{
        const selected=term.frequency===Number(c.values.frequency??1),ink:Ink=selected?'amber':inks[i%3];if(c.values.showGuides&&term.amplitude>.025)circle(s,chain[i],term.amplitude,ink,selected?.65:.2);
        path(s,[chain[i],chain[i+1]],ink,i<4?2:1.2,i<8?.9:.6);
        if(selected)observe(s,{id:'fourier-selected-coefficient',label:`保留的旋转项 k=${term.frequency}`,at:chain[i+1],formula:'cₖeⁱᵏᶿ · |vₖ|=|cₖ|',description:`此向量振幅 ${term.amplitude.toFixed(6)}、有符号角频率 ${term.frequency}；所选系数 ${data.errorBudget.byFrequency.find(q=>q.frequency===term.frequency)?.error.toExponential(3)} 为它对离散均方误差的贡献。`,readoutLabels:['改写保留项的均方误差','Parseval 总误差']},[s.shapes[s.shapes.length-1]]);
        if(i<4)body(s,chain[i],.035,ink);
    });
    for(let i=0;i<data.curve.length-1;i+=12){const p=data.curve[i],target=outlinePoint(data.outline,TAU*i/(data.curve.length-1)),error=Math.hypot(p.x-target.x,p.y-target.y);
        if(error>.015)path(s,[p,target],error>.2?'coral':'amber',1,.45);}
    body(s,pen,.095,'coral');body(s,data.outline.center,.035,'white');
    if(c.values.showGuides){const target=outlinePoint(data.outline,t);path(s,[pen,target],'white',1.4,.85);body(s,target,.045,'white');}
    const included=new Set(data.terms.map(term=>term.frequency)),maximum=data.outline.terms[0].amplitude;
    const groups=[[],[]] as Point[][];
    data.outline.terms.forEach(term=>{if(term.amplitude/maximum>=1e-6)groups[included.has(term.frequency)?0:1].push({x:term.frequency,y:Math.log10(term.amplitude/maximum)});});
    const detail=observationCloud('旋转向量的离散幅谱',[-132,132,-6.3,.35],'频率 k','log₁₀ |cₖ|/Amax',
        [{points:groups[0],ink:'cyan'},{points:groups[1],ink:'muted',opacity:.35}]);
    groups.forEach((points,i)=>points.forEach(p=>path(detail,[{x:p.x,y:-6},p],i?'muted':'cyan',.8,i?.22:.7)));
    detail.caption='离散幅谱 · 青=保留，灰=舍弃，低于 10⁻⁶ 略去';s.detail=detail;
    s.readouts=[{label:'旋转向量数',value:String(count)},{label:'轮廓采样点',value:String(data.outline.source.length)},
        {label:'均方根误差',value:data.rms.toExponential(2)},{label:'最大采样误差',value:data.maximum.toExponential(2)},
        {label:'实际最高频率',value:String(Math.max(...data.terms.map(q=>Math.abs(q.frequency))))},
        {label:'省略项的均方误差',value:data.errorBudget.omitted.toExponential(3)},{label:'改写保留项的均方误差',value:data.errorBudget.edited.toExponential(3)},
        {label:'Parseval 总误差',value:data.errorBudget.total.toExponential(3)}];
    s.handles=[{id:'CurveProbe',at:pen,ink:'coral'}];
    observe(s,{id:'fourier-pen',label:'有限旋转项之和与原离散轮廓',at:pen,formula:'MSE=Σ|c目标−c重建|² · RMS=√MSE',description:`省略项 ${data.errorBudget.omitted.toExponential(3)}，改写保留项 ${data.errorBudget.edited.toExponential(3)}，平移项 ${data.errorBudget.translation.toExponential(3)}。总量与逐点计算 RMS² 独立一致；改过系数后，增加项数不能自动消除改写误差。`,readoutLabels:['均方根误差','省略项的均方误差','改写保留项的均方误差','Parseval 总误差']},[]);return s;
}
export function roseScene(c:StudioContext):ExperimentScene{
    const n=Number(c.values.petals),t=curvePhase(c,.75),pen=rosePoint(n,t),r=2.5*Math.cos(n*t);
    const s=scene('一个半径函数，展开整朵玫瑰','r = R cos(nθ) · x = r cos θ · y = r sin θ',
        '半径允许为负，点会落到相反射线上。整数 n 为奇数时 n 瓣，为偶数时 2n 瓣；运动与公式保持一致。',[-3.15,3.15,-3.15,3.15]);
    if(c.values.showGuides){for(const radius of [.833,1.667,2.5])circle(s,{x:0,y:0},radius,'muted',.17);
        for(let i=0;i<12;i++){const a=i*TAU/12;path(s,[{x:0,y:0},{x:2.75*Math.cos(a),y:2.75*Math.sin(a)}],'muted',.8,.2);}}
    const curve=sampleCurve(q=>rosePoint(n,q),960);
    polygon(s,curve,'cyan',.035);path(s,curve,'cyan',1.6,.5,false,true);
    if(c.values.showHistory)path(s,sampleCurve(q=>rosePoint(n,q),220,t-1.2,t),'amber',3.3,1,true,true);
    const direction={x:2.8*Math.cos(t),y:2.8*Math.sin(t)};
    path(s,[{x:-direction.x,y:-direction.y},direction],'purple',1.2,.35);vector(s,{x:0,y:0},pen,r>=0?'purple':'coral');body(s,pen,.1,'coral');body(s,{x:0,y:0},.035,'white');
    const phase=curveProgress(c,.75)*TAU,half=Math.PI/(2*n),petalCenter=Math.round(phase/(2*half))*2*half;
    polygon(s,[{x:0,y:0},...sampleCurve(q=>rosePoint(n,q),64,petalCenter-half,petalCenter+half)],'purple',.1);const petal=s.shapes[s.shapes.length-1];
    s.detail=analyticSignals(`rose:${n}`,[0,TAU],phase,[
        {label:'有符号 r',ink:'purple',minimum:-2.7,maximum:2.7,sample:q=>2.5*Math.cos(n*q)},
        {label:'参数扫面积',ink:'amber',minimum:0,maximum:Math.PI*2.5**2/2*1.05,
            sample:q=>2.5**2*(q/4+Math.sin(2*n*q)/(8*n))}],
        '同一 θ · 面积按 ½∫r²dθ 累计，重叠部分可重复计');
    s.readouts=[{label:'花瓣数',value:String(n%2?n:2*n)},{label:'公式中的 n',value:String(n)},
        {label:'当前半径 r',value:fixed(r)},{label:'当前参数角',value:`${fixed(phase*180/Math.PI,1)}°`},
        {label:'当前位置',value:`${fixed(pen.x,2)}, ${fixed(pen.y,2)}`},
        {label:'本参数周扫面积',value:roseSweptArea(n,phase).toFixed(5)},{label:'去重花瓣总面积',value:((n%2?1:2)*Math.PI*2.5**2/4).toFixed(5)}];
    s.handles=[{id:'CurveProbe',at:pen,ink:'coral'}];
    observe(s,{id:'rose-radius',label:r<0?'负半径位于反向射线':'当前有符号半径',at:pen,formula:'r=R cos(nθ) · r<0 ⇒ 位于 θ+π 的射线',description:`r=${r.toFixed(5)}；花瓣数 ${n%2?n:2*n}。奇数 n 的最小描线周为 π，参数走 2π 会重描，不是面积凭空翻倍。`,readoutLabels:['当前半径 r','本参数周扫面积','去重花瓣总面积']},[]);
    observe(s,{id:'rose-petal',label:'一片真实花瓣的面积贡献',at:rosePoint(n,petalCenter),formula:'S单瓣=R²π/(4n)',description:`此瓣由两个相邻半径零点围成，面积 ${(2.5**2*Math.PI/(4*n)).toFixed(6)}。参数扫面积累加每次经过，去重总量只计每片一次。`,readoutLabels:['花瓣数','去重花瓣总面积']},[petal]);return s;
}
export function superellipseScene(c:StudioContext):ExperimentScene{
    const p=Number(c.values.power),a=2.6,b=a*Number(c.values.ratio),t=curvePhase(c,.75),fn=(q:number)=>superellipsePoint(a,b,p,q),pen=fn(t);
    const s=scene('同一个方程，变出四种轮廓','|x/a|ᵖ + |y/b|ᵖ = 1 · x = a sgn(cosθ)|cosθ|²ᐟᵖ',
        'p=1 是菱形，p=2 是椭圆，p>2 逐渐接近圆角矩形；0<p<1 形成内凹轮廓。描绘点始终满足当前方程。',[-3.25,3.25,-3.05,3.05]);
    const curve=sampleCurve(fn,960);polygon(s,curve,'cyan',.055);
    if(c.values.showGuides){path(s,[{x:-a,y:-b},{x:a,y:-b},{x:a,y:b},{x:-a,y:b},{x:-a,y:-b}],'muted',1,.35);
        path(s,[{x:-3,y:0},{x:3,y:0}],'muted',1,.25);path(s,[{x:0,y:-2.8},{x:0,y:2.8}],'muted',1,.25);
        path(s,[{x:pen.x,y:0},pen,{x:0,y:pen.y}],'purple',1.4,.6);}
    path(s,curve,'cyan',2.4,.8,false,true);
    if(c.values.showHistory)path(s,sampleCurve(fn,160,t-1,t),'amber',3.7,1,true,true);
    body(s,pen,.11,'coral');body(s,{x:0,y:0},.035,'white');
    const horizontal=Math.abs(pen.x/a)**p,vertical=Math.abs(pen.y/b)**p;
    const normal=superellipseNormal(a,b,p,pen),axis=pen.x===0||pen.y===0;
    if(c.values.showGuides&&normal){vector(s,pen,{x:pen.x-.5*normal.x,y:pen.y-.5*normal.y},'purple');path(s,[{x:pen.x+.45*normal.y,y:pen.y-.45*normal.x},{x:pen.x-.45*normal.y,y:pen.y+.45*normal.x}],'white',1.6,.7);}
    s.detail=quantityBars([{label:'横项',value:horizontal,ink:'purple'},{label:'纵项',value:vertical,ink:'amber'},
        {label:'合计',value:horizontal+vertical,ink:'white',segments:[{value:horizontal,ink:'purple'},{value:vertical,ink:'amber'}]}],
        [0,1.000001],'同一无量纲刻度 · |x/a|ᵖ+|y/b|ᵖ=1');
    s.readouts=[{label:'形状指数 p',value:fixed(p,2)},{label:'方程残差',value:Math.abs(Math.abs(pen.x/a)**p+Math.abs(pen.y/b)**p-1).toExponential(1)},
        {label:'半轴 a / b',value:`${fixed(a,2)} / ${fixed(b,2)}`},{label:'轮廓类型',value:p<1?'内凹':p===1?'菱形':p===2?'椭圆':'外凸圆角'},
        {label:'当前位置',value:`${fixed(pen.x,2)}, ${fixed(pen.y,2)}`},
        {label:'当前点几何类型',value:axis&&p<1?'内凹轴端尖点':axis&&p===1?'菱形折角':'光滑局部点'}];
    s.handles=[{id:'CurveProbe',at:pen,ink:'coral'}];
    observe(s,{id:'superellipse-probe',label:'同一隐式方程的局部几何',at:pen,formula:'F=|x/a|ᵖ+|y/b|ᵖ−1 · n∥∇F',description:normal?'当前法线由真实隐式梯度给出，不由轨迹折线拟合；参数角均匀并不保证弧长速度均匀。':p<1?'轴端是内凹尖点，常规光滑曲率没有有限定义；此处不画假的法向或密切圆。':'p=1 的轴端是折角，没有唯一切线；不能沿用相邻直线的法向冒充唯一值。',readoutLabels:['形状指数 p','方程残差','当前点几何类型']},[]);return s;
}
