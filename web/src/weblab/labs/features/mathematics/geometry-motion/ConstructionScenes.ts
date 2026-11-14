import { body, circle, distance, fixed, label, mix, path, polar, polygon, scene, type ExperimentScene, type Point } from '../../../animation/ExperimentScene';
import { circumcenter, cross, dashed, equilateral, farthestPair, fixedTriangle, foot, invertPoint, lineIntersection, measured, radicalAxis, rightAngle, sample, simsonFeet, TAU, triangleAt } from './GeometryMath';
import { quantityBars,productAreas } from '../../../ui/experiment/RelationDiagrams';
import { rightAngleMark } from '../../../ui/experiment/GeometryMeasurements';
import { triangleObservation } from './TriangleObservations';
import { inversionPencil } from './InversionPencil';
import {observe} from '../../../ui/experiment/ObservationFocus';
import {circlePowerScene} from './CirclePowerConstruction';

export function triangleScene(v: number, t: number, p: number, construction = true,custom?:readonly Point[],simsonPoint?:Point,napoleonSide:'outward'|'inward'='outward'): ExperimentScene {
    const vertices = custom??(v === 3 ? fixedTriangle(p) : triangleAt(t, p));
    if(Math.abs(cross(vertices[0],vertices[1],vertices[2]))<.015){
        const s=scene('三角形接近退化','面积接近零：圆心与部分构造无有限稳定值','拖动顶点离开共线位置，恢复构造。',[-4.2,4.2,-4.1,4.3]);path(s,[...vertices,vertices[0]],'coral',2);s.handles=vertices.map((p,i)=>({id:`vertex:${i}`,at:p,ink:'amber'}));return s;
    }
    const [a, b, c] = vertices, o = circumcenter(a, b, c), r = distance(o, a);
    const h = { x: a.x + b.x + c.x - 2 * o.x, y: a.y + b.y + c.y - 2 * o.y };
    const g = { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
    const s = scene(['欧拉线', '九点圆', '拿破仑三角形', '西姆松线包络'][v], '', '',
        v === 2 ? [-4.8, 4.8, -5.0, 3.6] : v === 3 ? [-4.2, 4.2, -4.1, 4.3] : [-3.15, 3.15, -2.85, 3.1]);
    if (v === 3) {
        const lineAt = (q: number): [Point, Point] => farthestPair(simsonFeet(polar(o, r, q), vertices));
        const n = mix(o, h);
        // The faint lines are a stationary family of constructions, not fabricated motion history.
        if (construction) for (let j = 0; j < 96; j++) {
            const [f1, f2] = lineAt(j * TAU / 96), anchor = foot(n, f1, f2), d = distance(f1, f2);
            const length = Math.sqrt(Math.max(0, (r * 1.58) ** 2 - distance(anchor, n) ** 2));
            const u = { x: (f2.x - f1.x) / d, y: (f2.y - f1.y) / d };
            path(s, [{ x: anchor.x - u.x * length, y: anchor.y - u.y * length }, { x: anchor.x + u.x * length, y: anchor.y + u.y * length }],
                j % 3 ? 'cyan' : 'purple', 1.05, 0.4);
        }
        const envelope = sample(q => { const [u, v] = lineAt(q), [w, x] = lineAt(q + 0.0001); return lineIntersection(u, v, w, x); }, 0, TAU, 360);
        path(s, envelope, 'cyan', 2.1, 0.95, false, true);
        const q = simsonPoint??polar(o, r, t * 0.58 + 0.75), feet = simsonFeet(q, vertices), [f1, f2] = farthestPair(feet);
        const sourceStart=s.shapes.length;
        if (construction) feet.forEach((f, i) => {
            dashed(s, q, f, 'amber', 0.7); rightAngle(s, f, vertices[i], q);
            path(s, [mix(vertices[i], vertices[(i + 1) % 3], -0.18), mix(vertices[i], vertices[(i + 1) % 3], 1.18)], 'muted', 1, 0.32);
        });
        path(s, [mix(f1, f2, -0.18), mix(f1, f2, 1.18)], 'cyan', 2.7, 1, false, true);
        feet.forEach((f, i) => { body(s, f, 0.045, 'cyan'); label(s, `F${i + 1}`, f, 'cyan', 16, -17); });
        body(s, q, 0.085, 'amber'); label(s, 'P', q, 'amber', 20, 18);
        s.formula = 'P 在外接圆上 ⇒ 三个垂足 F1、F2、F3 共线';
        s.note = '播放中 ABC 与外接圆固定，P 沿圆周运动；向三边作垂线，三个垂足始终共线。淡线是 96 个位置的构造族，围出三尖包络，并非运动残影。';
        measured(s, { 'Projection error': Math.max(...feet.map(f => distance(f, foot(f, f1, f2)))).toExponential(1), Radius: fixed(r), 'Family lines': '96' });
        const pedalArea=Math.abs(cross(feet[0],feet[1],feet[2]))/2,predicted=Math.abs(cross(a,b,c)/2*(r*r-distance(q,o)**2)/(4*r*r));
        s.readouts.push({label:'垂足三角形面积',value:pedalArea.toFixed(6)},{label:'圆幂预测面积',value:predicted.toFixed(6)},{label:'面积公式误差',value:Math.abs(pedalArea-predicted).toExponential(2)});
        observe(s,{id:'pedal-source',label:'P 与垂足三角形',at:q,description:'拖 P 离开外接圆，垂足通常围成三角形；其面积与 P 的圆幂绝对值成正比。圆上圆幂为零，面积塌为零才得到共线。',
            formula:'S垂足 / SABC = |R²−OP²| / (4R²)',readoutLabels:['垂足三角形面积','圆幂预测面积','面积公式误差']},s.shapes.slice(sourceStart));
        if(simsonPoint){s.note='手动点 P 可离开外接圆；三个垂足只有在满足定理条件时才共线。淡线保留圆周点的合法包络作对照。';polygon(s,feet,'coral',.12);path(s,[...feet,feet[0]],'coral',1.5,.8);}
        s.handles=[{id:'simson-point',at:q,ink:'amber'}];
    } else if (v === 0) {
        s.formula = '外心 O、重心 G、垂心 H 共线\nOG∶GH = 1∶2';
        s.note = 'A、B 固定，只有 C 改变三角形。O 是外心、G 是重心、H 是垂心；三点始终共线，且 OG∶GH=1∶2。形状滑块改变 C 的摆幅。';
        if (construction) {
            const start=s.shapes.length;[[a, mix(b, c)], [b, mix(a, c)], [c, mix(a, b)]].forEach(pts => dashed(s, pts[0], pts[1]));
            observe(s,{id:'centroid',label:'重心 G · 三条中线',at:g,description:'每条中线连接一个顶点与对边中点；交点 G=(A+B+C)/3。沿 OH，G 位于从 O 出发的三分之一处。',formula:'G=(A+B+C)/3 · G=O+(H−O)/3',readoutLabels:['OG','GH']},s.shapes.slice(start));
            const altitude=s.shapes.length;vertices.forEach((v, i) => { const f = foot(v, vertices[(i + 1) % 3], vertices[(i + 2) % 3]); dashed(s, v, f, 'coral', 0.35); });
            observe(s,{id:'orthocenter',label:'垂心 H · 三条高',at:h,description:'三条高使用边所在的整条直线，钝角时垂足和 H 可以在三角形外。H=A+B+C−2O，与重心公式合并得到欧拉线。',formula:'H=A+B+C−2O · H−G=2(G−O)',readoutLabels:['Collinearity','OG / GH']},s.shapes.slice(altitude));
        }
        path(s, [mix(o, h, -0.6), mix(o, h, 1.5)], 'cyan', 3, 1, false, true);
        [o, g, h].forEach((point, i) => { body(s, point, 0.07, i === 1 ? 'amber' : 'cyan'); label(s, ['O', 'G', 'H'][i], point, i === 1 ? 'amber' : 'cyan', 18, i === 1 ? -22 : 18); });
        measured(s, { OG: fixed(distance(o, g)), GH: fixed(distance(g, h)), 'OG / GH': distance(g,h)<1e-9?'三中心重合':fixed(distance(o, g) / distance(g, h), 5), Collinearity: cross(o, g, h).toExponential(1) });
        observe(s,{id:'circumcenter',label:'外心 O · 欧拉线',at:o,description:'O 到 A、B、C 等距；等边三角形中 O=G=H，此时 0/0 不定义，不能显示为仍有 1:2 的非零线段。',formula:'OA=OB=OC=R · H−G=2(G−O)',readoutLabels:['OG','GH','Collinearity']},s.shapes.filter(q=>q.glow&&q.ink==='cyan'));
    } else if (v === 1) {
        const n = mix(o, h), midpoints = [mix(a, b), mix(b, c), mix(c, a)], feet = [foot(a, b, c), foot(b, a, c), foot(c, a, b)], halves = vertices.map(v => mix(v, h));
        s.formula = '边中点 + 高的垂足 + 顶点到垂心的中点\nN = (O+H)/2 · R₉ = R/2';
        s.note = '青色是边中点，金色是高的垂足，紫色是 AH、BH、CH 的中点。九点始终共圆；N 为 OH 中点，九点圆半径是外接圆的一半。';
        if (construction) vertices.forEach((v, i) => { dashed(s, v, feet[i]); rightAngle(s, feet[i], vertices[(i + 1) % 3], v); });
        circle(s, n, r / 2, 'cyan');
        [midpoints, feet, halves].forEach((points, group) => {
            const ink = (['cyan', 'amber', 'purple'] as const)[group];
            polygon(s, points, ink, 0.05); path(s, [...points, points[0]], ink, 1, 0.5);
            points.forEach((q,i) => {const start=s.shapes.length;body(s, q, 0.06, ink);
                if(construction){const ends=group===0?[[a,b],[b,c],[c,a]][i]:group===1?[vertices[i],q]:[vertices[i],h];path(s,ends,ink,1.2,.5);}
                observe(s,{id:`nine:${group}:${i}`,label:['边中点','高的垂足','顶点—垂心中点'][group]+` ${i+1}`,at:q,
                    description:['由对应边的两个端点取中点。','由对应顶点向对边所在直线作垂足，钝角时允许落在边外。','在该顶点和垂心 H 之间取中点。'][group]+'到 N 的距离等于 R/2；拖动顶点再比较三个点族。',formula:'N=(O+H)/2 · |NQ|=R/2',readoutLabels:['Max radial error','Radius']},s.shapes.slice(start));});
        });
        body(s, n, 0.04, 'cyan'); label(s, 'N', n, 'cyan', -20, 20);
        measured(s, { Points: '9', Radius: fixed(r / 2), 'Max radial error': Math.max(...[...midpoints, ...feet, ...halves].map(q => Math.abs(distance(n, q) - r / 2))).toExponential(1) });
    } else {
        s.formula = `三边向${napoleonSide==='outward'?'外':'内'}作等边三角形\n其重心满足 C1C2 = C2C3 = C3C1`;
        s.note = '沿 ABC 三边向外各作一个等边三角形，取各自重心 C1、C2、C3。原三角形随 C 变形，但三个新中心连接成的青色三角形始终等边。';
        const centers: Point[] = [];
        [[a, b, c], [b, c, a], [c, a, b]].forEach(([v, w, other], i) => {
            const outward=equilateral(v,w,other),e=napoleonSide==='outward'?outward:{x:v.x+w.x-outward.x,y:v.y+w.y-outward.y}, ink = (['purple', 'amber', 'cyan'] as const)[i],start=s.shapes.length;
            polygon(s, [v, w, e], ink, 0.07); path(s, [v, w, e, v], ink, 1.6, 0.7);
            const center = { x: (v.x + w.x + e.x) / 3, y: (v.y + w.y + e.y) / 3 }; centers.push(center);
            if (construction) dashed(s, e, mix(v, w), ink, 0.4);
            body(s, center, 0.08, 'cyan'); label(s, `C${i + 1}`, center, 'cyan');
            observe(s,{id:`napoleon:${i}`,label:`构造三角形 ${i+1} 的重心`,at:center,description:`由原边两端点和${napoleonSide==='outward'?'外侧':'内侧'}等边顶点平均得到 C${i+1}；三个中心的边向量同长且相差 120°。向内构造允许三中心重合。`,formula:'Cᵢ=(Vᵢ+Vᵢ₊₁+Eᵢ)/3',readoutLabels:['Side1','Side2','Side3','Spread']},s.shapes.slice(start));
        });
        polygon(s, centers, 'cyan', 0.1); path(s, [...centers, centers[0]], 'cyan', 2.8, 1, false, true);
        const lengths = centers.map((q, i) => distance(q, centers[(i + 1) % 3]));
        measured(s, { Side1: fixed(lengths[0]), Side2: fixed(lengths[1]), Side3: fixed(lengths[2]), Spread: (Math.max(...lengths) - Math.min(...lengths)).toExponential(1) });
    }
    if (v !== 2) circle(s, o, r, 'purple', 0.8);
    path(s, [a, b, c, a], 'white', 2.1, 1);
    vertices.forEach((q, i) => { body(s, q, 0.052, 'purple'); label(s, ['A', 'B', 'C'][i], q, 'white', i === 0 ? -18 : 16, i === 2 ? 18 : -18); });
    s.detail=triangleObservation(v,t,p,custom,napoleonSide);
    if(custom||simsonPoint){s.note+=' · 顶点已固定为你的构型，P 可继续运动';
        if(v===3&&simsonPoint){const feet=simsonFeet(simsonPoint,vertices),[a,b]=farthestPair(feet),error=Math.max(...feet.map(p=>distance(p,foot(p,a,b))));
            s.detail=quantityBars([{label:'垂足共线误差',value:error,ink:'coral'},{label:'偏离外接圆',value:Math.abs(distance(simsonPoint,o)-r),ink:'amber'}],[0,Math.max(8,r*2)],'两个实际长度 · 拖离外接圆，共线条件失效');}}
    if(v===2&&napoleonSide==='inward')s.note='三边向内构造等边三角形，三个重心仍构成等边三角形。原三角形等边时，向内构造的三个重心会重合，边向量方向不定义。';
    s.handles=[...(s.handles??[]),...vertices.map((at,i)=>({id:`vertex:${i}`,at,ink:'white' as const}))];
    return s;
}

export function circleScene(v: number, t: number, radius: number, construction = true,probe?:Point): ExperimentScene {
    const r = radius * 1.7, o = { x: 0, y: 0 };
    if(v===0)return circlePowerScene(t,r,construction,probe);
    if(v===3&&probe)return inversionPencil(probe,r,t,construction);
    const extent = v === 0 ? 2.5 : v === 1 ? 3.7 : 3.8;
    const s = scene(['相交弦定理', '切线等长', '两圆根轴', '整族圆反演'][v], '', '',
        v === 3 ? [-2.4, 4.6, -2.6, 2.6] : [-extent, extent, -extent, extent]);
    if (v === 1) {
        const p=probe??polar(o,r*1.7,t*.32),d=Math.hypot(p.x,p.y),angle=Math.atan2(p.y,p.x);
        s.handles=[{id:'circle-probe',at:p,ink:'amber'}];
        if(d<r-1e-10){circle(s,o,r,'cyan');body(s,p,.075,'amber');s.formula='圆内点不存在实切线';s.note='将 P 拖出圆外可恢复两条实切线；不把圆内的点画成切点。';s.readouts=[{label:'实切线条数',value:'0'},{label:'点到圆心距离',value:d.toFixed(3)}];s.detail=quantityBars([{label:'OP',value:d,ink:'amber'},{label:'R',value:r,ink:'cyan'}],[0,r*1.1],'点在圆内，没有实切线长度');
            observe(s,{id:'tangent-source',label:'圆内点 P',at:p,description:'OP<R，因此 PT²=OP²−R² 为负，没有实切线。拖出圆周观察 0→1→2 条切线的分支。',formula:'OP<R ⇒ 无实切线',readoutLabels:['实切线条数','点到圆心距离']},s.shapes);return s;}
        const alpha=Math.acos(Math.min(1,r/d));
        const ends = [polar(o, r, angle + alpha), polar(o, r, angle - alpha)];
        if (construction) { circle(s, o, d, 'muted', 0.2); dashed(s, o, p); }
        polygon(s, [o, ends[0], p, ends[1]], 'cyan', 0.055);
        ends.forEach((end, i) => {
            const start=s.shapes.length;
            path(s, [o, end], 'purple', 1.6, 0.8); path(s, [p, end], 'cyan', 2.6, 1, false, true);
            rightAngle(s, end, o, p); body(s, end, 0.06, 'cyan'); label(s, `T${i + 1}`, end, 'cyan');
            observe(s,{id:`tangent:${i}`,label:`切点 T${i+1}`,at:end,description:'OT 垂直 PT，因此同一张直角三角形同时给出切线长度平方、切点弦与反演点。圆上两个切点重合，只剩一条切线。',formula:'PT²=OP²−R² · OT⊥PT',readoutLabels:[i?'PT2':'PT1','Difference']},s.shapes.slice(start));
        });
        body(s, p, 0.085, 'amber'); label(s, 'P', p, 'amber');
        const chordMid=mix(ends[0],ends[1]);
        if(construction){path(s,ends,'purple',1.5,.65);body(s,chordMid,.045,'white');label(s,'P*',chordMid,'white',-12,-18);
            rightAngleMark(s,chordMid,{x:p.x-chordMid.x,y:p.y-chordMid.y},{x:ends[1].x-ends[0].x,y:ends[1].y-ends[0].y},.12);}
        s.formula = 'PT1 = PT2 · OT1 ⟂ PT1 · OT2 ⟂ PT2';
        s.note = '圆与 O 固定，P 沿外侧轨道运动。青色 T1、T2 是实时求出的切点；各切线垂直对应半径，且 PT1=PT2。调整尺寸会连同外点轨道一起缩放。';
        measured(s, { PT1: fixed(distance(p, ends[0]), 5), PT2: fixed(distance(p, ends[1]), 5), Difference: Math.abs(distance(p, ends[0]) - distance(p, ends[1])).toExponential(1) });
        s.readouts.push({label:'实切线条数',value:Math.abs(d-r)<1e-9?'1':'2'},{label:'OP·OP*',value:(d*distance(o,chordMid)).toFixed(5)});
        if(Math.abs(d-r)<1e-9){s.formula='P 在圆上 ⇒ 只有过 P 且垂直 OP 的一条切线';s.note='T1、T2 和 P 重合；外点切线段长度为零，不意味着切线整条直线消失。';const u={x:-p.y/r,y:p.x/r};path(s,[{x:p.x-u.x*3,y:p.y-u.y*3},{x:p.x+u.x*3,y:p.y+u.y*3}],'cyan',2.4,.9);}
        observe(s,{id:'tangent-source',label:'外点 P 与极线中点 P*',at:p,description:'两条切线的接触弦垂直 OP；其中点 P* 是 P 的反演像，OP·OP*=R²。改变 P 后，长度、接触弦与圆幂一起变化。',formula:'PT²=OP²−R² · OP·OP*=R²',readoutLabels:['PT1','PT2','OP·OP*','实切线条数']},s.shapes.filter(q=>q.ink==='cyan'||q.ink==='purple'));
        const tangent=distance(p,ends[0]);
        s.detail=quantityBars([{label:'OP²',value:d*d,ink:'white',segments:[{value:r*r,ink:'purple'},{value:tangent*tangent,ink:'cyan'}]},
            {label:'R²',value:r*r,ink:'purple'},{label:'PT²',value:tangent*tangent,ink:'cyan'}],[0,d*d],
            '同一平方长度刻度 · PT²=OP²−R² / OP·OP*=R²');
    } else if (v === 2) {
        const a = { x: -1.2, y: -0.25 }, b = { x: 1.25, y: 0.4 }, ra = r, rb = r * (0.92 + 0.22 * Math.sin(t * 0.47));
        circle(s, a, ra, 'cyan');const firstCircle=s.shapes[s.shapes.length-1];circle(s, b, rb, 'amber');const secondCircle=s.shapes[s.shapes.length-1];
        if (construction) dashed(s, a, b);
        const axis = radicalAxis(a, ra, b, rb), x = mix(axis[0], axis[1]);
        path(s, axis, 'purple', 2.6, 1, false, true); rightAngle(s, x, a, axis[0]);
        const axisShape=s.shapes.find(q=>q.glow)!;
        const d = distance(a, b), along = (d * d + ra * ra - rb * rb) / (2 * d);
        if (Math.abs(along) < ra) {
            const half = Math.sqrt(ra * ra - along * along), ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
            const intersections = [-1, 1].map(sign => ({ x: x.x - sign * uy * half, y: x.y + sign * ux * half }));
            path(s, intersections, 'white', 3, 0.85, false, true); intersections.forEach(q => body(s, q, 0.055, 'white'));
        }
        [a, b].forEach((q, i) => { body(s, q, 0.045, i ? 'amber' : 'cyan'); label(s, `O${i + 1}`, q, i ? 'amber' : 'cyan'); });
        body(s, x, 0.065, 'purple'); label(s, 'X', x, 'purple');
        const direction={x:(axis[1].x-axis[0].x)/distance(axis[0],axis[1]),y:(axis[1].y-axis[0].y)/distance(axis[0],axis[1])};
        const point=probe?foot(probe,axis[0],axis[1]):{x:x.x+direction.x*1.65*Math.sin(.63*t),y:x.y+direction.y*1.65*Math.sin(.63*t)};
        body(s,point,.065,'white');label(s,'Z',point,'white',16,16);s.handles=[{id:'circle-probe',at:point,ink:'white'}];
        if(construction){path(s,[a,point,b],'muted',1.2,.45);}
        const p1 = distance(point, a) ** 2 - ra * ra, p2 = distance(point, b) ** 2 - rb * rb;
        s.formula = 'ZO1²−R1² = ZO2²−R2²\n根轴 ⟂ 连心线 O1O2';
        s.note = '两圆圆心固定，仅金色半径周期变化。白色 Z 沿根轴巡游，分别量出 ZO₁²−R₁² 与 ZO₂²−R₂²；两值可以是负数且始终相等。X 是根轴与连心线的交点。';
        measured(s, { Power1: fixed(p1, 5), Power2: fixed(p2, 5), Difference: Math.abs(p1 - p2).toExponential(1) });
        observe(s,{id:'power-circle:0',label:'青圆的圆幂',at:a,description:`Π₁(Z)=ZO₁²−R₁²，当前 R₁=${ra.toFixed(3)}。圆幂是有向平方长度，圆内为负，不把它取绝对值。`,formula:'Π₁(Z)=ZO₁²−R₁²',readoutLabels:['Power1','Difference']},[firstCircle,axisShape]);
        observe(s,{id:'power-circle:1',label:'金圆的圆幂',at:b,description:`Π₂(Z)=ZO₂²−R₂²，当前 R₂=${rb.toFixed(3)}。只有半径按说明变化，两个圆心不漂移。`,formula:'Π₂(Z)=ZO₂²−R₂²',readoutLabels:['Power2','Difference']},[secondCircle,axisShape]);
        observe(s,{id:'radical-axis-probe',label:'根轴上的 Z',at:point,description:'Z 被投影在真实根轴上，拖动改变沿根轴的位置。两圆相交时根轴包含公共弦；不相交时根轴仍存在。',formula:'Π₁(Z)−Π₂(Z)=0',readoutLabels:['Power1','Power2','Difference']},[firstCircle,secondCircle,axisShape]);
        s.detail=quantityBars([{label:'圆幂 Π₁',value:p1,ink:'cyan'},{label:'圆幂 Π₂',value:p2,ink:'amber'}],
            [-5.4,7],'同一有向圆幂刻度 · 白线为零，负幂向左');
    } else {
        // Invert an entire pencil of circles, not just an isolated pair of markers.
        const sourceCenter = { x: r * (1.25 + 0.08 * Math.sin(t * 0.17)), y: r * (0.18 + 0.22 * Math.sin(t * 0.23)) }, sourceRadius = r * 0.66;
        s.handles=[{id:'circle-probe',at:sourceCenter,ink:'amber'}];
        if (construction) for (let j = 0; j < 7; j++) {
            const rho = r * (0.24 + j * 0.075), source = sample(q => polar(sourceCenter, rho, q), 0, TAU, 180);
            path(s, source, 'amber', 0.9, 0.28); path(s, source.map(q => invertPoint(q, r)), 'cyan', 1.1, 0.38);
        }
        const source = sample(q => polar(sourceCenter, sourceRadius, q), 0, TAU, 320);
        path(s, source, 'amber', 1.8, 0.9, false, true);const sourceShape=s.shapes[s.shapes.length-1];path(s, source.map(q => invertPoint(q, r)), 'cyan', 2.2, 0.95, false, true);const imageShape=s.shapes[s.shapes.length-1];
        if (construction) for (let j = 0; j < 28; j++) {
            const q = polar(sourceCenter, sourceRadius, j * TAU / 28); path(s, [q, invertPoint(q, r)], 'purple', 0.85, 0.24);
        }
        const p = polar(sourceCenter, sourceRadius, t * 0.6), inv = invertPoint(p, r);
        path(s, [o, distance(o, p) > distance(o, inv) ? p : inv], 'white', 1.4, 0.65);
        body(s, p, 0.075, 'amber'); body(s, inv, 0.075, 'cyan'); label(s, 'P', p, 'amber', 18, -18); label(s, "P′", inv, 'cyan', -20, 18);
        s.formula = 'O、P、P′ 在同一射线上\nOP × OP′ = R²';
        s.note = '紫色反演圆与 O 固定。金色源圆缓慢移动，青色像逐点重算；P、P′ 共用一条射线且距离乘积为 R²。源圆不经过 O，所以像仍为圆。';
        measured(s, { OP: fixed(distance(o, p)), "OP'": fixed(distance(o, inv)), Product: fixed(distance(o, p) * distance(o, inv), 5), 'R²': fixed(r * r, 5) });
        observe(s,{id:'inversion-pair',label:'同一射线上的 P 与 P′',at:p,description:'逐点反演不是把圆缩放：P 的距离越短，像点越远。拖动金色圆心可使源圆经过 O，像会退化为直线；极点处没有有限像。',formula:'P′=R²P/|P|² · OP·OP′=R²',readoutLabels:['OP',"OP'",'Product','R²']},[sourceShape,imageShape]);
        s.detail=productAreas([{label:'归一化乘积',first:distance(o,p)/r,second:distance(o,inv)/r,ink:'cyan'}],2.4,
            '矩形边长 OP/R 与 OP′/R · 面积恒为 1');
    }
    if (v !== 2) { circle(s, o, r, 'purple', 0.8); body(s, o, 0.035, 'white'); label(s, 'O', o, 'muted', -16, -16); }
    return s;
}
