import { playbackDelta } from '../../../animation/FixedStepClock';
import { ParameterController } from '../../../parameters/ParameterController';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import type { StorageService } from '../../../services/StorageService';
import {ConditionLibrary} from '../../../parameters/ConditionLibrary';
import {clonePlainData} from '../../../parameters/PlainData';
import {normalizeParameterValues,type ParameterValues} from '../../../parameters/ParameterSchema';
import {ExperimentTaskSession} from '../../../animation/ExperimentTask';
import {linkageInvestigation,linkageTasks,type LinkageInvestigation} from './LinkageInquiry';
import { MechanicalLinkagesModel } from './MechanicalLinkagesModel';
import { MECHANICAL_LINKAGE_TABS as linkageTabs } from './LinkageCatalog';
export const MECHANICAL_LINKAGE_TABS = linkageTabs;
import type {
    MechanicalLinkageConfiguration,
    MechanicalLinkageCycleSample,
    MechanicalLinkageKind,
    SliderCrankDirection,
    SliderCrankViewState,
} from './SliderCrankTypes';

const RPM_TO_RADIANS_PER_SECOND = Math.PI * 2 / 60;

const MECHANISM_STORAGE_SCHEMA: ParameterSchema = [
    {
        kind: 'select',
        key: 'mechanism',
        label: 'Mechanism',
        defaultValue: 'slider-crank',
        options: MECHANICAL_LINKAGE_TABS.map((tab) => ({
            value: tab.id,
            label: tab.label,
        })),
    },
    {
        kind: 'select',
        key: 'configuration',
        label: 'Geometry configuration',
        defaultValue: 'standard',
        options: [
            { value: 'compact', label: 'COMPACT' },
            { value: 'standard', label: 'STANDARD' },
            { value: 'wide', label: 'WIDE' },
        ],
    },
    {
        kind: 'number',
        key: 'rpm',
        label: 'Input shaft speed',
        defaultValue: 90,
        minimum: 10,
        maximum: 240,
        step: 10,
        decimals: 0,
        unit: ' rpm',
    },
    {
        kind: 'number',
        key: 'scale',
        label: 'Mechanism size',
        defaultValue: 1,
        minimum: 0.7,
        maximum: 1.4,
        step: 0.1,
        decimals: 1,
        unit: '×',
    },
    {
        kind: 'select',
        key: 'direction',
        label: 'Input rotation',
        defaultValue: 'counterclockwise',
        options: [
            { value: 'counterclockwise', label: 'COUNTERCLOCKWISE' },
            { value: 'clockwise', label: 'CLOCKWISE' },
        ],
    },
    {
        kind: 'number',
        key: 'speed',
        label: 'Animation time scale',
        defaultValue: 1,
        minimum: 0.25,
        maximum: 2,
        step: 0.25,
        decimals: 2,
        unit: '×',
    },
    {
        kind: 'toggle',
        key: 'showKinematics',
        label: 'Output velocity / acceleration',
        defaultValue: true,
        onLabel: 'VISIBLE',
        offLabel: 'HIDDEN',
    },
    {
        kind: 'toggle',
        key: 'showTrace',
        label: 'Point trajectory',
        defaultValue: true,
        onLabel: 'VISIBLE',
        offLabel: 'HIDDEN',
    },
    {
        kind: 'toggle',
        key: 'showPlot',
        label: 'Kinematic curves',
        defaultValue: true,
        onLabel: 'VISIBLE',
        offLabel: 'HIDDEN',
    },
    {kind:'toggle',key:'showReference',label:'固定输入角参考',defaultValue:false},
    {kind:'number',key:'inspectionAngle',label:'独立参考输入角',defaultValue:90,minimum:0,maximum:360,step:.1,decimals:1,unit:'°'},
    {kind:'number',key:'couplerAlong',label:'四杆描点沿杆比例',defaultValue:.55,minimum:0,maximum:1,step:.01,decimals:2},
    {kind:'number',key:'couplerNormal',label:'四杆描点法向比例',defaultValue:.18,minimum:-.4,maximum:.4,step:.01,decimals:2},
];

export const SLIDER_CRANK_PARAMETER_SCHEMA: ParameterSchema =
    MECHANISM_STORAGE_SCHEMA.slice(1);

export interface SliderCrankViewModelCallbacks {
    reportError(error: unknown): void;
}

export class SliderCrankViewModel extends ParameterController {
    private readonly model = new MechanicalLinkagesModel({
        mechanism: 'slider-crank',
        configuration: 'standard',
        scale: 1,
        angularVelocity: 90 * RPM_TO_RADIANS_PER_SECOND,
    });
    private cycleSamples: MechanicalLinkageCycleSample[] = [];
    private paused = false;
    private readonly libraries=new Map<string,ConditionLibrary>();
    private readonly taskSessions=new Map<string,ExperimentTaskSession<LinkageInvestigation>>();

    constructor(
        private readonly labStorage: StorageService,
        private readonly callbacks: SliderCrankViewModelCallbacks,
    ) {
        super(
            labStorage,
            'module:mechanical-linkages:parameters-v2',
            MECHANISM_STORAGE_SCHEMA,
        );
        this.applyParameters(true);
    }

    update(dt: number): boolean {
        if (this.paused) return false;
        this.model.advance(
            playbackDelta(dt) * this.getNumber('speed'),
        );
        return true;
    }

    pause(): void {
        this.paused = true;
    }

    resume(): void {
        this.paused = false;
    }

    reset(): void {
        this.model.reset(0);
    }
    get conditions():ConditionLibrary{const kind=this.getString('mechanism');let lib=this.libraries.get(kind);if(!lib){lib=new ConditionLibrary(this.labStorage,`module:mechanical-linkages:conditions:${kind}:v1`,MECHANISM_STORAGE_SCHEMA);this.libraries.set(kind,lib);}return lib;}
    get tasks():ExperimentTaskSession<LinkageInvestigation>{const kind=this.getString('mechanism') as MechanicalLinkageKind;let session=this.taskSessions.get(kind);if(!session){session=new ExperimentTaskSession(linkageTasks(kind));this.taskSessions.set(kind,session);}return session;}
    restoreConditions(values:Readonly<ParameterValues>):void{const raw=clonePlainData(values),kind=this.getString('mechanism');if(!raw||typeof raw!=='object'||Array.isArray(raw)||raw.mechanism!==kind)throw new Error('方案不属于当前机构');
        const next=normalizeParameterValues(MECHANISM_STORAGE_SCHEMA,raw);for(const key of Object.keys(raw)){if(!(key in next)||typeof raw[key]!==typeof next[key]||typeof raw[key]==='number'&&!Number.isFinite(raw[key]))throw new Error('无效机构条件');}
        const old=this.snapshot,before=this.model.capture();try{for(const[key,value]of Object.entries(next))this.set(key,value);this.applyParameters(true);this.paused=true;}catch(error){for(const[key,value]of Object.entries(old))this.set(key,value);this.model.restore(before);this.cycleSamples=this.model.sampleCycle(181);throw error;}}
    dragReference(id:string,point:{x:number;y:number}):boolean{if(id!=='NativeCouplerReference'||this.getString('mechanism')!=='four-bar'||!Number.isFinite(point.x+point.y)||!this.getBoolean('showReference'))return false;const q=this.model.sampleAt(this.getNumber('inspectionAngle')*Math.PI/180);if(q.mechanism!=='four-bar')return false;const x=q.couplerPin.x-q.crankPin.x,y=q.couplerPin.y-q.crankPin.y,d=x*x+y*y,dx=point.x-q.crankPin.x,dy=point.y-q.crankPin.y;this.set('couplerAlong',(dx*x+dy*y)/d);this.set('couplerNormal',(dy*x-dx*y)/d);this.applyParameters(false);return true;}

    selectMechanism(mechanism: MechanicalLinkageKind): boolean {
        if (!this.set('mechanism', mechanism)) return false;
        try {
            this.applyParameters(true);
        } catch (error) {
            this.callbacks.reportError(error);
        }
        return true;
    }

    parameterChanged(key: string): boolean {
        if (
            key === 'configuration'
            || key === 'rpm'
            || key === 'scale'
            || key === 'direction'
            || key === 'couplerAlong'
            || key === 'couplerNormal'
        ) {
            try {
                this.applyParameters(key === 'configuration');
            } catch (error) {
                this.callbacks.reportError(error);
            }
        }
        if(key==='inspectionAngle')this.set('showReference',true);
        return true;
    }

    createViewState(): SliderCrankViewState {
        const sample = this.model.snapshot();
        const mechanism = this.getString('mechanism') as MechanicalLinkageKind;
        const configuration = this.getString(
            'configuration',
        ) as MechanicalLinkageConfiguration;
        const direction = this.getString('direction') as SliderCrankDirection;
        let outputMinimum = Number.POSITIVE_INFINITY;
        let outputMaximum = Number.NEGATIVE_INFINITY;
        let maximumVelocity = 1e-9;
        let maximumAcceleration = 1e-9;
        for (const point of this.cycleSamples) {
            outputMinimum = Math.min(outputMinimum, point.output);
            outputMaximum = Math.max(outputMaximum, point.output);
            maximumVelocity = Math.max(maximumVelocity, Math.abs(point.velocity));
            if(Number.isFinite(point.acceleration))maximumAcceleration = Math.max(
                maximumAcceleration,
                Math.abs(point.acceleration),
            );
        }
        if (!Number.isFinite(outputMinimum) || !Number.isFinite(outputMaximum)) {
            outputMinimum = -1;
            outputMaximum = 1;
        }
        const investigation=linkageInvestigation(this.model,this.getBoolean('showReference')?this.model.sampleAt(this.getNumber('inspectionAngle')*Math.PI/180):sample,this.getBoolean('showReference'));
        this.tasks.evaluate(investigation);return {
            mechanism,
            configuration,
            sample,
            cycleSamples: this.cycleSamples,
            rpm: this.getNumber('rpm'),
            direction,
            outputMinimum,
            outputMaximum,
            maximumVelocity,
            maximumAcceleration,
            showKinematics: this.getBoolean('showKinematics'),
            showTrace: this.getBoolean('showTrace'),
            showPlot: this.getBoolean('showPlot'),
            diagnosticsText: this.diagnosticsText(sample),
            modelSummary: this.modelSummary(sample),
            investigation,
            traceRotation:sample.mechanism==='geneva'||sample.mechanism==='ratchet'?(sample.output-this.model.sampleAt(sample.inputAngle).output)*(sample.mechanism==='geneva'?-1:1):0,
        };
    }

    dispose(): void {
        this.cycleSamples.length = 0;
        this.libraries.clear();this.taskSessions.clear();
        super.dispose();
    }

    private applyParameters(resetPhase: boolean): void {
        const direction = this.getString('direction') as SliderCrankDirection;
        const sign = direction === 'clockwise' ? -1 : 1;
        this.model.setParameters({
            mechanism: this.getString('mechanism') as MechanicalLinkageKind,
            configuration: this.getString(
                'configuration',
            ) as MechanicalLinkageConfiguration,
            scale: this.getNumber('scale'),
            angularVelocity: sign
                * this.getNumber('rpm')
                * RPM_TO_RADIANS_PER_SECOND,
            couplerAlong:this.getNumber('couplerAlong'),couplerNormal:this.getNumber('couplerNormal'),
        });
        if (resetPhase) this.model.reset(0);
        this.cycleSamples = this.model.sampleCycle(181);
    }

    private diagnosticsText(
        sample: SliderCrankViewState['sample'],
    ): string {
        const inputDegrees = sample.inputAngle * 180 / Math.PI;
        switch (sample.mechanism) {
            case 'four-bar':
                return [
                    `θin ${inputDegrees.toFixed(1)}°`,
                    `θout ${this.degrees(sample.output).toFixed(1)}°`,
                    `ωout ${sample.outputVelocity.toFixed(2)} rad/s`,
                    `μ ${(sample.transmissionAngle * 180 / Math.PI).toFixed(1)}°`,
                ].join(' · ');
            case 'geneva':
                return [
                    `θin ${inputDegrees.toFixed(1)}°`,
                    `index ${this.degrees(sample.output).toFixed(1)}°`,
                    `ωout ${sample.outputVelocity.toFixed(2)} rad/s`,
                    sample.engaged ? 'PIN ENGAGED' : 'DWELL',
                ].join(' · ');
            case 'scotch-yoke':
                return [
                    `θ ${inputDegrees.toFixed(1)}°`,
                    `x ${sample.output.toFixed(3)} m`,
                    `v ${sample.outputVelocity.toFixed(3)} m/s`,
                    `a ${sample.outputAcceleration.toFixed(2)} m/s²`,
                ].join(' · ');
            case 'quick-return':
                return [
                    `θ ${inputDegrees.toFixed(1)}°`,
                    `x ${sample.output.toFixed(3)} m`,
                    sample.forwardStroke ? 'CUTTING STROKE' : 'RETURN STROKE',
                    `QRR ${sample.quickReturnRatio.toFixed(2)}`,
                ].join(' · ');
            case 'ratchet':
                return [
                    `θin ${inputDegrees.toFixed(1)}°`,
                    `index ${this.degrees(sample.output).toFixed(1)}°`,
                    `ωout ${sample.outputVelocity.toFixed(2)} rad/s`,
                    sample.engaged ? 'DRIVE STROKE' : 'PAWL RETURN',
                ].join(' · ');
            case 'cam-follower':
                return [
                    `θcam ${inputDegrees.toFixed(1)}°`,
                    `lift ${sample.output.toFixed(3)} m`,
                    `v ${sample.outputVelocity.toFixed(3)} m/s`,
                    sample.motionPhase,
                ].join(' · ');
            case 'elliptic-gears':
                return [
                    `θin ${inputDegrees.toFixed(1)}°`,
                    `θout ${this.degrees(sample.output).toFixed(1)}°`,
                    `ωout ${sample.outputVelocity.toFixed(2)} rad/s`,
                    `i ${(sample.inputPitchRadius / sample.outputPitchRadius).toFixed(2)}`,
                ].join(' · ');
            default:
                return [
                    `θ ${inputDegrees.toFixed(1)}°`,
                    `x ${sample.output.toFixed(3)} m`,
                    `v ${sample.outputVelocity.toFixed(3)} m/s`,
                    `a ${sample.outputAcceleration.toFixed(2)} m/s²`,
                ].join(' · ');
        }
    }

    private modelSummary(sample: SliderCrankViewState['sample']): string {
        const rpm = this.getNumber('rpm');
        switch (sample.mechanism) {
            case 'four-bar':
                return [
                    'FOUR-BAR CRANK–ROCKER',
                    `a ${sample.inputLength.toFixed(2)}`,
                    `b ${sample.couplerLength.toFixed(2)}`,
                    `c ${sample.outputLength.toFixed(2)}`,
                    `${rpm.toFixed(0)} rpm`,
                ].join(' · ');
            case 'geneva':
                return [
                    'EXTERNAL GENEVA DRIVE',
                    `${sample.slotCount} SLOTS`,
                    sample.engaged ? 'INDEXING' : 'LOCKED DWELL',
                    `${rpm.toFixed(0)} rpm`,
                ].join(' · ');
            case 'scotch-yoke':
                return [
                    'SCOTCH YOKE',
                    `stroke ${(2 * sample.crankRadius).toFixed(2)} m`,
                    'PURE HARMONIC OUTPUT',
                    `${rpm.toFixed(0)} rpm`,
                ].join(' · ');
            case 'quick-return':
                return [
                    'WHITWORTH QUICK RETURN',
                    `ratio ${sample.quickReturnRatio.toFixed(2)}`,
                    sample.forwardStroke ? 'WORKING' : 'RETURNING',
                    `${rpm.toFixed(0)} rpm`,
                ].join(' · ');
            case 'ratchet':
                return [
                    'PAWL AND RATCHET',
                    `${sample.toothCount} TEETH`,
                    sample.engaged ? 'ADVANCING' : 'HOLDING',
                    `${rpm.toFixed(0)} rpm`,
                ].join(' · ');
            case 'cam-follower':
                return [
                    'RADIAL CAM + TRANSLATING FOLLOWER',
                    `lift ${sample.lift.toFixed(2)} m`,
                    sample.motionPhase,
                    `${rpm.toFixed(0)} rpm`,
                ].join(' · ');
            case 'elliptic-gears':
                return [
                    'CONJUGATE ELLIPTIC GEARS',
                    `e ${sample.eccentricity.toFixed(2)}`,
                    'VARIABLE SPEED RATIO',
                    `${rpm.toFixed(0)} rpm`,
                ].join(' · ');
            default:
                return [
                    'SLIDER–CRANK',
                    `stroke ${(2 * sample.crankRadius).toFixed(2)} m`,
                    `l/r ${(sample.rodLength / sample.crankRadius).toFixed(2)}`,
                    `${rpm.toFixed(0)} rpm`,
                ].join(' · ');
        }
    }

    private degrees(angle: number): number {
        let value = angle * 180 / Math.PI % 360;
        if (value > 180) value -= 360;
        if (value < -180) value += 360;
        return value;
    }
}
