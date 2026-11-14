import type { Point } from '../../../animation/ExperimentScene';
import { normalizeOutline,resampleClosedCurve,sampleCurve,TAU } from '../../../animation/CurveSampling';

export interface FourierTerm {frequency:number;real:number;imaginary:number;amplitude:number}
export interface FourierOutline {source:Point[];center:Point;terms:FourierTerm[]}
export interface FourierApproximation {outline:FourierOutline;terms:FourierTerm[];curve:Point[];rms:number;maximum:number;bounds:[number,number,number,number];errorBudget:FourierErrorBudget}
export interface FourierErrorBudget {omitted:number;edited:number;translation:number;total:number;byFrequency:readonly {frequency:number;error:number;retained:boolean}[]}
const sampledTransforms=new WeakMap<readonly Point[],FourierOutline>();
/** DFT of the actual discrete target, without resampling it a second time. */
function transformSamples(points:Point[]):FourierOutline{
    const cached=sampledTransforms.get(points);if(cached)return cached;const n=points.length,coefficients:FourierTerm[]=[];
    for(let k=0;k<n;k++){
        let real=0,imaginary=0;
        for(let j=0;j<n;j++){const angle=TAU*k*j/n,cos=Math.cos(angle),sin=Math.sin(angle);real+=points[j].x*cos+points[j].y*sin;imaginary+=points[j].y*cos-points[j].x*sin;}
        real/=n;imaginary/=n;coefficients.push({frequency:k<=n/2?k:k-n,real,imaginary,amplitude:Math.hypot(real,imaginary)});
    }
    const dc=coefficients.shift()!;coefficients.sort((a,b)=>b.amplitude-a.amplitude||Math.abs(a.frequency)-Math.abs(b.frequency)||a.frequency-b.frequency);
    const result={source:points,center:{x:dc.real,y:dc.imaginary},terms:coefficients};sampledTransforms.set(points,result);return result;
}
export function outlinePoint(outline:FourierOutline,t:number):Point{
    const index=(((t/TAU)%1+1)%1)*outline.source.length,i=Math.floor(index),f=index-i,a=outline.source[i],b=outline.source[(i+1)%outline.source.length];
    return{x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};
}
export function transformOutline(source:readonly Point[],world=false):FourierOutline{
    return transformSamples(world?resampleClosedCurve(source):normalizeOutline(source));
}
/** Parseval predicts discrete spatial MSE, including edited retained coefficients and missing terms separately. */
export function fourierErrorBudget(outline:FourierOutline,count:number):FourierErrorBudget{
    const target=transformSamples(outline.source),retained=new Map(outline.terms.slice(0,count).map(t=>[t.frequency,t])),translation=(outline.center.x-target.center.x)**2+(outline.center.y-target.center.y)**2;
    let omitted=0,edited=0;const byFrequency=target.terms.map(t=>{const actual=retained.get(t.frequency),error=(t.real-(actual?.real??0))**2+(t.imaginary-(actual?.imaginary??0))**2;if(actual)edited+=error;else omitted+=error;return{frequency:t.frequency,error,retained:!!actual};});
    return{omitted,edited,translation,total:omitted+edited+translation,byFrequency};
}
export function editFourier(outline:FourierOutline,frequency:number,gain:number,phase:number,order='amplitude'):FourierOutline{
    const terms=outline.terms.map(term=>{if(term.frequency!==frequency)return{...term};
        const a=phase*Math.PI/180,real=gain*(term.real*Math.cos(a)-term.imaginary*Math.sin(a)),imaginary=gain*(term.real*Math.sin(a)+term.imaginary*Math.cos(a));
        return{frequency,real,imaginary,amplitude:Math.hypot(real,imaginary)};});
    if(order==='frequency')terms.sort((a,b)=>Math.abs(a.frequency)-Math.abs(b.frequency)||a.frequency-b.frequency);
    else terms.sort((a,b)=>b.amplitude-a.amplitude||Math.abs(a.frequency)-Math.abs(b.frequency));
    return{...outline,terms};
}
export function fourierChain(outline:FourierOutline,count:number,t:number):Point[]{
    const result:Point[]=[{...outline.center}];let x=outline.center.x,y=outline.center.y;
    for(const term of outline.terms.slice(0,count)){
        const cos=Math.cos(term.frequency*t),sin=Math.sin(term.frequency*t);
        x+=term.real*cos-term.imaginary*sin;y+=term.real*sin+term.imaginary*cos;result.push({x,y});
    }
    return result;
}
export function fourierPoint(outline:FourierOutline,count:number,t:number):Point{
    const chain=fourierChain(outline,count,t);return chain[chain.length-1];
}
export function approximateOutline(outline:FourierOutline,count:number):FourierApproximation{
    const terms=outline.terms.slice(0,count),curve=sampleCurve(t=>fourierPoint(outline,count,t),720);
    let sum=0,maximum=0,minX=-2.5,maxX=2.5,minY=-2.5,maxY=2.5;
    outline.source.forEach((p,i)=>{const q=fourierPoint(outline,count,TAU*i/outline.source.length),error=Math.hypot(p.x-q.x,p.y-q.y);
        sum+=error*error;maximum=Math.max(maximum,error);});
    // Bound motion between angular samples analytically, including irregular custom contours with high frequencies.
    let speedBound=0;const margins=[0];
    terms.forEach(term=>{speedBound+=Math.abs(term.frequency)*term.amplitude;margins.push(speedBound*Math.PI/360);});
    // One fixed camera per coefficient configuration, including every visible epicycle, never a time-driven zoom.
    for(let i=0;i<360;i++){
        const chain=fourierChain(outline,count,TAU*i/360);
        chain.forEach((p,j)=>{const r=(terms[j]?.amplitude??0)+margins[j];
            minX=Math.min(minX,p.x-r);maxX=Math.max(maxX,p.x+r);minY=Math.min(minY,p.y-r);maxY=Math.max(maxY,p.y+r);});
    }
    return {outline,terms,curve,rms:Math.sqrt(sum/outline.source.length),maximum,bounds:[minX-.2,maxX+.2,minY-.2,maxY+.2],errorBudget:fourierErrorBudget(outline,count)};
}
export function presetOutline(id:string):Point[]{
    if(id==='star')return Array.from({length:10},(_,i)=>{const r=i%2?1.0:2.4,t=Math.PI/2+i*TAU/10;return {x:r*Math.cos(t),y:r*Math.sin(t)};});
    if(id==='heart')return sampleCurve(t=>({x:16*Math.sin(t)**3,y:13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t)}),720);
    if(id==='fish')return [{x:-2.3,y:.75},{x:-1.1,y:.22},{x:-.6,y:1},{x:.5,y:1.1},{x:1.45,y:.65},{x:2.3,y:0},
        {x:1.45,y:-.65},{x:.5,y:-1.1},{x:-.6,y:-1},{x:-1.1,y:-.22},{x:-2.3,y:-.75}];
    return sampleCurve(t=>({x:Math.sign(Math.cos(t))*Math.sqrt(Math.abs(Math.cos(t))),y:.75*Math.sign(Math.sin(t))*Math.sqrt(Math.abs(Math.sin(t)))}),720);
}
