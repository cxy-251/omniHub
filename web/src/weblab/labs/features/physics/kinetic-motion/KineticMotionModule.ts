import { playbackDelta } from '../../../animation/FixedStepClock';
import type { Pausable, Resettable, Updatable } from '../../../contracts/InteractiveModule';
import type { ViewportSnapshot } from '../../../services/ViewportService';
import { ResponsiveModule } from '../../../templates/ResponsiveModule';
import { MathExhibitStage } from '../../../ui/experiment/MathExhibitStage';
import type { ExhibitControl } from '../../../ui/experiment/ExhibitControls';
import { MechanicsModel, mechanicsParameter, mechanicsVariants, type MechanicsFamilyId } from './MechanicsModel';
import { mechanicsScene } from './MechanicsScenes';
import { mechanicsPresentations } from './MechanicsPresentation';
import { mechanicsControlGuide } from './MechanicsControlGuide';
import { playbackHelp } from '../../../ui/experiment/ParameterPresentation';
export type { MechanicsFamilyId } from './MechanicsModel';

/** Retained compatibility class. Current definitions and collection tabs use MechanicsSpecs + SimulationExhibitModule. */
export class KineticMotionModule extends ResponsiveModule implements Updatable, Pausable, Resettable {
    protected readonly rootName: string;
    private model: MechanicsModel;
    private paused = false;
    private speed = 1.5;
    private trails = true;
    private accumulator = 0;
    private view: MathExhibitStage | null = null;
    constructor(private readonly familyId: MechanicsFamilyId,
        private readonly options: { variant?: number; standalone?: boolean } = {}) {
        super(); this.rootName = `Mechanics:${familyId}`; this.model = new MechanicsModel(familyId, options.variant ?? 0);
    }
    update(dt: number): void {
        if (this.paused) return;
        const delta = playbackDelta(dt); this.model.advance(delta * this.speed); this.accumulator += delta;
        if (this.accumulator >= 1 / 60) { this.accumulator %= 1 / 60; this.paint(); }
    }
    pause(): void { this.paused = true; } resume(): void { this.paused = false; }
    reset(): void { this.model.reset(); this.paint(); }
    protected onMount(): void {}
    protected onUnmount(): void { this.view?.destroy(); this.view = null; }
    protected render(viewport: ViewportSnapshot): void {
        const standalone = this.options.standalone !== false;
        this.view ??= new MathExhibitStage(this.requireRoot());
        const parameter = mechanicsParameter(this.familyId, this.model.variant);
        const presentation = mechanicsPresentations[this.familyId][this.model.variant];
        const bounds=mechanicsScene(this.model).bounds;
        const controls: ExhibitControl[] = [
            ...(standalone
                ? [{
                    kind: 'choice' as const,
                    id: 'MechanicsSubTab',
                    label: '演示场景',
                    value: String(this.model.variant),
                    options: mechanicsVariants[this.familyId].map((label, i) => ({ value: String(i), label })),
                    onChange: (value: string) => {
                        this.model = new MechanicsModel(this.familyId, Number(value));
                        this.render(this.requireContext().viewport.current);
                    },
                }]
                : []),
            { ...mechanicsControlGuide(this.familyId,this.model.variant),kind: 'slider', id: 'PhysicalParameter', min: parameter.min, max: parameter.max,
                value: this.model.parameter, digits: parameter.digits, step: parameter.step, unit: parameter.unit,
                onChange: value => { this.model.setParameter(value); this.paint(); } },
            { ...playbackHelp,kind: 'slider', id: 'PlaybackSpeed', label:'播放倍率', min: 0.25, max: 4,
                value: this.speed, digits: 2, unit: '×', onChange: value => { this.speed = value; } },
            { kind: 'toggle', id: 'MotionHistory', label: '运动轨迹', hint:'只控制历史路径的显示，不改运动',value: this.trails,
                onChange: value => { this.trails = value; this.paint(); } },
            { kind: 'readout', id: 'measurement', label: presentation.readout,hint:'与当前画面同步的测量值' },
        ];
        this.view.layout(viewport, { ...presentation, observationFirst:true,explanationStepHeight:120,
            compactDetail:true,compactPlotAspect:Math.max(this.familyId==='kinetic-tracks'?1.9:1.55,(bounds[1]-bounds[0])/(bounds[3]-bounds[2])) }, controls);
        this.paint();
    }
    private paint(): void {
        const scene = mechanicsScene(this.model);
        scene.readouts.push({ label: 'Simulation time', value: `${this.model.time.toFixed(2)} s` });
        if (!this.trails) scene.shapes = scene.shapes.filter(shape => !shape.history);
        this.view?.render(scene);
    }
}
