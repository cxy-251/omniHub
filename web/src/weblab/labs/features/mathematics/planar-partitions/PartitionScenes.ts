import { body,circle,label,path,polygon,scene,type ExperimentScene,type Ink } from '../../../animation/ExperimentScene';
import {circumcircle,regions,type Site} from '../../../domain/geometry2d/PlanarRegions';
import type { PartitionModel } from './PartitionModel';
import {observe} from '../../../ui/experiment/ObservationFocus';
export function partitionScene(m:PartitionModel){
        const titles=['移动一点，整片区域重新划分','经过共圆，三角网发生翻边','圆的权重，改变区域的归属'];
        const s=scene(titles[m.variant],m.variant===2?'powerᵢ(X)=|X−Pᵢ|²−rᵢ²':'每个区域属于距离最近的点','算法几何 · 区域为固定边界内的真实裁剪',[-5.2,5.2,-3.2,3.2]);
        const sites=m.currentSites(),cells=regions(sites,[-4.9,4.9,-2.9,2.9],m.variant===2),inks:Ink[]=['cyan','purple','amber','coral'];
        for(const c of cells){const start=s.shapes.length;polygon(s,c.points,inks[c.site.id%4],.12);if(c.points.length)path(s,[...c.points,c.points[0]],inks[c.site.id%4],1.4,.65);
            observe(s,{id:`partition-site:${c.site.id}`,label:`种子 ${c.site.id} 的实际区域`,at:c.site,formula:m.variant===2?'Vᵢ={X:|X−Pᵢ|²−rᵢ²≤|X−Pⱼ|²−rⱼ²}':'Vᵢ={X:|X−Pᵢ|²≤|X−Pⱼ|²}',description:`当前真实裁剪面积 ${c.area.toFixed(6)}。轻点只选择要检查的种子，不移动任何点；拖动才固定整个当前构型。${m.variant===2?'圆的大小改变幂权重，不是把圆盘覆盖面积当作分区。':'颜色只是来源标记，距离比较与固定矩形裁剪共同确定边界。'}`,readoutLabels:['选中区域面积','面积覆盖误差','空区域']},s.shapes.slice(start));}
        const active=cells.find(c=>c.site.id===m.selected);if(active?.points.length){polygon(s,active.points,'amber',.14);path(s,[...active.points,active.points[0]],'amber',2.5,.85);}
        const triangles=m.variant===1?m.triangulation(sites):[],edges=new Set<string>();
        let emptyMargin=Infinity;
        if(m.variant===1)for(const triangle of triangles){
            const owned:typeof s.shapes=[];
            for(let i=0;i<3;i++){const a=triangle[i],b=triangle[(i+1)%3],key=[Math.min(a,b),Math.max(a,b)].join(':');if(!edges.has(key)){path(s,[sites[a],sites[b]],'white',1.6,.7);edges.add(key);}}
            const q=circumcircle(...triangle.map(i=>sites[i]) as [Site,Site,Site]);if(q){const others=sites.filter((_,i)=>!triangle.includes(i)),margin=Math.min(...others.map(p=>(p.x-q.center.x)**2+(p.y-q.center.y)**2-q.radius**2));emptyMargin=Math.min(emptyMargin,margin);
                if(triangle.includes(sites.findIndex(p=>p.id===m.selected))&&q.radius<9){circle(s,q.center,q.radius,'amber',.35);owned.push(s.shapes[s.shapes.length-1]);}
                const at={x:triangle.reduce((v,i)=>v+sites[i].x,0)/3,y:triangle.reduce((v,i)=>v+sites[i].y,0)/3};
                observe(s,{id:`delaunay-triangle:${triangle.map(i=>sites[i].id).join(':')}`,label:'三角形的真实空圆判据',at,formula:'其余点：|P−C|²−R²≥0',description:`真实外接圆 C=(${q.center.x.toFixed(4)},${q.center.y.toFixed(4)})，R=${q.radius.toFixed(5)}；其余点最小圆幂 ${margin.toExponential(3)}。零表示共圆临界，不能插值出两条同时合法的中间对角线。`,readoutLabels:['最小空圆余量','本次观察翻边数']},owned);}
        }
        for(const p of sites){if(m.variant===2)circle(s,p,p.radius,inks[p.id%4],.5);body(s,p,p.id===m.selected?.105:.07,inks[p.id%4]);}
        if(m.variant===1&&m.lastFlip&&m.time-m.lastFlip.time<1.5){
            const ids=m.lastFlip.afterIds;
            if(triangles.some(t=>ids.every(id=>t.some(i=>sites[i].id===id))))path(s,ids.map(id=>sites.find(p=>p.id===id)!),'amber',3.2,.95);
        }
        s.handles=sites.map(p=>({id:`site:${p.id}`,at:p,ink:inks[p.id%4]}));
        const area=cells.reduce((sum,c)=>sum+c.area,0),error=Math.abs(area-9.8*5.8);
        s.readouts=[{label:'面积覆盖误差',value:error.toExponential(2)},{label:'点数',value:String(sites.length)},{label:'选中区域面积',value:(cells.find(c=>c.site.id===m.selected)?.area??0).toFixed(3)},
            {label:'空区域',value:String(cells.filter(c=>c.area<1e-8).length)},{label:'观察时间',value:`${m.time.toFixed(1)} τ`}];
        if(m.variant===1)s.readouts.push({label:'本次观察翻边数',value:String(m.flipCount)});
        if(m.variant===1)s.readouts.push({label:'最小空圆余量',value:Number.isFinite(emptyMargin)?emptyMargin.toExponential(3):'无非退化三角形'});
        if(m.showProbe){const ranking=m.query(),first=ranking[0],second=ranking[1],nearest=[...ranking].sort((a,b)=>a.squared-b.squared||a.site.id-b.site.id)[0],begin=s.shapes.length;
            for(const [i,q]of [first,second].entries()){path(s,[m.probe,q.site],i?'purple':'amber',i?1.5:2.6,i?.6:.95);body(s,q.site,.035,i?'purple':'amber');}
            body(s,m.probe,.075,'white');s.handles=[...s.handles,{id:'query',at:m.probe,ink:'white'}];
            s.readouts.push({label:'查询点归属',value:`种子 ${first.site.id}`},{label:m.variant===2?'前两候选圆幂差':'前两候选距离平方差',value:(second.metric-first.metric).toExponential(3)});
            observe(s,{id:'partition-query',label:'白色查询点 X 的实际归属',at:m.probe,formula:m.variant===2?'比较 |X−Pᵢ|²−rᵢ²，不是只比较距离':'比较 |X−Pᵢ|²；并列时按稳定 ID 观察',description:`候选 ${first.site.id}：距离平方 ${first.squared.toFixed(6)}，指标 ${first.metric.toFixed(6)}；候选 ${second.site.id}：距离平方 ${second.squared.toFixed(6)}，指标 ${second.metric.toFixed(6)}。几何最近点为 ${nearest.site.id}。${m.variant===2&&nearest.site.id!==first.site.id?'当前几何最近者没有赢得圆幂归属。':'两条真实测距线来自同一个固定查询点。'}`,readoutLabels:['查询点归属','前两候选圆幂差','前两候选距离平方差']},s.shapes.slice(begin));}
        const d=scene('面积分配','', '',[0,sites.length,0,57]);
        if(m.variant===1&&m.lastFlip){const q=m.lastFlip,center={x:q.quad.reduce((n,p)=>n+p.x,0)/4,y:q.quad.reduce((n,p)=>n+p.y,0)/4},scale=Math.max(.1,...q.quad.map(p=>Math.hypot(p.x-center.x,p.y-center.y)));
            d.bounds=[-2.6,2.6,-1.2,1.2];
            for(const [offset,line,outline,ink,text]of[[-1.3,q.before,q.beforeQuad,'muted','替换前'],[1.3,q.after,q.quad,'amber','替换后']] as const){
                const map=(p:Site|{x:number;y:number})=>({x:offset+(p.x-center.x)/scale,y:(p.y-center.y)/scale});
                path(d,[...outline,outline[0]].map(map),'white',1,.5);path(d,line.map(map),ink,2.2,.9);outline.forEach(p=>body(d,map(p),.045,'cyan'));label(d,text,{x:offset,y:-1.05},ink,0,0,true);
            }d.caption='最近一次翻边 · 同一四点对照，灰线不是当前连接';
        }else{d.independentAxes=true;cells.forEach((c,i)=>path(d,[{x:i+.5,y:0},{x:i+.5,y:c.area}],inks[c.site.id%4],4,.9));d.caption=m.variant===1?'等待真实翻边 · 拖动一点可触发':'真实区域面积 · 固定总面积 56.84';}
        s.detail=d;return s;
    }
