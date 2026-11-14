import type {ParametricStudioSpec,StudioContext} from '../../../templates/ParametricStudioSpec';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import {pascalGeometry,brianchonGeometry,ponceletGeometry} from './ConicPorismModel';
export function porismPhase(c:StudioContext):number{return c.values.porismAutomatic===false?Number(c.values.porismPhase??0):c.time;}
export function porismInquirySpec(spec:ParametricStudioSpec,variant:number):ParametricStudioSpec{
    return{...spec,schema:[...spec.schema,{kind:'toggle',key:'porismAutomatic',label:'构型相位自动巡游',defaultValue:true},
        {kind:'number',key:'porismPhase',label:'固定构型相位 τ',defaultValue:0,minimum:0,maximum:30,step:.001,decimals:3},
        ...(variant<2?[{kind:'number' as const,key:'premiseDefect',label:variant===0?'首顶点离开椭圆的比例':'首条切线的支撑偏移',defaultValue:0,minimum:-.25,maximum:.25,step:.005,decimals:3}]:
            [{kind:'number' as const,key:'porismStep',label:'观察第几条真实切边',defaultValue:1,minimum:1,maximum:9,step:1,decimals:0}])],
        presentation:{...spec.presentation,title:variant===0?'同属圆锥，才有隐藏的共线关系':variant===1?'同切圆锥，才锁定一个交点':spec.presentation.title,
            subtitle:variant<2?'固定构型，再打破一个成立条件；观察定理与真实反例。':spec.presentation.subtitle},
        parameters:{...spec.parameters,common:variant<2?['ratio','premiseDefect','porismAutomatic']:['count','perturb','porismStep'],help:{...spec.parameters.help,
            porismAutomatic:{hint:'关闭后保留同一组六点或同一个闭合起点；所有来源关系共用一个构型相位'},porismPhase:{hint:'数学构型参数而非物理飞行时间；固定后可以对照成立条件与反例',rangeLabels:['相位 0','相位 30']},
            premiseDefect:{hint:variant===0?'零保持六点同属椭圆；非零只让首点径向离开，所有交线和交点重新求值':'零为真正切线；非零将首条直线平移，其他线不动，重新求交验证共点是否破坏',rangeLabels:['向内偏离','向外偏离']},
            porismStep:{hint:'突出实际构造中的一条切边和它到内圆的接触来源；不是插值补闭合',rangeLabels:['第一条切边','最多第九条']}}},
        changed:(key,c):ParameterValues=>({...spec.changed?.(key,c),...(key==='porismPhase'?{porismAutomatic:false}:key==='premiseDefect'?{porismAutomatic:false,porismPhase:porismPhase(c)}:
            key==='count'?{porismStep:Math.min(Number(c.values.porismStep??1),Number(c.values.count))}:{})}),
        actions:[...(spec.actions??[]),{id:'FreezePorism',label:'固定当前构型',run:c=>({porismAutomatic:false,porismPhase:porismPhase(c)})},
            ...(variant<2?[{id:'RestorePremise',label:'恢复定理成立条件',run:()=>({premiseDefect:0})}]:[{id:'PonceletExact',label:'恢复精确闭合条件',run:()=>({perturb:0})}])],
        drag:(id,p,c):ParameterValues=>{
            if(variant===2){if(id!=='PonceletStart'||Math.abs(2.35-.19*p.x)<1e-8)return{};const u=p.x/(2.35-.19*p.x),v=p.y*(1+.19*u)/(2.35*Number(c.values.ratio)),angle=((Math.atan2(v,u)%(2*Math.PI))+2*Math.PI)%(2*Math.PI);return{porismAutomatic:false,porismPhase:angle/.4};}
            if(id!=='vertex'&&id!=='tangent')return{};const time=porismPhase(c);return{...spec.drag?.(id,p,{...c,time}),porismAutomatic:false,porismPhase:time};},
        tasks:[...(spec.tasks??[]),{id:`${spec.id}:inquiry`,label:variant===0?'打破同圆锥条件，观察真实失共线':variant===1?'移走一条切线，观察真实失共点':'用步进角预测闭合缺口',
            description:variant===0?'固定相位并将首点离开椭圆至少 10%；按原来的三组对边重新求交，测量不再共线，而非仅移动一个显示点。':variant===1?'固定相位，把首条直线支撑偏移至少 0.1；它已不是原椭圆切线，对顶点及对角线必须全部重新计算，实际共点误差应可测。':
                '固定起点并令 |偏离量|≥0.015，核验单位圆每步角 2 acosρ 预测的首末缺口与真实逐步求交一致。副图不能自动接回首点。',sample:c=>{
                const phase=porismPhase(c),ratio=Number(c.values.ratio),defect=Number(c.values.premiseDefect??0);let pass=false,summary='';
                if(variant<2){const q=variant===0?pascalGeometry(phase,ratio,Number(c.values.offset),defect):brianchonGeometry(phase,ratio,Number(c.values.offset),defect);pass=c.values.porismAutomatic===false&&Math.abs(defect)>=.1&&q.error>1e-5;summary=`条件偏离 ${defect.toFixed(3)}；实际入射残差 ${q.error.toExponential(3)}，不是修改显示误差数字`;}
                else{const n=Number(c.values.count),q=ponceletGeometry(n,phase,ratio,Number(c.values.perturb)),prediction=2*Math.abs(Math.sin(n*Math.acos(q.rho)));pass=c.values.porismAutomatic===false&&Math.abs(Number(c.values.perturb))>=.015&&Math.abs(q.error-prediction)<1e-8&&q.error>.05;summary=`预测缺口 ${prediction.toFixed(6)}，实际 ${q.error.toFixed(6)}，误差 ${Math.abs(q.error-prediction).toExponential(2)}`;}
                return{status:pass?'passed':'running',progress:pass?1:0,summary};}}]};
}
