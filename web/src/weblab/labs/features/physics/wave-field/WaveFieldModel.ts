import type { Point } from '../../../animation/ExperimentScene';
import type { ParameterValues } from '../../../parameters/ParameterSchema';
import {clonePlainData} from '../../../parameters/PlainData';
/** SI teaching scalar field; symplectic spatial wave system with centered damping. */
export class WaveFieldModel{
    time=0;readonly nx:number;readonly ny:number;readonly h:number;readonly hy:number;readonly c=1.6;
    u:Float32Array;v:Float32Array;private next:Float32Array;private display:Float32Array;private mask:Uint8Array;private forcing:Float32Array;
    private accumulator=0;private ticks=0;private values:Readonly<ParameterValues>;
    sources:Point[]=[{x:-1.2,y:0},{x:1.2,y:0}];history:{x:number;y:number}[]=[];
    probe:Point={x:3.4,y:0};probeVersion=0;readonly profile=new Float64Array(49);profileSamples=0;private profileWeight=0;private driveChangedAt=0;
    private modeCache:{key:string;basis:Float64Array;sum:number;frequency:number;bounds:readonly[number,number,number,number]}|null=null;
    work=0;heat=0;constructor(values:Readonly<ParameterValues>,readonly variant:number,nx=96){
        if(!Number.isInteger(nx)||nx<32||nx>256||!Number.isInteger(variant)||variant<0||variant>3)throw new Error('Wave grid requires 32..256 columns and a known variant');this.values={...values};this.nx=nx;this.ny=Math.round(nx*2/3);this.h=9.6/(nx-1);this.hy=6.4/(this.ny-1);
        this.u=new Float32Array(this.nx*this.ny);this.v=new Float32Array(this.u.length);this.next=new Float32Array(this.u.length);this.display=new Float32Array(this.u.length);this.mask=new Uint8Array(this.u.length);this.forcing=new Float32Array(this.u.length);this.buildMask();
    }
    get frequency():number{const requested=Number(this.values.frequency);return this.variant===2?requested*this.naturalFrequency(Number(this.values.mode),1):this.variant===3?Math.min(requested,this.c*(1-Number(this.values.sourceSpeed))/(12*Math.max(this.h,this.hy))):requested;}
    naturalFrequency(n:number,m:number):number{const lx=8,ly=4.8*Number(this.values.shape??1);return this.c/2*Math.hypot(n/lx,m/ly);}
    get courantSquared():number{return (this.c/240)**2*(1/this.h**2+1/this.hy**2);}
    get cavityHalfHeight():number{return 2.4*Number(this.values.shape);}
    isObstacle(i:number,j:number):boolean{return this.mask[j*this.nx+i]===1;}
    samples():Float32Array{for(let i=0;i<this.u.length;i++)this.display[i]=this.mask[i]?NaN:this.u[i];return this.display;}
    private buildMask(out=this.mask,values=this.values):void{
        for(let j=0;j<this.ny;j++)for(let i=0;i<this.nx;i++){
            const x=-4.8+i*this.h,y=-3.2+j*this.hy;let blocked=i===0||j===0||i===this.nx-1||j===this.ny-1;
            if(this.variant===1&&Math.abs(x+.7)<this.h*.7){
                const width=Number(values.slit),dual=values.double===true;
                const open=dual?Math.abs(y-.75)<width/2||Math.abs(y+.75)<width/2:Math.abs(y)<width/2;blocked=blocked||!open;
            }
            if(this.variant===2)blocked=blocked||Math.abs(x)>=4||Math.abs(y)>=2.4*Number(values.shape);
            out[j*this.nx+i]=blocked?1:0;
        }
    }
    get parameters():Readonly<ParameterValues>{return this.values;}
    configure(values:Readonly<ParameterValues>,key:string):void{this.values={...values};if(['slit','double','shape','mode'].includes(key)||this.variant===3&&['sourceSpeed','frequency'].includes(key))this.reset();
        else if(['phase','frequency','source'].includes(key)){this.driveChangedAt=this.time;this.clearMeasurements();}}
    private clearMeasurements():void{this.history=[];this.profile.fill(0);this.profileSamples=0;this.profileWeight=0;}
    reset():void{this.time=0;this.accumulator=0;this.ticks=0;this.work=0;this.heat=0;this.u.fill(0);this.v.fill(0);this.next.fill(0);this.clearMeasurements();this.driveChangedAt=0;this.modeCache=null;this.buildMask();}
    sourceAt(time:number):Point{
        if(this.variant!==3)return this.sources[0];
        const travel=time*this.c*Number(this.values.sourceSpeed),phase=travel%12;
        return{x:phase<6?-3+phase:9-phase,y:0};
    }
    sourcePosition():Point{return this.sourceAt(this.time);}
    /** Last complete upward-zero-crossing period. A Doppler reference is valid only in one retarded uniform segment. */
    probeFrequency():{measured:number|null;reference:number|null;phase:string}{
        const crossings:number[]=[];for(let i=1;i<this.history.length;i++){const a=this.history[i-1],b=this.history[i];if(a.y<=0&&b.y>0&&b.y-a.y>1e-5)crossings.push(a.x+(b.x-a.x)*(-a.y)/(b.y-a.y));}
        if(crossings.length<2)return{measured:null,reference:null,phase:'等待完整探针周期'};
        const times=crossings.slice(-2),measured=1/(times[1]-times[0]);if(this.variant!==3)return{measured,reference:null,phase:'零交叉周期估计'};
        const beta=Number(this.values.sourceSpeed),speed=this.c*beta;
        const arrival=(emission:number)=>{const p=this.sourceAt(emission);return emission+Math.hypot(this.probe.x-p.x,this.probe.y-p.y)/this.c;};
        const emit=(observed:number)=>{if(observed<arrival(0))return null;let low=0,high=observed;
            for(let i=0;i<42;i++){const mid=(low+high)/2;if(arrival(mid)<observed)low=mid;else high=mid;}return(low+high)/2;};
        const emissions=times.map(emit);if(emissions.some(t=>t===null)||this.values.source===false)return{measured,reference:null,phase:'建立或自由衰减阶段'};
        if(emissions.some(t=>t!<this.driveChangedAt))return{measured,reference:null,phase:'更改驱动后的波尚未完整到达'};
        const next=emissions[0]!+1/this.frequency,segments=[...emissions,next].map(t=>Math.floor(t!*speed/6));
        if(segments.some(i=>i!==segments[0])||[...emissions,next].some(t=>Math.min(t!*speed%6,6-t!*speed%6)<.12))return{measured,reference:null,phase:'包含转向，暂不套用匀速公式'};
        const p=this.sourceAt((emissions[0]!+next)/2),direction=segments[0]%2===0?1:-1,approaching=(this.probe.x-p.x)*direction>0;
        const reference=1/(arrival(next)-times[0]);return{measured,reference,phase:approaching?'接近段 · 几何整周期参考':'远离段 · 几何整周期参考'};
    }
    drag(id:string,p:Point):void{if(![p.x,p.y].every(Number.isFinite))return;
        if(id==='probe'){this.probe={x:Math.max(-4.4,Math.min(4.4,p.x)),y:Math.max(-2.8,Math.min(2.8,p.y))};this.probeVersion++;this.clearMeasurements();return;}
        if(this.variant!==0||!/^source:[01]$/.test(id))return;const i=Number(id.slice(-1));this.sources[i]={x:Math.max(-3.5,Math.min(3.5,p.x)),y:Math.max(-2.2,Math.min(2.2,p.y))};this.driveChangedAt=this.time;this.clearMeasurements();}
    save():unknown{return{version:2,sources:this.sources.map(p=>({...p})),probe:{...this.probe}};}
    restore(raw:unknown):void{const x=raw as {checkpoint?:string;version?:number;sources?:Point[];probe?:Point}|null;if(x?.checkpoint==='scalar-wave'){this.restoreCheckpoint(raw);return;}
        const point=(p:Point|undefined,a:number,b:number)=>p&&[p.x,p.y].every(Number.isFinite)&&Math.abs(p.x)<=a&&Math.abs(p.y)<=b;
        if(!x||![1,2].includes(x.version!)||!Array.isArray(x.sources)||x.sources.length!==2||!x.sources.every(p=>point(p,3.5,2.2))||x.version===2&&!point(x.probe,4.4,2.8))return;
        this.sources=x.sources.map(p=>({...p}));this.probe=x.version===2?{...x.probe!}:{x:3.4,y:0};this.reset();}
    step(dt:number):void{
        if(!Number.isFinite(dt)||dt<0||dt>.25)throw new Error('Wave input delta requires 0..0.25 seconds');
        this.accumulator+=dt;while(this.accumulator>=1/240-1e-12){this.advance(1/240);this.accumulator-=1/240;}
    }
    private advance(dt:number):void{
        this.time+=dt;this.ticks++;const forcing=this.forcing;forcing.fill(0);
        const inject=(p:Point,phase:number)=>{
            const x=(p.x+4.8)/this.h,y=(p.y+3.2)/this.hy,i=Math.floor(x),j=Math.floor(y),fx=x-i,fy=y-j;
            const strength=this.values.source===false?0:(this.variant===1?60:1000)*Math.sin(2*Math.PI*this.frequency*this.time+phase);
            const kernel=(x:number)=>{const a=Math.abs(x);return a<1?(4-6*a*a+3*a*a*a)/6:a<2?(2-a)**3/6:0;};
            for(let dj=-1;dj<=2;dj++)for(let di=-1;di<=2;di++){
                const row=j+dj,column=i+di;if(row<0||row>=this.ny||column<0||column>=this.nx)continue;
                const index=row*this.nx+column,w=kernel(di-fx)*kernel(dj-fy);forcing[index]+=strength*w/(this.h*this.hy*100);}
        };
        if(this.variant===0){inject(this.sources[0],0);inject(this.sources[1],Number(this.values.phase)*Math.PI/180);}
        else if(this.variant===1){for(let j=4;j<this.ny-4;j++)inject({x:-3.6,y:-3.2+j*this.hy},0);}
        else inject(this.variant===2?{x:-1.1,y:.5}:this.sourcePosition(),0);
        const {nx,ny,h,hy,u,v,next,mask}=this,k=this.c*this.c/(h*h),ky=this.c*this.c/(hy*hy),base=this.variant===2?.025:.015;
        for(let j=1;j<ny-1;j++)for(let i=1;i<nx-1;i++){
            const index=j*nx+i;if(mask[index]){next[index]=0;v[index]=0;continue;}
            const boundary=Math.min(i,j,nx-1-i,ny-1-j),gamma=base+(this.variant===2?0:8*Math.max(0,1-boundary/9)**3);
            const f=forcing[index],acc=k*(u[index-1]+u[index+1]-2*u[index])+ky*(u[index-nx]+u[index+nx]-2*u[index]);
            const old=v[index],velocity=((1-gamma*dt)*old+dt*(acc+f))/(1+gamma*dt),average=(old+velocity)/2;
            v[index]=velocity;next[index]=u[index]+velocity*dt;this.work+=f*average*dt*h*hy;this.heat+=2*gamma*average*average*dt*h*hy;
        }
        this.next=u;this.u=next;
        if(this.ticks%8===0){const value=this.probeSample();if(value!==null){this.history.push({x:this.time,y:value});if(this.history.length>600)this.history.shift();}
            const alpha=1-Math.exp(-(8/240)/Math.max(.25,2/this.frequency));this.profileWeight=(1-alpha)*this.profileWeight+alpha;this.profileSamples++;
            for(let i=0;i<49;i++){const sample=this.sampleOpen({x:3.4,y:-2.4+i*.1});if(sample!==null)this.profile[i]=(1-alpha)*this.profile[i]+alpha*sample*sample;}}
        if(this.ticks%240===0&&!this.u.every(Number.isFinite))throw new Error('Wave solver became non-finite');
    }
    private sampleBuffer(buffer:Float32Array,p:Point):number{const x=Math.max(0,Math.min(this.nx-1.001,(p.x+4.8)/this.h)),y=Math.max(0,Math.min(this.ny-1.001,(p.y+3.2)/this.hy)),i=Math.floor(x),j=Math.floor(y),fx=x-i,fy=y-j,k=j*this.nx+i;
        return buffer[k]*(1-fx)*(1-fy)+buffer[k+1]*fx*(1-fy)+buffer[k+this.nx]*(1-fx)*fy+buffer[k+this.nx+1]*fx*fy;}
    sampleAt(p:Point):number{return this.sampleBuffer(this.u,p);}
    private openAt(p:Point):boolean{const x=(p.x+4.8)/this.h,y=(p.y+3.2)/this.hy,i=Math.floor(x),j=Math.floor(y);if(i<0||j<0||i>=this.nx-1||j>=this.ny-1)return false;const fx=x-i,fy=y-j,k=j*this.nx+i;
        return[[k,(1-fx)*(1-fy)],[k+1,fx*(1-fy)],[k+this.nx,(1-fx)*fy],[k+this.nx+1,fx*fy]].every(([index,weight])=>weight<1e-10||!this.mask[index]);}
    sampleOpen(p:Point):number|null{return this.openAt(p)?this.sampleAt(p):null;}
    probeSample():number|null{return this.sampleOpen(this.probe);}
    probeStatistics(){const window=Math.max(2,2/this.frequency),samples=this.history.filter(p=>p.x>=this.time-window),rms=samples.length?Math.sqrt(samples.reduce((a,p)=>a+p.y*p.y,0)/samples.length):null;return{rms,samples:samples.length,duration:samples.length>1?samples[samples.length-1].x-samples[0].x:0};}
    screenProfile():Point[]{return Array.from(this.profile,(value,i)=>({x:-2.4+i*.1,y:this.openAt({x:3.4,y:-2.4+i*.1})&&this.profileWeight>0?value/this.profileWeight:NaN}));}
    localProbe(){const p=this.probe,value=this.probeSample();if(value===null)return null;const a=this.sampleOpen({x:p.x-this.h,y:p.y}),b=this.sampleOpen({x:p.x+this.h,y:p.y}),c=this.sampleOpen({x:p.x,y:p.y-this.hy}),d=this.sampleOpen({x:p.x,y:p.y+this.hy}),velocity=this.sampleBuffer(this.v,p);
        if(a===null||b===null||c===null||d===null)return{value,velocity,gradient:null,flux:null,energy:null};const gradient={x:(b-a)/(2*this.h),y:(d-c)/(2*this.hy)},flux={x:-this.c*this.c*velocity*gradient.x,y:-this.c*this.c*velocity*gradient.y};return{value,velocity,gradient,flux,energy:.5*velocity*velocity+.5*this.c*this.c*(gradient.x*gradient.x+gradient.y*gradient.y)};}
    cavityProjection(){if(this.variant!==2)return null;const n=Math.round(Number(this.values.mode)),key=`${n}:${this.values.shape}`;
        if(this.modeCache?.key!==key){let il=this.nx,ir=0,jl=this.ny,jr=0;for(let j=0;j<this.ny;j++)for(let i=0;i<this.nx;i++)if(!this.mask[j*this.nx+i]){il=Math.min(il,i);ir=Math.max(ir,i);jl=Math.min(jl,j);jr=Math.max(jr,j);}il--;ir++;jl--;jr++;
            const basis=new Float64Array(this.u.length);let sum=0;for(let j=jl+1;j<jr;j++)for(let i=il+1;i<ir;i++){const a=Math.sin(n*Math.PI*(i-il)/(ir-il))*Math.sin(Math.PI*(j-jl)/(jr-jl));basis[j*this.nx+i]=a;sum+=a*a;}
            const omega=2*this.c*Math.hypot(Math.sin(n*Math.PI/(2*(ir-il)))/this.h,Math.sin(Math.PI/(2*(jr-jl)))/this.hy);this.modeCache={key,basis,sum,frequency:omega/(2*Math.PI),bounds:[-4.8+il*this.h,-4.8+ir*this.h,-3.2+jl*this.hy,-3.2+jr*this.hy]};}
        const q=this.modeCache;let displacement=0,velocity=0;for(let i=0;i<q.basis.length;i++){displacement+=this.u[i]*q.basis[i];velocity+=this.v[i]*q.basis[i];}displacement/=q.sum;velocity/=q.sum;
        const modalEnergy=.5*q.sum*this.h*this.hy*(velocity*velocity+(2*Math.PI*q.frequency*displacement)**2),energy=this.energy();return{displacement,velocity,modalEnergy,fraction:energy>0?modalEnergy/energy:null,frequency:q.frequency,bounds:q.bounds};}
    capture(){return clonePlainData({checkpoint:'scalar-wave',version:1,variant:this.variant,nx:this.nx,ny:this.ny,time:this.time,ticks:this.ticks,accumulator:this.accumulator,values:{...this.values},
        sources:this.sources,probe:this.probe,probeVersion:this.probeVersion,driveChangedAt:this.driveChangedAt,work:this.work,heat:this.heat,u:Array.from(this.u),v:Array.from(this.v),history:this.history,profile:Array.from(this.profile),profileSamples:this.profileSamples,profileWeight:this.profileWeight},
        {characters:2*1024*1024,nodes:200000,depth:20});}
    private restoreCheckpoint(raw:unknown):void{const s=clonePlainData(raw,{characters:2*1024*1024,nodes:200000,depth:20}) as ReturnType<WaveFieldModel['capture']>,point=(p:Point,a:number,b:number)=>p&&[p.x,p.y].every(Number.isFinite)&&Math.abs(p.x)<=a&&Math.abs(p.y)<=b,integer=(n:number)=>Number.isInteger(n)&&n>=0;
        if(!s||s.checkpoint!=='scalar-wave'||s.version!==1||s.variant!==this.variant||s.nx!==this.nx||s.ny!==this.ny||![s.time,s.accumulator,s.work,s.heat,s.profileWeight,s.driveChangedAt].every(Number.isFinite)||s.time<0||s.accumulator< -1e-9||s.accumulator>=1/240+1e-9||s.heat< -1e-8||s.profileWeight<0||s.profileWeight>1+1e-10||s.driveChangedAt<0||s.driveChangedAt>s.time+1e-8||![s.ticks,s.profileSamples,s.probeVersion].every(integer)||Math.abs(s.time-s.ticks/240)>1e-5||!s.values||typeof s.values!=='object')throw new Error('Invalid wave checkpoint');
        for(const [key,min,max]of [['frequency',.3,1.2],['phase',-180,180],['slit',.25,1.5],['shape',.65,1.1],['mode',1,5],['sourceSpeed',.15,.8],['speed',.25,4]] as const){const n=s.values[key];if(n!==undefined&&(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max))throw new Error('Invalid wave conditions');}
        const required=['frequency',...[['phase'],['slit'],['shape','mode'],['sourceSpeed']][this.variant]];if(required.some(k=>typeof s.values[k]!=='number')||s.values.mode!==undefined&&!Number.isInteger(s.values.mode)||['source','double'].some(k=>s.values[k]!==undefined&&typeof s.values[k]!=='boolean'))throw new Error('Missing wave conditions');
        if(!Array.isArray(s.u)||!Array.isArray(s.v)||s.u.length!==this.u.length||s.v.length!==this.v.length||!s.u.every(n=>typeof n==='number'&&Number.isFinite(Math.fround(n)))||!s.v.every(n=>typeof n==='number'&&Number.isFinite(Math.fround(n)))||!Array.isArray(s.sources)||s.sources.length!==2||!s.sources.every(p=>point(p,3.5,2.2))||!point(s.probe,4.4,2.8)||!Array.isArray(s.profile)||s.profile.length!==49||s.profile.some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0)||!Array.isArray(s.history)||s.history.length>600||s.history.some((p,i)=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>s.time+1e-8||i>0&&p.x<s.history[i-1].x))throw new Error('Invalid wave arrays');
        const mask=new Uint8Array(this.mask.length);this.buildMask(mask,s.values);if(s.u.some((n,i)=>mask[i]&&n!==0)||s.v.some((n,i)=>mask[i]&&n!==0))throw new Error('Wave obstacles must retain zero displacement/velocity');
        this.values=s.values;this.time=s.time;this.ticks=s.ticks;this.accumulator=s.accumulator;this.work=s.work;this.heat=s.heat;this.sources=s.sources;this.probe=s.probe;this.probeVersion=s.probeVersion;this.driveChangedAt=s.driveChangedAt;
        this.u=new Float32Array(s.u);this.v=new Float32Array(s.v);this.next.fill(0);this.forcing.fill(0);this.mask.set(mask);this.history=s.history;this.profile.set(s.profile);this.profileSamples=s.profileSamples;this.profileWeight=s.profileWeight;this.modeCache=null;
    }
    energy():number{let e=0;for(let j=1;j<this.ny-1;j++)for(let i=1;i<this.nx-1;i++){const k=j*this.nx+i;
        e+=(.5*this.v[k]**2+.5*this.c*this.c*(((this.u[k]-this.u[k-1])/this.h)**2+((this.u[k]-this.u[k-this.nx])/this.hy)**2))*this.h*this.hy;}return e;}
}
