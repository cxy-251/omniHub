export interface RuntimeResources {readonly nodes:number;readonly activeNodes:number;readonly graphics:number;readonly sprites:number;readonly observedSpriteTextures:number}
export interface PerformanceSummary {readonly name:string;readonly count:number;readonly mean:number;readonly maximum:number;readonly p95:number;readonly failed:number}
/** Bounded CPU measurements, not guessed GPU/FPS metrics. Resource snapshots state what is actually observed. */
export class PerformanceLedger{
    private samples=new Map<string,{values:number[];next:number;count:number;failed:number}>();
    private resources:RuntimeResources|null=null;private scope='app';
    constructor(private readonly now:()=>number=()=>typeof performance!=='undefined'?performance.now():Date.now(),readonly capacity=240){if(!Number.isInteger(capacity)||capacity<1||capacity>4096)throw new Error('性能采样容量无效');}
    activate(scope:string):void{this.scope=scope.slice(0,160);this.resources=null;}
    measure<T>(phase:string,run:()=>T):T{const start=this.now();let failed=false;
        try{return run();}catch(error){failed=true;throw error;}finally{this.record(`${this.scope}/${phase}`,Math.max(0,this.now()-start),failed);}}
    record(name:string,milliseconds:number,failed=false):void{
        if(!Number.isFinite(milliseconds)||milliseconds<0)return;
        let s=this.samples.get(name);if(!s){if(this.samples.size>=1024)this.samples.delete(this.samples.keys().next().value!);s={values:[],next:0,count:0,failed:0};this.samples.set(name,s);}
        s.values[s.next]=milliseconds;s.next=(s.next+1)%Math.max(1,this.capacity);s.count++;if(failed)s.failed++;
    }
    setResources(resources:RuntimeResources):void{if(Object.values(resources).every(n=>Number.isFinite(n)&&n>=0))this.resources={...resources};}
    snapshot(scope=this.scope):{scope:string;measurements:PerformanceSummary[];resources:RuntimeResources|null}{
        const measurements=[...this.samples].filter(([name])=>name.startsWith(scope+'/')).map(([name,s])=>{
            const sorted=[...s.values].sort((a,b)=>a-b),n=sorted.length;return{name,count:s.count,mean:sorted.reduce((a,b)=>a+b,0)/n,maximum:sorted[n-1],p95:sorted[Math.max(0,Math.ceil(n*.95)-1)],failed:s.failed};});
        return{scope,measurements,resources:scope===this.scope&&this.resources?{...this.resources}:null};
    }
    describe():string{const s=this.snapshot(),lines=s.measurements.sort((a,b)=>b.mean-a.mean).slice(0,4).map(m=>`${m.name.split('/').slice(1).join('/')}：均值 ${m.mean.toFixed(2)} ms，P95 ${m.p95.toFixed(2)} ms（${m.count} 次）`);
        if(s.resources)lines.push(`节点 ${s.resources.nodes} / 活动 ${s.resources.activeNodes}，Graphics ${s.resources.graphics}，Sprite ${s.resources.sprites}，已观测 Sprite 纹理 ${s.resources.observedSpriteTextures}`);
        return(lines.length?lines.join('\n'):'尚未积累运行样本')+'\n只测 CPU 与可见节点资源，不代表 GPU 耗时、全部纹理或真机帧率。';}
    clear():void{this.samples.clear();this.resources=null;}
}
export const runtimePerformance=new PerformanceLedger();
