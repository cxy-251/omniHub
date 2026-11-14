import { FixedStepClock, playbackDelta } from '../animation/FixedStepClock';
import type { Pausable, Resettable, Updatable } from '../contracts/InteractiveModule';
import { ParameterController } from '../parameters/ParameterController';
import type { ViewportSnapshot } from '../services/ViewportService';
import { MathExhibitStage } from '../ui/experiment/MathExhibitStage';
import { parameterControls } from '../ui/experiment/SchemaExhibit';
import type { ExhibitControl } from '../ui/experiment/ExhibitControls';
import { ResponsiveModule } from './ResponsiveModule';
import type { ExhibitSimulation, SimulationExhibitSpec } from './SimulationExhibitSpec';
import { SimulationRecorder,type RecordedSimulation } from '../animation/SimulationRecorder';
import type { ExperimentScene } from '../animation/ExperimentScene';
import type { ParameterValues } from '../parameters/ParameterSchema';
import type { TimelineEvent } from '../ui/experiment/EventTimeline';
import { appendComparisonOverlay } from '../ui/experiment/ComparisonOverlay';
import {ConditionLibrary} from '../parameters/ConditionLibrary';
import {conditionControls} from '../ui/experiment/ConditionControls';
import {textFileExchange} from '../services/TextFileExchange';
import {TrialAtlas,trialAtlasCache} from '../animation/TrialAtlas';
import {trialAtlasScene} from '../ui/experiment/TrialAtlasScene';
import {runtimePerformance} from '../animation/PerformanceLedger';
import {ExperimentTaskSession} from '../animation/ExperimentTask';
import {taskControls} from '../ui/experiment/TaskControls';

function recordable(model:ExhibitSimulation):model is ExhibitSimulation&RecordedSimulation {
    const q=model as Partial<RecordedSimulation>;return typeof q.capture==='function'&&typeof q.restore==='function';
}

/** Native simulation host. 4× at a 0.25 s frame still fits the full fixed-step budget. */
export class SimulationExhibitModule extends ResponsiveModule implements Updatable, Pausable, Resettable {
    protected readonly rootName: string;
    private readonly clock = new FixedStepClock(1/480, 1024);
    private stage: MathExhibitStage | null = null;
    private parameters: ParameterController | null = null;
    private model: ExhibitSimulation | null = null;
    private paused = false;
    private dragging = false;
    private editedDuringDrag=false;
    private paintElapsed = 0;
    private recorder:SimulationRecorder|null=null;
    private baseline:ExhibitSimulation|null=null;
    private baselineRecorder:SimulationRecorder|null=null;
    private baselineValues:ParameterValues|null=null;
    private sweep=false;private sweepIndex=0;private sweepScenes:ExperimentScene[]=[];
    private conditions:ConditionLibrary|null=null;private notice='';
    private atlas:TrialAtlas|null=null;private atlasVisible=false;
    private readonly tasks:ExperimentTaskSession<{model:ExhibitSimulation;values:Readonly<ParameterValues>}>;
    constructor(private readonly spec: SimulationExhibitSpec) { super(); this.rootName=`Simulation:${spec.id}`;this.tasks=new ExperimentTaskSession(spec.tasks??[]); }
    protected onMount(): void {
        this.parameters=new ParameterController(this.requireContext().storage,`simulation:${this.spec.id}:v1`,this.spec.schema);
        this.conditions=new ConditionLibrary(this.requireContext().storage,`simulation:${this.spec.id}:conditions-v1`,this.spec.schema);
        this.model=this.spec.create(this.parameters.snapshot);
        if(this.spec.editing){this.spec.editing.restore(this.model,this.requireContext().storage.get(this.spec.editing.storageKey,null));this.syncEdits();}
        // Warm-up is real integration, visible in model time, never a pre-drawn future path.
        for(let i=0;i<Math.round((this.spec.warmup??0)*480);i++)this.model.step(1/480);
        this.startRecording();
        this.stage=new MathExhibitStage(this.requireRoot());
    }
    protected onUnmount(): void {
        this.clearAtlas();
        this.saveEdits();
        this.stage?.destroy();this.stage=null;this.parameters?.dispose();this.parameters=null;this.model=null;this.clock.reset();
        this.recorder=null;this.baseline=null;this.baselineRecorder=null;this.baselineValues=null;
        this.editedDuringDrag=false;this.dragging=false;
    }
    update(dt:number):void {
        if(this.atlasVisible){if(!this.paused)runtimePerformance.measure(`atlas:${this.spec.id}`,()=>this.atlas?.advance(960));this.paintElapsed+=playbackDelta(dt);if(this.paintElapsed>=1/30){this.paintElapsed%=1/30;this.paint();}return;}
        if(!this.paused&&!this.dragging)runtimePerformance.measure(`model:${this.spec.id}`,()=>this.clock.advance(dt,this.parameters!.getNumber('speed'),h=>{
            this.recorder?this.recorder.advance(h):this.model!.step(h);
            if(this.baselineRecorder)this.baselineRecorder.advance(h);else this.baseline?.step(h);
            if(this.sweep)this.advanceSweep();
        }));
        this.paintElapsed+=playbackDelta(dt);
        if(this.paintElapsed>=1/30){this.paintElapsed%=1/30;this.paint();}
    }
    pause():void {this.paused=true;if(this.spec.eventInspection&&this.stage&&this.parameters&&this.model)this.render(this.requireContext().viewport.current);else this.paint();}
    resume():void {this.paused=false;}
    reset():void {this.clearAtlas();this.clock.reset();this.model?.reset();this.recorder?.reset();this.baseline?.reset();this.baselineRecorder?.reset();
        if(this.spec.editing&&this.model&&this.parameters){this.syncEdits();this.saveEdits();this.render(this.requireContext().viewport.current);}else this.paint();}
    protected render(viewport:ViewportSnapshot):void {
        const parameters=this.parameters!,spec=this.spec;
        const controls:ExhibitControl[]=parameterControls(spec.schema,parameters,key=>{
            this.clearAtlas();
            this.sweep=false;
            if(key!=='speed'&&!key.startsWith('show')&&!spec.displayOnly?.includes(key)){
                const live=spec.liveParameters?.includes(key)&&(spec.liveWhen?.(this.model!,key)??true);
                if(spec.recreateOn?.includes(key)){this.model=spec.create(parameters.snapshot);this.startRecording();this.clearBaseline();
                    void Promise.resolve().then(()=>{if(this.stage)this.render(this.requireContext().viewport.current);});}
                else this.model!.configure(parameters.snapshot,key);
                if(this.recorder){if(key!=='repeat'&&!live){this.model!.reset();this.resetBaseline();this.requestPause(true);this.clock.reset();}
                    else if(live)this.notice='已实时更改驱动/接触条件，保持当前状态；回看从本次更改时刻重新记录';this.recorder.reset();}
                this.stage?.setChoiceValue('SimulationPreset','');
            }
            if(key===spec.eventInspection?.filterKey)parameters.set(spec.eventInspection.key,-1);
            this.paint();
            if(key===spec.eventInspection?.filterKey)void Promise.resolve().then(()=>{if(this.stage&&this.parameters)this.render(this.requireContext().viewport.current);});
        },spec.parameters).filter(control=>control.id!==spec.eventInspection?.key);
        if(spec.eventInspection){const inspection=spec.eventInspection,events=inspection.events(this.model!,parameters.snapshot),unit=inspection.unit??spec.timeUnit??'s';
            controls.push({kind:'choice',id:'RecordedEventSelection',label:inspection.label??'检查本轮真实事件',advanced:true,fullWidth:true,value:String(parameters.getNumber(inspection.key)),
                hint:inspection.hint??'点选具名事件只检查记录，不改时间；暂停或按刷新更新列表，时间回看仍使用时间轴',
                options:[{value:'-1',label:inspection.latestLabel??'跟随最近事件'},...events.map((e,i)=>({value:String(i),label:`${i+1} · ${e.label.slice(0,12)}`}))],
                optionHints:Object.fromEntries(events.map((e,i)=>[String(i),`${e.time.toFixed(6)} ${unit} · ${e.label}`])),
                onChange:id=>{parameters.set(inspection.key,Number(id));this.paint();}},
                {kind:'action',id:'RefreshRecordedEvents',label:inspection.refreshLabel??'刷新本轮事件列表',advanced:true,hint:'只更新检查列表，保持当前运行/暂停状态',onPress:()=>this.render(this.requireContext().viewport.current)});
        }
        controls.unshift(...taskControls(this.tasks,()=>this.render(this.requireContext().viewport.current)));
        if(spec.atlas)controls.unshift({kind:'toggle',id:'TrialAtlas',label:'真实试验 · 二维结局地图',value:this.atlasVisible,
            hint:'冻结当前装置；每格独立求解，点击已完成格恢复条件重开。空白格不会被插值填满。',onChange:show=>{
                if(show){this.clearAtlas();this.atlas=new TrialAtlas(spec.atlas!,parameters.snapshot,trialAtlasCache);this.atlasVisible=true;this.stage?.setToggleValue?.('TrialAtlas',true);this.notice='';this.requestPause(false);}
                else{this.clearAtlas();this.requestPause(true);}this.paint();
            }});
        if(this.recorder){
            const frame=spec.recordingStep??1/480;controls.push({kind:'action',id:'StepBeforeEvent',label:'前一个物理帧',hint:`暂停回看，每次 ${frame.toFixed(6)} ${spec.timeUnit??'s'}`,advanced:true,onPress:()=>this.seek(this.model!.time-frame)},
                {kind:'action',id:'StepAfterEvent',label:'后一个物理帧',hint:'回到已记录的下一帧；不会生成虚构未来',advanced:true,onPress:()=>this.seek(this.model!.time+frame)});
        }
        if(spec.critical){const critical=spec.critical;
            controls.unshift({kind:'readout',id:'CriticalCondition',label:critical.label,hint:'由当前题设计算，不是固定示意刻度'},
                {kind:'toggle',id:'CriticalSweep',label:'逐轮临界扫参',value:this.sweep,hint:'每轮只改一个初值；操作参数即退出，保留前四轮真实轨迹',advanced:true,
                    onChange:on=>{this.sweep=on;this.sweepIndex=0;this.sweepScenes=[];if(on){parameters.set(critical.key,critical.sweepRange[0]);this.model!.configure(parameters.snapshot,critical.key);this.model!.reset();this.recorder?.reset();this.requestPause(false);}this.paint();}});
        }
        for(const action of spec.editing?.actions??[])controls.push({kind:'action',id:action.id,label:action.label,
            hint:'修改当前对象，暂停时也可操作',onPress:()=>{action.run(this.model!);this.recordStructuredEdit();this.syncEdits();this.saveEdits();this.render(this.requireContext().viewport.current);}});
        if(spec.presets?.length){
            const selected=spec.presets.find(p=>Object.entries(p.values).every(([k,v])=>parameters.snapshot[k]===v));
            controls.unshift({kind:'choice',id:'SimulationPreset',label:'从一个场景开始',hint:'选择预设，或继续拖动参数探索',
                value:selected?.id??'',options:spec.presets.map(p=>({value:p.id,label:p.label})),
                optionHints:Object.fromEntries(spec.presets.map(p=>[p.id,p.hint])),onChange:id=>{
                    this.sweep=false;
                    const p=spec.presets!.find(p=>p.id===id);if(!p)return;
                    this.clearAtlas();
                    for(const[k,v]of Object.entries(p.values))parameters.set(k,v);
                    if(spec.recreateOn?.some(key=>key in p.values)){this.model=spec.create(parameters.snapshot);this.startRecording();this.clearBaseline();}
                    else this.model!.configure(parameters.snapshot,'preset');this.clock.reset();this.model!.reset();this.recorder?.reset();this.resetBaseline();
                    if(this.recorder)this.requestPause(true);this.render(this.requireContext().viewport.current);
                }});
        }
        controls.push(...conditionControls(this.conditions!,{description:'保存题设与可编辑装置；恢复为新试验初态，不恢复旧轨迹或回放',
            files:textFileExchange,isAlive:()=>!!this.stage&&!!this.parameters,
            capture:()=>({values:parameters.snapshot,extra:spec.editing?.save(this.model!)}),
            notify:message=>{this.notice=message;this.paint();},refresh:()=>this.render(this.requireContext().viewport.current),
            apply:saved=>{
                this.clearAtlas();
                for(const[k,v]of Object.entries(saved.values))parameters.set(k,v);
                this.sweep=false;this.sweepScenes=[];this.clearBaseline();this.clock.reset();this.model=spec.create(parameters.snapshot);this.model.reset();
                if(spec.editing){spec.editing.restore(this.model,saved.extra);this.syncEdits();this.saveEdits();}
                this.startRecording();this.requestPause(true);this.notice='已恢复题设并暂停在新初态；旧回放不属于本方案';this.render(this.requireContext().viewport.current);
            }}));
        if(spec.warmup)controls.push({kind:'note',id:'SimulationWarmup',label:'入场预运行',
            body:`首次进入先按同一模型真实积分 ${spec.warmup}${spec.timeUnit??'s'}，再持续播放。预运行计入图中模拟时间；重置从零开始，不填入虚构轨迹或观测样本。`});
        controls.push({kind:'readout',id:'measurement',label:spec.presentation.readout,advanced:true,hint:'由当前模拟状态计算'});
        controls.push({kind:'note',id:'RuntimePerformance',label:'运行采样 · 打开时快照',advanced:true,body:runtimePerformance.describe()});
        this.stage!.layout(viewport,{compactDetail:true,detailPriority:true,metrics:true,observationFirst:true,
            wideDetail:true,compactPlotAspect:1.6,explanationStepHeight:120,sideControls:true,controlColumns:1,...spec.presentation},controls,
            this.recorder?{seek:t=>this.seek(t),play:()=>this.requestPause(!this.paused),compare:()=>this.keepBaseline(),clear:()=>{this.clearBaseline();this.paint();}}:undefined);
        this.stage!.onObservation?.(id=>{
            if(!this.atlasVisible||!id.startsWith('trial-cell:')){
                if(!this.atlasVisible&&this.model&&spec.editing?.select?.(this.model,id)){
                    // Selection is not a drag. Rebuild only after the native pointer capture releases.
                    void Promise.resolve().then(()=>{if(this.stage&&this.model&&this.parameters){this.syncEdits();this.saveEdits();this.render(this.requireContext().viewport.current);}});
                }
                else if(this.notice){this.notice='';this.paint();}return;
            }
            const cell=this.atlas?.cells[Number(id.slice(11))];if(!cell||cell.state!=='complete'){this.notice='该格尚无完整判定，请等待或选择已完成格';this.paint();return;}
            const values={...cell.values};this.clearAtlas();for(const[k,v]of Object.entries(values))parameters.set(k,v);
            if(spec.schema.some(d=>d.key==='repeat'))parameters.set('repeat',false);
            this.model=spec.create(parameters.snapshot);this.model.reset();this.startRecording();this.clearBaseline();this.clock.reset();this.requestPause(true);
            this.notice='已恢复该格的真实题设并暂停；运行可重做同一次试验';
            void Promise.resolve().then(()=>{if(this.stage&&this.parameters)this.render(this.requireContext().viewport.current);});
        });
        if(spec.drag||spec.editing)this.stage!.enableHandles((id,p)=>{
            if(this.atlasVisible)return;
            if(spec.editing){spec.editing.drag(this.model!,id,p);if(spec.editing.recordingOnEdit==='branch')this.editedDuringDrag=true;}
            const patch=spec.drag?.(id,p,parameters.snapshot)??{};
            for(const[k,v]of Object.entries(patch))if(parameters.set(k,v)&&!k.startsWith('show')&&!this.spec.displayOnly?.includes(k))this.model!.configure(parameters.snapshot,k);
            if(this.recorder&&Object.keys(patch).some(k=>!k.startsWith('show')&&!this.spec.displayOnly?.includes(k))){this.model!.reset();this.recorder.reset();this.resetBaseline();this.clock.reset();this.requestPause(true);}
            this.stage!.setChoiceValue('SimulationPreset','');this.paint();
        },active=>{
            this.dragging=active;
            if(!active){const owner=this.stage;void Promise.resolve().then(()=>{if(this.stage&&this.stage===owner&&this.parameters){if(this.editedDuringDrag){this.editedDuringDrag=false;this.recordStructuredEdit();}this.syncEdits();this.saveEdits();this.render(this.requireContext().viewport.current);}});}
        });
        this.paint();
    }
    private paint():void {if(this.stage&&this.model&&this.parameters){
        this.stage.setTimelineVisible?.(!this.atlasVisible);
        this.stage.setHeading?.(this.atlasVisible?'独立试验 · 结局地图':this.spec.presentation.title,
            this.atlasVisible?'每格独立求解 · 点击色块恢复真实题设':this.spec.presentation.subtitle);
        if(this.atlasVisible&&this.atlas){const s=trialAtlasScene(this.atlas);if(this.notice){s.notice=this.notice;s.note=this.notice+' · '+s.note;}this.stage.setReadout('ExperimentTaskResult','地图逐格求解中；返回装置后检验单次任务');this.stage.render(s);return;}
        const values=this.parameters.snapshot,s=runtimePerformance.measure(`scene:${this.spec.id}`,()=>this.spec.frame(this.model!,values));
        if(this.tasks.active){if(this.sweep)this.stage.setReadout('ExperimentTaskResult','自动扫参中；关闭扫描后检验单次任务');
            else{this.tasks.evaluate({model:this.model,values});this.stage.setReadout('ExperimentTaskResult',this.tasks.summary());}}
        if(this.notice){s.notice=this.notice;s.note=`${this.notice} · ${s.note}`;}
        for(const previous of this.sweepScenes)for(const shape of previous.shapes)if(shape.history)s.shapes.push({...shape,opacity:.2,glow:false});
        if(this.sweep)s.note=`临界扫参第 ${this.sweepIndex+1} 轮 · ${this.spec.critical!.key} = ${values[this.spec.critical!.key]} · ${s.note}`;
        if(this.baseline&&this.baselineValues){const b=this.spec.frame(this.baseline,{...this.baselineValues,...(values.frame?{frame:values.frame}:{})});
            appendComparisonOverlay(s,b,!!this.spec.critical);
            s.note=`${s.note} · 紫色为同刻对照；各试验结束后保持末态`;}
        this.stage.render(values.showPlot===true&&s.detail?{...s.detail,formula:s.formula,note:s.note,notice:s.notice,readouts:s.readouts}:s);
        if(this.spec.critical)this.stage.setReadout('CriticalCondition',this.spec.critical.value(values).toFixed(5)+(this.spec.critical.key==='launch'?' m/s':' m'));
        if(this.recorder)this.stage.updateTimeline({start:this.recorder.start,end:this.recorder.end,time:this.model.time,paused:this.paused,
            events:this.recorder.events,comparison:!!this.baseline,unit:this.spec.timeUnit??'s',context:this.sweep?
                `临界扫参 ${this.sweepIndex+1}/9 · ${this.spec.critical!.key==='launch'?'初速':'板长'} ${Number(values[this.spec.critical!.key]).toFixed(2)} ${this.spec.critical!.key==='launch'?'m/s':'m'}`:
                this.baseline?'紫色：同刻基准 · 各自保持末态':undefined});
    }}
    private startRecording():void{this.recorder=this.spec.timeline&&this.model&&recordable(this.model)?new SimulationRecorder(this.model,this.spec.recordingStep??1/480):null;}
    private clearAtlas():void{this.atlas?.cancel();this.atlas=null;this.atlasVisible=false;this.stage?.setToggleValue?.('TrialAtlas',false);}
    private recordStructuredEdit():void{if(this.spec.editing?.recordingOnEdit!=='branch')return;this.recorder?.reset();this.clearBaseline();this.clock.reset();this.notice='已更改源或采样位置，保持当前场与时间；回看从本次编辑重新记录';}
    private requestPause(paused:boolean):void{const fn=this.requireContext().setPaused;if(fn)fn(paused);else paused?this.pause():this.resume();}
    private seek(time:number):void{if(!this.recorder)return;this.clearAtlas();this.requestPause(true);this.recorder.seek(time);this.clock.reset();
        this.sweep=false;
        if(this.baselineRecorder&&time<this.baselineRecorder.start){this.baseline!.reset();this.baselineRecorder.reset();}
        if(this.baselineRecorder){while(this.baselineRecorder.end<time-1/960)this.baselineRecorder.advance(1/480);this.baselineRecorder.seek(time);}this.paint();}
    private keepBaseline():void{if(!this.model||!this.parameters||!this.recorder)return;this.clearAtlas();this.requestPause(true);
        this.sweep=false;
        if(this.spec.schema.some(d=>d.key==='repeat')){this.parameters.set('repeat',false);this.model.configure(this.parameters.snapshot,'repeat');this.recorder.reset();}
        this.baselineValues={...this.parameters.snapshot};this.baseline=this.spec.create(this.baselineValues);this.baseline.reset();
        if(recordable(this.baseline)&&recordable(this.model))this.baseline.restore(this.model.capture());
        this.baselineRecorder=recordable(this.baseline)?new SimulationRecorder(this.baseline,this.spec.recordingStep??1/480):null;
        if(!this.baselineRecorder)for(let i=0;i<Math.round(this.model.time*480);i++)this.baseline.step(1/480);
        this.render(this.requireContext().viewport.current);}
    private resetBaseline():void{this.baseline?.reset();this.baselineRecorder?.reset();}
    private clearBaseline():void{this.baseline=null;this.baselineRecorder=null;this.baselineValues=null;}
    private advanceSweep():void{const spec=this.spec,condition=spec.critical;if(!condition||!this.model||!this.parameters)return;
        const state=this.model as ExhibitSimulation&{elapsed?:number;finished?:boolean;wait?:number;endElapsed?:number};
        if((state.elapsed??state.time)<condition.duration&&!(state.finished&&(state.wait??state.endElapsed??0)>.65))return;
        const previous=spec.frame(this.model,this.parameters.snapshot);this.sweepScenes.push(previous);if(this.sweepScenes.length>4)this.sweepScenes.shift();
        this.sweepIndex=(this.sweepIndex+1)%9;const[l,r]=condition.sweepRange,value=l+(r-l)*this.sweepIndex/8;
        this.parameters.set(condition.key,value);this.model.configure(this.parameters.snapshot,condition.key);this.model.reset();this.recorder?.reset();this.resetBaseline();
    }
    private saveEdits():void{if(this.model&&this.spec.editing)this.requireContext().storage.set(this.spec.editing.storageKey,this.spec.editing.save(this.model));}
    private syncEdits():void{if(this.model&&this.parameters)for(const[k,v]of Object.entries(this.spec.editing?.sync?.(this.model)??{}))if(this.parameters.set(k,v)&&!this.spec.editing?.preserveExactOnSync?.includes(k))this.model.configure(this.parameters.snapshot,k);}
}
