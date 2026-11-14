import {body,circle,distance,label,path,scene,type Point,type SceneShape} from '../../../animation/ExperimentScene';
import {observe} from '../../../ui/experiment/ObservationFocus';
import {quantityBars,productAreas} from '../../../ui/experiment/RelationDiagrams';
/** Roots are signed distances along one oriented line. A negative discriminant is a real miss. */
export function circleSecant(p:Point,r:number,angle:number):{points:Point[];roots:number[];discriminant:number}|null{
    const u={x:Math.cos(angle),y:Math.sin(angle)},dot=p.x*u.x+p.y*u.y,D=dot*dot+r*r-p.x*p.x-p.y*p.y;
    if(D < -1e-10)return null;const d=Math.sqrt(Math.max(0,D)),roots=[-dot-d,-dot+d];
    return{points:roots.map(t=>({x:p.x+t*u.x,y:p.y+t*u.y})),roots,discriminant:D};
}
export function circlePowerScene(time:number,r:number,guides:boolean,point?:Point){
    const o={x:0,y:0},p=point??{x:r*.35,y:-r*.14},power=p.x*p.x+p.y*p.y-r*r,inside=power< -1e-9,
        on=Math.abs(power)<=1e-9,s=scene('弦、割线与有向圆幂','PA̅·PB̅ = PC̅·PD̅ = OP²−R²',
        'P 和 O 固定，两条有向直线绕 P 旋转。有向圆幂在圆内为负、圆上为零、圆外为正；圆内两根异号，圆外同号或不相交。不把无交点的直线画成一条弦。',[-4.7,4.7,-3.1,3.1]);
    circle(s,o,r,'purple',.85);body(s,o,.035,'white');label(s,'O',o,'muted',-16,-16);
    if(guides)for(let i=0;i<40;i++){const q=circleSecant(p,r,i*Math.PI/40);if(q)path(s,q.points,'purple',.8,.16);}
    const secants=[circleSecant(p,r,time*.38),circleSecant(p,r,time*.38+1.05)],relations:SceneShape[]=[];
    secants.forEach((q,i)=>{const ink=i?'amber' as const:'cyan' as const,start=s.shapes.length;
        if(q){path(s,[p,...q.points],ink,1,.3);path(s,q.points,ink,2.6,1,false,true);
            q.points.forEach((at,j)=>{body(s,at,.06,ink);label(s,['A','B','C','D'][i*2+j],at,ink,12,12);});
            observe(s,{id:`secant:${i}`,label:i?'金色割线 CD':'青色割线 AB',at:q.points[0],
                description:`沿该有向直线的两个实根为 ${q.roots[0].toFixed(3)}、${q.roots[1].toFixed(3)}，乘积 ${ (q.roots[0]*q.roots[1]).toFixed(5)}。根的正负表示交点在 P 的哪一侧；转动只改根，不改圆幂。`,formula:'s²+2(P·u)s+OP²−R²=0',readoutLabels:[i?'有向 PC·PD':'有向 PA·PB','有向圆幂']},s.shapes.slice(start));
        }else{const a=time*.38+i*1.05,u={x:Math.cos(a),y:Math.sin(a)};path(s,[{x:p.x-4*u.x,y:p.y-4*u.y},{x:p.x+4*u.x,y:p.y+4*u.y}],'muted',1,.4);}
        relations.push(...s.shapes.slice(start));
    });
    body(s,p,.075,'white');label(s,'P',p,'white',-18,-18);s.handles=[{id:'circle-probe',at:p,ink:'white'}];
    const products=secants.map(q=>q?q.roots[0]*q.roots[1]:null),status=inside?'圆内 · 两根异号':on?'圆上 · 零圆幂':'圆外 · 同号或无实根';
    s.readouts=[{label:'PA × PB',value:products[0]===null?'无实交点':Math.abs(products[0]).toFixed(5)},
        {label:'PC × PD',value:products[1]===null?'无实交点':Math.abs(products[1]).toFixed(5)},
        {label:'Difference',value:products.every(v=>v!==null)?Math.abs(products[0]!-products[1]!).toExponential(1):'当前不能比较两条实割线'},
        {label:'有向圆幂',value:power.toFixed(5)},{label:'有向 PA·PB',value:products[0]?.toFixed(5)??'无实根'},
        {label:'有向 PC·PD',value:products[1]?.toFixed(5)??'无实根'},{label:'P 的位置',value:status}];
    observe(s,{id:'circle-power-source',label:'P 的位置与圆幂符号',at:p,description:status+'；拖动 P 跨过圆周，检验异号、零根、同号与失交分支。',formula:'Π(P)=OP²−R²',readoutLabels:['有向圆幂','有向 PA·PB','有向 PC·PD','P 的位置']},relations);
    if(inside&&secants.every(q=>q))s.detail=productAreas(secants.map((q,i)=>({label:i?'金弦':'青弦',first:distance(p,q!.points[0])/r,second:distance(p,q!.points[1])/r,ink:i?'amber' as const:'cyan' as const})),2,'边长除以 R · 两个矩形面积都为 1−OP²/R²');
    else{s.detail=quantityBars([{label:'圆幂 Π',value:power,ink:'purple'},...products.flatMap((v,i)=>v===null?[]:[{label:i?'PC̅·PD̅':'PA̅·PB̅',value:v,ink:i?'amber' as const:'cyan' as const}])],[-5,30],'有向平方长度 · 无实根不画零值条');}
    return s;
}
