import { FixedStepClock } from '../../../animation/FixedStepClock';
import { ParameterController } from '../../../parameters/ParameterController';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import type { StorageService } from '../../../services/StorageService';
import { RollingBodyRaceModel } from './RollingBodyRaceModel';
import {LegacyExperimentSession,normalizeExperimentCondition} from '../../../templates/LegacyExperimentSession';
import {clonePlainData} from '../../../parameters/PlainData';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import {rollingTasks} from './RollingInquiry';
import type {
    RollingBodyRaceViewState,
    RollingRaceParameters,
} from './RollingBodyRaceTypes';

const FIXED_STEP_SECONDS = 1 / 120;
const MAXIMUM_SUBSTEPS = 120;
const AUTO_RESTART_DELAY = 0.35;

const DEFAULT_PARAMETERS: RollingRaceParameters = {
    gravity: 9.81,
    slopeAngleRadians: 20 * Math.PI / 180,
    rampLength: 7,
    radius: 0.23,
};

export const ROLLING_BODY_RACE_PARAMETER_SCHEMA: ParameterSchema = [
    {kind:'select',key:'frictionMode',label:'接触模型',defaultValue:'ideal',options:[{value:'ideal',label:'原理想纯滚'},{value:'finite',label:'有限摩擦 · 滑 / 滚'}]},
    {kind:'number',key:'staticFriction',label:'静摩擦系数',defaultValue:.2,minimum:0,maximum:1,step:.01,decimals:2},
    {kind:'number',key:'kineticFriction',label:'动摩擦系数设定',defaultValue:.15,minimum:0,maximum:1,step:.01,decimals:2},
    {kind:'select',key:'inspectedBody',label:'观察物体',defaultValue:'solid-sphere',options:[{value:'solid-sphere',label:'青色 · 实心球'},{value:'solid-cylinder',label:'金色 · 圆柱'},{value:'hollow-sphere',label:'紫色 · 薄球壳'},{value:'ring',label:'橙色 · 圆环'}]},
    {
        kind: 'number',
        key: 'slopeAngle',
        label: 'Ramp angle θ',
        description: 'Incline angle measured from the horizontal.',
        defaultValue: 20,
        minimum: 6,
        maximum: 38,
        step: 1,
        decimals: 0,
        unit: '°',
    },
    {
        kind: 'number',
        key: 'gravity',
        label: 'Gravity g',
        defaultValue: 9.81,
        minimum: 2,
        maximum: 18,
        step: 0.01,
        decimals: 2,
        unit: 'm/s²',
    },
    {
        kind: 'number',
        key: 'rampLength',
        label: 'Ramp length L',
        defaultValue: 7,
        minimum: 3,
        maximum: 12,
        step: 0.5,
        decimals: 1,
        unit: 'm',
    },
    {
        kind: 'number',
        key: 'radius',
        label: 'Common radius r',
        description: 'All bodies share this radius. It changes visible spin rate, not ideal translational acceleration.',
        defaultValue: 0.23,
        minimum: 0.12,
        maximum: 0.38,
        step: 0.01,
        decimals: 2,
        unit: 'm',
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
        key: 'autoRestart',
        label: 'Repeat race',
        defaultValue: true,
        onLabel: 'ON',
        offLabel: 'OFF',
    },
    {
        kind: 'toggle',
        key: 'showEnergy',
        label: 'Energy split bars',
        defaultValue: true,
        onLabel: 'VISIBLE',
        offLabel: 'HIDDEN',
    },
    {
        kind: 'toggle',
        key: 'showGuides',
        label: 'Timing and rank guides',
        defaultValue: true,
        onLabel: 'VISIBLE',
        offLabel: 'HIDDEN',
    },
];

export interface RollingBodyRaceViewModelCallbacks {
    stateChanged(): void;
    reportError(error: unknown): void;
}

export class RollingBodyRaceViewModel extends ParameterController {
    readonly experiment:LegacyExperimentSession<RollingBodyRaceViewState>;
    private readonly clock = new FixedStepClock(
        FIXED_STEP_SECONDS,
        MAXIMUM_SUBSTEPS,
    );
    private readonly model = new RollingBodyRaceModel(DEFAULT_PARAMETERS);
    private paused = false;
    private runningTime = 0;
    private completedRounds = 0;

    constructor(
        storage: StorageService,
        private readonly callbacks: RollingBodyRaceViewModelCallbacks,
    ) {
        super(
            storage,
            'module:rolling-body-race:parameters-v1',
            ROLLING_BODY_RACE_PARAMETER_SCHEMA,
        );
        this.resetModelFromParameters();
        this.experiment=new LegacyExperimentSession(storage,'rolling-body-race',ROLLING_BODY_RACE_PARAMETER_SCHEMA,rollingTasks);
    }

    update(dt: number): boolean {
        if (this.paused) {
            return false;
        }
        const repeat = this.getBoolean('autoRestart'), period = this.model.diagnostics().lastFinishTime + AUTO_RESTART_DELAY;
        const steps = this.clock.advance(
            dt,
            this.getNumber('speed'),
            (step) => {
                this.model.step(step); this.runningTime += step;
                if (repeat && this.model.elapsedSeconds >= period) {
                    const remaining = this.model.elapsedSeconds - period;
                    this.model.reset(); this.completedRounds++;
                    if (remaining > 1e-12) this.model.step(remaining);
                }
            },
        );
        if (steps <= 0) {
            return false;
        }

        return true;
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
    restoreConditions(raw:Readonly<ParameterValues>):void{const next=normalizeExperimentCondition(ROLLING_BODY_RACE_PARAMETER_SCHEMA,raw),old=this.capture();try{for(const[k,v]of Object.entries(next))this.set(k,v);this.resetModelFromParameters();this.paused=true;}catch(error){this.restore(old);throw error;}}
    capture(){return clonePlainData({version:1,values:this.snapshot,model:this.model.capture(),clock:this.clock.capture(),paused:this.paused,running:this.runningTime,rounds:this.completedRounds});}
    restore(raw:unknown):void{const q=clonePlainData(raw,{characters:16000,nodes:256,depth:6}) as ReturnType<RollingBodyRaceViewModel['capture']>;if(!q||q.version!==1||typeof q.paused!=='boolean'||!Number.isFinite(q.running)||q.running<0||q.running>1e6||!Number.isInteger(q.rounds)||q.rounds<0)throw new Error('Invalid rolling playback');const values=normalizeExperimentCondition(ROLLING_BODY_RACE_PARAMETER_SCHEMA,q.values),candidate=new RollingBodyRaceModel(DEFAULT_PARAMETERS),clock=new FixedStepClock(FIXED_STEP_SECONDS,MAXIMUM_SUBSTEPS);candidate.restore(q.model);clock.restore(q.clock);const p=candidate.parameters,expected={gravity:values.gravity,slopeAngleRadians:Number(values.slopeAngle)*Math.PI/180,rampLength:values.rampLength,radius:values.radius,contactMode:values.frictionMode,staticFriction:values.staticFriction,kineticFriction:values.kineticFriction};for(const[k,v]of Object.entries(expected)){const actual=p[k as keyof RollingRaceParameters];if(typeof v==='number'?typeof actual!=='number'||Math.abs(actual-v)>1e-9:actual!==v)throw new Error('Checkpoint conditions do not match its physical state');}if(q.running+1e-8<candidate.elapsedSeconds||q.rounds>1e6)throw new Error('Invalid rolling clock history');for(const[k,v]of Object.entries(values))this.set(k,v);this.model.restore(candidate.capture());this.clock.restore(q.clock);this.paused=q.paused;this.runningTime=q.running;this.completedRounds=q.rounds;}

    dispose(): void {
        this.clock.reset();
        this.experiment.dispose();
        super.dispose();
    }

    parameterChanged(key: string): boolean {
        if (key === 'autoRestart' && this.getBoolean('autoRestart')
            && this.model.elapsedSeconds >= this.model.diagnostics().lastFinishTime + AUTO_RESTART_DELAY) {
            // Re-enabling after a held finish starts one new trial, never retroactive unseen races.
            this.model.reset(); this.completedRounds++;
        }
        if (
            key === 'speed'
            || key === 'autoRestart'
            || key === 'showEnergy'
            || key === 'showGuides'
            || key === 'inspectedBody'
        ) {
            return true;
        }
        this.resetModelFromParameters();
        return true;
    }

    createViewState(): RollingBodyRaceViewState {
        const snapshot = this.model.snapshot();
        const diagnostics = this.model.diagnostics();
        const parameters = this.model.parameters;
        return {
            runningTime: this.runningTime,
            round: this.completedRounds + 1,
            snapshot,
            diagnostics,
            parameters,
            showEnergy: this.getBoolean('showEnergy'),
            showGuides: this.getBoolean('showGuides'),
            diagnosticsText: [
                `t ${snapshot.elapsedTime.toFixed(2)} s`,
                `leader ${this.currentLeader(snapshot.bodies)}`,
                `winner ${diagnostics.winnerLabel} · ${diagnostics.winnerTime.toFixed(2)} s`,
            ].join(' · '),
            modelSummary: [
                this.getString('frictionMode')==='ideal'?'原理想纯滚':'有限静摩擦 / 动摩擦分支',
                `θ ${(parameters.slopeAngleRadians * 180 / Math.PI).toFixed(0)}°`,
                `L ${parameters.rampLength.toFixed(1)} m`,
                `g ${parameters.gravity.toFixed(2)} m/s²`,
            ].join(' · '),
            inspectedBody:this.getString('inspectedBody') as RollingBodyRaceViewState['inspectedBody'],
        };
    }

    private currentLeader(
        bodies: RollingBodyRaceViewState['snapshot']['bodies'],
    ): string {
        return [...bodies]
            .sort((left, right) => right.progress - left.progress)[0]
            .label;
    }

    private resetModelFromParameters(): void {
        this.model.setParameters({
            gravity: this.getNumber('gravity'),
            slopeAngleRadians: this.getNumber('slopeAngle') * Math.PI / 180,
            rampLength: this.getNumber('rampLength'),
            radius: this.getNumber('radius'),
            contactMode:this.getString('frictionMode') as 'ideal'|'finite',staticFriction:this.getNumber('staticFriction'),kineticFriction:this.getNumber('kineticFriction'),
        });
        this.model.reset();
        this.clock.reset();
        this.runningTime = 0;
        this.completedRounds = 0;
    }
}
