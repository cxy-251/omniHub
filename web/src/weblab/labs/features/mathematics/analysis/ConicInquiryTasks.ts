import type {ExperimentTask} from '../../../animation/ExperimentTask';
import type {StudioContext} from '../../../templates/ParametricStudioSpec';
import {distance} from '../../../animation/ExperimentScene';
import {hyperbolaPoint,tiltedParabolaPath} from '../conic-studio/ConicGeometry';
import {parabolaChord,hyperbolaTangent} from '../conic-relations/ConicRelationGeometry';
import {parabolaCurvature,parabolaSegment,parabolicTriangles,signedPolygonArea,hyperbolicCoordinates} from '../advanced-geometry/AdvancedGeometry';
const definitions:Record<string,readonly[string,string]>={
    'parabola-focus-directrix':['改变聚焦条件，而不改变等距定义','固定观察点，将平行束偏转至少 0.08 rad，使真实反射光线到 F 的最短距离超过 0.03；抛物线的焦点—准线等距条件仍成立。'],
    'parabola-chord-tangent':['用宽弦检验导数与平方间距','固定观察点，把横向半弦宽调至至少 1；同时核验弦斜率等于 P 的导数，而中点到 P 的竖间距是 h²/4f，不是 h。'],
    'parabola-segment-quadrature':['填至千分之一以内，保留余量','固定弓形位置，细分至至少 4 层；按真实小三角形相加，使剩余面积占弓形小于 10⁻³，仍保留非零缺口。'],
    'parabola-normal-envelope':['定位渐屈线真正的尖点','固定原抛物线顶点 u=0，查看曲率中心 (0,2f)；它是法线包络尖点，不是原抛物线焦点 (0,f)。'],
    'hyperbola-distance-difference':['在左支找到负的焦距差','固定左支观察点，核验有符号 PF₁−PF₂=−2a；长度本身保持非负，不通过把长度画成负数实现。'],
    'hyperbola-tangent-area':['左支的中点与恒面积','切换左支并将 |u| 调到 0.5 以上；核验真实切点仍为渐近线截点中点，三角形绝对面积仍为 ab。'],
    'hyperbola-asymptotic-product':['两个负坐标，乘积仍为正','选择左支并固定点，观察 U<0、V<0 而 UV=1；小图必须出现在第三象限，不能把数值取绝对值搬回第一象限。'],
    'hyperbola-sector-logarithm':['左支也有有向积分','在左支固定 u>0.3，核验从 −1 到 U 的 ∫dX/X=ln|U|=−u<0；原双曲扇形的方向也随镜像改变。'],
};
export function conicInquiryTasks(id:string):readonly ExperimentTask<StudioContext>[]{
    const d=definitions[id];if(!d)return[];
    return[{id:`${id}:inquiry`,label:d[0],description:d[1],sample:c=>{
        if(c.values.probeAutomatic!==false)return{status:'available',progress:0,summary:'先固定观察点，自动巡游不替你完成条件布置'};
        const u=Number(c.values.probePosition),f=Number(c.values.focal),e=Number(c.values.eccentricity),left=c.values.probeBranch==='left';let pass=false,summary=d[0];
        if(id==='parabola-focus-directrix'){const tilt=Number(c.values.sourceTilt),ray=tiltedParabolaPath(f,u,tilt);pass=Math.abs(tilt)>=.08&&ray.miss>.03;summary=`倾角 ${tilt.toFixed(3)} rad，反射线偏离 F ${ray.miss.toFixed(5)}`;}
        else if(id==='parabola-chord-tangent'){const h=Number(c.values.chordHalf),q=parabolaChord(f,u,h),slope=(q.b.y-q.a.y)/(q.b.x-q.a.x),gap=q.mid.y-q.point.y;pass=h>=1&&Math.abs(slope-q.slope)<1e-8&&Math.abs(gap-h*h/(4*f))<1e-8;summary=`弦斜率 ${slope.toFixed(4)}，竖间距 ${gap.toFixed(5)}，h²/4f=${(h*h/(4*f)).toFixed(5)}`;}
        else if(id==='parabola-segment-quadrature'){const depth=Number(c.values.depth),h=Number(c.values.halfChord),q=parabolaSegment(f,u,h),sum=parabolicTriangles(f,u,h,depth).reduce((sum,t)=>sum+Math.abs(signedPolygonArea(t)),0),remaining=(q.area-sum)/q.area;pass=depth>=4&&remaining>0&&remaining<.001;summary=`真实填入 ${sum.toFixed(6)}；相对剩余 ${remaining.toExponential(3)}`;}
        else if(id==='parabola-normal-envelope'){const q=parabolaCurvature(f,u);pass=Math.abs(u)<.001&&distance(q.center,{x:0,y:2*f})<1e-7;summary=`C=(${q.center.x.toFixed(4)},${q.center.y.toFixed(4)})，焦点高度 f=${f.toFixed(3)}`;}
        else if(id==='hyperbola-distance-difference'){const q=hyperbolaPoint(e,u),P={x:left?-q.point.x:q.point.x,y:q.point.y},diff=distance(P,q.left)-distance(P,q.right);pass=left&&Math.abs(diff+2)<1e-8;summary=`PF₁−PF₂=${diff.toFixed(6)}；两个焦距仍各自为正` ;}
        else if(id==='hyperbola-tangent-area'){const b=Math.sqrt(e*e-1),q=hyperbolaTangent(1,b,u),area=Math.abs(q.first.x*q.second.y-q.first.y*q.second.x)/2;pass=left&&Math.abs(u)>.5&&Math.abs(area-b)<1e-8;summary=`|u|=${Math.abs(u).toFixed(3)}，|S|=${area.toFixed(5)}，ab=${b.toFixed(5)}`;}
        else{const b=Math.sqrt(e*e-1),q=hyperbolicCoordinates(1,b,u,left?-1:1),log=Math.log(Math.abs(q.U));
            if(id==='hyperbola-asymptotic-product'){pass=left&&q.U<0&&q.V<0&&Math.abs(q.U*q.V-1)<1e-8;summary=`U=${q.U.toFixed(4)}，V=${q.V.toFixed(4)}，UV=${(q.U*q.V).toFixed(6)}`;}
            else{pass=left&&u>.3&&q.sectorArea<0&&log<0&&Math.abs(log+u)<1e-8;summary=`ln|U|=${log.toFixed(5)}，−u=${(-u).toFixed(5)}，有向扇形面积 ${q.sectorArea.toFixed(5)}`;}}
        return{status:pass?'passed':'running',progress:pass?1:0,summary};
    }}];
}
