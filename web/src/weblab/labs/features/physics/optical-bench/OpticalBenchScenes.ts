import { body,label,path,scene } from '../../../animation/ExperimentScene';
import { wavelengthColor } from '../../../domain/optics/RayTrace2D';
import { opticalApparatus,opticalRays,opticalBenchMounts } from '../../../ui/experiment/OpticalPrimitives';
import type { OpticalBenchModel } from './OpticalBenchModel';
export function opticalBenchScene(m:OpticalBenchModel){
        const title=['转动镜面，整条光路跟着改变','临界角之后，透射分支消失','光穿过棱镜，颜色走向不同','边缘光线，未必聚在同一点'][m.variant];
        const s=scene(title,m.variant===1?'n₁ sinθ₁ = n₂ sinθ₂':m.variant===2?'n(λ) = 1.43 + 0.009 / λ² · λ 用 μm':'逐界面追迹 · 归一化功率','长度：cm · 行进标记为演示时间，不代表真实光速',[-5,5,-3.2,3.2]);
        const world=m.world(),result=m.result();opticalBenchMounts(s,world,m.source(),{x:Math.cos(m.aim),y:Math.sin(m.aim)});opticalApparatus(s,world);opticalRays(s,result,m.time);
        const first=m.firstBoundary();if(first){path(s,[{x:first.point.x-first.normal.x*.7,y:first.point.y-first.normal.y*.7},{x:first.point.x+first.normal.x*.7,y:first.point.y+first.normal.y*.7}],'amber',1.3,.7);
            s.formula=`首界面 θ = ${first.incidence.toFixed(1)}° · θc = ${first.critical.toFixed(1)}° · ${first.tir?'全反射':'反射 + 透射'}`;}
        const src=m.source();body(s,src,.13,'amber');label(s,m.variant===1?'介质内光源':'光源',src,'muted',0,-24);
        if(m.variant<2)s.handles=[{id:'aim',at:{x:src.x+1.25*Math.cos(m.aim),y:src.y+1.25*Math.sin(m.aim)},ink:'cyan'},
            ...(m.variant===0?m.mirrors.flatMap((m,i)=>[{id:`move:${i}`,at:{x:m.x,y:m.y},ink:'amber' as const},{id:`rotate:${i}`,at:{x:m.x+1.1*Math.cos(m.angle),y:m.y+1.1*Math.sin(m.angle)},ink:'purple' as const}]):[])];
        s.readouts=[{label:'功率平衡误差',value:result.error.toExponential(2)},{label:'屏幕接收',value:result.absorbed.toFixed(4)},{label:'离开视窗',value:result.escaped.toFixed(4)},
            {label:'未继续追踪',value:result.untraced.toFixed(4)},{label:'演示时间',value:`${m.time.toFixed(1)} τ`}];
        const d=scene('屏幕落点','', '',[400,700,-3,3]);d.independentAxes=true;
        result.hits.forEach(h=>{if(h.power>.0001)d.shapes.push({kind:'particle',points:[{x:h.wavelength,y:h.point.y}],pixelRadius:3,color:wavelengthColor(h.wavelength)});});
        d.caption='横轴：波长 nm · 纵轴：屏幕 y / cm';s.detail=d;return s;
    }
