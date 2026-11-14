import { FixedStepClock } from '../../../animation/FixedStepClock';
import { ParameterController } from '../../../parameters/ParameterController';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import {clonePlainData} from '../../../parameters/PlainData';
import {LegacyExperimentSession,normalizeExperimentCondition} from '../../../templates/LegacyExperimentSession';
import {SimulationRecorder} from '../../../animation/SimulationRecorder';
import type {TimelineEvent,TimelineState} from '../../../ui/experiment/EventTimeline';
import {billiardTasks,selectedBilliardInspection} from './BilliardInquiry';
import type { StorageService } from '../../../services/StorageService';
import { ChaoticBilliardsModel } from './ChaoticBilliardsModel';
import type {
    BilliardBoundary,
    BilliardTrailPoint,
    ChaoticBilliardsViewState,
} from './ChaoticBilliardsTypes';

const FIXED_STEP_SECONDS = 1 / 120;
const MAXIMUM_SUBSTEPS = 120;
const SAMPLE_INTERVAL = 4;
const TRAIL_TRIM_BATCH = 128;
const PARAMETER_APPLY_DELAY_MS = 140;

export const CHAOTIC_BILLIARDS_PARAMETER_SCHEMA: ParameterSchema = [
    {kind:'select',key:'inspectedParticle',label:'接触检查对象',defaultValue:'primary',options:[{value:'primary',label:'青色主质点'},{value:'nearby',label:'金色近邻质点'}]},
    {
        kind: 'select',
        key: 'boundary',
        label: 'Boundary geometry',
        description: 'Circle is integrable; the stadium combines straight walls and curved caps to produce defocusing chaos.',
        defaultValue: 'stadium',
        options: [
            { value: 'stadium', label: 'STADIUM · DEFOCUSING' },
            { value: 'circle', label: 'CIRCLE · REGULAR' },
        ],
    },
    {
        kind: 'number',
        key: 'particleSpeed',
        label: 'Particle speed',
        description: 'Constant speed between collisions. Ideal mirror reflections preserve its magnitude exactly.',
        defaultValue: 1,
        minimum: 0.5,
        maximum: 2,
        step: 0.05,
        decimals: 2,
        unit: 'u/s',
    },
    {
        kind: 'number',
        key: 'initialY',
        label: 'Initial vertical position y₀',
        description: 'Both particles start at x = 0 and share this vertical position inside the table.',
        defaultValue: 0.8,
        minimum: -0.8,
        maximum: 0.8,
        step: 0.02,
        decimals: 2,
    },
    {
        kind: 'number',
        key: 'launchAngle',
        label: 'Launch angle θ₀',
        description: 'Direction of the primary particle measured from the positive x axis.',
        defaultValue: 10,
        minimum: 5,
        maximum: 85,
        step: 1,
        decimals: 0,
        unit: '°',
    },
    {
        kind: 'number',
        key: 'perturbation',
        label: 'Nearby angle offset Δθ₀',
        description: 'Tiny launch-angle difference used to expose sensitive dependence on initial conditions.',
        defaultValue: 0.001,
        minimum: 0.0001,
        maximum: 0.1,
        step: 0.0001,
        decimals: 4,
        unit: '°',
    },
    {
        kind: 'number',
        key: 'straightHalfLength',
        label: 'Stadium half-length a',
        description: 'Half of each straight wall. The circle view ignores this value and sets a = 0.',
        defaultValue: 1.1,
        minimum: 0.35,
        maximum: 1.8,
        step: 0.05,
        decimals: 2,
    },
    {
        kind: 'number',
        key: 'speed',
        label: 'Simulation time scale',
        description: 'Playback multiplier only; it does not alter the geometric path or collision law.',
        defaultValue: 2,
        minimum: 0.25,
        maximum: 4,
        step: 0.25,
        decimals: 2,
        unit: '×',
    },
    {
        kind: 'number',
        key: 'trailLength',
        label: 'Trajectory samples',
        description: 'Maximum retained points for each trajectory before older path segments are removed.',
        defaultValue: 900,
        minimum: 300,
        maximum: 2400,
        step: 100,
        decimals: 0,
    },
    {
        kind: 'toggle',
        key: 'showNearby',
        label: 'Nearby trajectory',
        description: 'Show the second particle launched from the same point with angle θ₀ + Δθ₀.',
        defaultValue: true,
        onLabel: 'VISIBLE',
        offLabel: 'HIDDEN',
    },
    {
        kind: 'toggle',
        key: 'showNormals',
        label: 'Last collision normals',
        description: 'Display the inward normal at each particle’s most recent reflection point.',
        defaultValue: true,
        onLabel: 'VISIBLE',
        offLabel: 'HIDDEN',
    },
];

export interface ChaoticBilliardsViewModelCallbacks {
    stateChanged(): void;
    reportError(error: unknown): void;
}

export class ChaoticBilliardsViewModel extends ParameterController {
    readonly experiment:LegacyExperimentSession<ChaoticBilliardsViewState>;
    private readonly clock = new FixedStepClock(
        FIXED_STEP_SECONDS,
        MAXIMUM_SUBSTEPS,
    );
    private readonly model = new ChaoticBilliardsModel({
        boundary: 'stadium',
        radius: 1,
        straightHalfLength: 1.1,
        particleSpeed: 1,
    });
    private readonly primaryTrail: BilliardTrailPoint[] = [];
    private readonly nearbyTrail: BilliardTrailPoint[] = [];
    private parameterApplyTimer: ReturnType<typeof setTimeout> | null = null;
    private paused = false;
    private sampleCounter = 0;
    private selectedContactId='';
    private events:TimelineEvent[]=[];
    private readonly recorder=this.createRecorder();

    constructor(
        storage: StorageService,
        private readonly callbacks: ChaoticBilliardsViewModelCallbacks,
    ) {
        super(
            storage,
            'module:chaotic-billiards:parameters-v3',
            CHAOTIC_BILLIARDS_PARAMETER_SCHEMA,
        );
        this.resetModelFromParameters();
        this.experiment=new LegacyExperimentSession(storage,'chaotic-billiards',CHAOTIC_BILLIARDS_PARAMETER_SCHEMA,billiardTasks);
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
        this.cancelPendingParameterApply();
        this.resetModelFromParameters();
    }
    get isPaused():boolean{return this.paused;}
    get timeline():TimelineState{return{start:this.recorder.start,end:this.recorder.end,time:this.model.time,paused:this.paused,events:this.recorder.events,comparison:true,context:'紫色为所选旧接触；拖时间轴恢复真实状态'};}
    seek(time:number):void{if(this.parameterApplyTimer!==null)throw new Error('题设正在应用，稍后再回看');this.paused=true;this.recorder.seek(time);this.clock.reset();}
    inspectContact(id:string):void{const s={...this.createViewState(),selectedContactId:id};if(id&&!selectedBilliardInspection(s))throw new Error('该次反射已不在保留记录中');this.selectedContactId=id;}

    dispose(): void {
        this.cancelPendingParameterApply();
        this.primaryTrail.length = 0;
        this.nearbyTrail.length = 0;
        this.clock.reset();
        this.events=[];this.experiment.dispose();
        super.dispose();
    }

    parameterChanged(key: string): boolean {
        if(key==='inspectedParticle'){this.selectedContactId='';return true;}
        if (key === 'trailLength') {
            this.trimTrails(true);
            return true;
        }
        if (
            key === 'speed'
            || key === 'showNearby'
            || key === 'showNormals'
        ) {
            return true;
        }
        this.scheduleParameterApply();
        return false;
    }

    createViewState(): ChaoticBilliardsViewState {
        const snapshot = this.model.snapshot();
        const diagnostics = this.model.diagnostics();
        const parameters = this.model.parameters;
        const separationState = parameters.boundary === 'circle'
            ? '圆形可积对照'
            : diagnostics.separation >= 0.05
                ? '当前末端明显分离'
                : '当前末端仍接近';
        const launch=this.model.launch,s:ChaoticBilliardsViewState={
            snapshot,
            diagnostics,
            parameters,
            primaryTrail: this.primaryTrail,
            nearbyTrail: this.nearbyTrail,
            primaryContacts: this.model.primaryContacts,
            nearbyContacts: this.model.nearbyContacts,
            showNearby: this.getBoolean('showNearby'),
            showNormals: this.getBoolean('showNormals'),
            diagnosticsText: [
                `t ${snapshot.elapsedTime.toFixed(2)}`,
                `Δr ${diagnostics.separation.toExponential(2)}`,
                `log₁₀Δr ${diagnostics.logarithmicSeparation.toFixed(2)}`,
                `hits ${snapshot.primaryCollisionCount}/${snapshot.nearbyCollisionCount}`,
            ].join(' · '),
            modelSummary: [
                parameters.boundary.toUpperCase(),
                separationState,
                `|v| ${diagnostics.primarySpeed.toFixed(3)}`,
                parameters.boundary === 'stadium'
                    ? `a ${parameters.straightHalfLength.toFixed(2)}`
                    : 'a 0',
            ].join(' · '),
            inspectedParticle:this.getString('inspectedParticle') as 'primary'|'nearby',selectedContactId:this.selectedContactId,
            referenceAngularMomentum:{primary:-launch.y*parameters.particleSpeed*Math.cos(launch.angle),nearby:-launch.y*parameters.particleSpeed*Math.cos(launch.angle+launch.perturbation)},
        };
        return{...s,inspectedContact:selectedBilliardInspection(s)};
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
        if (this.parameterApplyTimer === null) {
            return;
        }
        clearTimeout(this.parameterApplyTimer);
        this.parameterApplyTimer = null;
    }

    private resetModelFromParameters(): void {
        const boundary = this.getString('boundary') as BilliardBoundary;
        this.model.setParameters({
            boundary,
            radius: 1,
            straightHalfLength: this.getNumber('straightHalfLength'),
            particleSpeed: this.getNumber('particleSpeed'),
        });
        this.model.reset(
            this.getNumber('initialY'),
            this.getNumber('launchAngle') * Math.PI / 180,
            this.getNumber('perturbation') * Math.PI / 180,
        );
        this.clock.reset();
        this.sampleCounter = 0;
        this.primaryTrail.length = 0;
        this.nearbyTrail.length = 0;
        this.selectedContactId='';this.events=[{time:0,label:'相同位置、相邻发射角释放'}];
        this.pushTrailPoints();
        this.recorder.reset();
    }

    private pushTrailPoints(): void {
        const snapshot = this.model.snapshot();
        this.primaryTrail.push({
            x: snapshot.primary.x,
            y: snapshot.primary.y,
            time: snapshot.elapsedTime,
        });
        this.nearbyTrail.push({
            x: snapshot.nearby.x,
            y: snapshot.nearby.y,
            time: snapshot.elapsedTime,
        });
        this.trimTrails(false);
    }

    private trimTrails(force: boolean): void {
        const capacity = Math.max(1, Math.round(this.getNumber('trailLength')));
        const threshold = force ? capacity : capacity + TRAIL_TRIM_BATCH;
        this.trimTrail(this.primaryTrail, capacity, threshold);
        this.trimTrail(this.nearbyTrail, capacity, threshold);
    }

    private trimTrail(
        trail: BilliardTrailPoint[],
        capacity: number,
        threshold: number,
    ): void {
        if (trail.length > threshold) {
            trail.splice(0, trail.length - capacity);
        }
    }
    private advancePhysical(step:number):void{
        this.model.step(step);const counts=this.model.snapshot();
        for(const[trail,contacts,role,count]of [[this.primaryTrail,this.model.stepContacts.primary,'青球',counts.primaryCollisionCount],[this.nearbyTrail,this.model.stepContacts.nearby,'金球',counts.nearbyCollisionCount]] as const){
            contacts.forEach((contact,i)=>{trail.push({...contact.point,time:contact.time});this.events.push({time:contact.time,label:`${role}第 ${count-contacts.length+i+1} 次反射`});});
        }
        if(this.model.stepContacts.primary.length+this.model.stepContacts.nearby.length){this.events.sort((a,b)=>a.time-b.time);if(this.events.length>256)this.events.splice(0,this.events.length-256);}
        this.sampleCounter++;if(this.sampleCounter>=SAMPLE_INTERVAL){this.sampleCounter=0;this.pushTrailPoints();}
    }
    private createRecorder():SimulationRecorder{const owner=this;return new SimulationRecorder({get time(){return owner.model.time;},get events(){return owner.events;},step:dt=>owner.advancePhysical(dt),capture:()=>owner.capturePlayback(),restore:s=>owner.restorePlayback(s)},FIXED_STEP_SECONDS);}
    private capturePlayback(){return{model:this.model.capture(),counter:this.sampleCounter,primary:this.primaryTrail.map(p=>({...p})),nearby:this.nearbyTrail.map(p=>({...p})),events:this.events.map(e=>({...e}))};}
    private validatePlayback(raw:unknown){const q=clonePlainData(raw,{characters:4194304,nodes:120000,depth:9}) as ReturnType<ChaoticBilliardsViewModel['capturePlayback']>,candidate=new ChaoticBilliardsModel({boundary:'circle',radius:1,straightHalfLength:0,particleSpeed:1});
        if(!q)throw new Error('Missing billiard playback');candidate.restore(q.model);const p=candidate.parameters,a=p.boundary==='circle'?0:p.straightHalfLength;
        if(!Number.isInteger(q.counter)||q.counter<0||q.counter>=SAMPLE_INTERVAL)throw new Error('Invalid billiard sample phase');
        for(const h of [q.primary,q.nearby]){if(!Array.isArray(h)||h.length>2560)throw new Error('Invalid billiard trail capacity');let time=-1;for(const v of h){if(!v||![v.x,v.y,v.time].every(Number.isFinite)||v.time<0||v.time<time-1e-8||v.time>candidate.time+1e-8||Math.hypot(Math.max(0,Math.abs(v.x)-a),v.y)>p.radius+1e-5)throw new Error('Invalid billiard trail');time=v.time;}}
        if(!Array.isArray(q.events)||q.events.length>256||q.events.some((e,i)=>!e||!Number.isFinite(e.time)||e.time<0||e.time>candidate.time+1e-8||typeof e.label!=='string'||e.label.length>128||i>0&&e.time<q.events[i-1].time))throw new Error('Invalid billiard events');return q;
    }
    private restorePlayback(raw:unknown):void{const q=this.validatePlayback(raw);this.model.restore(q.model);this.sampleCounter=q.counter;this.primaryTrail.length=0;this.nearbyTrail.length=0;for(const p of q.primary)this.primaryTrail.push({x:p.x,y:p.y,time:p.time});for(const p of q.nearby)this.nearbyTrail.push({x:p.x,y:p.y,time:p.time});this.events=[];for(const e of q.events)this.events.push({time:e.time,label:e.label});}
    capture(){if(this.parameterApplyTimer!==null)throw new Error('题设正在应用，稍后再保存完整状态');return clonePlainData({version:1,values:this.snapshot,clock:this.clock.capture(),paused:this.paused,selected:this.selectedContactId,playback:this.capturePlayback()},{characters:4194304,nodes:125000,depth:10});}
    restore(raw:unknown):void{const q=clonePlainData(raw,{characters:4194304,nodes:125000,depth:10}) as ReturnType<ChaoticBilliardsViewModel['capture']>;
        if(!q||q.version!==1||typeof q.paused!=='boolean'||typeof q.selected!=='string'||q.selected.length>64||q.selected&&!/^(primary|nearby):[1-9]\d{0,9}$/.test(q.selected))throw new Error('Invalid billiard checkpoint');
        const values=normalizeExperimentCondition(CHAOTIC_BILLIARDS_PARAMETER_SCHEMA,q.values),clock=new FixedStepClock(FIXED_STEP_SECONDS,MAXIMUM_SUBSTEPS),state=this.validatePlayback(q.playback),expected=this.conditionModel(values).capture();clock.restore(q.clock);
        if((['boundary','radius','straightHalfLength','particleSpeed'] as const).some(k=>state.model.parameters[k]!==expected.parameters[k])||(['y','angle','perturbation'] as const).some(k=>state.model.initial[k]!==expected.initial[k]))throw new Error('Billiard conditions/state mismatch');
        this.cancelPendingParameterApply();for(const[k,v]of Object.entries(values))this.set(k,v);this.restorePlayback(state);this.clock.restore(q.clock);this.paused=q.paused;this.selectedContactId=q.selected;this.recorder.reset();
    }
    restoreConditions(raw:Readonly<ParameterValues>):void{const values=normalizeExperimentCondition(CHAOTIC_BILLIARDS_PARAMETER_SCHEMA,raw);this.conditionModel(values);this.cancelPendingParameterApply();for(const[k,v]of Object.entries(values))this.set(k,v);this.resetModelFromParameters();this.paused=true;}
    private conditionModel(v:Readonly<ParameterValues>):ChaoticBilliardsModel{const m=new ChaoticBilliardsModel({boundary:v.boundary as BilliardBoundary,radius:1,straightHalfLength:Number(v.straightHalfLength),particleSpeed:Number(v.particleSpeed)});m.reset(Number(v.initialY),Number(v.launchAngle)*Math.PI/180,Number(v.perturbation)*Math.PI/180);return m;}
}
