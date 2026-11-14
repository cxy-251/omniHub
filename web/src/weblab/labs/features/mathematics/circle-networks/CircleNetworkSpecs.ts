import { body,circle,fixed,label,path,scene,type Ink } from '../../../animation/ExperimentScene';
import type { ParametricStudioSpec } from '../../../templates/ParametricStudioSpec';
import { apollonianPacking,invertDisk,pappusChain,steinerChain,tangencyError } from './CircleNetworkModel';
import { constructionFocus } from '../../../ui/experiment/GeometryLayers';
import {networkInquirySpec,networkPhase} from './NetworkInquiry';
const colors:Ink[]=['cyan','amber','purple','coral'];
const schema=[{kind:'number',key:'shape',label:'构型偏心程度',defaultValue:.48,minimum:.12,maximum:.68,step:.01,decimals:2},
    {kind:'number',key:'count',label:'圆链数量',defaultValue:12,minimum:3,maximum:18,step:1,decimals:0},
    {kind:'number',key:'depth',label:'填圆递归层数',defaultValue:4,minimum:1,maximum:6,step:1,decimals:0},
    {kind:'number',key:'speed',label:'播放倍率',defaultValue:1,minimum:.25,maximum:4,step:.25,decimals:2},
    {kind:'number',key:'amplitude',label:'构型巡游振幅',defaultValue:.04,minimum:0,maximum:.07,step:.005,decimals:3}] as const;
export const circleNetworkSpecs:readonly ParametricStudioSpec[]=[
    ['steiner-circle-chain','斯坦纳圆链','大小不同，仍然首尾相切','圆数决定闭合比例，反演把同心圆链变成偏心圆链。'],
    ['apollonian-packing','阿波罗尼斯填圆','每一个空隙，都藏着下一圈圆','四圆相切关系递归填充有限层；外包圆始终固定。'],
    ['pappus-circle-chain','帕普斯圆链','越接近端点，圆越小、层次越密','同一个鞋匠刀形区域，联系相切约束、编号与半径序列。'],
].map(([id,tab,title,subtitle],variant):ParametricStudioSpec=>({id,tab,schema:[...schema.filter(p=>(p.key!=='count'&&p.key!=='depth'||p.key===(variant===0?'count':variant===1?'depth':''))&&(variant!==0||p.key!=='amplitude'))
        .map(p=>variant===2&&p.key==='shape'?{...p,label:'内部半圆直径比',defaultValue:.5,minimum:.25,maximum:.75}:p),
        {kind:'number' as const,key:'selectedCircle',label:'选中圆 / 生成关系',defaultValue:4,minimum:1,maximum:399,step:1,decimals:0}],
    object:{id:variant===2?'pappus-chain':'circle-inversion-networks',label:'相切圆族',keys:['shape','speed','amplitude'],chain:['相切条件','圆的反演','圆链与填充']},
    parameters:{common:variant===0?['shape','count']:variant===1?['shape','depth','amplitude']:['shape','amplitude'],help:{
        shape:{hint:variant===2?'移动内部半圆的划分点；端点和外部半圆固定':'改变合法反演构型，所有圆仍保持真实相切',rangeLabels:variant===2?['左半圆较小','左半圆较大']:['接近对称','明显偏心'],change:'live'},
        count:{hint:'自动选择满足闭合比例的内外圆，最后一圆真实接上第一圆',rangeLabels:['较疏','较密']},
        depth:{hint:'有限层、最多 400 圆；透明度显现不改变半径',rangeLabels:['首层','细密填充']},
        amplitude:{hint:'零时固定构型；非零时围绕设定值连续巡游，当前值显示在读数中',rangeLabels:['固定构型','明显巡游']},
        selectedCircle:{hint:'也可直接点选圆心；填圆会高亮该圆与它的三个父圆',rangeLabels:['大圆','更深层的小圆']}}},
    actions:variant===1?[{id:'ExpandPacking',label:'继续填一层真实间隙',run:ctx=>({depth:Math.min(6,Number(ctx.values.depth)+1)})}]:[],
    presentation:{title,subtitle,readout:'最大相切误差',sideControls:true,controlColumns:1,compactDetail:true,compactObservationHeight:96,compactControlsHeight:176,wideDetail:true,observationFirst:true,metrics:true,compactPlotAspect:1.25,
        steps:[{title:'从形状直接调整',description:'金色柄对应当前构型值；拖动后将巡游振幅归零。固定外圆和端点不动；圆环是真实几何，彩色小点标示观察位置。'},
            {title:'关系来自同一模型',description:variant===0?'同心闭合比例先由圆数确定，再进行反演。自动演示移动圆链相位，内外圆边界不随相位漂移。':variant===1?'带符号曲率满足 Descartes 关系；外包圆曲率为负。有限层按真实间隙递归，不声称无穷圆都已经画出。':'第 0 圆位于基线上，后续圆同外圆、左内圆及前一圆相切。副图显示同一编号下的半径与圆心高度。'}]},
    drag:(id,p,ctx)=>id.startsWith('circle:')?{selectedCircle:Number(id.split(':')[1]),...(variant===0?{}:{amplitude:0})}:{shape:Math.max(variant===2?.25:.12,Math.min(variant===2?.75:.68,variant===2?(p.x+3)/6:(p.x+2.7)/8)),...(variant===0?{}:{amplitude:0})},
    frame:ctx=>{
        const raw=Number(ctx.values.shape),phase=networkPhase(ctx);
        const e=Math.max(variant===2?.25:.12,Math.min(variant===2?.75:.68,raw+(variant!==0?Number(ctx.values.amplitude??0)*Math.sin(phase*.63):0)));
        const s=scene(title,'相切残差 = |圆心距离 − 有向半径和的绝对值|','竞赛几何 · 巡游是构型驱动，不是刚体碰撞',variant===2?[-3.5,3.5,-2.1,2.1]:[-3.2,3.2,-3.2,3.2]);
        let error=0,radii:number[]=[],heights:number[]=[];let handles:NonNullable<typeof s.handles>[number][]=[];
        if(variant===2){
            const p=e,chain=pappusChain(p,28);const arc=(x:number,r:number)=>Array.from({length:129},(_,i)=>({x:x+r*Math.cos(Math.PI*i/128),y:-1.6+r*Math.sin(Math.PI*i/128)}));
            path(s,arc(0,3),'white',2);s.shapes[s.shapes.length-1].objectIds=['network-boundary:outer'];path(s,arc(-3+3*p,3*p),'purple',2);s.shapes[s.shapes.length-1].objectIds=['network-boundary:left'];path(s,arc(3*p,3*(1-p)),'muted',2);
            for(const c of chain.slice(1)){circle(s,c,c.r,colors[c.depth%4],.85);s.shapes[s.shapes.length-1].objectIds=[`network-circle:${c.depth}`];radii.push(c.r);heights.push(c.y+1.6);
                error=Math.max(error,Math.abs(Math.hypot(c.x,c.y+1.6)-(3-c.r)),Math.abs(Math.hypot(c.x+3-3*p,c.y+1.6)-(3*p+c.r)));}
            const selectedIndex=Math.min(chain.length-1,Number(ctx.values.selectedCircle??4)),selected=chain[selectedIndex];circle(s,selected,selected.r,'amber',1);s.shapes[s.shapes.length-1].objectIds=[`network-circle:${selectedIndex}`];handles=chain.slice(1,16).map((c,i)=>({id:`circle:${i+1}`,at:c,ink:'amber'}));
            for(let i=1;i<chain.length;i++)error=Math.max(error,tangencyError(chain[i-1],chain[i]));
            label(s,'n = 0：基线上的右内圆',{x:1.9,y:-1.85},'muted',0,0,true);
        }else{
            const circles=variant===0?steinerChain(Number(ctx.values.count),e,phase):apollonianPacking(Number(ctx.values.depth)).map(c=>invertDisk(c,e));
            const selectedIndex=Math.min(circles.length-1,Number(ctx.values.selectedCircle??4)),selected=circles[selectedIndex];
            for(let i=0;i<circles.length;i++){const c=circles[i],scale=2.8;
                const alpha=variant===1?Math.min(1,.65+Math.max(0,Math.sin(phase*.7-c.depth*.4))*.35):.9;
                circle(s,{x:c.x*scale,y:c.y*scale},Math.abs(c.r)*scale,i===0?'white':colors[Math.max(0,c.depth-1)%4],alpha);
                s.shapes[s.shapes.length-1].objectIds=[`network-circle:${i}`];if(i>0){radii.push(Math.abs(c.r)*scale);heights.push(c.y*scale);}
            }
            circle(s,{x:selected.x*2.8,y:selected.y*2.8},Math.abs(selected.r)*2.8,'amber',1);
            s.shapes[s.shapes.length-1].objectIds=[`network-circle:${selectedIndex}`];
            handles=circles.slice(1,65).map((c,i)=>({id:`circle:${i+1}`,at:{x:c.x*2.8,y:c.y*2.8},ink:'amber'}));
            if(variant===1){const base=apollonianPacking(Number(ctx.values.depth)),parents=base[selectedIndex].parents??[];
                const point={x:selected.x*2.8,y:selected.y*2.8};constructionFocus(s,parents.map(parent=>{const p=invertDisk(parent,e);return[point,{x:p.x*2.8,y:p.y*2.8}];}),[point]);
                for(const parent of parents){const p=invertDisk(parent,e);circle(s,{x:p.x*2.8,y:p.y*2.8},Math.abs(p.r)*2.8,'purple',.8);}}
            if(variant===0){for(let i=2;i<circles.length;i++){
                error=Math.max(error,tangencyError(circles[i],circles[0]),tangencyError(circles[i],circles[1]),tangencyError(circles[i],circles[i+1]??circles[2]));}
                const c=circles[2];body(s,{x:c.x*2.8,y:c.y*2.8},.055,'amber');
            }else{const base=apollonianPacking(Number(ctx.values.depth));for(const c of base)if(c.parents)for(const parent of c.parents)error=Math.max(error,tangencyError(invertDisk(c,e),invertDisk(parent,e)));}
        }
        s.handles=[{id:'shape',at:{x:variant===2?-3+6*e:-2.7+e*8,y:variant===2?-1.6:-2.95},ink:'amber'},...handles];
        s.readouts=[{label:'最大相切误差',value:(error*(variant===2?1:2.8)).toExponential(2)},{label:'实际圆数',value:String(radii.length)},{label:variant===2?'当前半圆划分比':'当前反演偏心参数',value:e.toFixed(3)},{label:'模型',value:'有限圆族 · 固定基准'}];
        const d=scene('半径序列','', '',[0,Math.max(1,radii.length),-.2,3]);
        d.independentAxes=true;
        path(d,radii.map((r,i)=>({x:i,y:r})),'cyan',2);if(variant===2)path(d,heights.map((y,i)=>({x:i,y})),'amber',2);
        d.caption=variant===2?'青：半径 · 金：圆心高度 · n=1…27，后续省略':'同一主图世界坐标的实际半径序列';s.detail=d;return s;
    },
})).map(networkInquirySpec);
