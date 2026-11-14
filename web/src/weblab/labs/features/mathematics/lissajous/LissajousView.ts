import type { Node } from '../../../core/cc';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import type { ViewportSnapshot } from '../../../services/ViewportService';
import { createLissajousScene,createLissajousAtlas } from './LissajousScene';
import { MathExhibitStage } from '../../../ui/experiment/MathExhibitStage';
import { parameterControls } from '../../../ui/experiment/SchemaExhibit';
import { playbackHelp, type ParameterPresentation } from '../../../ui/experiment/ParameterPresentation';
import { LISSAJOUS_PRESETS, matchLissajousPreset } from './LissajousPresets';
import type { LissajousRenderRequest, LissajousViewState } from './LissajousTypes';
import type { LissajousViewModel } from './LissajousViewModel';
import {conditionControls} from '../../../ui/experiment/ConditionControls';
import {textFileExchange} from '../../../services/TextFileExchange';
import {taskControls} from '../../../ui/experiment/TaskControls';
import type {ParameterValues} from '../../../parameters/ParameterSchema';
import {runtimePerformance} from '../../../animation/PerformanceLedger';

export interface LissajousViewActions {
    parameterChanged(): void;
    cyclePreset(direction: -1 | 1): void;
    selectPreset(id:string):void;
    reportError(error: unknown): void;
    restoreConditions(values:Readonly<ParameterValues>):void;
}

/** Lissajous keeps its original model, modes, presets and parameters; only its presentation is shared. */
export class LissajousView {
    private readonly stage: MathExhibitStage;
    private viewport: ViewportSnapshot | null = null;
    private atlas=false;
    private notice='';private alive=true;
    private request: LissajousRenderRequest = { sampleCount: 900, maximumEchoLayers: 4 };
    constructor(private readonly root: Node, private readonly parameterSchema: ParameterSchema,
        private readonly viewModel: LissajousViewModel, private readonly actions: LissajousViewActions) {
        this.stage = new MathExhibitStage(root);
    }
    get requestedRendering(): LissajousRenderRequest { return this.request; }
    layout(viewport: ViewportSnapshot): void {
        this.viewport = viewport;
        this.request = { sampleCount: viewport.breakpoint === 'compact' ? 720 : 1200, maximumEchoLayers: 4 };
        const help:ParameterPresentation={common:['frequencyX','frequencyY','speed'],help:{
            speed:playbackHelp,
            frequencyX:{label:'紫色 · 横向频率',hint:'每个基础周期内，横向往返多少次',rangeLabels:['少次往返','多次往返'],color:'purple',change:'live'},
            frequencyY:{label:'金色 · 纵向频率',hint:'每个基础周期内，纵向往返多少次',rangeLabels:['少次往返','多次往返'],color:'amber',change:'live'},
            phase:{label:'相位差 · 角度',hint:'两方向错开的角度；每格 1.5°',rangeLabels:['0° · 同步','360° · 一周'],change:'live'},
            animationMode:{label:'运动方式',hint:'描线跟随一点；相位变形改变整条曲线',change:'live',
                options:{trace:'沿线描绘','phase-morph':'相位变形',combined:'描绘 + 变形'}},
            showEchoes:{label:'相位对照线',hint:'浅色线是不同相位的比较，不是历史轨迹',change:'live'},
            showProbe:{hint:'白点检查当前冻结构形；它不冒充正在运动的红点或预测未来'},
            probeParameter:{hint:'按当前真实方程定位 q；可直接拖动白点寻找最近的参数分支',rangeLabels:['0','2π']},
        }};
        const controls=parameterControls(this.parameterSchema,this.viewModel,()=>this.actions.parameterChanged(),help);
        controls.unshift({kind:'toggle',id:'FrequencyAtlas',label:'展开 4×4 频率关系图',value:this.atlas,onChange:value=>{this.atlas=value;if(this.viewport)this.layout(this.viewport);this.actions.parameterChanged();}});
        controls.unshift({kind:'choice',id:'CurvePreset',label:'选择曲线',hint:'先选形状，再调整两个颜色对应的振动频率',value:this.presetId,
            options:LISSAJOUS_PRESETS.map((preset,index)=>({value:preset.id,label:['经典 3:2','圆形 1:1','八字 1:2','编织 3:4','星形 3:5','密纹 5:6'][index]})),
            onChange:id=>this.actions.selectPreset(id)});
        controls.push({kind:'readout',id:'measurement',label:'Preset',advanced:true,hint:'手动调整后显示当前匹配的曲线或自定义'});
        controls.unshift(...taskControls(this.viewModel.tasks,()=>{if(this.viewport)this.layout(this.viewport);this.actions.parameterChanged();}));
        controls.push(...conditionControls(this.viewModel.conditions,{description:'保存频率、相位、模式与固定探针；恢复为零时刻并暂停，不保存旧轨迹',files:textFileExchange,isAlive:()=>this.alive,
            capture:()=>({values:this.viewModel.snapshot}),apply:saved=>{this.actions.restoreConditions(saved.values);this.refreshParameterPanel();this.actions.parameterChanged();},
            refresh:()=>this.refreshParameterPanel(),notify:message=>{this.notice=message;this.actions.parameterChanged();}}));
        controls.push({kind:'note',id:'RuntimePerformance',label:'运行采样 · 打开时快照',advanced:true,body:runtimePerformance.describe()});
        this.stage.layout(viewport, {
            title: '两路简谐运动，合成一条轨迹',
            subtitle: '横纵坐标独立振动，在同一时刻相交为描绘点。',
            observationFirst:true,wideDetail:true,detailPriority:true,compactDetail:true,compactPlotAspect:1.1,explanationStepHeight:136,metrics:true,
            readout: 'Preset', steps: [
                { title: '先分开看，再合成', description: '紫点给出 x(t)，金点给出 y(t)，投影交点就是当前曲线点。频率比决定交织次数，相位差决定同一频率比下的形状。' },
                { title: '相同位移刻度下比较两路振动', description: '副图的横、纵振动共用同一参数和 [−1.05,1.05] 刻度。频率比决定交织次数；圆形 1∶1 预设还要求相位相差 90°，仅频率相同并不保证成圆。' },
                { title: '三种模式对应不同的真实过程', description: '描线模式固定整条曲线；相位变形只改变构形、没有描绘点；组合模式同时变形与描线，金色真实历史不必落在当前冻结曲线上。浅紫线只是不同相位的对照，圆形仍按等比显示。' },
            ],
        }, controls);
        this.stage.onObservation(id=>{if(this.atlas&&id.startsWith('ratio:'))this.selectRatio(id);});
        this.stage.enableHandles((id,p)=>{
            if(this.atlas){this.selectRatio(id);return;}if(id!=='LissajousProbe')return;
            const state=this.viewModel.createViewState(this.request),o=state.observation!,preferred=this.viewModel.getNumber('probeParameter');let best=preferred,error=Infinity;
            // Bounded nearest-parameter search; preserve the chosen branch at self intersections.
            for(let i=0;i<=1440;i++){const t=i*Math.PI/720,d=(Math.sin(o.frequencyX*t+o.phase)-p.x)**2+(Math.sin(o.frequencyY*t)-p.y)**2;
                if(d<error-1e-10||Math.abs(d-error)<1e-10&&Math.abs(t-preferred)<Math.abs(best-preferred)){best=t;error=d;}}
            this.viewModel.set('probeParameter',best);this.actions.parameterChanged();
        },active=>{if(!active)void Promise.resolve().then(()=>{if(this.alive)this.refreshParameterPanel();});});
    }
    render(state: LissajousViewState): void {
        this.stage.setChoiceValue('CurvePreset',this.presetId);
        const s=runtimePerformance.measure('scene:lissajous-curves',()=>this.atlas?createLissajousAtlas(this.viewModel.getNumber('phase'),state.observation?.elapsed??0):createLissajousScene(state));if(this.notice)s.notice=this.notice;
        this.viewModel.tasks.evaluate(this.viewModel.snapshot);this.stage.setReadout('ExperimentTaskResult',this.viewModel.tasks.summary());this.stage.render(s);
    }
    refreshParameterPanel(): void { if (this.viewport) this.layout(this.viewport); }
    private get presetId():string {return matchLissajousPreset(this.viewModel.getNumber('frequencyX'),this.viewModel.getNumber('frequencyY'),this.viewModel.getNumber('phase'))?.id??'';}
    private selectRatio(id:string):void{if(!/^ratio:[1-4]:[1-4]$/.test(id))return;const[,m,n]=id.split(':');this.viewModel.set('frequencyX',Number(m));this.viewModel.set('frequencyY',Number(n));this.atlas=false;
        void Promise.resolve().then(()=>{if(!this.alive)return;this.refreshParameterPanel();this.actions.parameterChanged();});}
    destroy(): void { this.alive=false;this.stage.destroy(); this.viewport = null; }
}
