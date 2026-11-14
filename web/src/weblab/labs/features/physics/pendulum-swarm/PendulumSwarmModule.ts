import { FixedStepClock } from '../../../animation/FixedStepClock';
import { body, circle, fixed, path, rod, scene, support, type ExperimentScene } from '../../../animation/ExperimentScene';
import type {
  Pausable,
  Resettable,
  Updatable,
  VisibleModuleDefinition,
} from '../../../contracts/InteractiveModule';
import { TrailBuffer } from '../../../graphics/TrailBuffer';
import { ParameterController } from '../../../parameters/ParameterController';
import type { ParameterSchema } from '../../../parameters/ParameterSchema';
import type { ViewportSnapshot } from '../../../services/ViewportService';
import { ResponsiveModule } from '../../../templates/ResponsiveModule';
import { MathExhibitStage } from '../../../ui/experiment/MathExhibitStage';
import { playbackHelp, type ParameterPresentation } from '../../../ui/experiment/ParameterPresentation';
import { parameterControls } from '../../../ui/experiment/SchemaExhibit';
import { DoublePendulumModel } from '../double-pendulum/DoublePendulumModel';

const FIXED_DT = 1 / 240;
const TRAIL_LEN = 58;
const TRAIL_SAMPLE_EVERY = 3;

const SWARM_SCHEMA: ParameterSchema = [
  { kind: 'number', key: 'pendulumCount', label: '并行摆数量', defaultValue: 24, minimum: 6, maximum: 48, step: 1, decimals: 0 },
  { kind: 'number', key: 'spreadDeg', label: '初角展开跨度', defaultValue: 1.2, minimum: 0.05, maximum: 24, step: 0.05, decimals: 2, unit: '°' },
  { kind: 'number', key: 'speed', label: '播放倍率', defaultValue: 1.5, minimum: 0.2, maximum: 4, step: 0.05, decimals: 2, unit: '×' },
  { kind: 'toggle', key: 'showTrail', label: '彩虹轨迹', defaultValue: true, onLabel: '显示', offLabel: '隐藏' },
  { kind: 'number', key: 'gravity', label: '重力加速度', defaultValue: 9.81, minimum: 1, maximum: 20, step: 0.1, decimals: 2, unit: ' m/s²' },
  { kind: 'number', key: 'lengthRatio', label: '下上杆长比', defaultValue: 1.0, minimum: 0.4, maximum: 1.5, step: 0.05, decimals: 2 },
  { kind: 'number', key: 'massRatio', label: '下上质量比', defaultValue: 1.0, minimum: 0.3, maximum: 3.0, step: 0.05, decimals: 2 },
  { kind: 'number', key: 'angle1', label: '上杆释放角', defaultValue: 130, minimum: -170, maximum: 170, step: 1, decimals: 0, unit: '°' },
  { kind: 'number', key: 'angle2', label: '下杆释放角', defaultValue: 117, minimum: -170, maximum: 170, step: 1, decimals: 0, unit: '°' },
];

const SWARM_PRESENTATION: ParameterPresentation = {
  common: ['pendulumCount', 'spreadDeg', 'speed', 'showTrail'],
  help: {
    pendulumCount: { label: '并行摆数量', hint: '同时演化的双摆个数（6~48）', rangeLabels: ['6 组', '48 组'], change: 'live' },
    spreadDeg: { label: '初角展开跨度', hint: '首尾两摆的初始夹角跨度；越小越接近同点起摆后的突然炸开', rangeLabels: ['密集同向', '大扇面'], change: 'live', color: 'cyan' },
    speed: playbackHelp,
    showTrail: { label: '彩虹丝带轨迹', hint: '显示下摆端部的色带尾迹', change: 'live' },
    gravity: { label: '重力加速度', rangeLabels: ['轻', '强'], change: 'restart' },
    lengthRatio: { label: '下/上杆长比', rangeLabels: ['短下杆', '长下杆'], change: 'restart' },
    massRatio: { label: '下/上质量比', rangeLabels: ['轻摆头', '重摆头'], change: 'restart' },
    angle1: { label: '上杆释放角度', rangeLabels: ['-170°', '170°'], change: 'restart', color: 'amber' },
    angle2: { label: '下杆释放角度', rangeLabels: ['-170°', '170°'], change: 'restart', color: 'coral' },
  },
};

const SWARM_PRESETS = [
  { label: '紧密彩虹炸开', angle1: 130, angle2: 117, spreadDeg: 1.2, gravity: 9.81, lengthRatio: 1.0, massRatio: 1.0 },
  { label: '大扇面波动', angle1: 120, angle2: 75, spreadDeg: 14, gravity: 9.81, lengthRatio: 0.95, massRatio: 1.1 },
  { label: '顶端瀑布翻转', angle1: 168, angle2: 155, spreadDeg: 0.6, gravity: 11.5, lengthRatio: 1.05, massRatio: 1.3 },
] as const;

function hslToRgba(hue: number, s: number, l: number, a: number): readonly [number, number, number, number] {
  const h = ((hue % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255), Math.round(a * 255)];
}

export class PendulumSwarmModule extends ResponsiveModule implements Updatable, Pausable, Resettable {
  protected readonly rootName = 'PendulumSwarmRoot';

  private stage: MathExhibitStage | null = null;
  private params: ParameterController | null = null;
  private readonly clock = new FixedStepClock(FIXED_DT, 120);
  private models: DoublePendulumModel[] = [];
  private trails: TrailBuffer[] = [];
  private hues: number[] = [];
  private paused = false;
  private elapsed = 0;
  private sampleCounter = 0;
  private presetIdx = 0;

  protected onMount(): void {
    const ctx = this.requireContext();
    this.params = new ParameterController(ctx.storage, 'module:pendulum-swarm:parameters-v1', SWARM_SCHEMA);
    this.stage = new MathExhibitStage(this.requireRoot());
    this.rebuildSwarm();
    this.layoutStage();
    this.renderScene();
  }

  protected onUnmount(): void {
    this.stage?.destroy();
    this.stage = null;
    this.params?.dispose();
    this.params = null;
    this.models = [];
    this.trails = [];
    this.hues = [];
  }

  protected render(viewport: ViewportSnapshot): void {
    this.layoutStage(viewport);
    this.renderScene();
  }

  update(dt: number): void {
    if (this.paused || !this.params) return;
    const steps = this.clock.advance(dt, this.params.getNumber('speed'), (step) => {
      for (const m of this.models) m.step(step);
      this.elapsed += step;
      this.sampleCounter += 1;
      if (this.sampleCounter >= TRAIL_SAMPLE_EVERY) {
        this.sampleCounter = 0;
        for (let i = 0; i < this.models.length; i++) {
          this.trails[i].push(this.models[i].positions().second);
        }
      }
    });
    if (steps > 0) this.renderScene();
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  reset(): void {
    this.rebuildSwarm();
    this.renderScene();
  }

  private layoutStage(viewport = this.requireContext().viewport.current): void {
    if (!this.stage || !this.params) return;
    const params = this.params;
    const controls = [
      {
        kind: 'choice' as const,
        id: 'SwarmPreset',
        label: '释放构型',
        hint: '选择群摆的初始倾角与展开跨度',
        value: String(this.presetIdx),
        options: SWARM_PRESETS.map((p, idx) => ({ value: String(idx), label: p.label })),
        onChange: (value: string) => {
          const idx = Math.max(0, Math.min(SWARM_PRESETS.length - 1, Number(value) || 0));
          const preset = SWARM_PRESETS[idx];
          this.presetIdx = idx;
          params.set('angle1', preset.angle1);
          params.set('angle2', preset.angle2);
          params.set('spreadDeg', preset.spreadDeg);
          params.set('gravity', preset.gravity);
          params.set('lengthRatio', preset.lengthRatio);
          params.set('massRatio', preset.massRatio);
          this.rebuildSwarm();
          this.layoutStage();
          this.renderScene();
        },
      },
      ...parameterControls(
        SWARM_SCHEMA,
        params,
        (key) => {
          if (key === 'speed' || key === 'showTrail') {
            this.renderScene();
            return;
          }
          this.rebuildSwarm();
          this.renderScene();
        },
        SWARM_PRESENTATION,
      ),
    ];

    this.stage.layout(
      viewport,
      {
        title: '双摆彩虹波阵 · 初态敏感的多体发散',
        subtitle: '6~48 组同参数双摆以极微小初始角差同时释放，观察相干波阵逐渐撕裂成混沌丝带。',
        readout: '阵列规模',
        compactPlotAspect: 1.4,
        steps: [
          { title: '同相干齐射', description: '所有双摆的质量、杆长与重力完全相同，仅上杆起始角度均匀微差。起初几乎叠成一束同步摆动。' },
          { title: '李雅普诺夫指数发散', description: '经历数次翻转后，微小初差被指数放大，各色摆头先后失步，展现出色彩渐变的丝带涌动。' },
          { title: '紧凑摆球比例', description: '这里专注于宏观群体波浪形态，不对单个双摆叠加过大的能量箭头与庞杂辅助线。' },
        ],
      },
      controls,
    );
  }

  private rebuildSwarm(): void {
    if (!this.params) return;
    const count = Math.max(6, Math.min(48, Math.round(this.params.getNumber('pendulumCount'))));
    const spreadRad = (this.params.getNumber('spreadDeg') * Math.PI) / 180;
    const l2 = this.params.getNumber('lengthRatio');
    const m2 = this.params.getNumber('massRatio');
    const g = this.params.getNumber('gravity');
    const a1 = (this.params.getNumber('angle1') * Math.PI) / 180;
    const a2 = (this.params.getNumber('angle2') * Math.PI) / 180;

    this.models = [];
    this.trails = [];
    this.hues = [];
    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) : 0.5;
      const offset = (frac - 0.5) * spreadRad;
      const model = new DoublePendulumModel({ gravity: g, mass1: 1, mass2: m2, length1: 1, length2: l2 });
      model.reset({ theta1: a1 + offset, theta2: a2 + offset * 0.4, omega1: 0, omega2: 0 });
      const trail = new TrailBuffer(TRAIL_LEN);
      trail.push(model.positions().second);
      this.models.push(model);
      this.trails.push(trail);
      this.hues.push(Math.round(frac * 280));
    }
    this.clock.reset();
    this.elapsed = 0;
    this.sampleCounter = 0;
  }

  private renderScene(): void {
    if (!this.stage || !this.params) return;
    const l2 = this.params.getNumber('lengthRatio');
    const showTrail = this.params.getBoolean('showTrail');
    const reach = 1 + l2 + 0.14;
    const s = scene(
      '双摆彩虹波阵',
      `${this.models.length} 组 RK4 独立双摆 · Δθ = ${this.params.getNumber('spreadDeg').toFixed(2)}°`,
      '所有摆同刻释放，细杆与小摆球展现纯粹的多体混沌发散；拖动「初角展开跨度」与「并行摆数量」实时重建阵列。',
      [-reach, reach, -reach, reach],
    );
    const pivot = { x: 0, y: 0 };
    circle(s, pivot, 1 + l2, 'grid', 0.35);
    support(s, { x: -0.6, y: 0.28 }, { x: 0.6, y: 0.28 });
    rod(s, { x: 0, y: 0.28 }, pivot);

    for (let i = 0; i < this.models.length; i++) {
      const pos = this.models[i].positions();
      const hue = this.hues[i];
      if (showTrail) {
        const pts = this.trails[i].values;
        if (pts.length > 1) {
          s.shapes.push({
            kind: 'path',
            points: [...pts],
            color: hslToRgba(hue, 0.92, 0.62, 0.52),
            width: 1.5,
            history: true,
          });
        }
      }
      s.shapes.push({
        kind: 'path',
        points: [pivot, pos.first, pos.second],
        color: hslToRgba(hue, 0.85, 0.65, 0.34),
        width: 1.15,
      });
      s.shapes.push({
        kind: 'body',
        points: [pos.first],
        radius: 0.024,
        color: hslToRgba(hue, 0.9, 0.66, 0.72),
      });
      s.shapes.push({
        kind: 'body',
        points: [pos.second],
        radius: 0.036,
        color: hslToRgba(hue, 0.95, 0.68, 0.95),
      });
    }
    body(s, pivot, 0.035, 'white');
    s.readouts = [
      { label: '并行摆数', value: `${this.models.length} 组` },
      { label: '初始跨度', value: `${fixed(this.params.getNumber('spreadDeg'), 2)}°` },
      { label: '演化时间', value: `${fixed(this.elapsed, 2)} s` },
      { label: '积分步长', value: '1 / 240 s' },
    ];
    this.stage.render(s);
  }
}

export const pendulumSwarmDefinition: VisibleModuleDefinition = {
  id: 'pendulum-swarm',
  title: '双摆彩虹波阵',
  description: '几十组相近初态的双摆并行演化，以小摆球和丝带轨迹呈现混沌展开。',
  category: 'physics',
  labId: 'physics',
  catalog: { subtitle: '6~48 组彩虹双摆齐射，直观对比初态敏感性' },
  order: 7,
  status: 'ready',
  capabilities: ['pause', 'reset'],
  tags: ['chaos', 'double-pendulum', 'swarm'],
  create: () => new PendulumSwarmModule(),
};
