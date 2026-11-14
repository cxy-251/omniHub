import type {ExperimentScene,Point,SceneObservation,SceneShape} from '../../animation/ExperimentScene';
/** Selection changes presentation only. Feature equations, world bounds and points are never mutated. */
export function focusedScene(source:ExperimentScene,id:string|null):ExperimentScene{
    const selected=source.observations?.find(o=>o.id===id);if(!selected)return source;
    const labels=new Set(selected.readoutLabels??[]);
    return{...source,formula:selected.formula??source.formula,note:`${selected.label}：${selected.description}`,
        shapes:source.shapes.map(s=>s.objectIds?.includes(selected.id)?{...s,opacity:1,width:(s.width??2)+1,glow:true,glowStrength:.5}:
            s.objectIds?.length?{...s,opacity:Math.min(s.opacity??1,.28),glow:false}:s),
        labels:source.labels.map(l=>l.objectIds?.includes(selected.id)?{...l,ink:'amber' as const}:l),
        readouts:[...source.readouts.filter(r=>labels.has(r.label)),...source.readouts.filter(r=>!labels.has(r.label))]};
}
export function pickObservation(source:ExperimentScene,at:Point,position:(p:Point)=>Point,radius=24):string|null{
    let id:string|null=null,best=radius*radius;
    for(const o of source.observations??[]){const p=position(o.at),d=(p.x-at.x)**2+(p.y-at.y)**2;if(Number.isFinite(d)&&d<=best){best=d;id=o.id;}}
    return id;
}
export function observe(source:ExperimentScene,observation:SceneObservation,shapes:readonly SceneShape[]):void{
    if(source.observations?.some(o=>o.id===observation.id))throw new Error(`Duplicate scene observation ${observation.id}`);
    source.observations=[...(source.observations??[]),observation];
    for(const shape of shapes)shape.objectIds=[...new Set([...(shape.objectIds??[]),observation.id])];
}
