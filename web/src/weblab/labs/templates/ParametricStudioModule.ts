import { playbackDelta } from '../animation/FixedStepClock';
import { body, path, scene, type Point } from '../animation/ExperimentScene';
import { normalizeOutline } from '../animation/CurveSampling';
import type { Pausable, Resettable, Updatable } from '../contracts/InteractiveModule';
import { ParameterController } from '../parameters/ParameterController';
import type { ViewportSnapshot } from '../services/ViewportService';
import { ResponsiveModule } from './ResponsiveModule';
import type { ParametricStudioSpec,StudioContext } from './ParametricStudioSpec';
import { MathExhibitStage } from '../ui/experiment/MathExhibitStage';
import { parameterControls } from '../ui/experiment/SchemaExhibit';
import type { ExhibitControl } from '../ui/experiment/ExhibitControls';
import { restoreStudioObject,saveStudioObject,studioObjectFrame } from './StudioObjectState';
import { MathSession,sweepValue } from '../features/mathematics/analysis/MathSession';
import { appendCurveStroke,restoreCurveDocument,type CurveDocument } from '../features/mathematics/analysis/CurveDocument';
import { geometryComparison } from '../ui/experiment/GeometryLayers';
import {ConditionLibrary} from '../parameters/ConditionLibrary';
import {conditionControls} from '../ui/experiment/ConditionControls';
import {textFileExchange} from '../services/TextFileExchange';
import {runtimePerformance} from '../animation/PerformanceLedger';
import {ExperimentTaskSession} from '../animation/ExperimentTask';
import {taskControls} from '../ui/experiment/TaskControls';

/** Shared playback, persistence, preset/custom controls and optional native sketch lifecycle. Equations stay in features. */
export class ParametricStudioModule extends ResponsiveModule implements Updatable,Pausable,Resettable{
    protected readonly rootName:string;
    private stage:MathExhibitStage|null=null;private parameters:ParameterController|null=null;
    private time=0;private paused=false;private paintTime=0;
    private drawing=false;private sketch:Point[]=[];private outline:Point[]|undefined;
    private notice='';
    private dragging=false;private refreshAfterDrag=false;
    private readonly session=new MathSession();
    private document:CurveDocument={version:1,strokes:[]};
    private conditions:ConditionLibrary|null=null;
    private readonly tasks:ExperimentTaskSession<StudioContext>;
    constructor(private readonly spec:ParametricStudioSpec){super();this.rootName=`Parametric:${spec.id}`;this.tasks=new ExperimentTaskSession(spec.tasks??[]);}
    protected onMount():void{
        const storage=this.requireContext().storage;
        this.parameters=new ParameterController(storage,`module:${this.spec.id}:v1`,this.spec.schema);
        this.conditions=new ConditionLibrary(storage,`module:${this.spec.id}:conditions-v1`,this.spec.schema);
        const saved=storage.get<{data?:Record<string,unknown>}|null>(`module:${this.spec.id}:exploration-v1`,null);
        if(saved?.data&&typeof saved.data==='object')this.session.data=saved.data;
        if(this.spec.object)this.time=restoreStudioObject(storage,this.spec.object,this.parameters);
        if(this.spec.sketch){
            const saved=storage.get<unknown>(`module:${this.spec.id}:outline`,null);
            if(Array.isArray(saved)&&saved.length>=2&&saved.length<=1024&&saved.every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)))this.outline=saved;
            this.document=restoreCurveDocument(storage.get(`module:${this.spec.id}:contours`,null),this.outline);
            if(this.parameters.getString('outlinePreset')==='custom'&&!this.outline)this.drawing=true;
        }
        this.stage=new MathExhibitStage(this.requireRoot());
    }
    protected onUnmount():void{
        this.requireContext().storage.set(`module:${this.spec.id}:exploration-v1`,{data:this.session.data});
        if(this.spec.object&&this.parameters)saveStudioObject(this.requireContext().storage,this.spec.object,this.parameters.snapshot,this.time);
        this.session.clear();this.stage?.destroy();this.stage=null;this.parameters?.dispose();this.parameters=null;
    }
    update(dt:number):void{
        if(this.refreshAfterDrag){this.refreshAfterDrag=false;this.render(this.requireContext().viewport.current);}
        const delta=playbackDelta(dt);if(!this.paused&&!this.drawing&&!this.dragging)this.time+=delta*this.parameters!.getNumber('speed');
        this.paintTime+=delta;if(this.paintTime>=1/30){this.paintTime%=1/30;this.paint();}
    }
    pause():void{this.paused=true;this.paint();}resume():void{this.paused=false;}
    reset():void{this.time=0;this.session.clear();this.session.data={};this.paint();}
    protected render(viewport:ViewportSnapshot):void{
        const parameters=this.parameters!,spec=this.spec;
        const controls:ExhibitControl[]=parameterControls(spec.schema,parameters,key=>{
            const dependent=spec.changed?.(key,this.studioContext());
            for(const[k,v]of Object.entries(dependent??{})){parameters.set(k,v);if(typeof v==='boolean')this.stage?.setToggleValue?.(k,v);}
            if(key!=='speed'&&!key.startsWith('show')){this.session.edit();this.stage?.setToggleValue?.('MathDemonstration',false);}
            if(key!=='speed'&&!key.startsWith('show'))this.stage?.setChoiceValue('StudioPreset','');
            if(key==='outlinePreset'&&parameters.getString('outlinePreset')==='custom'&&!this.outline){
                this.drawing=true;this.sketch=[];this.render(this.requireContext().viewport.current);return;
            }
            this.notice='';this.paint();
        },spec.parameters);
        controls.unshift(...taskControls(this.tasks,()=>this.render(this.requireContext().viewport.current)));
        if(spec.presets?.length){
            const selected=spec.presets.find(p=>Object.entries(p.values).every(([key,value])=>
                typeof value==='number'?Math.abs(parameters.getNumber(key)-value)<1e-8:parameters.snapshot[key]===value));
            controls.unshift({kind:'choice',id:'StudioPreset',label:'从一个场景开始',hint:'选好场景后仍可自由精调',value:selected?.id??'',
                options:spec.presets.map(p=>({value:p.id,label:p.label})),optionHints:Object.fromEntries(spec.presets.map(p=>[p.id,p.hint])),
                onChange:id=>{const preset=spec.presets!.find(p=>p.id===id)!;Object.entries(preset.values).forEach(([key,value])=>parameters.set(key,value));
                    this.session.edit();this.notice='';this.time=0;this.render(this.requireContext().viewport.current);}});
        }
        if(spec.sweep)controls.unshift({kind:'toggle',id:'MathDemonstration',label:'观察演示 · 扫描参数',hint:'自动扫描标明的参数；拖动或改值后立即转为自由实验',value:this.session.demonstration,
            onChange:value=>{this.session.demonstration=value;this.paint();}});
        if(spec.sweep)controls.splice(1,0,{kind:'readout',id:'MathSweepValue',label:`画面当前值 · ${spec.schema.find(d=>d.key===spec.sweep!.key)?.label??spec.sweep.key}`,hint:'演示时显示扫描值，自由实验时显示你的设定值'});
        if(!this.drawing){
            controls.push({kind:'action',id:'RememberGeometry',label:this.session.baseline?'更新紫色对照':'保存当前条件作对照',hint:spec.snapshotComparison?'保存真实构型快照，之后继续观察演化':'保留当前条件，之后在同一相位叠加比较',onPress:()=>{
                this.session.remember(parameters.snapshot);if(spec.snapshotComparison){const s=spec.frame(this.studioContext());this.session.reference={...s,shapes:s.shapes.map(shape=>({...shape,points:shape.points.map(p=>({...p}))})),labels:[]};}this.paint();}},
                {kind:'action',id:'ClearGeometryComparison',label:'清除对照',advanced:true,onPress:()=>{this.session.baseline=undefined;this.session.reference=undefined;this.paint();}});
            for(const action of spec.actions??[])controls.push({kind:'action',id:action.id,label:action.label,onPress:()=>{
                this.session.edit();const patch=action.run(this.studioContext());if(patch)Object.entries(patch).forEach(([k,v])=>parameters.set(k,v));this.render(this.requireContext().viewport.current);}});
        }
        if(spec.sketch){
            controls.unshift({kind:'action',id:'Sketch',label:this.drawing?'生成转轮':'画自己的轮廓',
                hint:this.drawing?'点击顶点或按住描线，再生成；首尾自动连接':'在主画布点击顶点或拖动，一笔也能变成公式',onPress:()=>{
                    if(!this.drawing){this.drawing=true;this.sketch=[];this.notice='';this.session.edit();}
                    else try{this.document=appendCurveStroke(this.document,this.sketch);this.outline=normalizeOutline(this.sketch);this.requireContext().storage.set(`module:${spec.id}:outline`,this.outline);
                        this.requireContext().storage.set(`module:${spec.id}:contours`,this.document);
                        parameters.set('outlinePreset','custom');this.drawing=false;this.time=0;this.notice='';}
                    catch(error){this.notice=error instanceof Error?error.message:'请先画出轮廓';}
                    this.render(this.requireContext().viewport.current);
                }});
            if(!this.drawing)controls.push({kind:'action',id:'ClearContours',label:'清空已保存轮廓',advanced:true,onPress:()=>{
                this.document={version:1,strokes:[]};this.outline=undefined;this.requireContext().storage.set(`module:${spec.id}:contours`,this.document);
                this.requireContext().storage.set(`module:${spec.id}:outline`,null);parameters.set('outlinePreset','star');this.render(this.requireContext().viewport.current);}});
            if(this.drawing){
                controls.splice(1);
                controls.push({kind:'action',id:'ClearSketch',label:'清空重画',hint:'只清空尚未生成的草稿',onPress:()=>{this.sketch=[];this.paint();}},
                    {kind:'action',id:'CancelSketch',label:'取消绘制',hint:'保留已经生成的轮廓与参数',onPress:()=>{
                        this.drawing=false;this.notice='';
                        if(!this.outline&&parameters.getString('outlinePreset')==='custom'){
                            const selector=spec.schema.find(d=>d.key==='outlinePreset');if(selector)parameters.set('outlinePreset',selector.defaultValue);
                        }
                        this.render(this.requireContext().viewport.current);
                    }});
            }
        }
        if(!this.drawing){
            controls.push(...conditionControls(this.conditions!,{description:'保存参数、解析相位与已编辑几何，不保存物理回放历史',
                files:textFileExchange,isAlive:()=>!!this.stage&&!!this.parameters,
                capture:()=>({values:parameters.snapshot,extra:{time:this.time,document:this.document,outline:this.outline,data:this.session.data}}),
                notify:message=>{this.notice=message;this.paint();},refresh:()=>this.render(this.requireContext().viewport.current),
                apply:saved=>{
                    Object.entries(saved.values).forEach(([k,v])=>parameters.set(k,v));this.session.clear();this.session.edit();this.session.data={};
                    const extra=saved.extra as {time?:number;document?:unknown;outline?:Point[];data?:Record<string,unknown>}|undefined;
                    this.time=Number.isFinite(extra?.time)?Math.max(0,Math.min(1e6,extra!.time!)):0;
                    this.document=restoreCurveDocument(extra?.document);this.outline=extra?.outline&&Array.isArray(extra.outline)&&extra.outline.length>=3&&extra.outline.length<=1024&&extra.outline.every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y))?extra.outline:undefined;
                    if(extra?.data&&typeof extra.data==='object')this.session.data=extra.data;
                    if(spec.sketch){this.requireContext().storage.set(`module:${spec.id}:contours`,this.document);this.requireContext().storage.set(`module:${spec.id}:outline`,this.outline??null);}
                    this.notice='已恢复方案，保持暂停；运行后继续探索';this.paused=true;
                    this.requireContext().setPaused?.(true);this.render(this.requireContext().viewport.current);
                }}));
            controls.push({kind:'readout',id:'measurement',label:spec.presentation.readout,advanced:true,hint:'与当前画面同步的测量值'});
            controls.push({kind:'note',id:'RuntimePerformance',label:'运行采样 · 打开时快照',advanced:true,body:runtimePerformance.describe()});
        }
        const presentation=this.drawing?{...spec.presentation,title:'画出轮廓，让转轮来重建',subtitle:'点击多个顶点或按住描线，完成后点「生成转轮」。',
            steps:[{title:'点选顶点，或连续描线',description:'在主画布中点击多个位置形成折线；也可以按住鼠标或手指连续画。首尾会自动连接成一条闭合轮廓。'},
                {title:'生成后还可以继续调整',description:'点「生成转轮」保存并重建。点「取消绘制」保留上次结果；转轮数量控制逼近精细度。'}]}:spec.presentation;
        this.stage!.layout(viewport,{compactDetail:true,detailPriority:true,metrics:true,...presentation,
            compactPlotAspect:spec.object?.compactPlotAspect??presentation.compactPlotAspect,
            relations:spec.object?{object:spec.object.label,items:spec.object.chain}:presentation.relations},controls);
        this.stage!.onObservation?.(()=>{if(this.notice){this.notice='';this.paint();}});
        if(spec.drag&&!this.drawing)this.stage!.enableHandles((id,p)=>{
            this.session.edit();this.stage?.setToggleValue?.('MathDemonstration',false);
            const patch=spec.drag!(id,p,this.studioContext());
            Object.entries(patch).forEach(([key,value])=>parameters.set(key,value));
            this.stage!.setChoiceValue('StudioPreset','');this.paint();
        },active=>{this.dragging=active;if(!active){
            this.refreshAfterDrag=true;
            // Navigation can stop update() while paused. Reconcile controls after the native gesture stack,
            // not inside TOUCH_MOVE, and cancel safely if the view was unmounted in the meantime.
            void Promise.resolve().then(()=>{
                if(this.refreshAfterDrag&&this.stage&&this.parameters){this.refreshAfterDrag=false;this.render(this.requireContext().viewport.current);}
            });
        }});
        this.paint();
        this.stage!.enableSketch(this.drawing?p=>{
            if(this.sketch.length<2048)this.sketch.push(p);this.notice='';this.paint();
        }:undefined);
    }
    private paint():void{
        if(!this.stage||!this.parameters)return;
        if(this.drawing){
            const s=scene('Sketch','点击顶点 / 按住描线 → 生成转轮','首尾会自动闭合；转轮是有限傅里叶逼近，不是逐像素复制。',[-3.4,3.4,-2.8,2.8]);
            path(s,[{x:-3.2,y:0},{x:3.2,y:0}],'muted',1,0.3);path(s,[{x:0,y:-2.6},{x:0,y:2.6}],'muted',1,0.3);
            if(this.sketch.length){path(s,this.sketch,'cyan',2.5,1,false,true);body(s,this.sketch[this.sketch.length-1],0.07,'coral');}
            s.readouts=[{label:'采样点',value:String(this.sketch.length)}];s.note=this.notice||s.note;this.stage.render(s);return;
        }
        const context=this.studioContext(),s=runtimePerformance.measure(`scene:${this.spec.id}`,()=>studioObjectFrame(this.spec.frame(context),this.spec.object));
        if(this.tasks.active){if(this.session.demonstration)this.stage.setReadout('ExperimentTaskResult','演示扫描中，切回自由实验后再检验目标');
            else{this.tasks.evaluate(context);this.stage.setReadout('ExperimentTaskResult',this.tasks.summary());}}
        if(this.session.baseline){const baseline=this.spec.snapshotComparison?this.session.reference:this.spec.frame({...context,values:this.session.baseline,session:undefined});if(baseline)geometryComparison(s,baseline);s.note+=this.spec.snapshotComparison?' · 紫色为已保存的真实构型快照':' · 紫色为保存条件的同相位对照';}
        if(this.spec.sweep)this.stage.setReadout('MathSweepValue',Number(context.values[this.spec.sweep.key]).toFixed(3));
        if(this.session.demonstration&&this.spec.sweep)s.note+=` · 观察演示：${this.spec.sweep.key}=${Number(context.values[this.spec.sweep.key]).toFixed(3)}，拖动即转自由实验`;
        if(this.notice){s.note=this.notice;s.notice=this.notice;}runtimePerformance.measure(`draw:${this.spec.id}`,()=>this.stage!.render(s));
    }
    private studioContext():import('./ParametricStudioSpec').StudioContext{
        const values={...this.parameters!.snapshot},sweep=this.spec.sweep;
        if(this.session.demonstration&&sweep)values[sweep.key]=sweepValue(this.time,sweep.minimum,sweep.maximum,sweep.period);
        return{time:this.time,values,outline:this.outline,outlines:this.document.strokes.map(s=>s.points),session:this.session,paused:this.paused};
    }
}
