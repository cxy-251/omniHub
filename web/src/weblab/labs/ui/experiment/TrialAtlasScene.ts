import {label,path,scene,type ExperimentScene,type Ink} from '../../animation/ExperimentScene';
import {defaultTrialColors,type TrialAtlas} from '../../animation/TrialAtlas';
import {quantityBars} from './RelationDiagrams';
const inks:Ink[]=['cyan','coral','purple','amber'];
/** A result lattice is not a motion plot: axes can carry different parameters and units. */
export function trialAtlasScene(atlas:TrialAtlas):ExperimentScene{
    const {x,y}=atlas.spec,colors=atlas.spec.colors??defaultTrialColors,dx=(x.maximum-x.minimum)/(x.samples-1),dy=(y.maximum-y.minimum)/(y.samples-1);
    const fieldBounds:[number,number,number,number]=[x.minimum-dx/2,x.maximum+dx/2,y.minimum-dy/2,y.maximum+dy/2];
    const [l,r,b,t]=fieldBounds,w=r-l,h=t-b,s=scene('独立试验 · 结局地图',`${x.label} × ${y.label}`,
        `${atlas.spec.description??'每格独立求解'} · 已完成 ${Math.round(atlas.progress*100)}% · 空格是尚未判定，不是零结果。点击已完成格可恢复包含固定条件的完整题设。`,[l-w*.1,r+w*.08,b-h*.21,t+h*.12]);
    s.independentAxes=true;s.field={columns:x.samples,rows:y.samples,values:atlas.values,minimum:0,maximum:colors.length-1,bounds:fieldBounds,colors,sampling:'nearest',revision:atlas.revision};
    path(s,[{x:l,y:b},{x:r,y:b},{x:r,y:t},{x:l,y:t},{x:l,y:b}],'muted',1,.7);
    label(s,x.label,{x:(l+r)/2,y:b-h*.16},'white',0,0,true);label(s,y.label,{x:l,y:t+h*.07},'white',0,0,true);
    for(let i=0;i<=4;i++){const px=x.minimum+(x.maximum-x.minimum)*i/4,py=y.minimum+(y.maximum-y.minimum)*i/4;
        label(s,px.toFixed(2),{x:px,y:b-h*.06},'muted',0,0,true);label(s,py.toFixed(2),{x:l-w*.045,y:py},'muted',0,0,true);}
    const determined=atlas.cells.filter(c=>c.state==='complete').length,unknown=atlas.cells.filter(c=>c.state==='undetermined').length,invalid=atlas.cells.filter(c=>c.state==='invalid').length;
    const legend=[...new Map(atlas.cells.filter(c=>c.outcome).map(c=>[c.outcome!.kind,c.outcome!.label])).entries()];
    s.readouts=[{label:'地图进度',value:`${Math.round(atlas.progress*100)}%`},{label:'真实判定格',value:String(determined)},
        {label:'时限内未定',value:String(unknown)},{label:'无效条件',value:String(invalid)},{label:'类别',value:legend.map(([k,l])=>`${k+1} ${l}`).join(' / ')||'正在计算'}];
    s.detail=quantityBars(legend.map(([k,name])=>({label:name,value:atlas.cells.filter(c=>c.state==='complete'&&c.outcome?.kind===k).length,ink:inks[k%inks.length]})),[0,atlas.cells.length],`真实判定 ${determined}/${atlas.cells.length} · 未定 ${unknown} · 无效 ${invalid}`);
    // A legend is categorical too. Use exactly the same feature palette, not a similar default ink.
    for(const shape of s.detail.shapes)if(shape.ink!=='muted'&&shape.ink!=='white'){
        const row=legend.length-1-shape.points[0].y;if(Number.isInteger(row)&&legend[row])shape.color=colors[legend[row][0]];}
    s.observations=atlas.cells.map(c=>({id:`trial-cell:${c.index}`,label:`${x.label} ${c.x.toFixed(3)} · ${y.label} ${c.y.toFixed(3)}`,at:{x:c.x,y:c.y},
        description:c.outcome?.label??(c.state==='invalid'?'该条件求解失败':c.state==='undetermined'?'试验时限内未判定':'尚未完成计算')}));
    return s;
}
