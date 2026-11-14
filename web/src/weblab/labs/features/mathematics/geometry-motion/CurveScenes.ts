import { body, circle, fixed, label, path, polar, scene, vector, type ExperimentScene, type Point } from '../../../animation/ExperimentScene';
import { cycloid, dashed, measured, roulette, sample, TAU } from './GeometryMath';
import { curveVelocity,curveObservation,curveVelocityParts,curveAcceleration } from './CurveAnalysis';
import {observe} from '../../../ui/experiment/ObservationFocus';

export interface CurveOptions { readonly construction?: boolean; readonly penOffset?: number; readonly traceStart?: number;readonly vertices?:readonly Point[];readonly simsonPoint?:Point;readonly penCount?:number;readonly circleProbe?:Point;readonly napoleonSide?:'outward'|'inward' }
export function spirographPoint(t: number, ratio: number, penOffset = 0.82): Point {
    const radius = 2.3, rolling = radius / ratio;
    return roulette(t, radius, rolling, false, penOffset * rolling);
}

export function curveScene(v: number, t: number, parameter: number, options: CurveOptions = {}): ExperimentScene {
    const construction = options.construction !== false;
    const s = scene(['简谐合成', '圆外滚线', '圆内滚线', '轮缘摆线', '内滚织纹'][v], '', '', [-5.1, 4.7, -3.1, 3.5]);
    if((options.penCount??1)>1){
        for(let i=1;i<(options.penCount??1);i++){
            const extra=curveScene(v,t,parameter,{...options,penCount:1,penOffset:Math.max(.15,(options.penOffset??1)*(1-i*.22))});
            for(const shape of extra.shapes)if(shape.history||shape.kind==='path'&&shape.ink==='cyan'&&shape.glow)
                s.shapes.push({...shape,ink:i===1?'purple':'coral',width:1.1,opacity:.45,glow:false});
        }
    }
    let fn: (q: number) => Point, marker: Point;
    if (v === 4) {
        const ratio = Math.max(2.2, Math.min(7.2, parameter)), r = 2.3 / ratio, pen = options.penOffset ?? 0.82;
        fn = q => spirographPoint(q, ratio, pen); marker = fn(t);
        const from = Math.max(options.traceStart ?? -30 * TAU, t - 30 * TAU), span = Math.max(0, t - from);
        const history = sample(fn, from, t, Math.max(2, Math.min(9000, Math.ceil(span * (ratio - 1) * 28))));
        s.bounds = [-2.65, 2.65, -2.65, 2.65];
        path(s, history, 'cyan', 1.5, 0.85, false, true, 0.055);
        path(s, sample(fn, Math.max(from, t - 2.5), t, 180), 'amber', 2.5, 1, true, true);
        circle(s, { x: 0, y: 0 }, 2.3, 'purple', 0.9);
        const center = polar({ x: 0, y: 0 }, 2.3 - r, t);
        if (construction) {
            for (let j = 0; j < 36; j++) path(s, [polar({ x: 0, y: 0 }, 2.3, j * TAU / 36), polar({ x: 0, y: 0 }, j % 3 ? 2.35 : 2.41, j * TAU / 36)], 'purple', 1, 0.7);
            dashed(s, { x: 0, y: 0 }, center, 'muted', 0.45);
            circle(s, center, r, 'white', 0.8); path(s, [center, marker], 'amber', 2, 1, false, true);
            body(s, center, 0.035, 'white'); label(s, 'r', polar(center, r * 0.65, t + 0.6), 'white', 8, 10);
            label(s, 'd', { x: (center.x + marker.x) / 2, y: (center.y + marker.y) / 2 }, 'amber', 14, -14);
        }
        body(s, { x: 0, y: 0 }, 0.025, 'purple');
        s.formula = 'x = (R−r) cos t + d cos((R−r)t/r)\ny = (R−r) sin t − d sin((R−r)t/r)';
        s.note = '大圆固定，小轮按无滑动条件内滚。画布保留最近 30 圈；半径比决定闭合节奏，笔尖位置决定瓣形。无理比的理想轨迹不闭合，长周期也不等于混沌。';
        measured(s, { 'Window turns': fixed(span / TAU, 1), 'R / r': fixed(ratio, 3), 'Pen / r': fixed(pen, 2), x: fixed(marker.x), y: fixed(marker.y) });
    } else if (v === 0) {
        const r = parameter;
        fn = q => ({ x: Math.sin(3 * q + 0.6) * 3.2 * r, y: Math.sin(2 * q) * 2.1 * r }); marker = fn(t);
        s.bounds = [-5.2, 4.6, -3.3, 4.1];
        path(s, sample(fn, 0, TAU, 660), 'cyan', 1.5, 0.48);
        path(s, sample(fn, t - 2.4, t, 220), 'cyan', 2.6, 1, true, true);
        if (construction) {
            const x = { x: marker.x, y: 2.85 * r }, y = { x: -3.75 * r, y: marker.y };
            path(s, [{ x: -3.2 * r, y: x.y }, { x: 3.2 * r, y: x.y }], 'purple', 1.3, 0.8);
            path(s, [{ x: y.x, y: -2.1 * r }, { x: y.x, y: 2.1 * r }], 'amber', 1.3, 0.8);
            dashed(s, x, marker, 'purple', 0.7); dashed(s, y, marker, 'amber', 0.7);
            body(s, x, 0.075, 'purple'); body(s, y, 0.075, 'amber'); label(s, 'x(t)', x, 'purple', 0, 18); label(s, 'y(t)', y, 'amber', -20, 0);
        }
        s.formula = 'x = 3.2r sin(3t + 0.6) · y = 2.1r sin(2t)';
        s.note = '顶部紫点提供 x(t)，左侧金点提供 y(t)，两条投影线的交点就是红色描绘点。横纵频率比为 3∶2，尺寸滑块同时改变振幅，轨道本身固定。';
        measured(s, { x: fixed(marker.x), y: fixed(marker.y), 'Frequency ratio': '3 : 2', t: fixed(t) });
    } else if (v === 1 || v === 2) {
        const outside = v === 1, outer = 1.8 * parameter, rolling = outer / (outside ? 4 : 3), pen = options.penOffset ?? 1;
        fn = q => roulette(q, outer, rolling, outside, rolling * pen); marker = fn(t);
        const extent = outside ? 3.5 : 2.5;
        s.bounds = [-extent, extent, -extent, extent];
        path(s, sample(fn, 0, TAU, 800), 'cyan', 1.5, 0.6);
        path(s, sample(fn, t - 2.5, t, 220), 'amber', 2.8, 1, true, true);
        circle(s, { x: 0, y: 0 }, outer, 'purple', 0.85);
        if (construction) {
            const center = polar({ x: 0, y: 0 }, outside ? outer + rolling : outer - rolling, t);
            circle(s, center, rolling, 'white', 0.85); path(s, [center, marker], 'amber', 2);
            dashed(s, { x: 0, y: 0 }, center); body(s, center, 0.04, 'white');
            const contact = polar({ x: 0, y: 0 }, outer, t); body(s, contact, 0.045, 'purple');
        }
        s.formula = `${outside ? '圆外' : '圆内'}无滑动滚动 · R/r = ${outside ? 4 : 3}\n笔尖偏移 d/r = ${pen.toFixed(2)}`;
        s.note = `紫色大圆固定，白色小轮在${outside ? '外侧' : '内侧'}无滑动滚动。笔尖在轮缘时画出${outside ? '外摆线' : '三尖内摆线'}，收向轮心后尖点变圆。淡青线为完整周期，金色为最近路径。`;
        measured(s, { x: fixed(marker.x), y: fixed(marker.y), 'R / r': outside ? '4' : '3', 'Pen / r': fixed(pen, 2) });
    } else {
        const r = parameter, origin = -1.3, offset = r * t, physical = cycloid(t, r);
        fn = q => { const p = cycloid(q, r); return { x: p.x - offset, y: p.y + origin }; }; marker = fn(t);
        s.bounds = [-3.5, 3.5, -1.6, 1.3];
        path(s, [{ x: -5.2, y: origin }, { x: 5.2, y: origin }], 'purple', 2, 0.9);
        path(s, sample(fn, t - 7 / r, t + 7 / r, 700), 'cyan', 1.7, 0.6);
        path(s, sample(fn, t - 3, t, 220), 'amber', 3, 1, true, true);
        if (construction) {
            const center = { x: 0, y: origin + r };
            circle(s, center, r, 'white', 0.85); path(s, [center, marker], 'amber', 2);
            body(s, center, 0.04, 'white'); label(s, 'r', { x: (center.x + marker.x) / 2, y: (center.y + marker.y) / 2 }, 'amber');
            for (let j = 0; j < 12; j++) {
                const a = -t + j * TAU / 12; path(s, [polar(center, r * 0.86, a), polar(center, r, a)], 'white', 1, 0.6);
            }
        }
        s.formula = 'x = r(t − sin t) · y = r(1 − cos t)';
        s.note = '这一页采用跟随相机，圆心保持在视野内，地面始终水平。轮缘点接地形成尖点；每周前进 2πr、拱高为 2r，读数保留未回绕的真实世界坐标。';
        measured(s, { x: `${fixed(physical.x)} m`, y: `${fixed(physical.y)} m`, 'No-slip v/r': '1.000 rad/s', Radius: `${fixed(r)} m` });
    }
    body(s, marker, 0.07, 'coral'); if (v !== 4) label(s, 'P(t)', marker, 'amber', 24, 18);
    const pen=options.penOffset??(v===4?.82:1);
    s.detail=curveObservation(v,t,parameter,pen);
    const parts=curveVelocityParts(v,t,parameter,pen),speed=Math.hypot(parts.total.x,parts.total.y),acc=curveAcceleration(v,t,parameter,pen),
        curvature=speed>1e-7?(parts.total.x*acc.y-parts.total.y*acc.x)/speed**3:null;
    s.readouts.push({label:'输入角速度为 1 时的笔速',value:speed.toFixed(4)},{label:'有向曲率',value:curvature===null?'尖点：不定义':curvature.toFixed(4)});
    if(v===3)s.readouts.push({label:'相机平移速度',value:`${parameter.toFixed(3)} · 世界速度未减去相机速度`});
    if(construction){const start=s.shapes.length,limit=v===0?13.8*parameter:v===3?2*parameter:(v===4?2.3:1.8*parameter)*2.5,scale=.85/limit,
        tip={x:marker.x+parts.first.x*scale,y:marker.y+parts.first.y*scale},end={x:marker.x+parts.total.x*scale,y:marker.y+parts.total.y*scale};
        vector(s,marker,tip,'purple',.85);vector(s,tip,end,'amber',.85);vector(s,marker,end,'white',.9);
        observe(s,{id:'curve-velocity-sum',label:'真实生成速度 · 向量相加',at:marker,description:`紫色 ${parts.labels[0]} + 金色 ${parts.labels[1]} = 白色笔尖速度。箭头共用固定缩放；读数以输入角速度 1 为单位，不随播放倍率伪造几何。${v===3?'这里显示地面参考系速度；跟随相机不改变轮缘接地时的真实零速。':''}`,
            formula:'vP=v生成₁+v生成₂ · κ=(x′y″−y′x″)/|vP|³',readoutLabels:['输入角速度为 1 时的笔速','有向曲率']},s.shapes.slice(start));}
    if(v!==0){const ratio=v===4?Math.max(2.2,Math.min(7.2,parameter)):v===1?4:v===2?3:1;
        let closure=0;for(let n=1;n<=32;n++)if(Math.abs(ratio*n-Math.round(ratio*n))<1e-8){closure=n;break;}
        s.readouts.push({label:v===3?'世界轨迹':'有限闭合检验',value:v===3?'每拱平移 2πr，不在地面闭合':closure?`${closure} 圈输入角闭合（误差 <10⁻⁸）`:'32 圈内不闭合；不据此证明无理比'});
        if(v!==3)s.readouts.push({label:'笔尖类型',value:Math.abs(pen-1)<1e-8?'轮缘：允许零速尖点':'轮内：速率下界为 (R±r)(1−d/r)'});}
    return s;
}
