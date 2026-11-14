import type {Point} from '../../../animation/ExperimentScene';
import type {ParameterSchema} from '../../../parameters/ParameterSchema';
import type {GeometryFamilyId} from './GeometryModel';
export interface GeometryDocument {time:number;traceStart:number;vertices?:Point[];simsonPoint?:Point;circleProbe?:Point}
export function geometryWorkspaceSchema(family:GeometryFamilyId,variant:number):ParameterSchema{
    const spiro=family==='motion-curves'&&variant===4;
    return[{kind:'number',key:'parameter',label:spiro?'半径比':'形状尺度',defaultValue:spiro?1+Math.SQRT2:1,minimum:spiro?2.2:.7,maximum:spiro?7.2:1.2,step:.0001},
        {kind:'number',key:'penOffset',label:'笔尖 / 轮径',defaultValue:1,minimum:.1,maximum:1,step:.0001},
        {kind:'number',key:'speed',label:'播放倍率',defaultValue:2.4,minimum:.25,maximum:5,step:.01},
        {kind:'toggle',key:'construction',label:'辅助构造',defaultValue:true},
        {kind:'select',key:'pens',label:'笔尖数',defaultValue:'3',options:[{value:'1',label:'单笔'},{value:'3',label:'三笔'}]},
        {kind:'select',key:'napoleon',label:'等边构造方向',defaultValue:'outward',options:[{value:'outward',label:'向外'},{value:'inward',label:'向内'}]}];
}
/** A work is authored geometry and phase, not a fake recorder or a native-node dump. */
export function geometryDocument(raw:unknown):GeometryDocument{
    const x=raw&&typeof raw==='object'?raw as Partial<GeometryDocument>:{},point=(p:unknown):p is Point=>!!p&&typeof p==='object'&&
        Number.isFinite((p as Point).x)&&Number.isFinite((p as Point).y)&&Math.abs((p as Point).x)<=20&&Math.abs((p as Point).y)<=20;
    const time=typeof x.time==='number'&&Number.isFinite(x.time)?Math.max(0,Math.min(1e6,x.time)):0;
    const fit=(p:Point,b:readonly[number,number,number,number]):Point=>({x:Math.max(b[0],Math.min(b[1],p.x)),y:Math.max(b[2],Math.min(b[3],p.y))});
    return{time,traceStart:typeof x.traceStart==='number'&&Number.isFinite(x.traceStart)?Math.min(time,Math.max(-1e6,x.traceStart)):-60*Math.PI,
        ...(Array.isArray(x.vertices)&&x.vertices.length===3&&x.vertices.every(point)?{vertices:x.vertices.map(p=>fit(p,[-2.5,2.5,-2.2,2.4]))}:{}),
        ...(point(x.simsonPoint)?{simsonPoint:fit(x.simsonPoint,[-3.6,3.6,-3.6,3.6])}:{}),...(point(x.circleProbe)?{circleProbe:fit(x.circleProbe,[-2.2,4.2,-2.4,2.4])}:{})};
}
