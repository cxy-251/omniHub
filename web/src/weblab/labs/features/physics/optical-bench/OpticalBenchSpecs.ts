import type { SimulationExhibitSpec } from '../../../templates/SimulationExhibitSpec';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import { OpticalBenchModel } from './OpticalBenchModel';
import { opticalBenchScene } from './OpticalBenchScenes';
import {appendOpticalInquiry,opticalInquirySchema,opticalInquiryTasks,opticalInterfaceChoices,tirAtlas} from './OpticalInquiry';
const number=(key:string,label:string,defaultValue:number,minimum:number,maximum:number,step:number):ParameterSchema[number]=>({kind:'number',key,label,defaultValue,minimum,maximum,step,decimals:2});
const cast=(x:unknown)=>x as OpticalBenchModel;
export const opticalBenchSpecs:readonly SimulationExhibitSpec[]=[
    ['optics-mirror-network','多镜反射','转动镜面，整条光路跟着改变','拖动金色镜心移动位置，紫色柄转动镜面，青色柄改变光源方向。'],
    ['optics-refraction-tir','折射与全反射','临界角之后，透射分支消失','从介质内部发射，观察真实界面上的反射与透射功率分配。'],
    ['optics-prism-spectrum','棱镜色散','光穿过棱镜，颜色走向不同','光谱只是波长的显示映射；路径由逐界面折射计算。'],
    ['optics-lens-bundle','透镜与像差','边缘光线，未必聚在同一点','改变孔径与接收屏位置，观察球面透镜的实际光束。'],
].map(([id,tab,title,subtitle],variant)=>({id,tab,timeUnit:'τ' as const,displayOnly:['inspectRay','inspectContact'],tasks:opticalInquiryTasks(variant),...(variant===1?{atlas:tirAtlas}:{}),
    eventInspection:{key:'inspectContact',filterKey:'inspectRay',label:'检查当前构型的真实光路界面',hint:'按当前入射线选择界面；标注的是几何路长 cm，不是飞行时刻，点选不改变器件或演示时间。',unit:'cm',latestLabel:'第一个实际界面',refreshLabel:'刷新当前构型界面',events:(m,v)=>opticalInterfaceChoices(cast(m),v)},
    schema:[number('aim','光源方向 / °',variant===1?28:0,-74,74,.25),number('angle',variant===0?'选中镜片角 / °':'棱镜转角 / °',variant===0?45:0,variant===0?-180:-22,variant===0?180:22,.5),
        number('index','介质折射率',1.5,1.2,1.8,.01),number('apex','棱镜顶角 / °',60,45,72,.5),number('aperture','入射束半孔径 / cm',1.1,.2,1.35,.01),number('screen','接收屏 x / cm',2.8,1.5,4.7,.01),
        number('speed','演示播放倍率',1,.25,4,.25),{kind:'toggle' as const,key:'source',label:'持续光源',defaultValue:true}].filter(p=>['speed','source'].includes(p.key)||
            (variant===0?['aim','angle']:variant===1?['aim','index']:variant===2?['angle','apex']:['aperture','screen','index']).includes(p.key)).concat(opticalInquirySchema(variant)),
    parameters:{common:[...(variant===0?['angle','source']:variant===1?['aim','index','source']:variant===2?['angle','apex','source']:['aperture','screen','source']),'inspectRay'],help:{
        aim:{hint:'方向相对水平；画面 θ 相对金色首界面法线，临界角由实际折射率计算',rangeLabels:['向下','向上']},index:{hint:'非吸收教学介质；界面功率采用非偏振 Fresnel 系数',rangeLabels:['弱折射','强折射']},
        screen:{hint:'屏幕移动会重新求交，落点来自光线真实命中',rangeLabels:['靠近透镜','远离透镜']},inspectRay:{hint:'选择一个真实入射波长/高度，点选图中界面可同步；不会改动光源方向或位置',change:'live'}}},
    ...(variant===1?{presets:[{id:'tir',label:'首面全反射',hint:'光从 n=1.5 内部向上表面入射',values:{aim:28,index:1.5,source:true}},
        {id:'transmit',label:'首面有透射',hint:'改变的是相对水平发射方向，实际首面法线由几何求交',values:{aim:70,index:1.5,source:true}},
        {id:'critical',label:'临界附近',hint:'检查实际首面入射角与 asin(1/n)，不把发射角直接当入射角',values:{aim:48.25,index:1.5,source:true}}]}:variant===3?{presets:[{id:'narrow',label:'近轴窄束',hint:'先用小孔径寻找屏幕位置，再逐渐放宽',values:{aperture:.25,index:1.5,screen:2.8,source:true}},
            {id:'wide',label:'全孔径球差',hint:'保留实际球面透镜，查看边缘和中央不同的光路',values:{aperture:1.2,index:1.5,screen:2.8,source:true}}]}:{}),
    presentation:{title,subtitle,observationDetails:true,readout:'功率平衡误差',sideControls:true,controlColumns:1,compactDetail:true,compactObservationHeight:96,compactControlsHeight:176,observationFirst:true,metrics:true,compactPlotAspect:1.45,
        steps:[{title:'先动一个部件',description:subtitle},{title:'怎样核验',description:'每条线携带波长与功率。吸收、逃逸与截断分别记账；透明介质允许多次反射。亮点只是传播方向标记，不把慢速光点当真实光速，也不把光线叠加当波动干涉。'}]},
    editing:{storageKey:`module:optical-bench:${variant}:v1`,preserveExactOnSync:['aim','angle'],save:m=>cast(m).save(),restore:(m,x)=>cast(m).restore(x),drag:(m,id,p)=>cast(m).drag(id,p),select:(m,id)=>cast(m).selectContact(id),sync:m=>cast(m).sync()},
    create:v=>new OpticalBenchModel(v,variant),frame:(m,v)=>{const s=opticalBenchScene(cast(m));appendOpticalInquiry(s,cast(m),v);return s;},
}));
