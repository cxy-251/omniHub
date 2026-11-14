import type { Point } from '../../../animation/ExperimentScene';
import { regions,seededSites,type Site,type Region } from '../../../domain/geometry2d/PlanarRegions';

export const lloydBounds=[-4.6,4.6,-2.6,2.6] as const;
/** Polygon triangle quadrature. Linear density times squared distance is cubic: four-point rule is exact. */
export function regionMoments(region:Region,density:number){
    let mass=0,mx=0,my=0,energy=0;const p=region.points;
    for(let i=1;i<p.length-1;i++){
        const tri=[p[0],p[i],p[i+1]],area=Math.abs((tri[1].x-tri[0].x)*(tri[2].y-tri[0].y)-(tri[1].y-tri[0].y)*(tri[2].x-tri[0].x))/2;
        for(const [u,v,w,weight]of [[1/3,1/3,1/3,-27/48],[.6,.2,.2,25/48],[.2,.6,.2,25/48],[.2,.2,.6,25/48]]){
            const x=u*tri[0].x+v*tri[1].x+w*tri[2].x,y=u*tri[0].y+v*tri[1].y+w*tri[2].y,rho=1+density*x/4.6,q=area*weight*rho;
            mass+=q;mx+=q*x;my+=q*y;energy+=q*((x-region.site.x)**2+(y-region.site.y)**2);
        }
    }
    return{mass,centroid:mass>1e-12?{x:mx/mass,y:my/mass}:{x:region.site.x,y:region.site.y},energy};
}
export class LloydModel{
    sites:Site[];iteration=0;selected=0;locked=new Set<number>();history:number[]=[];density=0;converged=false;editRevision=0;displayed:Site[]|undefined;
    constructor(count=20,seed=17){this.sites=seededSites(count,seed);this.measure();}
    cells():Region[]{return regions(this.sites,lloydBounds);}
    measure():number{return this.cells().reduce((sum,r)=>sum+regionMoments(r,this.density).energy,0);}
    iterate():void{
        const cells=this.cells();let movement=0;
        this.sites=cells.map(r=>{if(this.locked.has(r.site.id))return r.site;const c=regionMoments(r,this.density).centroid;
            movement=Math.max(movement,Math.hypot(c.x-r.site.x,c.y-r.site.y));return{...r.site,...c};});
        this.iteration++;this.history.push(this.measure());if(this.history.length>160)this.history.shift();this.converged=movement<1e-4;
    }
    drag(id:number,p:Point):void{if(this.displayed)this.sites=this.displayed.map(p=>({...p}));const site=this.sites.find(s=>s.id===id);if(!site)return;Object.assign(site,{x:Math.max(-4.5,Math.min(4.5,p.x)),y:Math.max(-2.5,Math.min(2.5,p.y))});this.selected=id;this.converged=false;this.history=[];this.editRevision++;}
    save(){return{version:1,sites:this.sites.map(p=>({...p})),locked:[...this.locked],selected:this.selected,iteration:this.iteration,history:[...this.history],converged:this.converged};}
    restore(raw:unknown):void{
        const v=raw as ReturnType<LloydModel['save']>|null;if(v?.version!==1||!Array.isArray(v.sites)||v.sites.length!==this.sites.length||v.sites.some((p,i)=>!p||p.id!==i||![p.x,p.y].every(Number.isFinite)||Math.abs(p.x)>4.6||Math.abs(p.y)>2.6))return;
        this.sites=v.sites.map(p=>({...p}));this.locked=new Set(Array.isArray(v.locked)?v.locked.filter(i=>Number.isInteger(i)&&i>=0&&i<this.sites.length):[]);
        this.selected=Number.isInteger(v.selected)&&v.selected>=0&&v.selected<this.sites.length?v.selected:0;
        this.iteration=Number.isSafeInteger(v.iteration)&&v.iteration>=0?v.iteration:0;this.history=Array.isArray(v.history)?v.history.filter(x=>Number.isFinite(x)&&x>=0).slice(-160):[];this.converged=v.converged===true;
    }
}
