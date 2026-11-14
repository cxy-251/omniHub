import { body,circle,distance,fixed,path,profiledWheel,rod,rotor,scene,type ExperimentScene,type Ink,type Point } from '../../../animation/ExperimentScene';
import { sampleCurve,TAU } from '../../../animation/CurveSampling';
import type { StudioContext } from '../../../templates/ParametricStudioSpec';
import { gearAt,gearDimensions,gearProfile,planetPose,rackEnvelope } from './GearGeometry';
import { millingPose } from './MillingGeometry';
import { toolContactDetail } from './MachiningObservations';
import {millingDrive} from './MachiningDrive';

const origin={x:0,y:0},gearProfiles=new Map<string,Point[]>();
function profile(teeth:number,module:number,pressure=Math.PI/9):Point[]{
    const key=`${teeth}:${module}:${pressure}`;let cached=gearProfiles.get(key);
    if(!cached){cached=gearProfile(teeth,module,pressure);if(gearProfiles.size>32)gearProfiles.clear();gearProfiles.set(key,cached);}return cached;
}
const millingPaths=new Map<string,Point[]>();
export function millingScene(c:StudioContext):ExperimentScene{
    const power=Number(c.values.power),radius=Number(c.values.toolRadius),drive=millingDrive(c),phase=drive.phase,p=millingPose(power,radius,phase);
    const s=scene('刀具旋转，刀心沿等距轮廓进给','C = P + r n · |C−P| = r · 刀心路径按弧长推进',
        '圆形刀具与凸工件外轮廓相切；刀心按自己的路径近似等速进给。仅演示几何刀路，不求解切削力或材料去除。',[-3.45,3.45,-2.95,2.95]);
    const key=`${power}:${radius}`;let centers=millingPaths.get(key);
    if(!centers){centers=sampleCurve(q=>millingPose(power,radius,q).center,600);if(millingPaths.size>64)millingPaths.clear();millingPaths.set(key,centers);}
    if(c.values.showGuides){
        for(let i=0;i<28;i++)circle(s,millingPose(power,radius,i*TAU/28).center,radius,'amber',.08);
        path(s,[{x:-3,y:p.center.y},p.center,{x:p.center.x,y:-2.6}],'muted',1,.4);
    }
    if(c.values.showHistory)path(s,centers,'purple',1.5,.7,false,true);
    s.shapes.push({kind:'plate',points:p.contour.outline,ink:'cyan'});
    if(c.values.showHistory)path(s,sampleCurve(q=>millingPose(power,radius,q).contact,120,phase-.8,phase),'cyan',3.4,1,true,true);
    rotor(s,p.center,radius,drive.angle,'amber');body(s,p.center,.035,'white');body(s,p.contact,.055,'coral');
    if(c.values.showGuides)path(s,[p.contact,p.center],'coral',1.5,.8);
    s.detail=toolContactDetail(p.contact,p.center,p.normal,radius,drive.angle,p.contour.outline);
    s.readouts=[{label:'刀具半径',value:fixed(radius,2)},{label:'相切距离误差',value:Math.abs(distance(p.center,p.contact)-radius).toExponential(1)},
        {label:'轮廓方程残差',value:Math.abs(Math.abs(p.contact.x/p.contour.a)**power+Math.abs(p.contact.y/p.contour.b)**power-1).toExponential(1)},
        {label:'刀心一周路长',value:fixed(p.toolPathLength)},{label:'模型时间',value:`${fixed(c.time,2)} s`}];return s;
}
export function rackScene(c:StudioContext):ExperimentScene{
    const pressure=Number(c.values.pressure)*Math.PI/180,pitch=1.55,teeth=24,module=2*pitch/teeth;
    const dimensions=gearDimensions(teeth,module,pressure),phase=c.time*1.05,t=dimensions.minimum+(dimensions.maximum-dimensions.minimum)*(1-Math.cos(phase))/2,p=rackEnvelope(pitch,pressure,t);
    const wheel=gearAt(profile(teeth,module,pressure),origin,Math.PI/2-Math.PI/(2*teeth));
    const s=scene('一条直刀刃，包络出渐开线','刀架位移 = −Rθ · rᵦ = R cos α · t = θ + tan α',
        '固定工件坐标中的局部镜头：刀架相对工件平移并转动。演示单侧直刃的包络；齿根过渡为简化连接，不模拟切除。',[-.52,.52,1.12,1.95]);
    profiledWheel(s,origin,wheel,.24,'cyan');
    if(c.values.showGuides){circle(s,origin,dimensions.base,'purple',.55);circle(s,origin,pitch,'muted',.5);
        for(let i=0;i<=36;i++){const q=rackEnvelope(pitch,pressure,dimensions.minimum+(dimensions.maximum-dimensions.minimum)*i/36);path(s,[q.onLine(-1.4),q.onLine(1.4)],'purple',.8,.13);}}
    const envelope=sampleCurve(q=>rackEnvelope(pitch,pressure,q).contact,240,dimensions.minimum,dimensions.maximum);
    if(c.values.showHistory)path(s,envelope,'cyan',4,.95,false,true);
    rod(s,p.onLine(-1.35),p.onLine(1.35),'amber');body(s,p.contact,.012,'coral');
    const detail=scene('完整工件参考','单侧刀刃 → 渐开线','与主图同一齿形和刀刃坐标。',[-2,2,-2,2]);
    profiledWheel(detail,origin,wheel,.24,'cyan');path(detail,[p.onLine(-1.1),p.onLine(1.1)],'amber',1.6,.8);body(detail,p.contact,.055,'coral');s.detail=detail;
    detail.caption='完整工件 · 当前刀刃与同一接触点';
    const contactDistance=Math.hypot(p.contact.x,p.contact.y),cross=p.contact.x*p.direction.y-p.contact.y*p.direction.x;
    s.readouts=[{label:'压力角',value:`${fixed(Number(c.values.pressure),1)}°`},{label:'基圆半径',value:fixed(dimensions.base)},
        {label:'渐开线径向误差',value:Math.abs(contactDistance-dimensions.base*Math.sqrt(1+t*t)).toExponential(1)},
        {label:'刀刃距圆心',value:fixed(Math.abs(cross))},{label:'模型时间',value:`${fixed(c.time,2)} s`}];return s;
}
export function planetaryScene(c:StudioContext):ExperimentScene{
    const ratio=Number(c.values.sunRatio),carrier=c.time*.6,marker=Number(c.values.markerRadius??.68),first=planetPose(carrier,ratio,0,marker),inks:Ink[]=['cyan','coral','purple'];
    const s=scene('公转与自转，合成一条长轨迹','zₛ(ωₛ−ωc) + zₚ(ωₚ−ωc) = 0',
        '无内齿圈的开式行星轮系。太阳轮与行星轮采用同模数渐开线；描绘点固定在齿轮上，轨迹由实际自转与公转合成。',[-3.35,3.35,-3.35,3.35]);
    if(c.values.showGuides){circle(s,origin,first.sun.pitch+first.planet.pitch,'muted',.25);circle(s,origin,first.sun.pitch,'purple',.25);}
    if(c.values.showHistory)for(let j=0;j<3;j++)path(s,sampleCurve(q=>planetPose(q,ratio,j,marker).marker,700,carrier-TAU*3,carrier),inks[j],1.3,.55,true,true);
    for(let j=0;j<3;j++){const p=planetPose(carrier,ratio,j,marker);rod(s,origin,p.center,'muted');}
    profiledWheel(s,origin,gearAt(profile(24,.09),origin,first.sunAngle),.18,'amber');
    for(let j=0;j<3;j++){
        const p=planetPose(carrier,ratio,j,marker);profiledWheel(s,p.center,gearAt(profile(18,.09),p.center,p.planetAngle),.12,inks[j]);
        path(s,[p.center,p.marker],inks[j],1.6,.8);body(s,p.center,.05,'white');body(s,p.marker,.07,inks[j]);
    }
    body(s,origin,.07,'white');
    // Actual recent marker coordinates, not a modulo-2π plot of a generally non-periodic carrier cycle.
    const start=carrier-TAU*3,points=sampleCurve(q=>({x:q,y:planetPose(q,ratio,0,marker).marker.y}),420,start,carrier);
    const detail=scene('自转与公转合成','青色描绘点 · 最近三圈行星架角','', [start,carrier,-2.7,2.7]);
    detail.independentAxes=true;path(detail,points,'cyan',1.8,.9,false,true);
    path(detail,sampleCurve(q=>({x:q,y:planetPose(q,ratio).center.y}),420,start,carrier),'muted',1.2,.6);
    detail.shapes.push({kind:'particle',points:[{x:carrier,y:first.marker.y}],pixelRadius:2.5,ink:'cyan'});
    detail.caption='青描点 / 灰轮心 · 最近三圈解析参考';s.detail=detail;
    const slip=Math.abs(first.sun.pitch*ratio-((first.sun.pitch+first.planet.pitch)-first.planet.pitch*first.planetRate));
    s.readouts=[{label:'太阳 / 行星齿数',value:'24 / 18'},{label:'太阳轮 / 行星架',value:fixed(ratio,2)},
        {label:'行星自转 / 行星架',value:fixed(first.planetRate,3)},{label:'节圆速度差',value:slip.toExponential(1)},
        {label:'模型时间',value:`${fixed(c.time,2)} s`}];return s;
}
