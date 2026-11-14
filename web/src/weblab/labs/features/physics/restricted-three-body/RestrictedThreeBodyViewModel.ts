import { FixedStepClock } from '../../../animation/FixedStepClock';
import { ParameterController } from '../../../parameters/ParameterController';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import {clonePlainData} from '../../../parameters/PlainData';
import {LegacyExperimentSession,normalizeExperimentCondition} from '../../../templates/LegacyExperimentSession';
import {SimulationRecorder} from '../../../animation/SimulationRecorder';
import type {TimelineState} from '../../../ui/experiment/EventTimeline';
import {threeBodyTasks} from './ThreeBodyInquiry';
import type { StorageService } from '../../../services/StorageService';
import { PlanarThreeBodyModel } from './RestrictedThreeBodyModel';
import type {
    PlanarThreeBodyPreset,
    PlanarThreeBodyViewState,
    PlanarTrailPoint,
    ThreeBodyHistorySample,
    PlanarThreeBodySnapshot,
} from './RestrictedThreeBodyTypes';

const FIXED_STEP_SECONDS = 1 / 600;
const MAXIMUM_SUBSTEPS = 450;
const SAMPLE_INTERVAL = 12;
const TRAIL_TRIM_BATCH = 128;
const HISTORY_CAPACITY=2400;
const SOFTENING_LENGTH = 0.015;

export const PLANAR_THREE_BODY_PARAMETER_SCHEMA: ParameterSchema = [
    {kind:'select',key:'selectedBody',label:'观察质量体',defaultValue:'0',options:[{value:'0',label:'青色质量体'},{value:'1',label:'金色质量体'},{value:'2',label:'紫色质量体'}]},
    {kind:'select',key:'observation',label:'观测内容',defaultValue:'shape',options:[{value:'shape',label:'原构型空间'},{value:'energy',label:'局部能量交换'},{value:'distance',label:'三对真实距离'}]},
    {kind:'toggle',key:'showForces',label:'两两引力与合力',defaultValue:false},
    {kind:'number',key:'energyRange',label:'能量变化图 · 正负范围',defaultValue:.2,minimum:.1,maximum:8,step:.1,decimals:1,unit:' E*'},
    {kind:'number',key:'distanceRange',label:'距离图 · 范围',defaultValue:2,minimum:1,maximum:20,step:1,decimals:0,unit:' r*'},
    {kind:'number',key:'softening',label:'引力软化长度 ε',defaultValue:SOFTENING_LENGTH,minimum:.005,maximum:.15,step:.005,decimals:3,unit:' u'},
    { kind: 'number', key: 'viewSpan', label: 'Fixed view half-span', defaultValue: 3,
        minimum: 1.4, maximum: 16, step: 0.2, decimals: 1, unit: ' u' },
    {
        kind: 'select',
        key: 'preset',
        label: 'Initial motion',
        defaultValue: 'hierarchical-triple',
        options: [
            { value: 'hierarchical-triple', label: 'HIERARCHICAL TRIPLE' },
            { value: 'figure-eight', label: 'FIGURE EIGHT' },
            { value: 'rotating-triangle', label: 'ROTATING TRIANGLE' },
        ],
    },
    {
        kind: 'number',
        key: 'mass1',
        label: 'Mass m₁',
        defaultValue: 1,
        minimum: 0.25,
        maximum: 3,
        step: 0.05,
        decimals: 2,
    },
    {
        kind: 'number',
        key: 'mass2',
        label: 'Mass m₂',
        defaultValue: 1,
        minimum: 0.25,
        maximum: 3,
        step: 0.05,
        decimals: 2,
    },
    {
        kind: 'number',
        key: 'mass3',
        label: 'Mass m₃',
        defaultValue: 1,
        minimum: 0.25,
        maximum: 3,
        step: 0.05,
        decimals: 2,
    },
    {
        kind: 'number',
        key: 'gravity',
        label: 'Gravity strength G',
        defaultValue: 1,
        minimum: 0.3,
        maximum: 2,
        step: 0.05,
        decimals: 2,
    },
    {
        kind: 'number',
        key: 'velocityScale',
        label: 'Initial velocity scale',
        defaultValue: 1,
        minimum: 0.45,
        maximum: 1.55,
        step: 0.05,
        decimals: 2,
        unit: '×',
    },
    {
        kind: 'number',
        key: 'speed',
        label: 'Simulation time scale',
        defaultValue: 1,
        minimum: 0.25,
        maximum: 3,
        step: 0.25,
        decimals: 2,
        unit: '×',
    },
    {
        kind: 'number',
        key: 'trailLength',
        label: 'Trajectory samples per body',
        defaultValue: 1200,
        minimum: 400,
        maximum: 2400,
        step: 200,
        decimals: 0,
    },
    {
        kind: 'toggle',
        key: 'showVelocityVectors',
        label: 'Velocity vectors',
        defaultValue: true,
        onLabel: 'VISIBLE',
        offLabel: 'HIDDEN',
    },
    {
        kind: 'toggle',
        key: 'showBarycenter',
        label: 'System barycenter',
        defaultValue: true,
        onLabel: 'VISIBLE',
        offLabel: 'HIDDEN',
    },
];

export interface PlanarThreeBodyViewModelCallbacks {
    stateChanged(): void;
    reportError(error: unknown): void;
}

export class PlanarThreeBodyViewModel extends ParameterController {
    readonly experiment:LegacyExperimentSession<PlanarThreeBodyViewState>;
    private readonly clock = new FixedStepClock(
        FIXED_STEP_SECONDS,
        MAXIMUM_SUBSTEPS,
    );
    private readonly model = new PlanarThreeBodyModel({
        gravity: 1,
        softening: SOFTENING_LENGTH,
    });
    private readonly trails: PlanarTrailPoint[][] = [[], [], []];
    private paused = false;
    private sampleCounter = 0;
    private history:ThreeBodyHistorySample[]=[];
    private energyScale=1;private distanceScale=1;private initialLocalEnergy:readonly number[]=[0,0,0];
    private readonly recorder=this.createRecorder();

    constructor(
        storage: StorageService,
        private readonly callbacks: PlanarThreeBodyViewModelCallbacks,
    ) {
        super(
            storage,
            'module:planar-three-body:parameters-v4',
            PLANAR_THREE_BODY_PARAMETER_SCHEMA,
        );
        this.resetModelFromParameters();
        this.experiment=new LegacyExperimentSession(storage,'planar-three-body',PLANAR_THREE_BODY_PARAMETER_SCHEMA,threeBodyTasks);
    }

    update(dt: number): boolean {
        if (this.paused) {
            return false;
        }
        const steps = this.clock.advance(
            dt,
            this.getNumber('speed'),
            (step) => {
                this.recorder.advance(step);
            },
        );
        return steps > 0;
    }

    pause(): void {
        this.paused = true;
    }

    resume(): void {
        this.paused = false;
    }

    reset(): void {
        this.resetModelFromParameters();
    }
    get isPaused():boolean{return this.paused;}
    get timeline():TimelineState{return{start:this.recorder.start,end:this.recorder.end,time:this.model.time,paused:this.paused,events:[],comparison:false,context:'近遇轨迹为受纳子步；读数史 50 Hz；记录受 8 MiB 预算'};}
    seek(t:number):void{this.paused=true;this.recorder.seek(t);this.clock.reset();}

    dispose(): void {
        this.clearTrails();
        this.clock.reset();
        this.history=[];this.experiment.dispose();
        super.dispose();
    }

    parameterChanged(key: string): boolean {
        if(['selectedBody','observation','showForces','energyRange','distanceRange'].includes(key))return true;
        if (
            key === 'speed'
            || key === 'viewSpan'
            || key === 'trailLength'
            || key === 'showVelocityVectors'
            || key === 'showBarycenter'
        ) {
            if(key==='trailLength')this.trimTrails(true);
            return true;
        }
        try { this.resetModelFromParameters(); } catch(error) { this.callbacks.reportError(error); }
        return true;
    }

    createViewState(): PlanarThreeBodyViewState {
        const snapshot = this.model.snapshot();
        const diagnostics = this.model.diagnostics();
        const preset = this.getString('preset') as PlanarThreeBodyPreset;
        return {
            snapshot,
            diagnostics,
            accelerations: this.model.accelerations(),
            trails: this.trails,
            preset,
            showVelocityVectors: this.getBoolean('showVelocityVectors'),
            showBarycenter: this.getBoolean('showBarycenter'),
            diagnosticsText: [
                `t ${snapshot.elapsedTime.toFixed(2)}`,
                `E ${diagnostics.totalEnergy.toFixed(5)}`,
                `ΔE ${diagnostics.normalizedEnergyDrift.toExponential(2)}`,
                `|P| ${diagnostics.momentumMagnitude.toExponential(2)}`,
            ].join(' · '),
            modelSummary: [
                preset.split('-').join(' ').toUpperCase(),
                'THREE DYNAMIC MASSES',
                `rmin ${diagnostics.minimumDistance.toFixed(3)}`,
                `COM (${diagnostics.barycenter.x.toExponential(1)}, ${diagnostics.barycenter.y.toExponential(1)})`,
            ].join(' · '),
            parameters:this.model.modelParameters,investigation:this.model.investigate(),numerics:this.model.numerics,history:this.history,selectedBody:Number(this.getString('selectedBody')),observation:this.getString('observation'),showForces:this.getBoolean('showForces'),energyScale:this.energyScale,distanceScale:this.distanceScale,initialLocalEnergy:this.initialLocalEnergy,energyRange:this.getNumber('energyRange'),distanceRange:this.getNumber('distanceRange'),
        };
    }

    private resetModelFromParameters(): void {
        const gravity = this.getNumber('gravity');
        this.model.setParameters({
            gravity,
            softening: this.getNumber('softening'),
        });
        this.model.reset(PlanarThreeBodyModel.createPreset(
            this.getString('preset') as PlanarThreeBodyPreset,
            [
                this.getNumber('mass1'),
                this.getNumber('mass2'),
                this.getNumber('mass3'),
            ],
            this.getNumber('velocityScale'),
            gravity,
        ));
        this.clock.reset();
        this.sampleCounter = 0;
        this.clearTrails();
        this.history=[];this.updateScales();
        this.pushTrailPoints();
        this.recorder.reset();
    }

    private pushTrailPoints(): void {
        const snapshot = this.model.snapshot();
        this.appendTrailSnapshot(snapshot);
        const q=this.model.investigate();this.history.push({time:snapshot.elapsedTime,energy:[...q.localEnergy],power:[...q.localPower],distance:q.pairs.map(pair=>pair.distance)});
        this.trimTrails(false);
    }
    private appendTrailSnapshot(snapshot:PlanarThreeBodySnapshot):void{
        if(this.trails[0].length&&Math.abs(this.trails[0][this.trails[0].length-1].time-snapshot.elapsedTime)<1e-12)return;
        snapshot.bodies.forEach((body, index) => {
            this.trails[index].push({
                x: body.x,
                y: body.y,
                time: snapshot.elapsedTime,
            });
        });
    }

    private trimTrails(force: boolean): void {
        const capacity = Math.max(1, Math.round(this.getNumber('trailLength')));
        const threshold = force ? capacity : capacity + TRAIL_TRIM_BATCH;
        for (const trail of this.trails) {
            if (trail.length > threshold) {
                trail.splice(0, trail.length - capacity);
            }
        }
        if(this.history.length>HISTORY_CAPACITY+TRAIL_TRIM_BATCH)this.history.splice(0,this.history.length-HISTORY_CAPACITY);
    }

    private clearTrails(): void {
        for (const trail of this.trails) {
            trail.length = 0;
        }
    }
    private updateScales():void{const initial=this.model.investigate(this.model.initial);this.energyScale=Math.max(1e-9,initial.kinetic+Math.abs(initial.potential));this.distanceScale=initial.pairs.reduce((sum,pair)=>sum+pair.distance,0)/3;this.initialLocalEnergy=[...initial.localEnergy];}
    private advancePhysical(step:number):void{this.model.step(step);if(this.model.numerics.attempts>1)for(const snapshot of this.model.acceptedPath)this.appendTrailSnapshot(snapshot);this.sampleCounter++;if(this.sampleCounter>=SAMPLE_INTERVAL){this.sampleCounter=0;this.pushTrailPoints();}else this.trimTrails(false);}
    private createRecorder():SimulationRecorder{const owner=this;return new SimulationRecorder({get time(){return owner.model.time;},step:dt=>owner.advancePhysical(dt),capture:()=>owner.capturePlayback(),restore:q=>owner.restorePlayback(q)},FIXED_STEP_SECONDS);}
    private capturePlayback(){return{model:this.model.capture(),counter:this.sampleCounter,trails:this.trails.map(t=>t.map(p=>({...p}))),history:this.history.map(h=>({time:h.time,energy:[...h.energy],power:[...h.power],distance:[...h.distance]}))};}
    private validatePlayback(raw:unknown){const q=clonePlainData(raw,{characters:4194304,nodes:160000,depth:12}) as ReturnType<PlanarThreeBodyViewModel['capturePlayback']>,m=new PlanarThreeBodyModel({gravity:1,softening:SOFTENING_LENGTH});
        if(!q)throw new Error('Missing three-body playback');m.restore(q.model);
        if(!Number.isInteger(q.counter)||q.counter<0||q.counter>=SAMPLE_INTERVAL||!Array.isArray(q.trails)||q.trails.length!==3||q.trails.some(t=>!Array.isArray(t)||t.length>2400+TRAIL_TRIM_BATCH||t.length!==q.trails[0].length)||!Array.isArray(q.history)||q.history.length>2400+TRAIL_TRIM_BATCH)throw new Error('Invalid three-body history capacity');
        for(let i=0;i<3;i++){let time=-1;for(let j=0;j<q.trails[i].length;j++){const p=q.trails[i][j];if(!p||![p.x,p.y,p.time].every(Number.isFinite)||Math.abs(p.x)>1e7||Math.abs(p.y)>1e7||p.time<0||p.time<time-1e-8||p.time>m.time+1e-8||Math.abs(p.time-q.trails[0][j].time)>1e-8)throw new Error('Invalid three-body trail');time=p.time;}}
        let time=-1;for(const h of q.history){if(!h||!Number.isFinite(h.time)||h.time<0||h.time<time-1e-8||h.time>m.time+1e-8||[h.energy,h.power,h.distance].some(v=>!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite))||h.distance.some(v=>v<0))throw new Error('Invalid three-body observation sample');time=h.time;}return q;
    }
    private restorePlayback(raw:unknown):void{const q=this.validatePlayback(raw);this.model.restore(q.model);this.sampleCounter=q.counter;this.clearTrails();for(let i=0;i<3;i++)for(const p of q.trails[i])this.trails[i].push({x:p.x,y:p.y,time:p.time});this.history=[];for(const h of q.history)this.history.push({time:h.time,energy:[...h.energy],power:[...h.power],distance:[...h.distance]});}
    capture(){return clonePlainData({version:1,values:this.snapshot,clock:this.clock.capture(),paused:this.paused,playback:this.capturePlayback()},{characters:4194304,nodes:165000,depth:13});}
    restore(raw:unknown):void{const q=clonePlainData(raw,{characters:4194304,nodes:165000,depth:13}) as ReturnType<PlanarThreeBodyViewModel['capture']>;
        if(!q||q.version!==1||typeof q.paused!=='boolean')throw new Error('Invalid three-body checkpoint');const values=normalizeExperimentCondition(PLANAR_THREE_BODY_PARAMETER_SCHEMA,q.values),candidate=this.conditionModel(values),expected=candidate.capture(),playback=this.validatePlayback(q.playback),clock=new FixedStepClock(FIXED_STEP_SECONDS,MAXIMUM_SUBSTEPS);clock.restore(q.clock);
        if(Object.keys(q.values).length!==PLANAR_THREE_BODY_PARAMETER_SCHEMA.length||Object.entries(values).some(([k,v])=>q.values[k]!==v)||(['gravity','softening'] as const).some(k=>expected.parameters[k]!==playback.model.parameters[k])||expected.initial.some((b,i)=>(['mass','x','y','vx','vy'] as const).some(k=>b[k]!==playback.model.initial[i][k])))throw new Error('Three-body condition/state mismatch');
        for(const[k,v]of Object.entries(values))this.set(k,v);this.restorePlayback(playback);this.updateScales();this.clock.restore(q.clock);this.paused=q.paused;this.recorder.reset();
    }
    restoreConditions(raw:Readonly<ParameterValues>):void{const next=normalizeExperimentCondition(PLANAR_THREE_BODY_PARAMETER_SCHEMA,raw);this.conditionModel(next);for(const[k,v]of Object.entries(next))this.set(k,v);this.resetModelFromParameters();this.paused=true;}
    private conditionModel(v:Readonly<ParameterValues>):PlanarThreeBodyModel{const m=new PlanarThreeBodyModel({gravity:Number(v.gravity),softening:Number(v.softening)});m.reset(PlanarThreeBodyModel.createPreset(v.preset as PlanarThreeBodyPreset,[Number(v.mass1),Number(v.mass2),Number(v.mass3)],Number(v.velocityScale),Number(v.gravity)));return m;}
}
