import type {Point} from '../../../animation/ExperimentScene';
import type {ExperimentTask} from '../../../animation/ExperimentTask';
import {distance} from '../../../animation/ExperimentScene';
import {circumcenter,cross,equilateral,foot,radicalAxis,simsonFeet} from './GeometryMath';
import {circleSecant} from './CirclePowerConstruction';
import {curveVelocity} from './CurveAnalysis';
import type {GeometryFamilyId} from './GeometryModel';
export interface GeometryTaskContext {time:number;parameter:number;pen:number;vertices:readonly Point[];simsonPoint?:Point;circleProbe?:Point;napoleon:'outward'|'inward'}
const report=(pass:boolean,summary:string)=>({status:pass?'passed' as const:'running' as const,progress:pass?1:0,summary});
/** Every predicate reads construction data, never translated display labels or renderer pixels. */
export function geometryTasks(family:GeometryFamilyId,variant:number):readonly ExperimentTask<GeometryTaskContext>[]{
    if(family==='triangle-motion')return[{
        id:`triangle:${variant}`,label:['把垂心移到三角形外','检验直角时的九点重合','向内构造三心重合','制造垂足不共线的反例'][variant],
        description:['选钝角，或拖顶点做出钝角三角形；观察高必须延长到边外，而欧拉线仍成立。','选直角三角形；垂心与直角顶点重合，部分九点可以重合，不能强行摊开成九个不同点。','选等边三角形并切换向内构造，检验三个重心真正重合；非零向量的 120° 关系在此不定义。','在西姆松页把 P 拖离外接圆至少 0.3R，测得非零垂足三角形面积；圆外反例不会被吸回圆周。'][variant],
        sample:c=>{const [a,b,d]=c.vertices;if(Math.abs(cross(a,b,d))<.015)return{status:'unsupported',progress:0,summary:'三角形退化；先把顶点移离共线'};
            const o=circumcenter(a,b,d),r=distance(o,a),sides=c.vertices.map((p,i)=>distance(p,c.vertices[(i+1)%3]));
            if(variant===0){const sorted=[...sides].sort((a,b)=>a-b),pass=sorted[2]**2>sorted[0]**2+sorted[1]**2+.01;return report(pass,pass?'已构造钝角，垂心位于三角形外':'改变一个角超过 90°；重心仍保持在内部');}
            if(variant===1){const sorted=[...sides].sort((a,b)=>a-b),error=Math.abs(sorted[2]**2-sorted[0]**2-sorted[1]**2)/sorted[2]**2;return report(error<.001,`勾股相对误差 ${error.toExponential(2)}；满足后核对垂心与顶点`);}
            if(variant===2){const centers=c.vertices.map((p,i)=>{const q=c.vertices[(i+1)%3],out=equilateral(p,q,c.vertices[(i+2)%3]),e=c.napoleon==='inward'?{x:p.x+q.x-out.x,y:p.y+q.y-out.y}:out;return{x:(p.x+q.x+e.x)/3,y:(p.y+q.y+e.y)/3};});
                const spread=Math.max(...centers.map((p,i)=>distance(p,centers[(i+1)%3])));return report(c.napoleon==='inward'&&spread<.001,`三中心最大距离 ${spread.toFixed(5)}；使用向内构造与等边条件`);}
            if(!c.simsonPoint)return{status:'available',progress:0,summary:'先手动拖动 P，自动圆周运动不会制造反例'};
            const feet=simsonFeet(c.simsonPoint,c.vertices),area=Math.abs(cross(feet[0],feet[1],feet[2]))/2,away=Math.abs(distance(c.simsonPoint,o)-r);
            return report(away>.3*r&&area>.001,`偏离圆周 ${(away/r).toFixed(3)}R；垂足面积 ${area.toFixed(5)}`);
        }}];
    if(family==='circle-motion')return[{
        id:`circle:${variant}`,label:['观察圆外的同号根','找到唯一一条切线','找到负圆幂的根轴点','把整圆反演成直线'][variant],
        description:['将 P 移到圆外，等待两条有向直线同时穿过圆，验证两个实根同号且乘积为正。无交点的方向不会冒充零根。','把 P 放到圆周上，核对两个切点合并、只剩一条切线；圆内没有实切线，圆外有两条。','拖动根轴上的白点 Z，使它处于两圆公共内部，两个相等圆幂都为负。','移动金色源圆，使圆周经过极点 O；观察圆心幂差接近零、像从圆变成直线。'][variant],sample:c=>{
            const p=c.circleProbe,r=c.parameter*1.7;if(!p)return{status:'available',progress:0,summary:'先选择条件或直接拖动点，自由巡游不计作布置'};
            if(variant===0){const power=p.x*p.x+p.y*p.y-r*r,q=[circleSecant(p,r,c.time*.38),circleSecant(p,r,c.time*.38+1.05)];return report(power>1e-4&&q.every(s=>s&&s.roots[0]*s.roots[1]>0),q.every(Boolean)?`有向圆幂 ${power.toFixed(4)}；检查根的符号`:'有直线未穿圆；继续转动或把 P 移近圆周');}
            if(variant===1)return report(Math.abs(Math.hypot(p.x,p.y)-r)<.002*r,`OP/R=${(Math.hypot(p.x,p.y)/r).toFixed(4)}；圆上为一条切线`);
            if(variant===2){const a={x:-1.2,y:-.25},b={x:1.25,y:.4},rb=r*(.92+.22*Math.sin(c.time*.47)),axis=radicalAxis(a,r,b,rb),z=foot(p,axis[0],axis[1]),power=distance(z,a)**2-r*r;return report(power<-.1,`根轴圆幂 ${power.toFixed(4)}；负值表示位于公共内部`);}
            const D=p.x*p.x+p.y*p.y-(.66*r)**2;return report(Math.abs(D)<1e-7,`圆心幂差 D=${D.toExponential(3)}；点击“过极点”也可精确布置`);
        }}];
    return[{
        id:`curve:${variant}`,label:['横向瞬停、纵向仍动','收回笔尖消除尖点','收回笔尖消除尖点','接地时的瞬时零速','做出五瓣闭合滚线'][variant],
        description:variant===0?'暂停后调解析相位，使 x 的速度接近零而 y 仍在变化。轨迹切向由导数决定，不等于点到原点的方向。':variant===3?'暂停后将解析相位调到 0 或 2π，检验圆心平移与轮缘转动恰好抵消。跟随相机不会把地面参考系的零速抹掉。':variant===4?'把半径比设为 5、笔尖推到轮缘，核对五瓣轮缘轨迹；整圈后回到原构型而不是制造“混沌”。':'将笔尖收至 0.7r 以内。两项生成速度不能完全抵消，轮缘尖点变为圆滑轨迹。',sample:c=>{
            const v=curveVelocity(variant,c.time,c.parameter,c.pen);
            if(variant===0)return report(Math.abs(v.x)<.02*9.6*c.parameter&&Math.abs(v.y)>2*c.parameter,`vₓ=${v.x.toFixed(3)}，vᵧ=${v.y.toFixed(3)}；调解析相位而非播放速度`);
            if(variant===3)return report(Math.hypot(v.x,v.y)<.03*c.parameter,`地面参考系速率 ${Math.hypot(v.x,v.y).toFixed(5)}；两向量接地相消`);
            if(variant===4)return report(Math.abs(c.parameter-5)<1e-6&&Math.abs(c.pen-1)<1e-6,'半径比 5、笔尖 1r：五个轮缘尖点，一圈输入角闭合');
            return report(c.pen<=.7,`d/r=${c.pen.toFixed(3)}；下界 (R±r)(1−d/r) ${c.pen<1?'大于零':'为零'}`);
        }}];
}
