import { playbackDelta } from '../../../animation/FixedStepClock';
import { ParameterController } from '../../../parameters/ParameterController';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import type { StorageService } from '../../../services/StorageService';
import { DrivenCavityFlowModel } from './DrivenCavityFlowModel';
import {clonePlainData} from '../../../parameters/PlainData';
import {encodeFloat64,decodeFloat64,type Float64Payload} from '../../../parameters/Float64Payload';
import {CompleteStateArchive} from '../../../parameters/CompleteStateArchive';
import {LegacyExperimentSession,normalizeExperimentCondition} from '../../../templates/LegacyExperimentSession';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import {flowProbe,flowMeasures,flowResidual} from './FlowAnalysis';
import {cavityTasks} from './CavityInquiry';
import type {Point} from '../../../animation/ExperimentScene';
import type {
    CavityDisplayMode,
    CavityResolution,
    CavityTracer,
    DrivenCavityFlowViewState,
    CavityProbeSample,CavityConvergenceSample,CavityObservation,
} from './DrivenCavityFlowTypes';

const PARAMETER_APPLY_DELAY_MS = 140;
const LATTICE_STEPS_PER_SECOND = 240;
const MAXIMUM_STEPS_PER_FRAME = 120;
const STATE_LIMITS={characters:4194304,nodes:60000,depth:12};
interface CavityCheckpoint {version:1;values:ParameterValues;model:ReturnType<DrivenCavityFlowModel['capture']>;paused:boolean;warmupSteps:number;accumulator:number;tracerPhase:number;tracers:Float64Payload;trailLengths:number[];trails:Float64Payload;baselineStep:number;baseline:Float64Payload;probeHistory:CavityProbeSample[];convergence:CavityConvergenceSample[]}
const RESOLUTIONS: Record<CavityResolution, number> = {
    low: 40,
    medium: 56,
    high: 72,
};

export const DRIVEN_CAVITY_FLOW_PARAMETER_SCHEMA: ParameterSchema = [
    {kind:'select',key:'startup',label:'启动方式',defaultValue:'warm',options:[{value:'warm',label:'原 6000 步预热'},{value:'cold',label:'从静止冷启动'}]},
    {kind:'select',key:'observation',label:'副图观察',defaultValue:'profiles',options:[{value:'profiles',label:'原中线剖面'},{value:'probe',label:'固定探针历史'},{value:'convergence',label:'固定滞后趋稳'}]},
    {kind:'number',key:'probeX',label:'固定探针 x',defaultValue:.5,minimum:.02,maximum:.98,step:.01,decimals:2},
    {kind:'number',key:'probeY',label:'固定探针 y',defaultValue:.5,minimum:.02,maximum:.98,step:.01,decimals:2},
    {
        kind: 'select',
        key: 'resolution',
        label: 'Lattice resolution',
        defaultValue: 'medium',
        options: [
            { value: 'low', label: '40 × 40 · FAST' },
            { value: 'medium', label: '56 × 56 · BALANCED' },
            { value: 'high', label: '72 × 72 · DETAILED' },
        ],
    },
    {
        kind: 'number',
        key: 'lidSpeed',
        label: 'Moving-lid speed U',
        defaultValue: 0.08,
        minimum: 0.02,
        maximum: 0.12,
        step: 0.005,
        decimals: 3,
        unit: ' lu/step',
    },
    {
        kind: 'number',
        key: 'viscosity',
        label: 'Kinematic viscosity ν',
        defaultValue: 0.04,
        minimum: 0.02,
        maximum: 0.12,
        step: 0.005,
        decimals: 3,
        unit: ' lu²/step',
    },
    {
        kind: 'number',
        key: 'speed',
        label: 'Simulation time scale',
        defaultValue: 1,
        minimum: 0.25,
        maximum: 2,
        step: 0.25,
        decimals: 2,
        unit: '×',
    },
    {
        kind: 'select',
        key: 'displayMode',
        label: 'Result contour',
        defaultValue: 'tracers',
        options: [
            { value: 'speed', label: 'VELOCITY MAGNITUDE' },
            { value: 'pressure', label: 'PRESSURE' },
            { value: 'vorticity', label: 'VORTICITY' },
            { value: 'tracers', label: 'VELOCITY + PARTICLES' },
        ],
    },
    {
        kind: 'number',
        key: 'tracerCount',
        label: 'Particle-track count',
        defaultValue: 240,
        minimum: 80,
        maximum: 520,
        step: 40,
        decimals: 0,
    },
    {
        kind: 'toggle',
        key: 'showVectors',
        label: 'Velocity vectors',
        defaultValue: true,
        onLabel: 'VISIBLE',
        offLabel: 'HIDDEN',
    },
    {
        kind: 'toggle',
        key: 'showGrid',
        label: 'Reference grid',
        defaultValue: false,
        onLabel: 'VISIBLE',
        offLabel: 'HIDDEN',
    },
];

export interface DrivenCavityFlowViewModelCallbacks {
    stateChanged(): void;
    reportError(error: unknown): void;
}

export class DrivenCavityFlowViewModel extends ParameterController {
    private model!:DrivenCavityFlowModel;
    readonly experiment:LegacyExperimentSession<DrivenCavityFlowViewState>;readonly completeState:CompleteStateArchive;
    private warmupSteps=6000;private baselineStep=6000;private baseline=new Float32Array(0);
    private readonly probeHistory:CavityProbeSample[]=[];private readonly convergence:CavityConvergenceSample[]=[];private alive=true;
    private readonly tracers: CavityTracer[] = [];
    private readonly tracerTrails: CavityTracer[][] = [];
    private parameterApplyTimer: ReturnType<typeof setTimeout> | null = null;
    private simulationAccumulator = 0;
    private tracerSampleSteps = 0;
    private paused = false;

    constructor(
        storage: StorageService,
        private readonly callbacks: DrivenCavityFlowViewModelCallbacks,
    ) {
        super(
            storage,
            'module:driven-cavity-flow:parameters-v2',
            DRIVEN_CAVITY_FLOW_PARAMETER_SCHEMA,
        );
        this.resetModelFromParameters();
        this.experiment=new LegacyExperimentSession(storage,'driven-cavity-flow',DRIVEN_CAVITY_FLOW_PARAMETER_SCHEMA,cavityTasks);
        this.completeState=new CompleteStateArchive(storage,'module:driven-cavity-flow:complete-state-v1','driven-cavity-flow',STATE_LIMITS);
    }
    get isPaused():boolean{return this.paused;}

    update(dt: number): boolean {
        if (!this.alive||this.paused) return false;
        this.simulationAccumulator += playbackDelta(dt)
            * this.getNumber('speed')
            * LATTICE_STEPS_PER_SECOND;
        const steps = Math.min(
            MAXIMUM_STEPS_PER_FRAME,
            Math.floor(this.simulationAccumulator / 4) * 4,
        );
        if (steps < 1) return false;

        for(let i=0;i<steps;i+=4){this.model.step(4);this.advectTracers(4);this.sampleInquiry();this.simulationAccumulator-=4;}
        if (
            steps === MAXIMUM_STEPS_PER_FRAME
            && this.simulationAccumulator >= 4
        ) this.simulationAccumulator %= 4;
        return true;
    }

    pause(): void {
        this.paused = true;
    }

    resume(): void {
        this.paused = false;
    }

    reset(): void {
        const prepared=this.prepareModel(this.snapshot);
        this.cancelPendingParameterApply();
        this.installModel(prepared.model,prepared.warmup);
    }

    dispose(): void {
        this.alive=false;this.experiment.dispose();
        this.cancelPendingParameterApply();
        this.tracers.length = 0;
        super.dispose();
        this.tracerTrails.length = 0;
        this.probeHistory.length=0;this.convergence.length=0;this.baseline=new Float32Array(0);
    }

    parameterChanged(key: string): boolean {
        if (
            key === 'speed'
            || key === 'displayMode'
            || key === 'showVectors'
            || key === 'showGrid'
            || key === 'observation'
        ) return true;
        if(key==='probeX'||key==='probeY'){this.resetProbeHistory();return true;}
        if (key === 'tracerCount') {
            this.seedTracers();
            return true;
        }
        this.scheduleParameterApply();
        return false;
    }

    createViewState(): DrivenCavityFlowViewState {
        const snapshot = this.model.snapshot();
        const diagnostics = this.model.diagnostics();
        const displayMode = this.getString('displayMode') as CavityDisplayMode;
        const resultName = displayMode === 'pressure'
            ? 'PRESSURE CONTOUR'
            : displayMode === 'vorticity'
                ? 'VORTICITY CONTOUR'
                : displayMode === 'tracers'
                    ? 'VELOCITY CONTOUR + PARTICLES'
                    : 'VELOCITY MAGNITUDE CONTOUR';
        return {
            warmupSteps:this.warmupSteps,observation:this.getString('observation') as CavityObservation,
            probe:flowProbe(snapshot,{x:this.getNumber('probeX'),y:this.getNumber('probeY')}),measures:flowMeasures(snapshot,this.model.parameters.lidSpeed),probeHistory:this.probeHistory,convergenceHistory:this.convergence,
            parameters:this.model.parameters,
            snapshot,
            diagnostics,
            tracers: this.tracers,
            tracerTrails: this.tracerTrails,
            displayMode,
            showVectors: this.getBoolean('showVectors'),
            showGrid: this.getBoolean('showGrid'),
            diagnosticsText: [
                `step ${snapshot.elapsedSteps}`,
                `Re ${diagnostics.reynoldsNumber.toFixed(0)}`,
                `max |u| ${diagnostics.maximumSpeed.toFixed(4)}`,
                `mass drift ${diagnostics.normalizedMassDrift.toExponential(2)}`,
            ].join(' · '),
            modelSummary: [
                resultName,
                `${snapshot.width} × ${snapshot.height}`,
                'TOP WALL →',
            ].join(' · '),
        };
    }

    private scheduleParameterApply(): void {
        this.cancelPendingParameterApply();
        this.parameterApplyTimer = setTimeout(() => {
            this.parameterApplyTimer = null;
            try {
                this.resetModelFromParameters();
                this.callbacks.stateChanged();
            } catch (error) {
                this.callbacks.reportError(error);
            }
        }, PARAMETER_APPLY_DELAY_MS);
    }

    private cancelPendingParameterApply(): void {
        if (this.parameterApplyTimer === null) return;
        clearTimeout(this.parameterApplyTimer);
        this.parameterApplyTimer = null;
    }

    private resetModelFromParameters(): void {
        const prepared=this.prepareModel(this.snapshot);this.installModel(prepared.model,prepared.warmup);
    }
    private prepareModel(values:Readonly<ParameterValues>):{model:DrivenCavityFlowModel;warmup:number}{
        const resolution = values.resolution as CavityResolution;
        const size = RESOLUTIONS[resolution] ?? RESOLUTIONS.medium;
        const next=new DrivenCavityFlowModel({
            width: size,
            height: size,
            lidSpeed: Number(values.lidSpeed),
            kinematicViscosity: Number(values.viscosity),
        });
        const warmup=values.startup==='cold'?0:6000;if(warmup)next.step(warmup);return{model:next,warmup};
    }
    private installModel(next:DrivenCavityFlowModel,warmup:number):void{
        this.model=next;this.warmupSteps=warmup;
        this.simulationAccumulator = 0;
        // A real solver warm-up exposes the established vortex immediately. The step readout includes it.
        this.seedTracers();
        this.baselineStep=this.model.snapshot().elapsedSteps;this.copyBaseline();this.convergence.length=0;this.convergence.push(this.convergenceSample(null));this.resetProbeHistory();
    }
    setProbe(p:Point):boolean{if(!this.alive||!Number.isFinite(p.x+p.y))return false;const x=this.set('probeX',p.x),y=this.set('probeY',p.y);if(x||y)this.resetProbeHistory();return x||y;}
    private probeSample():CavityProbeSample{const s=this.model.snapshot(),p=flowProbe(s,{x:this.getNumber('probeX'),y:this.getNumber('probeY')});return{steps:s.elapsedSteps,time:(s.elapsedSteps-this.warmupSteps)/240,x:p.at.x,y:p.at.y,ux:p.velocity.x,uy:p.velocity.y,density:p.density,vorticity:p.vorticity};}
    private convergenceSample(residual:number|null):CavityConvergenceSample{const s=this.model.snapshot();return{steps:s.elapsedSteps,time:(s.elapsedSteps-this.warmupSteps)/240,residual,...flowMeasures(s,this.model.parameters.lidSpeed)};}
    private copyBaseline():void{const s=this.model.snapshot(),n=s.width*s.height;if(this.baseline.length!==2*n)this.baseline=new Float32Array(2*n);for(let i=0;i<n;i++){this.baseline[2*i]=s.velocityX[i];this.baseline[2*i+1]=s.velocityY[i];}}
    private resetProbeHistory():void{this.probeHistory.length=0;this.probeHistory.push(this.probeSample());}
    private sampleInquiry():void{const s=this.model.snapshot();if((s.elapsedSteps-this.warmupSteps)%24===0){this.probeHistory.push(this.probeSample());if(this.probeHistory.length>600)this.probeHistory.splice(0,60);}if(s.elapsedSteps-this.baselineStep>=240){this.convergence.push(this.convergenceSample(flowResidual(s,this.baseline,this.model.parameters.lidSpeed)));if(this.convergence.length>360)this.convergence.splice(0,24);this.baselineStep=s.elapsedSteps;this.copyBaseline();}}
    restoreConditions(raw:Readonly<ParameterValues>):void{const values=normalizeExperimentCondition(DRIVEN_CAVITY_FLOW_PARAMETER_SCHEMA,raw),prepared=this.prepareModel(values);this.cancelPendingParameterApply();for(const d of DRIVEN_CAVITY_FLOW_PARAMETER_SCHEMA)this.set(d.key,values[d.key]);this.installModel(prepared.model,prepared.warmup);this.paused=true;}
    capture():CavityCheckpoint{
        const p=this.model.parameters,size=RESOLUTIONS[this.getString('resolution') as CavityResolution];if(!this.alive||this.parameterApplyTimer!==null||p.width!==size||p.height!==size||p.lidSpeed!==this.getNumber('lidSpeed')||p.kinematicViscosity!==this.getNumber('viscosity')||this.warmupSteps!==(this.getString('startup')==='cold'?0:6000))throw new Error('等待当前流场条件成功应用后再保存完整运行');
        const lengths=this.tracerTrails.map(t=>t.length),tracers=new Float64Array(2*this.tracers.length),trails=new Float64Array(2*lengths.reduce((a,b)=>a+b,0));this.tracers.forEach((p,i)=>{tracers[2*i]=p.x;tracers[2*i+1]=p.y;});let at=0;for(const trail of this.tracerTrails)for(const p of trail){trails[at++]=p.x;trails[at++]=p.y;}
        return clonePlainData({version:1,values:this.snapshot,model:this.model.capture(),paused:this.paused,warmupSteps:this.warmupSteps,accumulator:this.simulationAccumulator,tracerPhase:this.tracerSampleSteps,tracers:encodeFloat64(tracers,1040),trailLengths:lengths,trails:encodeFloat64(trails,166400),baselineStep:this.baselineStep,baseline:encodeFloat64(this.baseline,2*72*72),probeHistory:this.probeHistory,convergence:this.convergence},STATE_LIMITS);
    }
    restore(raw:unknown):void{
        if(!this.alive)throw new Error('流场已卸载');
        const q=clonePlainData(raw,STATE_LIMITS) as CavityCheckpoint,bad=():never=>{throw new Error('完整流场状态或采样历史不匹配');};if(!q||q.version!==1||typeof q.paused!=='boolean'||!q.values||q.warmupSteps!==(q.values.startup==='cold'?0:6000)||!Number.isFinite(q.accumulator)||q.accumulator<0||q.accumulator>=4+1e-8||q.tracerPhase!==0&&q.tracerPhase!==4)bad();
        const values=normalizeExperimentCondition(DRIVEN_CAVITY_FLOW_PARAMETER_SCHEMA,q.values);if(Object.keys(q.values).length!==DRIVEN_CAVITY_FLOW_PARAMETER_SCHEMA.length||Object.keys(values).some(k=>q.values[k]!==values[k]))bad();
        const next=new DrivenCavityFlowModel({width:40,height:40,lidSpeed:.08,kinematicViscosity:.04});next.restore(q.model);const p=next.parameters,s=next.snapshot(),size=RESOLUTIONS[values.resolution as CavityResolution],count=Number(values.tracerCount),n=p.width*p.height;
        if(p.width!==size||p.height!==size||p.lidSpeed!==values.lidSpeed||p.kinematicViscosity!==values.viscosity||s.elapsedSteps<q.warmupSteps||(s.elapsedSteps-q.warmupSteps)%4||!Number.isInteger(q.baselineStep)||q.baselineStep<q.warmupSteps||(q.baselineStep-q.warmupSteps)%240||s.elapsedSteps-q.baselineStep<0||s.elapsedSteps-q.baselineStep>=240||!Array.isArray(q.trailLengths)||q.trailLengths.length!==count||q.trailLengths.some(l=>!Number.isInteger(l)||l<0||l>160||l!==q.trailLengths[0]))bad();
        const tracerData=decodeFloat64(q.tracers,1040,2*count),trailData=decodeFloat64(q.trails,166400,2*q.trailLengths.reduce((a,b)=>a+b,0)),baseline=decodeFloat64(q.baseline,2*72*72,2*n),tracers:CavityTracer[]=[],trails:CavityTracer[][]=[];
        const point=(x:number,y:number):CavityTracer=>{if(x<.01||x>.99||y<.01||y>.99)bad();return{x,y};};for(let i=0,at=0;i<count;i++){tracers.push(point(tracerData[2*i],tracerData[2*i+1]));const trail:CavityTracer[]=[];for(let j=0;j<q.trailLengths[i];j++)trail.push(point(trailData[at++],trailData[at++]));if(q.tracerPhase===0&&trail.length&&Math.hypot(trail[trail.length-1].x-tracers[i].x,trail[trail.length-1].y-tracers[i].y)>1e-12)bad();trails.push(trail);}
        const base32=new Float32Array(baseline.length);for(let i=0;i<baseline.length;i++){base32[i]=baseline[i];if(base32[i]!==baseline[i]||Math.abs(baseline[i])>.5)bad();if(q.baselineStep===s.elapsedSteps&&baseline[i]!==((i%2)?s.velocityY[Math.floor(i/2)]:s.velocityX[Math.floor(i/2)]))bad();}
        const time=(h:{steps:number;time:number},previous:number):void=>{if(!h||!Number.isInteger(h.steps)||h.steps<q.warmupSteps||h.steps>s.elapsedSteps||(h.steps-q.warmupSteps)%4||h.steps<=previous||!Number.isFinite(h.time)||Math.abs(h.time-(h.steps-q.warmupSteps)/240)>1e-10)bad();};
        if(!Array.isArray(q.probeHistory)||q.probeHistory.length<1||q.probeHistory.length>600||!Array.isArray(q.convergence)||q.convergence.length<1||q.convergence.length>360)bad();let previous=-1;for(let i=0;i<q.probeHistory.length;i++){const h=q.probeHistory[i];time(h,previous);previous=h.steps;if(i>0&&(h.steps-q.warmupSteps)%24||h.x!==values.probeX||h.y!==values.probeY||![h.ux,h.uy,h.density,h.vorticity].every(Number.isFinite)||h.density<=0||h.density>10||Math.hypot(h.ux,h.uy)>.5)bad();}
        previous=-1;for(const h of q.convergence){time(h,previous);previous=h.steps;if((h.steps-q.warmupSteps)%240||(h.steps===q.warmupSteps?h.residual!==null:h.residual===null||!Number.isFinite(h.residual)||h.residual<0)||![h.kinetic,h.enstrophy,h.normalizedKinetic,h.normalizedEnstrophy,h.divergenceRMS,h.maximumMach,h.densityMinimum,h.densityMaximum].every(v=>typeof v==='number'&&Number.isFinite(v))||h.kinetic<0||h.enstrophy<0||h.normalizedKinetic!<0||h.normalizedEnstrophy!<0||h.divergenceRMS!<0||h.maximumMach<0||h.densityMinimum<=0||h.densityMaximum<h.densityMinimum||h.densityMaximum>10)bad();}if(q.convergence[q.convergence.length-1].steps!==q.baselineStep)bad();
        const close=(a:number,b:number):boolean=>Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a),Math.abs(b));for(const h of q.convergence)if(!close(h.normalizedKinetic!,h.kinetic/(n*p.lidSpeed*p.lidSpeed))||!close(h.normalizedEnstrophy!,h.enstrophy*(p.height-1)**2/(n*p.lidSpeed*p.lidSpeed)))bad();
        const lastProbe=q.probeHistory[q.probeHistory.length-1];if(lastProbe.steps===s.elapsedSteps){const probe=flowProbe(s,{x:Number(values.probeX),y:Number(values.probeY)});if(!close(lastProbe.ux,probe.velocity.x)||!close(lastProbe.uy,probe.velocity.y)||!close(lastProbe.density,probe.density)||!close(lastProbe.vorticity,probe.vorticity))bad();}
        if(q.baselineStep===s.elapsedSteps){const measured=flowMeasures(s,p.lidSpeed),last=q.convergence[q.convergence.length-1];for(const k of ['kinetic','enstrophy','normalizedKinetic','normalizedEnstrophy','divergenceRMS','maximumMach','densityMinimum','densityMaximum'] as const)if(!close(last[k]!,measured[k]!))bad();}
        this.cancelPendingParameterApply();for(const d of DRIVEN_CAVITY_FLOW_PARAMETER_SCHEMA)this.set(d.key,values[d.key]);this.model=next;this.paused=q.paused;this.warmupSteps=q.warmupSteps;this.simulationAccumulator=q.accumulator;this.tracerSampleSteps=q.tracerPhase;this.baselineStep=q.baselineStep;this.baseline=base32;this.tracers.splice(0,this.tracers.length,...tracers);this.tracerTrails.splice(0,this.tracerTrails.length,...trails);this.probeHistory.splice(0,this.probeHistory.length,...q.probeHistory);this.convergence.splice(0,this.convergence.length,...q.convergence);
    }

    private seedTracers(): void {
        const count = Math.max(1, Math.round(this.getNumber('tracerCount')));
        const columns = Math.max(1, Math.ceil(Math.sqrt(count)));
        const rows = Math.max(1, Math.ceil(count / columns));
        this.tracers.length = 0;
        this.tracerTrails.length = 0;
        this.tracerSampleSteps=0;
        for (let index = 0; index < count; index += 1) {
            const column = index % columns;
            const row = Math.floor(index / columns);
            const jitterX = ((index * 0.61803398875) % 1 - 0.5) * 0.35;
            const jitterY = ((index * 0.41421356237) % 1 - 0.5) * 0.35;
            this.tracers.push({
                x: this.clamp((column + 0.5 + jitterX) / columns, 0.025, 0.975),
                y: this.clamp((row + 0.5 + jitterY) / rows, 0.025, 0.975),
            });
            this.tracerTrails.push([]);
        }
    }

    private advectTracers(steps: number): void {
        const gridLength = Math.max(1, this.model.parameters.width - 1);
        const scale = steps / gridLength;
        this.tracerSampleSteps+=steps;const record=this.tracerSampleSteps>=8;
        if(record)this.tracerSampleSteps%=8;
        for (let index=0;index<this.tracers.length;index++) {
            const tracer=this.tracers[index];
            const first = this.model.sampleVelocity(tracer.x, tracer.y);
            const middleX = this.clamp(tracer.x + first.x * scale * 0.5, 0.01, 0.99);
            const middleY = this.clamp(tracer.y + first.y * scale * 0.5, 0.01, 0.99);
            const middle = this.model.sampleVelocity(middleX, middleY);
            tracer.x = this.clamp(tracer.x + middle.x * scale, 0.01, 0.99);
            tracer.y = this.clamp(tracer.y + middle.y * scale, 0.01, 0.99);
            const trail=this.tracerTrails[index];
            if(record){trail.push({x:tracer.x,y:tracer.y});if(trail.length>160)trail.splice(0,16);}
        }
    }

    private clamp(value: number, minimum: number, maximum: number): number {
        return Math.max(minimum, Math.min(maximum, value));
    }
}
