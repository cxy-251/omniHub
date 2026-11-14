import { Color } from '../../../core/cc';
import { playbackDelta } from '../../../animation/FixedStepClock';
import type { Pausable, Resettable, Updatable } from '../../../contracts/InteractiveModule';
import type { ViewportSnapshot } from '../../../services/ViewportService';
import { ResponsiveModule } from '../../../templates/ResponsiveModule';
import { MathExhibitStage } from '../../../ui/experiment/MathExhibitStage';
import type { ExhibitControl } from '../../../ui/experiment/ExhibitControls';
import { evaluateGeometry, geometryVariants, type GeometryFamilyId } from './GeometryModel';
import { geometryMeasurementLabels, geometryPresentations } from './GeometryPresentation';
import { playbackHelp } from '../../../ui/experiment/ParameterPresentation';
import type { Point } from '../../../animation/ExperimentScene';
import {path} from '../../../animation/ExperimentScene';
import { fixedTriangle,triangleAt } from './GeometryMath';
import {ConditionLibrary} from '../../../parameters/ConditionLibrary';
import {conditionControls} from '../../../ui/experiment/ConditionControls';
import {textFileExchange} from '../../../services/TextFileExchange';
import {geometryDocument,geometryWorkspaceSchema} from './GeometryWorkspace';
import {runtimePerformance} from '../../../animation/PerformanceLedger';
import {ExperimentTaskSession} from '../../../animation/ExperimentTask';
import {taskControls} from '../../../ui/experiment/TaskControls';
import {geometryTasks,type GeometryTaskContext} from './GeometryTasks';
export type { GeometryFamilyId } from './GeometryModel';

interface GeometryState { time: number; parameter: number; penOffset: number; speed: number; construction: boolean; traceStart: number;circleProbe?:Point;penCount?:number;napoleon?:'outward'|'inward' }
export class GeometryMotionModule extends ResponsiveModule implements Updatable, Pausable, Resettable {
    protected readonly rootName: string;
    private time = 0;
    private paused = false;
    private variant: number;
    private parameter = 1;
    private penOffset = 1;
    private speed = 2.4;
    private construction = true;
    private traceStart = -30 * Math.PI * 2;
    private accumulator = 0;
    private vertices:Point[]|undefined;private simsonPoint:Point|undefined;private penCount=3;
    private circleProbe:Point|undefined;private dragging=false;
    private centerTrail:Point[]=[];private lastTrailTime=-1;
    private view: MathExhibitStage | null = null;
    private conditions:ConditionLibrary|null=null;private notice='';private napoleon:'outward'|'inward'='outward';
    private tasks=new ExperimentTaskSession<GeometryTaskContext>([]);
    constructor(private readonly familyId: GeometryFamilyId,
        private readonly options: { variant?: number; standalone?: boolean } = {}) {
        super(); this.rootName = `Geometry:${familyId}`;
        this.variant = options.variant ?? (familyId === 'triangle-motion' ? 3 : familyId === 'circle-motion' ? 3 : 4);
    }
    update(dt: number): void {
        if (this.paused||this.dragging) return;
        const delta = playbackDelta(dt);
        this.time += delta * this.speed; this.accumulator += delta;
        if (this.accumulator >= 1 / 30) { this.accumulator %= 1 / 30; this.paint(); }
    }
    pause(): void { this.paused = true; }
    resume(): void { this.paused = false; }
    reset(): void { this.time = 0; this.traceStart = -30 * Math.PI * 2; this.accumulator = 0;this.centerTrail=[];this.lastTrailTime=-1;this.paint(); }
    protected onMount(): void { this.restore();this.loadLibrary(); }
    protected onUnmount(): void {
        this.remember(); this.view?.destroy(); this.view = null;
        this.conditions=null;
    }
    protected render(viewport: ViewportSnapshot): void {
        const standalone = this.options.standalone !== false;
        const stageViewport = viewport;
        this.view ??= new MathExhibitStage(this.requireRoot());
        const rolling = this.familyId === 'motion-curves' && [1, 2, 4].includes(this.variant);
        const spiro = this.familyId === 'motion-curves' && this.variant === 4;
        const presentation = geometryPresentations[this.familyId][this.variant];
        const controls: ExhibitControl[] = [
            ...(standalone
                ? [{
                    kind: 'choice' as const,
                    id: 'GeometrySubTab',
                    label: '实验视图',
                    value: String(this.variant),
                    options: geometryVariants[this.familyId].map((label, index) => ({ value: String(index), label })),
                    onChange: (v: string) => {
                        this.remember();
                        this.variant = Number(v);
                        this.restore();
                        this.loadLibrary();
                        this.render(this.requireContext().viewport.current);
                    },
                }]
                : []),
            ...taskControls(this.tasks,()=>this.render(this.requireContext().viewport.current)),
        ];
        if(this.familyId==='triangle-motion')controls.push({kind:'choice',id:'TriangleShape',label:'三角形条件',hint:'拖顶点可自由改变；选定构型在各观察 Tab 中保留',value:'',
            options:[{value:'acute',label:'锐角'},{value:'right',label:'直角'},{value:'obtuse',label:'钝角'},{value:'equilateral',label:'等边退化'},{value:'freeze',label:'固定当前构型'},{value:'auto',label:'驱动 C 演示'}],onChange:value=>{
                this.vertices=value==='auto'?undefined:value==='freeze'?this.currentTriangle().map(p=>({...p})):value==='equilateral'?[{x:-1.6,y:-1},{x:1.6,y:-1},{x:0,y:-1+1.6*Math.sqrt(3)}]:value==='right'?[{x:-1.6,y:-1},{x:1.6,y:-1},{x:-1.6,y:1.8}]:value==='obtuse'?[{x:-1.9,y:-1},{x:1.9,y:-1},{x:-1.2,y:-.25}]:[{x:-1.8,y:-1},{x:1.8,y:-1},{x:.25,y:1.9}];
                this.simsonPoint=undefined;this.centerTrail=[];this.notice='';this.paint();}});
        if(this.familyId==='triangle-motion'&&this.variant===2)controls.push({kind:'choice',id:'NapoleonSide',label:'同一三角形 · 两种等边构造',value:this.napoleon,
            options:[{value:'outward',label:'向外构造'},{value:'inward',label:'向内构造'}],hint:'中心仍构成等边三角形；正三角形的向内构造可塌成一点，不伪造非零边长',onChange:v=>{this.napoleon=v as 'outward'|'inward';this.paint();}});
        if(rolling)controls.push({kind:'choice',id:'MultiplePens',label:'同一机构的笔尖',value:String(this.penCount),options:[{value:'1',label:'一支笔'},{value:'3',label:'三支笔'}],onChange:v=>{this.penCount=Number(v);this.paint();}});
        if(this.familyId==='circle-motion')controls.push({kind:'choice',id:'CircleConditions',label:'点与圆的条件',value:'',options:this.variant===3?[{value:'line',label:'过极点 · 像为直线'},{value:'auto',label:'恢复巡游'}]:this.variant===0||this.variant===1?[{value:'inside',label:'圆内'},{value:'on',label:'圆上'},{value:'outside',label:'圆外'},{value:'auto',label:'恢复巡游'}]:[{value:'center',label:'圆心附近'},{value:'auto',label:'恢复巡游'}],onChange:v=>{
            this.circleProbe=v==='auto'?undefined:v==='line'?{x:this.parameter*1.7*.66,y:0}:v==='outside'?{x:this.parameter*1.7*1.7,y:0}:v==='on'?{x:this.parameter*1.7,y:0}:{x:.25,y:.2};this.paint();}});
        if(spiro){
            const patterns=[{value:'woven',label:'长周期织纹',ratio:1+Math.SQRT2,pen:0.95},
                {value:'three',label:'三瓣花纹',ratio:3,pen:0.9},{value:'five',label:'五瓣花纹',ratio:5,pen:0.9}];
            controls.push({kind:'choice',id:'GeometryPattern',label:'从一种花纹开始',hint:'选择后可继续调整轮径与笔尖，创造自己的轨迹',
                value:patterns.find(p=>Math.abs(p.ratio-this.parameter)<1e-6&&Math.abs(p.pen-this.penOffset)<1e-6)?.value??'',
                options:patterns,optionHints:{woven:'非整数半径比，观察长时间不重复的织纹',three:'整数半径比 3:1，观察闭合三瓣花纹',five:'整数半径比 5:1，观察闭合五瓣花纹'},
                onChange:value=>{const p=patterns.find(p=>p.value===value)!;this.parameter=p.ratio;this.penOffset=p.pen;this.render(this.requireContext().viewport.current);}});
        }
        controls.push(
            { kind: 'slider', id: 'GeometryParameter', label: spiro ? '大圆 / 小轮半径比'
                : this.familyId === 'triangle-motion' ? '三角形形状' : this.familyId === 'motion-curves'
                    ? this.variant===0?'横纵振幅':this.variant===3?'滚动圆半径':'大圆与小轮尺寸'
                    : this.variant===3?'反演参考半径 R':this.variant===2?'两圆半径基准':'圆与轨道尺寸',
                hint:spiro?'小轮越小，比值越大，花纹随之改变':this.familyId==='triangle-motion'
                    ?this.variant===3?'左右移动顶点 C；改变构形，不移动支点':'改变顶点 C 左右运动的幅度'
                    :this.familyId==='circle-motion'?[
                        '圆与 P 同比缩放，OP/R 保持不变，弦段乘积随尺寸改变',
                        '圆与外点轨道同步缩放，切线等长关系始终保持',
                        '圆心固定，改变两圆半径基准，观察公共弦与根轴',
                        '改变反演半径，源圆族尺寸与像一起按比例变化',
                    ][this.variant]
                    :this.variant===0?'同时改变横纵振幅，保持频率比 3∶2'
                        :this.variant===3?'轮径越大，每拱越高、相邻尖点越远'
                            :'同步改变两圆尺寸，半径比与无滑动约束保持不变',
                rangeLabels:spiro?['小轮较大','小轮较小']:this.familyId==='triangle-motion'?['较小变化','较大变化']:['小','大'],
                value: this.parameter, min: spiro ? 2.2 : 0.7, max: spiro ? 7.2 : 1.2, digits: spiro ? 3 : 2,
                onChange: value => { this.parameter = value; this.view?.setChoiceValue('GeometryPattern','');this.paint(); } });
        if (rolling) controls.push({ kind: 'slider', id: 'PenOffset', label: '笔尖离轮心多远',hint:'接近轮缘出现尖角，靠近轮心更圆润',rangeLabels:['靠近轮心','接近轮缘'],value: this.penOffset,
            min: 0.1, max: 1, unit: 'r', accent: new Color(255,124,87), onChange: value => { this.penOffset = value;this.view?.setChoiceValue('GeometryPattern','');this.paint(); } });
        controls.push(
            { ...playbackHelp,kind: 'slider', id: 'AnimationSpeed', label:'播放倍率',value: this.speed, min: 0.25, max: 5, unit: '×',
                onChange: value => { this.speed = value; } },
            { kind: 'toggle', id: 'ConstructionLines', label: '辅助构造线',hint:'隐藏辅助线，让主要几何关系更清晰',advanced:true,value: this.construction,
                onChange: value => { this.construction = value; this.paint(); } });
        controls.push({kind:'slider',id:'GeometryPhase',label:'解析相位 · 暂停定位',hint:'定位到同一解析公式的真实相位；不伪造未来轨迹。拖动后保持暂停，可继续运行',advanced:true,
            value:((this.time%(2*Math.PI))+2*Math.PI)%(2*Math.PI),min:0,max:2*Math.PI,digits:3,unit:' rad',onChange:value=>{
                this.time=Math.floor(this.time/(2*Math.PI))*2*Math.PI+value;this.paused=true;this.notice='';this.centerTrail=[];this.lastTrailTime=-1;this.requireContext().setPaused?.(true);this.paint();}});
        if (spiro) controls.push({ kind: 'action', id: 'ClearTrace', label: '清空画布',hint:'保留当前转动相位，从此刻重新描线',advanced:true,onPress: () => { this.traceStart = this.time; this.paint(); } });
        controls.push({ kind: 'readout', id: 'measurement', label: geometryMeasurementLabels[presentation.readout]??presentation.readout,
            advanced:true,hint:'由当前构造坐标计算；误差或极差接近零表示对应几何关系成立' });
        controls.push(...conditionControls(this.conditions!,{description:'保存几何构型、笔尖、显示条件与解析相位；不冒充碰撞回放',files:textFileExchange,isAlive:()=>!!this.view&&!!this.conditions,
            capture:()=>({values:{parameter:this.parameter,penOffset:this.penOffset,speed:this.speed,construction:this.construction,pens:String(this.penCount),napoleon:this.napoleon},
                extra:{time:this.time,traceStart:this.traceStart,vertices:this.vertices,simsonPoint:this.simsonPoint,circleProbe:this.circleProbe}}),
            notify:m=>{this.notice=m;this.paint();},refresh:()=>this.render(this.requireContext().viewport.current),apply:saved=>{
                const v=saved.values,d=geometryDocument(saved.extra);this.parameter=Number(v.parameter);this.penOffset=Number(v.penOffset);this.speed=Number(v.speed);this.construction=v.construction===true;this.penCount=Number(v.pens);this.napoleon=v.napoleon as 'outward'|'inward';
                this.time=d.time;this.traceStart=d.traceStart;this.vertices=d.vertices;this.simsonPoint=d.simsonPoint;this.circleProbe=d.circleProbe;this.centerTrail=[];this.lastTrailTime=-1;
                this.paused=true;this.requireContext().setPaused?.(true);this.notice='已恢复真实构型与解析相位，保持暂停';this.remember();this.render(this.requireContext().viewport.current);}}));
        this.view.layout(stageViewport, {...presentation,observationFirst:true,detailPriority:true,wideDetail:true,
            compactDetail:true,explanationStepHeight:136}, controls);
        this.view.onObservation?.(()=>{if(this.notice){this.notice='';this.paint();}});
        if(this.familyId==='circle-motion')this.view.enableHandles((_id,p)=>{this.notice='';this.circleProbe={x:Math.max(-2.2,Math.min(4.2,p.x)),y:Math.max(-2.4,Math.min(2.4,p.y))};this.paint();},active=>{this.dragging=active;});
        if(this.familyId==='triangle-motion')this.view.enableHandles((id,p)=>{
            this.centerTrail=[];this.notice='';
            if(id==='simson-point')this.simsonPoint={x:Math.max(-3.6,Math.min(3.6,p.x)),y:Math.max(-3.6,Math.min(3.6,p.y))};
            else{this.vertices??=(this.variant===3?fixedTriangle(this.parameter):triangleAt(this.time,this.parameter)).map(p=>({...p}));
                this.vertices[Number(id.split(':')[1])]={x:Math.max(-2.5,Math.min(2.5,p.x)),y:Math.max(-2.2,Math.min(2.4,p.y))};}
            this.paint();},active=>{this.dragging=active;});
        this.paint();
    }
    private paint(): void {
        const s=runtimePerformance.measure(`scene:${this.familyId}:${this.variant}`,()=>evaluateGeometry(this.familyId, this.variant, this.time, this.parameter,
            { construction: this.construction, penOffset: this.penOffset, traceStart: this.traceStart,vertices:this.vertices,simsonPoint:this.simsonPoint,penCount:this.penCount,circleProbe:this.circleProbe,napoleonSide:this.napoleon }));
        if(this.familyId==='triangle-motion'){
            const target=s.labels.find(q=>q.text===['H','N','C1','P'][this.variant]);if(target&&this.time!==this.lastTrailTime){this.centerTrail.push({...target.at});if(this.centerTrail.length>360)this.centerTrail.shift();this.lastTrailTime=this.time;}
            if(this.centerTrail.length>1)path(s,this.centerTrail,'purple',1.4,.45,true);
        }if(this.tasks.active){this.tasks.evaluate({time:this.time,parameter:this.parameter,pen:this.penOffset,vertices:this.currentTriangle(),simsonPoint:this.simsonPoint,circleProbe:this.circleProbe,napoleon:this.napoleon});this.view?.setReadout('ExperimentTaskResult',this.tasks.summary());}
        if(this.notice)s.notice=this.notice;this.view?.render(s);
    }
    private get stateKey(): string { return `module:geometry-v3:${this.familyId}:${this.variant}`; }
    private restore(): void {
        this.centerTrail=[];this.lastTrailTime=-1;
        const object=this.requireContext().storage.get<{vertices?:Point[];simsonPoint?:Point;parameter?:number}|null>('module:triangle-edit:v1',null);
        if(object?.vertices?.length===3&&object.vertices.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))this.vertices=object.vertices;
        if(object?.simsonPoint&&Number.isFinite(object.simsonPoint.x)&&Number.isFinite(object.simsonPoint.y))this.simsonPoint=object.simsonPoint;
        const spiro = this.familyId === 'motion-curves' && this.variant === 4;
        const fallback: GeometryState = { time: 0, parameter: spiro ? 1 + Math.SQRT2 : 1, penOffset: spiro ? 0.95 : 1,
            speed: 2.4, construction: true, traceStart: -30 * Math.PI * 2 };
        const storage=this.requireContext().storage;
        const current=storage.get<GeometryState|null>(this.stateKey,null);
        const saved=current??storage.get<GeometryState>(`module:geometry-v2:${this.familyId}:${this.variant}`,fallback);
        this.time = Number.isFinite(saved.time) && saved.time >= 0 ? saved.time : 0;
        this.parameter = Math.max(spiro ? 2.2 : 0.7, Math.min(spiro ? 7.2 : 1.2, Number.isFinite(saved.parameter) ? saved.parameter : fallback.parameter));
        this.penOffset = Math.max(0.1, Math.min(1, Number.isFinite(saved.penOffset) ? saved.penOffset : fallback.penOffset));
        this.speed = current ? Math.max(0.25, Math.min(5, Number.isFinite(saved.speed) ? saved.speed : 2.4)) : 2.4;
        this.construction = saved.construction !== false;
        this.traceStart = Number.isFinite(saved.traceStart) ? Math.min(this.time, saved.traceStart) : fallback.traceStart;
        this.circleProbe=saved.circleProbe&&Number.isFinite(saved.circleProbe.x)&&Number.isFinite(saved.circleProbe.y)?saved.circleProbe:undefined;
        this.penCount=saved.penCount===1?1:3;this.napoleon=saved.napoleon==='inward'?'inward':'outward';
        if(this.familyId==='triangle-motion'&&Number.isFinite(object?.parameter))this.parameter=Math.max(.7,Math.min(1.2,object!.parameter!));
    }
    private remember(): void {
        if(this.familyId==='triangle-motion')this.requireContext().storage.set('module:triangle-edit:v1',{vertices:this.currentTriangle().map(p=>({...p})),simsonPoint:this.simsonPoint,parameter:this.parameter});
        this.requireContext().storage.set(this.stateKey, { time: this.time, parameter: this.parameter, penOffset: this.penOffset,
            speed: this.speed, construction: this.construction, traceStart: this.traceStart,circleProbe:this.circleProbe,penCount:this.penCount,napoleon:this.napoleon });
    }
    private currentTriangle():readonly Point[]{return this.vertices??(this.variant===3?fixedTriangle(this.parameter):triangleAt(this.time,this.parameter));}
    private loadLibrary():void{this.conditions=new ConditionLibrary(this.requireContext().storage,`module:${this.familyId}:${this.variant}:conditions-v1`,geometryWorkspaceSchema(this.familyId,this.variant));this.tasks=new ExperimentTaskSession(geometryTasks(this.familyId,this.variant));}
}
