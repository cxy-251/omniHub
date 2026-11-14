import type { SimulationExhibitSpec,ExhibitSimulation } from '../../../templates/SimulationExhibitSpec';
import { PartitionModel } from './PartitionModel';
import { partitionScene } from './PartitionScenes';
const model=(m:unknown)=>m as PartitionModel;
export const partitionSpecs:readonly SimulationExhibitSpec[]=[
    ['voronoi-moving-sites','最近点分区','移动一点，整片区域重新划分'],
    ['delaunay-edge-flips','三角网翻边','经过共圆，三角网发生翻边'],
    ['power-diagram-regions','圆幂加权分区','圆的权重，改变区域的归属'],
].map(([id,tab,title],variant)=>({id,tab,
    schema:[{kind:'number',key:'count',label:'种子点数量',defaultValue:16,minimum:4,maximum:32,step:1,decimals:0},
        {kind:'number',key:'radius',label:'选中圆半径',defaultValue:.6,minimum:.1,maximum:1.5,step:.01,decimals:2},
        {kind:'toggle',key:'moving',label:'点位自动巡游',defaultValue:true},
        {kind:'toggle',key:'showProbe',label:'显示可拖动归属查询点',defaultValue:true},
        {kind:'number',key:'speed',label:'播放倍率',defaultValue:1,minimum:.25,maximum:4,step:.25,decimals:2}],
    parameters:{common:variant===2?['radius','moving','showProbe']:['count','moving','showProbe'],help:{count:{hint:'4–32 个真实种子点；添加/删除也会同步数量',rangeLabels:['疏','密']},
        moving:{hint:'关闭时固定所有点当前可见位置；重新开启从同一位置开始有界规定巡游，不跳回旧种子'},showProbe:{hint:'白色 X 可直接拖动；候选距离或圆幂来自同一个真实查询位置'},
        radius:{hint:'先拖动选中圆心，再调它的圆幂权重；普通分区页的半径不参与计算',rangeLabels:['权重小','权重大']}}},
    presentation:{title,subtitle:'直接拖动点；同组 Tab 保留布局，改变的连接和面积都来自几何计算。',readout:'面积覆盖误差',compactDetail:true,compactObservationHeight:96,compactControlsHeight:176,sideControls:true,controlColumns:1,observationFirst:true,metrics:true,
        steps:[{title:'点、区域和连接是一套数据',description:variant===1?'金色外接圆对应选中点周围的三角形。四点共圆附近，合法对角线会更换；这是真实拓扑事件。':variant===2?'颜色属于圆幂最小的种子。增大半径会改变权重，一些圆的区域可以完全消失。':'每条边界上的点到两个相邻种子等距。移动种子时，所有区域在同一固定矩形中重新裁剪。'},
            {title:'操作与核验',description:'拖点会停止巡游并选中它；添加、删除作用于当前布局。三 Tab 共用保存的点位、权重和观察时间。副图是真实面积，合计始终覆盖同一矩形。'}]},
    editing:{storageKey:'module:point-partition:v1',save:m=>model(m).save(),restore:(m,x)=>model(m).restore(x),drag:(m,id,p)=>model(m).drag(id,p),sync:m=>model(m).sync(),
        preserveExactOnSync:['radius'],
        select:(m,id)=>id.startsWith('partition-site:')?model(m).select(Number(id.slice(15))):false,
        actions:[{id:'add-site',label:'添加一个点',run:m=>model(m).add()},{id:'remove-site',label:'删除选中的点',run:m=>model(m).remove()},
            {id:'hold-partition',label:'固定当前布局 · 检查邻域',run:m=>model(m).setMoving(false)},
            ...(variant===0?[{id:'bisector-query',label:'在最近点对的中点查询',run:(m:ExhibitSimulation)=>model(m).bisectorProbe()}]:
                [{id:'partition-counterexample',label:variant===1?'载入可触发翻边的四点构型':'载入几何最近点不赢的示例',run:(m:ExhibitSimulation)=>model(m).example(variant===1?'flip':'power')}])]},
    tasks:[{id:`${id}:inquiry`,label:variant===0?'查询真实最近点分界':variant===1?'跨过共圆条件，触发一次真实翻边':'几何最近者不一定获得圆幂区域',
        description:variant===0?'固定构型，将白查询点放到两个最近候选的等距位置；两条实际距离平方应相同。可用最近点对中点按钮建立可核验条件。':variant===1?'载入四点构型，拖动右上点从 y=1.2 到 y<1，真正更换合法对角线。观察的是同一四点的前后快照，不是平滑补线。':'载入圆幂对照，查询点放在小圆心附近。较远但权重较大的圆可以胜出；两种距离与指标必须由当前点重算。',sample:ctx=>{
            const m=model(ctx.model),q=m.query(),nearest=[...q].sort((a,b)=>a.squared-b.squared||a.site.id-b.site.id)[0],pass=variant===0?!m.moving&&m.showProbe&&q[0].squared>.0001&&Math.abs(q[0].metric-q[1].metric)<1e-8:
                variant===1?m.flipCount>0&&!!m.lastFlip:m.showProbe&&nearest.site.id!==q[0].site.id;
            return{status:pass?'passed':'running',progress:pass?1:0,summary:variant===1?`本次真实翻边 ${m.flipCount} 次`:`几何最近：${nearest.site.id}；实际指标最小：${q[0].site.id}；前两差 ${(q[1].metric-q[0].metric).toExponential(3)}`};}}],
    create:values=>new PartitionModel(values,variant),frame:m=>partitionScene(model(m)),
}));
