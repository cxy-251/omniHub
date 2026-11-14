import type { Node } from '../../../core/cc';
import type { ViewportSnapshot } from '../../../services/ViewportService';
import { SchemaExhibit } from '../../../ui/experiment/SchemaExhibit';
import { createDoublePendulumScene } from './DoublePendulumScene';
import type { DoublePendulumViewState } from './DoublePendulumTypes';
import { DOUBLE_PENDULUM_PARAMETER_SCHEMA, DOUBLE_PENDULUM_PRESETS, type DoublePendulumViewModel } from './DoublePendulumViewModel';
import { pendulumControls } from '../PhysicsControlGuides';
import {textFileExchange} from '../../../services/TextFileExchange';
import {runtimePerformance} from '../../../animation/PerformanceLedger';
import type {ParameterValues} from '../../../parameters/ParameterSchema';

export interface DoublePendulumViewActions {
    presetChanged(index: number): void;
    parameterChanged(key: string): void;
    reportError(error: unknown): void;
    setPaused(paused:boolean):void;
    refresh():void;
    restoreConditions(values:Readonly<ParameterValues>):void;
}
export class DoublePendulumView {
    private readonly stage: SchemaExhibit;
    private preset = -1;
    private custom = false;
    private alive=true;
    constructor(root: Node, private readonly model: DoublePendulumViewModel, actions: DoublePendulumViewActions) {
        const priority = ['showForces','speed','gravity','showTrail','mass1','mass2','length1','length2'];
        const schema = [...DOUBLE_PENDULUM_PARAMETER_SCHEMA].sort((a,b)=>
            (priority.includes(a.key)?priority.indexOf(a.key):100)-(priority.includes(b.key)?priority.indexOf(b.key):100));
        this.stage = new SchemaExhibit(root, schema, model, key=>{
            actions.parameterChanged(key);
        }, {
            title: '双摆之间，能量如何流动',
            subtitle: '保留孪生初态、正则相图和回看；增加真实杆力与局部功率。',
            readout: 'Separation', compactPlotAspect:1.3, observationFirst:true, detailPriority:true, explanationStepHeight:120, observationDetails:true,observationLabel:'对象观察 · 点选金色或橙色摆头',compactTimelineDetail:true,compactControlsHeight:180, steps: [
                { title:'看初始差异如何放大',description:'青色孪生摆起始角只差很小一点，随后用完全相同的重力与方程推进。混沌来自模型，不是随机扰动。' },
                { title:'读懂两份相空间',description:'副图每点来自真实采样：横轴是下杆角度，纵轴是包含两杆耦合项的正则动量。金色与青色对应两次释放。角度在 ±π 处折返，散点不跨边界连线；这不是庞加莱截面。' },
                { title:'不是能量均分，也不是两根绳',description:'新图的金/橙是主双摆上下两摆头，各含自身动能和支点为零的重力势能；两行采用相同固定焦耳刻度，可为负。下杆功率 P=T₂e₂·v₁，正值流入上摆头，另一端相反。负杆力表示刚杆受压，不模拟松绳。箭头为本帧共同比例，支持力没有虚构耗散。相图和能量图保留最近 30 秒；完整状态回看受 8 MiB 预算，实际起点由时间轴显示。' },
            ],
        },()=>[{kind:'choice',id:'PendulumPreset',label:'选择一个起点',hint:'先选场景，再用精细参数创造自己的双摆',
            value:this.custom?'':String(this.preset<0?0:this.preset),
            options:['混沌双生','高处释放','重摆头','快速甩动'].map((label,index)=>({value:String(index),label})),
            optionHints:{'0':'青色孪生摆起初只差一点，随后分离','1':'从接近顶端的位置释放，观察翻转','2':'橙色下摆更重，观察能量在两杆间交换','3':'带着初速度释放，观察连续甩动'},
            onChange:value=>{this.custom=false;actions.presetChanged(Number(value));this.stage.refresh();
                this.render(model.createViewState());}},
            ...model.experiment.controls({values:()=>model.snapshot,restore:values=>actions.restoreConditions(values),refresh:()=>this.stage.refresh(),changed:()=>actions.refresh(),files:textFileExchange,isAlive:()=>this.alive})],pendulumControls);
        this.stage.onObservation(id=>{if(id.startsWith('double-body:')&&model.set('selectedBody',id.slice('double-body:'.length))){this.stage.setChoiceValue('selectedBody',model.getString('selectedBody'));actions.refresh();}});
        this.stage.enableTimeline({seek:t=>{actions.setPaused(true);model.seek(t);this.render(model.createViewState());},
            play:()=>actions.setPaused(!model.isPaused),compareLabel:'分离曲线',clearLabel:'正则相图',
            compare:()=>{model.set('observation','separation');this.stage.refresh();this.render(model.createViewState());},
            clear:()=>{model.set('observation','phase');this.stage.refresh();this.render(model.createViewState());}});
    }
    layout(viewport: ViewportSnapshot): void { this.stage.layout(viewport); }
    render(state: DoublePendulumViewState): void {
        const custom=state.presetMatched===false;
        if(this.preset!==state.presetIndex||this.custom!==custom){this.preset=state.presetIndex;this.custom=custom;this.stage.refresh();}
        this.model.experiment.update(state,(id,value)=>this.stage.setReadout(id,value));
        const s=runtimePerformance.measure('scene:double-pendulum',()=>createDoublePendulumScene(state,this.custom?'自定义双摆':DOUBLE_PENDULUM_PRESETS[state.presetIndex].label));
        if(state.showTrail) this.stage.render(s);
        else this.stage.render({...s,shapes:s.shapes.filter(shape=>!shape.history)});
        this.stage.updateTimeline(this.model.timeline);
    }
    destroy(): void { this.alive=false;this.stage.destroy(); }
}
