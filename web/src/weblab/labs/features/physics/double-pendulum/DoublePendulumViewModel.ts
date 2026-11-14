import { FixedStepClock } from '../../../animation/FixedStepClock';
import { TrailBuffer } from '../../../graphics/TrailBuffer';
import { SimulationRecorder } from '../../../animation/SimulationRecorder';
import type { TimelineEvent,TimelineState } from '../../../ui/experiment/EventTimeline';
import { ParameterController } from '../../../parameters/ParameterController';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import {normalizeParameterValues,type ParameterValues} from '../../../parameters/ParameterSchema';
import {clonePlainData} from '../../../parameters/PlainData';
import {LegacyExperimentSession,normalizeExperimentCondition} from '../../../templates/LegacyExperimentSession';
import {doublePendulumTasks} from './DoublePendulumInquiry';
import type { StorageService } from '../../../services/StorageService';
import { DoublePendulumModel } from './DoublePendulumModel';
import type {
    DoublePendulumParameters,
    DoublePendulumState,
    DoublePendulumViewState,
    DoublePendulumEnergySample,
} from './DoublePendulumTypes';

const FIXED_STEP_SECONDS = 1 / 240;
const MAXIMUM_SUBSTEPS = 240;
const TRAIL_CAPACITY = 1800;
const TRAIL_SAMPLE_INTERVAL = 4;
const COMPANION_ANGLE_OFFSET_RADIANS = 0.32 * Math.PI / 180;

const DEFAULT_MODEL_PARAMETERS: DoublePendulumParameters = {
    gravity: 9.81,
    mass1: 1,
    mass2: 1,
    length1: 1,
    length2: 1,
};

export interface DoublePendulumPreset {
    readonly label: string;
    readonly detail: string;
    readonly parameters: DoublePendulumParameters;
    readonly state: DoublePendulumState;
    readonly speed: number;
    readonly companionOffsetRadians?: number;
}

const degrees = (value: number): number => value * Math.PI / 180;

export const DOUBLE_PENDULUM_PRESETS: readonly DoublePendulumPreset[] = [
    {
        label: 'Chaos pair',
        detail: 'A 0.32° difference begins almost invisible, then grows into a different orbit.',
        parameters: DEFAULT_MODEL_PARAMETERS,
        state: { theta1: degrees(100), theta2: degrees(65), omega1: 0, omega2: 0 },
        speed: 1.5,
    },
    {
        label: 'High release',
        detail: 'Released near the unstable top, both links tumble through repeated inversions.',
        parameters: DEFAULT_MODEL_PARAMETERS,
        state: { theta1: degrees(168), theta2: degrees(152), omega1: 0, omega2: 0 },
        speed: 1.5,
        companionOffsetRadians: degrees(0.18),
    },
    {
        label: 'Heavy tip',
        detail: 'A heavier lower mass pulls the upper link into broad, asymmetric energy exchanges.',
        parameters: { gravity: 9.81, mass1: 0.8, mass2: 2.2, length1: 0.9, length2: 1.15 },
        state: { theta1: degrees(122), theta2: degrees(-38), omega1: 0, omega2: 0 },
        speed: 1.5,
        companionOffsetRadians: degrees(0.24),
    },
    {
        label: 'Fast kick',
        detail: 'Initial angular speed drives continuous flips while the twin trajectory peels away.',
        parameters: { gravity: 9.81, mass1: 1, mass2: 1.25, length1: 1.1, length2: 0.85 },
        state: { theta1: degrees(72), theta2: degrees(-108), omega1: 0.35, omega2: 2.6 },
        speed: 1.5,
        companionOffsetRadians: degrees(0.20),
    },
];

export const DOUBLE_PENDULUM_PARAMETER_SCHEMA: ParameterSchema = [
    {kind:'number',key:'companionOffset',label:'孪生摆初始角差',defaultValue:.32,minimum:.01,maximum:2,step:.01,decimals:2,unit:'°'},
    {kind:'select',key:'observation',label:'观测图',defaultValue:'phase',options:[{value:'phase',label:'正则相空间'},{value:'separation',label:'两摆分离距离'},{value:'energy',label:'两摆能量交换'}]},
    {kind:'select',key:'selectedBody',label:'观察原双摆对象',defaultValue:'pair',options:[{value:'pair',label:'完整双摆'},{value:'upper',label:'金色上摆头'},{value:'lower',label:'橙色下摆头'}]},
    {kind:'toggle',key:'showForces',label:'所选摆头真实受力',defaultValue:false},
    {
        kind: 'number',
        key: 'gravity',
        label: 'Gravity',
        defaultValue: 9.81,
        minimum: 1,
        maximum: 20,
        step: 0.01,
        decimals: 2,
        unit: ' m/s²',
    },
    {
        kind: 'number',
        key: 'mass1',
        label: 'Upper mass',
        defaultValue: 1,
        minimum: 0.2,
        maximum: 3,
        step: 0.05,
        decimals: 2,
        unit: ' kg',
    },
    {
        kind: 'number',
        key: 'mass2',
        label: 'Lower mass',
        defaultValue: 1,
        minimum: 0.2,
        maximum: 3,
        step: 0.05,
        decimals: 2,
        unit: ' kg',
    },
    {
        kind: 'number',
        key: 'length1',
        label: 'Upper length',
        defaultValue: 1,
        minimum: 0.5,
        maximum: 1.5,
        step: 0.05,
        decimals: 2,
        unit: ' m',
    },
    {
        kind: 'number',
        key: 'length2',
        label: 'Lower length',
        defaultValue: 1,
        minimum: 0.5,
        maximum: 1.5,
        step: 0.05,
        decimals: 2,
        unit: ' m',
    },
    {
        kind: 'number',
        key: 'initialAngle1',
        label: 'Upper angle',
        defaultValue: 100,
        minimum: -170,
        maximum: 170,
        step: 1,
        decimals: 0,
        unit: '°',
    },
    {
        kind: 'number',
        key: 'initialAngle2',
        label: 'Lower angle',
        defaultValue: 65,
        minimum: -170,
        maximum: 170,
        step: 1,
        decimals: 0,
        unit: '°',
    },
    {
        kind: 'number',
        key: 'initialOmega1',
        label: 'Upper angular speed',
        defaultValue: 0,
        minimum: -6,
        maximum: 6,
        step: 0.05,
        decimals: 2,
        unit: ' rad/s',
    },
    {
        kind: 'number',
        key: 'initialOmega2',
        label: 'Lower angular speed',
        defaultValue: 0,
        minimum: -6,
        maximum: 6,
        step: 0.05,
        decimals: 2,
        unit: ' rad/s',
    },
    {
        kind: 'number',
        key: 'speed',
        label: 'Time scale',
        defaultValue: 1.5,
        minimum: 0.2,
        maximum: 4,
        step: 0.01,
        decimals: 2,
        unit: '×',
    },
    {
        kind: 'toggle',
        key: 'showTrail',
        label: 'Trajectory',
        defaultValue: true,
        onLabel: 'VISIBLE',
        offLabel: 'HIDDEN',
    },
];

export interface DoublePendulumViewModelCallbacks {
    stateChanged(): void;
    reportError(error: unknown): void;
}

export class DoublePendulumViewModel extends ParameterController {
    readonly experiment:LegacyExperimentSession<DoublePendulumViewState>;
    private readonly clock = new FixedStepClock(FIXED_STEP_SECONDS, MAXIMUM_SUBSTEPS);
    private readonly trail = new TrailBuffer(TRAIL_CAPACITY);
    private readonly companionTrail = new TrailBuffer(TRAIL_CAPACITY);
    private readonly phaseTrail = new TrailBuffer(TRAIL_CAPACITY);
    private readonly companionPhaseTrail = new TrailBuffer(TRAIL_CAPACITY);
    private readonly model = new DoublePendulumModel(DEFAULT_MODEL_PARAMETERS);
    private readonly companionModel = new DoublePendulumModel(DEFAULT_MODEL_PARAMETERS);
    private paused = false;
    private trailSampleCounter = 0;
    private presetIndex = 0;
    private framingEnergy = 0;
    private separationTrail:{x:number;y:number}[]=[];
    private energyTrail:DoublePendulumEnergySample[]=[];
    private motionEvents:TimelineEvent[]=[];
    private eventMask=0;
    private readonly recorder=this.createRecorder();

    constructor(
        storage: StorageService,
        private readonly callbacks: DoublePendulumViewModelCallbacks,
    ) {
        super(
            storage,
            'module:double-pendulum:parameters-v3',
            DOUBLE_PENDULUM_PARAMETER_SCHEMA,
        );
        this.resetModelFromParameters();
        this.experiment=new LegacyExperimentSession(storage,'double-pendulum',DOUBLE_PENDULUM_PARAMETER_SCHEMA,doublePendulumTasks);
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
    get isPaused():boolean{return this.paused;}
    seek(time:number):void{this.paused=true;this.recorder.seek(time);this.clock.reset();}
    get timeline():TimelineState{return{start:this.recorder.start,end:this.recorder.end,time:this.model.diagnostics().elapsedTime,
        paused:this.paused,events:this.recorder.events,comparison:true};}

    reset(): void {
        this.resetModelFromParameters();
    }

    selectPreset(index: number): void {
        if(!Number.isFinite(index))throw new Error('Invalid double pendulum preset');
        const normalized = Math.max(0, Math.min(DOUBLE_PENDULUM_PRESETS.length - 1, Math.round(index)));
        this.presetIndex = normalized;
        this.applyPresetValues(DOUBLE_PENDULUM_PRESETS[normalized]);
        this.resetModelFromParameters();
        this.callbacks.stateChanged();
    }

    dispose(): void {
        this.trail.clear();
        this.companionTrail.clear();
        this.phaseTrail.clear();
        this.companionPhaseTrail.clear();
        this.separationTrail=[];this.energyTrail=[];this.motionEvents=[];this.experiment.dispose();
        this.clock.reset();
        super.dispose();
    }

    parameterChanged(key: string): boolean {
        if (['speed','showTrail','observation','selectedBody','showForces'].includes(key)) {
            return true;
        }

        this.resetModelFromParameters();
        return true;
    }

    createViewState(): DoublePendulumViewState {
        const parameters = this.model.parameters;
        const diagnostics = this.model.diagnostics();
        const positions = this.model.positions();
        const companionPositions = this.companionModel.positions();
        const divergence = Math.hypot(
            positions.second.x - companionPositions.second.x,
            positions.second.y - companionPositions.second.y,
        );
        const matched=this.matchPreset();

        return {
            gravity: parameters.gravity,
            speed: this.getNumber('speed'),
            totalEnergy: diagnostics.totalEnergy,
            companionEnergy: this.companionModel.energy(),
            framingEnergy: this.framingEnergy,
            energyDrift: diagnostics.normalizedEnergyDrift,
            positions,
            trail: this.trail.values,
            companionPositions,
            companionTrail: this.companionTrail.values,
            phaseTrail: this.phaseTrail.values,
            companionPhaseTrail: this.companionPhaseTrail.values,
            phaseMomentumScale: Math.sqrt(2 * Math.max(1e-9, this.framingEnergy
                + (parameters.mass1 + parameters.mass2) * parameters.gravity * parameters.length1
                + parameters.mass2 * parameters.gravity * parameters.length2) * parameters.mass2 * parameters.length2 ** 2),
            tipVelocity: this.model.observe().tipVelocity,
            companionTipVelocity: this.companionModel.observe().tipVelocity,
            mass1: parameters.mass1,
            mass2: parameters.mass2,
            length1: parameters.length1,
            length2: parameters.length2,
            showTrail: this.getBoolean('showTrail'),
            presetIndex: matched<0?this.presetIndex:matched,presetMatched:matched>=0,
            elapsedTime: diagnostics.elapsedTime,
            divergence,
            separationTrail:this.separationTrail,
            showSeparation:this.getString('observation')==='separation',initialDifference:this.getNumber('companionOffset'),
            observation:this.getString('observation'),selectedBody:this.getString('selectedBody'),showForces:this.getBoolean('showForces'),dynamics:this.model.dynamics(),energyTrail:this.energyTrail,
            diagnostics: [
                `E ${diagnostics.totalEnergy.toFixed(5)} J`,
                `ΔE ${diagnostics.absoluteEnergyDrift.toExponential(2)} J`,
                `rel ${(diagnostics.normalizedEnergyDrift * 1_000_000).toFixed(1)} ppm`,
            ].join(' · '),
        };
    }

    private resetModelFromParameters(): void {
        const parameters = this.readModelParameters();
        const initialState = this.readInitialState();
        const companionOffset = this.getNumber('companionOffset')*Math.PI/180;
        this.model.setParameters(parameters);
        this.model.reset(initialState);
        this.companionModel.setParameters(parameters);
        this.companionModel.reset({
            ...initialState,
            theta1: initialState.theta1 + companionOffset,
        });
        this.framingEnergy = Math.max(this.model.energy(), this.companionModel.energy());
        this.clock.reset();
        this.trail.clear();
        this.companionTrail.clear();
        this.phaseTrail.clear();
        this.companionPhaseTrail.clear();
        this.trailSampleCounter = 0;
        this.separationTrail=[];this.motionEvents=[{time:0,label:'两份初态释放'}];this.eventMask=0;
        this.energyTrail=[];
        this.pushTrailPoint();
        this.recorder.reset();
    }

    private applyPresetValues(preset: DoublePendulumPreset): void {
        this.set('gravity', preset.parameters.gravity);
        this.set('mass1', preset.parameters.mass1);
        this.set('mass2', preset.parameters.mass2);
        this.set('length1', preset.parameters.length1);
        this.set('length2', preset.parameters.length2);
        this.set('initialAngle1', preset.state.theta1 * 180 / Math.PI);
        this.set('initialAngle2', preset.state.theta2 * 180 / Math.PI);
        this.set('initialOmega1', preset.state.omega1);
        this.set('initialOmega2', preset.state.omega2);
        this.set('speed', preset.speed);
        this.set('showTrail', true);
        this.set('companionOffset',(preset.companionOffsetRadians??COMPANION_ANGLE_OFFSET_RADIANS)*180/Math.PI);
    }

    private readModelParameters(): DoublePendulumParameters {
        return {
            gravity: this.getNumber('gravity'),
            mass1: this.getNumber('mass1'),
            mass2: this.getNumber('mass2'),
            length1: this.getNumber('length1'),
            length2: this.getNumber('length2'),
        };
    }

    private readInitialState(): DoublePendulumState {
        return {
            theta1: this.getNumber('initialAngle1') * Math.PI / 180,
            theta2: this.getNumber('initialAngle2') * Math.PI / 180,
            omega1: this.getNumber('initialOmega1'),
            omega2: this.getNumber('initialOmega2'),
        };
    }

    private pushTrailPoint(): void {
        this.trail.push(this.model.positions().second);
        this.companionTrail.push(this.companionModel.positions().second);
        const primary = this.model.observe(), companion = this.companionModel.observe();
        this.phaseTrail.push({ x: primary.angle, y: primary.momentum });
        this.companionPhaseTrail.push({ x: companion.angle, y: companion.momentum });
        const a=this.model.positions().second,b=this.companionModel.positions().second,t=this.model.diagnostics().elapsedTime,d=Math.hypot(a.x-b.x,a.y-b.y);
        this.separationTrail.push({x:t,y:d});if(this.separationTrail.length>1800)this.separationTrail.shift();
        const q=this.model.dynamics();this.energyTrail.push({time:t,upper:q.energy1,lower:q.energy2,power:q.powerIntoUpper});if(this.energyTrail.length>TRAIL_CAPACITY)this.energyTrail.shift();
        [.1,.5,1].forEach((limit,i)=>{if(d>=limit&&!(this.eventMask&(1<<i))){this.eventMask|=1<<i;this.motionEvents.push({time:t,label:`末端分离首次达到 ${limit} m`});}});
    }
    private createRecorder():SimulationRecorder{const owner=this;return new SimulationRecorder({get time(){return owner.model.diagnostics().elapsedTime;},get events(){return owner.motionEvents;},
        step:dt=>this.advancePhysical(dt),capture:()=>this.capturePlayback(),restore:s=>this.restorePlayback(s)},FIXED_STEP_SECONDS);}
    private advancePhysical(step:number):void{this.model.step(step);this.companionModel.step(step);this.trailSampleCounter++;
        if(this.trailSampleCounter>=TRAIL_SAMPLE_INTERVAL){this.trailSampleCounter=0;this.pushTrailPoint();}}
    private capturePlayback(){return{main:this.model.capture(),twin:this.companionModel.capture(),counter:this.trailSampleCounter,
        trails:[this.trail.values,this.companionTrail.values,this.phaseTrail.values,this.companionPhaseTrail.values].map(a=>a.map(p=>({...p}))),
        separation:this.separationTrail.map(p=>({...p})),energy:this.energyTrail.map(p=>({...p})),events:this.motionEvents.map(e=>({...e})),mask:this.eventMask};}
    private validatePlayback(value:unknown){const s=clonePlainData(value,{characters:2097152,nodes:60000,depth:7}) as ReturnType<DoublePendulumViewModel['capturePlayback']>,main=new DoublePendulumModel(DEFAULT_MODEL_PARAMETERS),twin=new DoublePendulumModel(DEFAULT_MODEL_PARAMETERS);
        if(!s)throw new Error('Missing double pendulum playback');main.restore(s.main);twin.restore(s.twin);
        if(Math.abs(main.diagnostics().elapsedTime-twin.diagnostics().elapsedTime)>1e-9||(['gravity','mass1','mass2','length1','length2'] as const).some(k=>main.parameters[k]!==twin.parameters[k])||!Number.isInteger(s.counter)||s.counter<0||s.counter>=TRAIL_SAMPLE_INTERVAL||!Number.isInteger(s.mask)||s.mask<0||s.mask>7||!Array.isArray(s.trails)||s.trails.length!==4||s.trails.some(a=>!Array.isArray(a)||a.length>TRAIL_CAPACITY||a.length!==s.trails[0].length||a.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.abs(p.x)>1e6||Math.abs(p.y)>1e12)))throw new Error('Invalid double pendulum observations');
        const t=main.diagnostics().elapsedTime;
        if(!Array.isArray(s.separation)||s.separation.length!==s.trails[0].length||s.separation.some((p,i)=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>t+1e-8||p.y<0||p.y>2*(main.parameters.length1+main.parameters.length2)+1e-6||(i>0&&p.x<s.separation[i-1].x)))throw new Error('Invalid double pendulum separation');
        if(!Array.isArray(s.events)||s.events.length>4||s.events.some((e,i)=>!e||!Number.isFinite(e.time)||e.time<0||e.time>t+1e-8||typeof e.label!=='string'||e.label.length>128||(i>0&&e.time<s.events[i-1].time)))throw new Error('Invalid double pendulum events');
        if(s.energy!==undefined&&(!Array.isArray(s.energy)||s.energy.length>s.trails[0].length||s.energy.some((e,i)=>!e||!['time','upper','lower','power'].every(k=>Number.isFinite(e[k as keyof DoublePendulumEnergySample]))||Math.abs(e.time-s.separation[i+s.separation.length-s.energy.length].x)>1e-8)))throw new Error('Invalid double pendulum energy history');
        return s;
    }
    private restorePlayback(value:unknown):void{const s=this.validatePlayback(value);
        this.model.restore(s.main);this.companionModel.restore(s.twin);this.trailSampleCounter=s.counter;
        [this.trail,this.companionTrail,this.phaseTrail,this.companionPhaseTrail].forEach((trail,i)=>{trail.clear();s.trails[i].forEach(p=>trail.push({...p}));});
        this.separationTrail=[];for(const p of s.separation)this.separationTrail.push({x:p.x,y:p.y});
        this.motionEvents=[];for(const e of s.events)this.motionEvents.push({time:e.time,label:e.label});this.eventMask=s.mask;
        this.energyTrail=[];for(const p of s.energy??[])this.energyTrail.push({time:p.time,upper:p.upper,lower:p.lower,power:p.power});
    }
    capture(){return clonePlainData({version:1,values:this.snapshot,paused:this.paused,presetIndex:this.presetIndex,clock:this.clock.capture(),playback:this.capturePlayback()});}
    /** Restores the full current state and starts a new finite recording branch there. */
    restore(raw:unknown):void{const s=clonePlainData(raw,{characters:2097152,nodes:62000,depth:8}) as ReturnType<DoublePendulumViewModel['capture']>;
        if(!s||s.version!==1||typeof s.paused!=='boolean'||!Number.isInteger(s.presetIndex)||s.presetIndex<0||s.presetIndex>=DOUBLE_PENDULUM_PRESETS.length)throw new Error('Invalid double pendulum checkpoint');
        const values=normalizeExperimentCondition(DOUBLE_PENDULUM_PARAMETER_SCHEMA,s.values),clock=new FixedStepClock(FIXED_STEP_SECONDS,MAXIMUM_SUBSTEPS),p=this.validatePlayback(s.playback);clock.restore(s.clock);
        const expected=this.conditionModels(values),same=(a:object,b:object)=>Object.entries(a).every(([k,v])=>v===(b as Record<string,unknown>)[k]);
        for(const[candidate,actual]of [[expected.main,p.main],[expected.twin,p.twin]] as const)if(!same(candidate.parameters,actual.parameters)||!same(candidate.initial,actual.initial))throw new Error('Double pendulum condition/state mismatch');
        for(const[k,v]of Object.entries(values))this.set(k,v);this.restorePlayback(p);this.framingEnergy=Math.max(p.main.energy,p.twin.energy);this.clock.restore(s.clock);this.paused=s.paused;this.presetIndex=s.presetIndex;this.recorder.reset();
    }
    restoreConditions(raw:Readonly<ParameterValues>):void{const values=normalizeExperimentCondition(DOUBLE_PENDULUM_PARAMETER_SCHEMA,raw);this.conditionModels(values);for(const[k,v]of Object.entries(values))this.set(k,v);this.resetModelFromParameters();this.paused=true;}
    private conditionModels(v:Readonly<ParameterValues>){const p={gravity:Number(v.gravity),mass1:Number(v.mass1),mass2:Number(v.mass2),length1:Number(v.length1),length2:Number(v.length2)},a={theta1:degrees(Number(v.initialAngle1)),theta2:degrees(Number(v.initialAngle2)),omega1:Number(v.initialOmega1),omega2:Number(v.initialOmega2)},main=new DoublePendulumModel(p),twin=new DoublePendulumModel(p);main.reset(a);twin.reset({...a,theta1:a.theta1+degrees(Number(v.companionOffset))});return{main:main.capture(),twin:twin.capture()};}
    private matchPreset():number{return DOUBLE_PENDULUM_PRESETS.findIndex(p=>{const expected=normalizeParameterValues(DOUBLE_PENDULUM_PARAMETER_SCHEMA,{...p.parameters,initialAngle1:p.state.theta1*180/Math.PI,initialAngle2:p.state.theta2*180/Math.PI,initialOmega1:p.state.omega1,initialOmega2:p.state.omega2,companionOffset:(p.companionOffsetRadians??COMPANION_ANGLE_OFFSET_RADIANS)*180/Math.PI}),v=this.snapshot;return['gravity','mass1','mass2','length1','length2','initialAngle1','initialAngle2','initialOmega1','initialOmega2','companionOffset'].every(k=>Math.abs(Number(v[k])-Number(expected[k]))<1e-8);});}
}
