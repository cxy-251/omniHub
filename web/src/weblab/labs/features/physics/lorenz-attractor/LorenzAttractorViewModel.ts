import { FixedStepClock,playbackDelta } from '../../../animation/FixedStepClock';
import { ParameterController } from '../../../parameters/ParameterController';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import type { StorageService } from '../../../services/StorageService';
import { LorenzAttractorModel } from './LorenzAttractorModel';
import {LegacyExperimentSession,normalizeExperimentCondition} from '../../../templates/LegacyExperimentSession';
import {clonePlainData} from '../../../parameters/PlainData';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import {lorenzTasks,lorenzStability} from './LorenzInquiry';
import type {
    LorenzAttractorViewState,
    LorenzParameters,
    LorenzState,
    LorenzTrailPoint,
} from './LorenzAttractorTypes';

const FIXED_STEP_SECONDS = 1 / 240;
const MAXIMUM_SUBSTEPS = 240;
const TRAIL_CAPACITY = 3200;
const TRAIL_TRIM_BATCH = 128;
// Sample actual integrated states at 120 Hz; coarse 30 Hz samples visibly polygonize the orbit.
const SAMPLE_INTERVAL = 2;
const CLASSIC_BETA = 8 / 3;
const FRACTION_MATCH_TOLERANCE = 5e-7;

const DEFAULT_PARAMETERS: LorenzParameters = {
    sigma: 10,
    rho: 28,
    beta: CLASSIC_BETA,
};

export const LORENZ_ATTRACTOR_PARAMETER_SCHEMA: ParameterSchema = [
    {kind:'select',key:'projection',label:'状态空间投影',defaultValue:'xz',options:[{value:'xz',label:'x / z'},{value:'xy',label:'x / y'},{value:'yz',label:'y / z'}]},
    {kind:'select',key:'observation',label:'历史对照',defaultValue:'state',options:[{value:'state',label:'原状态 / 初值分离'},{value:'numerics',label:'初值差 / 步长差'}]},
    {kind:'toggle',key:'showRefined',label:'同初态细步点',defaultValue:false},
    {kind:'toggle',key:'showTangent',label:'当前投影切向',defaultValue:true},
    {
        kind: 'number',
        key: 'sigma',
        label: 'σ · velocity response',
        description: 'How quickly circulation responds to the temperature-contrast state.',
        defaultValue: 10,
        minimum: 1,
        maximum: 24,
        step: 0.5,
        decimals: 1,
        unit: '',
    },
    {
        kind: 'number',
        key: 'rho',
        label: 'ρ · thermal driving',
        description: 'Dimensionless heating strength, analogous to a reduced Rayleigh control parameter.',
        defaultValue: 28,
        minimum: 0.5,
        maximum: 60,
        step: 0.5,
        decimals: 1,
        unit: '',
    },
    {
        kind: 'number',
        key: 'beta',
        label: 'β · geometry loss · ⁸⁄₃',
        description: 'Geometric dissipation factor. The classic Lorenz value is exactly 8/3.',
        defaultValue: CLASSIC_BETA,
        minimum: 0.5,
        maximum: 8,
        step: 1 / 30,
        decimals: 6,
        unit: '',
        formatValue: (value) => Math.abs(value - CLASSIC_BETA) < FRACTION_MATCH_TOLERANCE
            ? '⁸⁄₃'
            : value.toFixed(3),
    },
    {
        kind: 'number',
        key: 'initialX',
        label: 'Initial x · circulation',
        description: 'Initial circulation intensity and direction.',
        defaultValue: 1,
        minimum: -20,
        maximum: 20,
        step: 0.5,
        decimals: 1,
        unit: '',
    },
    {
        kind: 'number',
        key: 'initialY',
        label: 'Initial y · horizontal ΔT',
        description: 'Initial horizontal temperature-contrast state.',
        defaultValue: 1,
        minimum: -20,
        maximum: 20,
        step: 0.5,
        decimals: 1,
        unit: '',
    },
    {
        kind: 'number',
        key: 'initialZ',
        label: 'Initial z · vertical ΔT',
        description: 'Initial vertical temperature-profile distortion.',
        defaultValue: 1,
        minimum: 0,
        maximum: 50,
        step: 0.5,
        decimals: 1,
        unit: '',
    },
    {
        kind: 'number',
        key: 'perturbation',
        label: 'Nearby-state offset Δx₀',
        description: 'Difference between the two initial states used to demonstrate sensitive dependence.',
        defaultValue: 0.00001,
        minimum: 0.000001,
        maximum: 0.01,
        step: 0.000001,
        decimals: 6,
        unit: '',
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
        kind: 'toggle',
        key: 'showShadow',
        label: 'Nearby trajectory',
        description: 'Show the trajectory starting only Δx₀ away from the primary state.',
        defaultValue: true,
        onLabel: 'VISIBLE',
        offLabel: 'HIDDEN',
    },
    {
        kind: 'toggle',
        key: 'rotateView',
        label: 'Rotate state-space view',
        description: 'Rotate the projection of the abstract x-y-z state space.',
        defaultValue: false,
        onLabel: 'ON',
        offLabel: 'OFF',
    },
];

export interface LorenzAttractorViewModelCallbacks {
    stateChanged(): void;
    reportError(error: unknown): void;
}

export class LorenzAttractorViewModel extends ParameterController {
    readonly experiment:LegacyExperimentSession<LorenzAttractorViewState>;
    private readonly clock = new FixedStepClock(FIXED_STEP_SECONDS, MAXIMUM_SUBSTEPS);
    private readonly model = new LorenzAttractorModel(DEFAULT_PARAMETERS);
    private readonly primaryTrail: LorenzTrailPoint[] = [];
    private readonly shadowTrail: LorenzTrailPoint[] = [];
    private paused = false;
    private sampleCounter = 0;
    private viewAngle = 0;
    private readonly refinementTrail:{time:number;error:number}[]=[];

    constructor(
        storage: StorageService,
        private readonly callbacks: LorenzAttractorViewModelCallbacks,
    ) {
        super(
            storage,
            'module:lorenz-attractor:parameters-v1',
            LORENZ_ATTRACTOR_PARAMETER_SCHEMA,
        );
        this.resetModelFromParameters();
        this.experiment=new LegacyExperimentSession(storage,'lorenz-attractor',LORENZ_ATTRACTOR_PARAMETER_SCHEMA,lorenzTasks);
    }

    update(dt: number): boolean {
        if (this.paused) {
            return false;
        }

        const steps = this.clock.advance(
            dt,
            this.getNumber('speed'),
            (step) => {
                this.model.step(step);
                this.sampleCounter += 1;
                if (this.sampleCounter >= SAMPLE_INTERVAL) {
                    this.sampleCounter = 0;
                    this.pushTrailPoints();
                }
            },
        );

        if (this.getBoolean('rotateView')) {
            this.viewAngle = (this.viewAngle + playbackDelta(dt) * 0.22) % (Math.PI * 2);
        }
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
    capture(){return clonePlainData({version:1,values:normalizeExperimentCondition(LORENZ_ATTRACTOR_PARAMETER_SCHEMA,this.snapshot),model:this.model.capture(),clock:this.clock.capture(),paused:this.paused,counter:this.sampleCounter,angle:this.viewAngle,primary:this.primaryTrail,shadow:this.shadowTrail,refinement:this.refinementTrail});}
    restore(raw:unknown):void{
        const q=clonePlainData(raw,{characters:1048576,nodes:60000,depth:6}) as ReturnType<LorenzAttractorViewModel['capture']>;
        if(!q||q.version!==1||typeof q.paused!=='boolean'||!Number.isInteger(q.counter)||q.counter<0||q.counter>=SAMPLE_INTERVAL||!Number.isFinite(q.angle)||q.angle<0||q.angle>2*Math.PI+1e-8)throw new Error('Invalid Lorenz playback');
        const values=normalizeExperimentCondition(LORENZ_ATTRACTOR_PARAMETER_SCHEMA,q.values),candidate=new LorenzAttractorModel(DEFAULT_PARAMETERS),clock=new FixedStepClock(FIXED_STEP_SECONDS,MAXIMUM_SUBSTEPS);candidate.restore(q.model);clock.restore(q.clock);const m=candidate.capture(),beta=Math.abs(Number(values.beta)-CLASSIC_BETA)<FRACTION_MATCH_TOLERANCE?CLASSIC_BETA:Number(values.beta);
        if(Math.abs(m.parameters.sigma-Number(values.sigma))+Math.abs(m.parameters.rho-Number(values.rho))+Math.abs(m.parameters.beta-beta)>1e-10||Math.abs(m.initialPrimary.x-Number(values.initialX))+Math.abs(m.initialPrimary.y-Number(values.initialY))+Math.abs(m.initialPrimary.z-Number(values.initialZ))>1e-10||Math.abs(m.initialShadow.x-m.initialPrimary.x-Number(values.perturbation))+Math.abs(m.initialShadow.y-m.initialPrimary.y)+Math.abs(m.initialShadow.z-m.initialPrimary.z)>1e-10)throw new Error('Lorenz condition and state mismatch');
        if(!Array.isArray(q.primary)||!Array.isArray(q.shadow)||!Array.isArray(q.refinement)||q.primary.length>TRAIL_CAPACITY+TRAIL_TRIM_BATCH||q.primary.length!==q.shadow.length||q.primary.length!==q.refinement.length)throw new Error('Invalid Lorenz histories');
        let last=-1;for(let i=0;i<q.primary.length;i++){const a=q.primary[i],b=q.shadow[i],r=q.refinement[i];if(!a||!b||!r||![a.time,b.time,r.time].every(Number.isFinite)||a.time<0||a.time<last||a.time>m.time+1e-8||Math.abs(a.time-b.time)>1e-8||Math.abs(a.time-r.time)>1e-8||!Number.isFinite(r.error)||r.error<0||[a,b].some(p=>!['x','y','z'].every(key=>Number.isFinite(p[key as keyof LorenzTrailPoint])&&Math.abs(p[key as keyof LorenzTrailPoint])<=1e6)))throw new Error('Invalid Lorenz sample');last=a.time;}
        for(const[k,v]of Object.entries(values))this.set(k,v);this.model.restore(m);this.clock.restore(q.clock);this.paused=q.paused;this.sampleCounter=q.counter;this.viewAngle=q.angle;this.primaryTrail.splice(0,this.primaryTrail.length,...q.primary);this.shadowTrail.splice(0,this.shadowTrail.length,...q.shadow);this.refinementTrail.splice(0,this.refinementTrail.length,...q.refinement);
    }
    restoreConditions(raw:Readonly<ParameterValues>):void{const next=normalizeExperimentCondition(LORENZ_ATTRACTOR_PARAMETER_SCHEMA,raw),before=this.capture();try{for(const[k,v]of Object.entries(next))this.set(k,v);this.resetModelFromParameters();this.paused=true;}catch(error){this.restore(before);throw error;}}

    dispose(): void {
        this.primaryTrail.length = 0;
        this.shadowTrail.length = 0;
        this.refinementTrail.length=0;this.experiment.dispose();
        this.clock.reset();
        super.dispose();
    }

    parameterChanged(key: string): boolean {
        if (['speed','showShadow','rotateView','projection','observation','showRefined','showTangent'].includes(key)) {
            return true;
        }
        try { this.resetModelFromParameters(); } catch(error) { this.callbacks.reportError(error); }
        return true;
    }

    createViewState(): LorenzAttractorViewState {
        const snapshot = this.model.snapshot();
        const diagnostics = this.model.diagnostics();
        return {
            parameters:this.model.parameters,
            snapshot,
            primaryTrail: this.primaryTrail,
            shadowTrail: this.shadowTrail,
            showShadow: this.getBoolean('showShadow'),
            rotateView: this.getBoolean('rotateView'),
            viewAngle: this.viewAngle,
            diagnostics: [
                `t ${snapshot.elapsedTime.toFixed(2)}`,
                `Δ ${diagnostics.separation.toExponential(3)}`,
                `log₁₀Δ ${diagnostics.logSeparation.toFixed(2)}`,
                `∇·f ${diagnostics.divergence.toFixed(3)}`,
            ].join(' · '),
            modelSummary: [
                lorenzStability(this.model.parameters).label,
                `σ ${this.model.parameters.sigma.toFixed(2)}`,
                `ρ ${this.model.parameters.rho.toFixed(2)}`,
                `β ${this.formatBeta(this.model.parameters.beta)}`,
            ].join(' · '),
            projection:this.getString('projection') as 'xz'|'xy'|'yz',observation:this.getString('observation') as 'state'|'numerics',showRefined:this.getBoolean('showRefined'),showTangent:this.getBoolean('showTangent'),initialDistance:this.getNumber('perturbation'),refinementTrail:this.refinementTrail,
        };
    }

    private resetModelFromParameters(): void {
        this.model.setParameters(this.readParameters());
        const primary = this.readInitialState();
        const shadow = {
            ...primary,
            x: primary.x + this.getNumber('perturbation'),
        };
        this.model.reset(primary, shadow);
        this.clock.reset();
        this.sampleCounter = 0;
        this.viewAngle = 0;
        this.primaryTrail.length = 0;
        this.shadowTrail.length = 0;
        this.refinementTrail.length=0;
        this.pushTrailPoints();
    }

    private readParameters(): LorenzParameters {
        return {
            sigma: this.getNumber('sigma'),
            rho: this.getNumber('rho'),
            beta: Math.abs(this.getNumber('beta')-CLASSIC_BETA)<FRACTION_MATCH_TOLERANCE?CLASSIC_BETA:this.getNumber('beta'),
        };
    }

    private readInitialState(): LorenzState {
        return {
            x: this.getNumber('initialX'),
            y: this.getNumber('initialY'),
            z: this.getNumber('initialZ'),
        };
    }

    private pushTrailPoints(): void {
        const snapshot = this.model.snapshot();
        if(snapshot.refined){const p=snapshot.primary,r=snapshot.refined;this.refinementTrail.push({time:snapshot.elapsedTime,error:Math.hypot(p.x-r.x,p.y-r.y,p.z-r.z)});if(this.refinementTrail.length>TRAIL_CAPACITY+TRAIL_TRIM_BATCH)this.refinementTrail.splice(0,this.refinementTrail.length-TRAIL_CAPACITY);}
        this.pushBounded(this.primaryTrail, {
            ...snapshot.primary,
            time: snapshot.elapsedTime,
        });
        this.pushBounded(this.shadowTrail, {
            ...snapshot.shadow,
            time: snapshot.elapsedTime,
        });
    }

    private pushBounded(target: LorenzTrailPoint[], point: LorenzTrailPoint): void {
        target.push(point);
        if (target.length > TRAIL_CAPACITY + TRAIL_TRIM_BATCH) {
            target.splice(0, target.length - TRAIL_CAPACITY);
        }
    }

    private formatBeta(value: number): string {
        return Math.abs(value - CLASSIC_BETA) < FRACTION_MATCH_TOLERANCE
            ? '⁸⁄₃'
            : value.toFixed(3);
    }
}
