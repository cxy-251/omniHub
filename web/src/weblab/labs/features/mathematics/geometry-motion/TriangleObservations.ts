import { body,circle,distance,label,path,scene,vector,mix,polar,type Point } from '../../../animation/ExperimentScene';
import { analyticSignals } from '../analysis/MathObservations';
import { quantityBars } from '../../../ui/experiment/RelationDiagrams';
import { circumcenter,equilateral,farthestPair,fixedTriangle,foot,simsonFeet,TAU,triangleAt } from './GeometryMath';

export function triangleObservation(variant:number,time:number,shape:number,custom?:readonly Point[],side:'outward'|'inward'='outward'){
    const vertices=custom??(variant===3?fixedTriangle(shape):triangleAt(time,shape)),[a,b,c]=vertices,o=circumcenter(a,b,c),r=distance(o,a);
    const h={x:a.x+b.x+c.x-2*o.x,y:a.y+b.y+c.y-2*o.y},g={x:(a.x+b.x+c.x)/3,y:(a.y+b.y+c.y)/3};
    if(variant===0)return quantityBars([{label:'OG',value:distance(o,g),ink:'amber'},{label:'GH',value:distance(g,h),ink:'cyan'},
        {label:'2 × OG',value:2*distance(o,g),ink:'white'}],[0,Math.max(5,custom?2*r:0)],'同一实际长度刻度 · GH=2OG；等边时三中心重合');
    if(variant===1){const n=mix(o,h),s=scene('九点的同圆检验','','',[-1.4,1.4,-1.4,1.4]);circle(s,{x:0,y:0},1,'muted');
        const groups=[[mix(a,b),mix(b,c),mix(c,a)],[foot(a,b,c),foot(b,a,c),foot(c,a,b)],vertices.map(v=>mix(v,h))];
        groups.forEach((points,i)=>{const ink=(['cyan','amber','purple'] as const)[i];
            const q=points.map(v=>({x:(v.x-n.x)/(r/2),y:(v.y-n.y)/(r/2)}));
            path(s,[...q,q[0]],ink,1.3,.65);q.forEach(p=>body(s,p,.04,ink));});
        body(s,{x:0,y:0},.025,'white');s.caption='以 N 为原点、R/2 为单位 · 九点都在单位圆';return s;}
    if(variant===2){const centers=[[a,b,c],[b,c,a],[c,a,b]].map(([v,w,other])=>{const outward=equilateral(v,w,other),e=side==='outward'?outward:{x:v.x+w.x-outward.x,y:v.y+w.y-outward.y};return{x:(v.x+w.x+e.x)/3,y:(v.y+w.y+e.y)/3};});
        const length=distance(centers[0],centers[1]),s=scene('三条等边向量','','',[-1.4,1.4,-1.4,1.4]);circle(s,{x:0,y:0},1,'muted',.45);
        if(length<1e-9){s.caption='向内拿破仑退化：三中心重合，方向不定义';body(s,{x:0,y:0},.055,'cyan');return s;}
        centers.forEach((p,i)=>{const next=centers[(i+1)%3],v={x:(next.x-p.x)/length,y:(next.y-p.y)/length},ink=(['cyan','amber','purple'] as const)[i];
            vector(s,{x:0,y:0},v,ink);label(s,`C${i+1}C${(i+1)%3+1}`,v,ink,12,12);});
        s.caption='三条有向边同起点 · 同长，方向依次相差 120°';return s;}
    const direction=(theta:number):Point=>{const [first,last]=farthestPair(simsonFeet(polar(o,r,theta),vertices)),d=distance(first,last);
        return{x:(last.x-first.x)/d,y:(last.y-first.y)/d};};
    const phase=((time*.58+.75)%TAU+TAU)%TAU;
    return analyticSignals(`simson-direction:${shape}`,[0,TAU],phase,[
        {label:'cos 2α',ink:'cyan',minimum:-1.05,maximum:1.05,sample:q=>{const u=direction(q);return u.x*u.x-u.y*u.y;}},
        {label:'sin 2α',ink:'purple',minimum:-1.05,maximum:1.05,sample:q=>{const u=direction(q);return 2*u.x*u.y;}}],
        '同一圆周参数 · 二倍角消除直线首尾翻转');
}
