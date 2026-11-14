import type { Point } from '../../../animation/ExperimentScene';
import { normalizeOutline } from '../../../animation/CurveSampling';

export interface CurveStroke {id:string;points:Point[];closed?:boolean}
export interface CurveDocument {version:1;strokes:CurveStroke[]}
/** Open analytic segments and closed user contours share identity and coordinates, not a forced closing edge. */
export function curveDocumentFromPaths(paths:readonly {id:string;points:readonly Point[];closed?:boolean}[]):CurveDocument{
    if(paths.some(p=>p.points.length<2||p.points.some(q=>!Number.isFinite(q.x)||!Number.isFinite(q.y))))throw new Error('Invalid curve coordinates');
    return{version:1,strokes:paths.map(p=>({id:p.id,points:p.points.map(q=>({...q})),closed:p.closed??false}))};
}
/** Keep separate contours separate. Old single-outline data migrates without normalization or translation. */
export function restoreCurveDocument(raw:unknown,legacy?:readonly Point[]):CurveDocument{
    const value=raw as CurveDocument|null;
    const valid=(p:Point)=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.x)<100&&Math.abs(p.y)<100;
    if(value?.version===1&&Array.isArray(value.strokes)&&value.strokes.length<=4&&value.strokes.every(s=>
        typeof s.id==='string'&&Array.isArray(s.points)&&s.points.length>=3&&s.points.length<=2048&&s.points.every(valid)))
        return{version:1,strokes:value.strokes.map(s=>({id:s.id,points:s.points.map(p=>({...p}))}))};
    return{version:1,strokes:legacy&&legacy.length>=3&&legacy.every(valid)?[{id:'stroke-0',points:legacy.map(p=>({...p}))}]:[]};
}
export function appendCurveStroke(document:CurveDocument,points:readonly Point[]):CurveDocument{
    if(document.strokes.length>=4)throw new Error('最多四条独立轮廓；请清空后重画');
    // Validate with the existing sampler, but keep world coordinates of each disconnected contour.
    normalizeOutline(points);
    return{version:1,strokes:[...document.strokes,{id:`stroke-${document.strokes.length}`,points:points.map(p=>({...p}))}]};
}
