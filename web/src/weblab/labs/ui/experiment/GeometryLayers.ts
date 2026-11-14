import { path,body,type Point,type Ink,type ExperimentScene } from '../../animation/ExperimentScene';

/** Same world coordinates, caller-owned equations. Historical geometry never takes part in picking. */
export function geometryComparison(target:ExperimentScene,reference:ExperimentScene):void{
    for(const shape of reference.shapes)if(shape.kind!=='body'&&shape.kind!=='particle')
        target.shapes.push({...shape,ink:'purple',opacity:.22,width:1,glow:false,history:true});
}
export function curveFamily(s:ExperimentScene,curves:readonly (readonly Point[])[],selected=-1,ink:Ink='cyan'):void{
    curves.forEach((points,i)=>{if(points.length>1)path(s,[...points],i===selected?'amber':ink,i===selected?2.8:1,i===selected?1:.24,false,i===selected);});
}
/** Sampled world paths split at singularities and large jumps instead of joining across infinity. */
export function segmentedCurve(fn:(t:number)=>Point|null,from:number,to:number,count=360,limit=12,jump=1):Point[][]{
    const result:Point[][]=[];let part:Point[]=[];
    for(let i=0;i<=count;i++){
        const p=fn(from+(to-from)*i/count),last=part[part.length-1];
        if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.max(Math.abs(p.x),Math.abs(p.y))>limit||last&&Math.hypot(p.x-last.x,p.y-last.y)>jump){
            if(part.length>1)result.push(part);part=[];
        }
        if(p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.max(Math.abs(p.x),Math.abs(p.y))<=limit)part.push(p);
    }
    if(part.length>1)result.push(part);return result;
}
/** Model-space chord error refinement, with bounded recursion and explicit singularity breaks. */
export function adaptiveCurve(fn:(t:number)=>Point|null,from:number,to:number,tolerance=.002,limit=12):Point[][]{
    const samples:(Point|null)[]=[];
    const valid=(p:Point|null)=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.max(Math.abs(p.x),Math.abs(p.y))<=limit;
    const refine=(a:number,b:number,p:Point|null,q:Point|null,depth:number):void=>{
        const mid=(a+b)/2,m=fn(mid);if(depth<10){
            const split=valid(p)&&valid(q)&&valid(m)?Math.hypot(m!.x-(p!.x+q!.x)/2,m!.y-(p!.y+q!.y)/2)>tolerance||Math.hypot(p!.x-q!.x,p!.y-q!.y)>.5:!!valid(p)||!!valid(q)||!!valid(m);
            if(split){refine(a,mid,p,m,depth+1);refine(mid,b,m,q,depth+1);return;}
        }
        samples.push(valid(p)?p:null);if(!valid(m))samples.push(null);
    };
    for(let i=0;i<32;i++){const a=from+(to-from)*i/32,b=from+(to-from)*(i+1)/32;refine(a,b,fn(a),fn(b),0);}samples.push(fn(to));
    const result:Point[][]=[];let part:Point[]=[];for(const p of samples){const prev=part[part.length-1];if(!valid(p)||prev&&Math.hypot(p!.x-prev.x,p!.y-prev.y)>.8){if(part.length>1)result.push(part);part=[];}if(valid(p))part.push(p!);}
    if(part.length>1)result.push(part);return result;
}
export function constructionFocus(s:ExperimentScene,segments:readonly (readonly Point[])[],points:readonly Point[],ink:Ink='amber'):void{
    segments.forEach(p=>path(s,[...p],ink,2.1,.85));
    if(points.length)s.shapes.push({kind:'particle',points:[...points],pixelRadius:3,ink});
}
export function movingProbe(s:ExperimentScene,points:readonly Point[],fraction:number,ink:Ink='amber'):Point{
    const lengths=[0];for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y));
    const d=((fraction%1)+1)%1*lengths[lengths.length-1];let i=1;while(i<points.length-1&&lengths[i]<d)i++;
    const a=points[Math.max(0,i-1)]??{x:0,y:0},b=points[i]??a,f=(d-(lengths[i-1]??0))/Math.max(1e-15,(lengths[i]??0)-(lengths[i-1]??0));
    const p={x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};body(s,p,.055,ink);return p;
}
