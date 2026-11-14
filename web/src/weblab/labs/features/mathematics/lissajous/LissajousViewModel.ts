import type { StorageService } from '../../../services/StorageService';
import { ParameterController } from '../../../parameters/ParameterController';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import { LissajousModel } from './LissajousModel';
import { playbackDelta } from '../../../animation/FixedStepClock';
import {ConditionLibrary} from '../../../parameters/ConditionLibrary';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import {ExperimentTaskSession} from '../../../animation/ExperimentTask';
import {
    cycleLissajousPreset,
    LISSAJOUS_PRESETS,
    matchLissajousPreset,
} from './LissajousPresets';
import type {
    LissajousAnimationMode,
    LissajousCurve,
    LissajousParameters,
    LissajousRenderRequest,
    LissajousViewState,
} from './LissajousTypes';

const CURVE_FRAME_INTERVAL = 1 / 30;
const ECHO_PHASE_STEP = 0.08;

export const LISSAJOUS_PARAMETER_SCHEMA: ParameterSchema = [
    {
        kind: 'select',
        key: 'animationMode',
        label: 'Animation mode',
        defaultValue: 'trace',
        options: [
            { value: 'trace', label: 'Trace' },
            { value: 'phase-morph', label: 'Phase Morph' },
            { value: 'combined', label: 'Combined' },
        ],
    },
    {
        kind: 'number',
        key: 'frequencyX',
        label: 'X frequency',
        defaultValue: 3,
        minimum: 1,
        maximum: 12,
        step: 1,
        decimals: 0,
    },
    {
        kind: 'number',
        key: 'frequencyY',
        label: 'Y frequency',
        defaultValue: 2,
        minimum: 1,
        maximum: 12,
        step: 1,
        decimals: 0,
    },
    {
        kind: 'number',
        key: 'phase',
        label: 'Phase offset',
        defaultValue: 0.65,
        minimum: 0,
        maximum: Math.PI * 2,
        // 1.5° steps include an exact quarter-turn; a coarse 0.05-rad grid turns the circle preset into an ellipse.
        step: Math.PI / 120,
        decimals: 12,
        unit: ' rad',
        formatValue: value=>`${(value*180/Math.PI).toFixed(1)}°`,
    },
    {
        kind: 'number',
        key: 'speed',
        label: 'Animation speed',
        defaultValue: 1.8,
        minimum: 0.1,
        maximum: 5,
        step: 0.1,
        decimals: 1,
        unit: '×',
    },
    {
        kind: 'toggle',
        key: 'showEchoes',
        label: 'Phase echoes',
        defaultValue: true,
        onLabel: 'VISIBLE',
        offLabel: 'HIDDEN',
    },
    {kind:'toggle',key:'showProbe',label:'显示固定参数探针',defaultValue:false},
    {kind:'number',key:'probeParameter',label:'固定探针参数',defaultValue:0,minimum:0,maximum:Math.PI*2,step:Math.PI/180,decimals:12,unit:' rad'},
];

export class LissajousViewModel extends ParameterController {
    readonly conditions:ConditionLibrary;
    readonly tasks=new ExperimentTaskSession<Readonly<ParameterValues>>([{id:'lissajous-circle',label:'同频不一定是圆：找出成圆条件',description:'保持描线模式，设置横纵频率相同、相位差为 90° 或 270°；消去参数后应为 x²+y²=1，而相位零只是一条重走线段。',sample:values=>{
        const pass=values.animationMode==='trace'&&values.frequencyX===values.frequencyY&&Math.abs(Math.cos(Number(values.phase)))<1e-9;
        return{status:pass?'passed':'running',progress:pass?1:0,summary:`同频 ${values.frequencyX===values.frequencyY?'是':'否'}；cosφ=${Math.cos(Number(values.phase)).toFixed(6)}；描线 ${values.animationMode==='trace'?'是':'否'}`};}}]);
    private readonly model = new LissajousModel();
    private elapsed = 0;
    private redrawAccumulator = 0;
    private paused = false;

    constructor(storage: StorageService) {
        super(
            storage,
            'module:lissajous:parameters-v1',
            LISSAJOUS_PARAMETER_SCHEMA,
        );
        if(!storage.get('ui:lissajous-tempo-v2',false)){
            this.set('speed',1.8);storage.set('ui:lissajous-tempo-v2',true);
        }
        this.conditions=new ConditionLibrary(storage,'module:lissajous:conditions-v1',LISSAJOUS_PARAMETER_SCHEMA);
    }
    restoreConditions(values:Readonly<ParameterValues>):void{for(const[k,v]of Object.entries(values))this.set(k,v);this.elapsed=0;this.redrawAccumulator=0;this.pause();}

    update(dt: number): boolean {
        if (this.paused) {
            return false;
        }

        const frameTime = playbackDelta(dt);
        this.elapsed += frameTime * this.getNumber('speed');
        this.redrawAccumulator += frameTime;

        if (this.redrawAccumulator < CURVE_FRAME_INTERVAL) {
            return false;
        }

        this.redrawAccumulator %= CURVE_FRAME_INTERVAL;
        return true;
    }

    pause(): void {
        this.paused = true;
    }

    resume(): void {
        this.paused = false;
    }

    reset(): void {
        super.reset();
        this.elapsed = 0;
        this.redrawAccumulator = 0;
    }

    cyclePreset(direction: -1 | 1): void {
        const currentParameters = this.readParameters();
        const currentPreset = matchLissajousPreset(
            currentParameters.frequencyX,
            currentParameters.frequencyY,
            currentParameters.phase,
        );
        const nextPreset = cycleLissajousPreset(currentPreset?.id ?? null, direction);

        this.selectPreset(nextPreset.id);
    }

    selectPreset(id:string):void {
        const preset=LISSAJOUS_PRESETS.find(item=>item.id===id);if(!preset)return;
        this.set('frequencyX',preset.frequencyX);
        this.set('frequencyY',preset.frequencyY);
        this.set('phase',preset.phase);
        this.elapsed = 0;
        this.redrawAccumulator = 0;
    }

    createViewState(request: LissajousRenderRequest): LissajousViewState {
        const parameters = this.readParameters();
        const currentPhase = this.model.currentPhase(parameters, this.elapsed);
        const echoLayerCount = parameters.showEchoes
            ? Math.max(1, request.maximumEchoLayers)
            : 1;
        const curves: LissajousCurve[] = [];

        for (let echo = echoLayerCount - 1; echo >= 0; echo -= 1) {
            curves.push({
                echo,
                points: this.model.sampleCurve(
                    {
                        ...parameters,
                        phase: currentPhase - echo * ECHO_PHASE_STEP,
                    },
                    request.sampleCount,
                ),
            });
        }

        const markerParameter = this.model.markerParameter(parameters, this.elapsed);
        const marker = markerParameter === null
            ? null
            : this.model.pointAt(
                { ...parameters, phase: currentPhase },
                markerParameter,
            );
        const preset = matchLissajousPreset(
            parameters.frequencyX,
            parameters.frequencyY,
            parameters.phase,
        );
        const diagnostics = this.model.diagnostics(parameters);
        const trail = marker ? Array.from({ length: 241 }, (_, index) => {
            const elapsed = Math.max(0, this.elapsed - 3) + Math.min(3, this.elapsed) * index / 240;
            return this.model.pointAt({ ...parameters, phase: this.model.currentPhase(parameters, elapsed) }, elapsed);
        }) : [];

        return {
            observation:{elapsed:this.elapsed,phase:currentPhase,frequencyX:parameters.frequencyX,frequencyY:parameters.frequencyY,
                mode:parameters.animationMode,period:diagnostics.period,...(this.getBoolean('showProbe')?{probeParameter:this.getNumber('probeParameter')}:{})},
            presetLabel: preset?.label ?? 'Custom',
            formula: `x=sin(${parameters.frequencyX}t+${this.model.wrapAngle(currentPhase).toFixed(2)})`
                + ` · y=sin(${parameters.frequencyY}t)`,
            diagnostics: `ratio ${diagnostics.ratioX}:${diagnostics.ratioY}`
                + ` · T=${diagnostics.period.toFixed(3)} rad`
                + ` · ${this.formatMode(parameters.animationMode)}`,
            curves,
            marker,
            trail,
        };
    }

    private readParameters(): LissajousParameters {
        return {
            frequencyX: Math.round(this.getNumber('frequencyX')),
            frequencyY: Math.round(this.getNumber('frequencyY')),
            phase: this.getNumber('phase'),
            speed: this.getNumber('speed'),
            animationMode: this.readAnimationMode(),
            showEchoes: this.getBoolean('showEchoes'),
        };
    }

    private readAnimationMode(): LissajousAnimationMode {
        const mode = this.getString('animationMode');
        return mode === 'phase-morph' || mode === 'combined'
            ? mode
            : 'trace';
    }

    private formatMode(mode: LissajousAnimationMode): string {
        if (mode === 'phase-morph') {
            return 'phase morph';
        }

        if (mode === 'combined') {
            return 'combined';
        }

        return 'trace';
    }
}
