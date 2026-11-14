import { diskEnergy } from '../../animation/BilliardsWorld';
import { BoundaryWeaveModel, COLLISION_PRESETS, WEAVE_PRESETS } from '../../animation/BoundaryWeaveModel';
import { body, circle, fixed, path, polygon, scene, vector, type ExperimentScene, type Ink } from '../../animation/ExperimentScene';
import { FixedStepClock } from '../../animation/FixedStepClock';
import { runtimePerformance } from '../../animation/PerformanceLedger';
import type { Pausable, Resettable, Updatable } from '../../contracts/InteractiveModule';
import { ConditionLibrary } from '../../parameters/ConditionLibrary';
import type { ViewportSnapshot } from '../../services/ViewportService';
import { textFileExchange } from '../../services/TextFileExchange';
import { ResponsiveModule } from '../../templates/ResponsiveModule';
import { annularPartition } from '../../ui/experiment/AnnularPartition';
import { conditionControls } from '../../ui/experiment/ConditionControls';
import type { TimelineActions } from '../../ui/experiment/EventTimeline';
import type { ExhibitControl } from '../../ui/experiment/ExhibitControls';
import { exhibitPalette } from '../../ui/experiment/ExhibitLightField';
import { MathExhibitStage } from '../../ui/experiment/MathExhibitStage';
import { playbackHelp } from '../../ui/experiment/ParameterPresentation';
import { taskControls } from '../../ui/experiment/TaskControls';
import { arenaConditionSchema, arenaTasks } from './ArenaConditions';
import {
  arenaBallName,
  arenaBodyDescription,
  arenaContactDescription,
  arenaInquiryScene,
  arenaReferenceOptions,
  CollisionArenaSession,
} from './CollisionArenaInquiry';

const DISK_INKS: readonly Ink[] = ['coral', 'cyan', 'amber', 'purple', 'white', 'muted'];

export class ArenaModule extends ResponsiveModule implements Updatable, Pausable, Resettable {
  protected readonly rootName = 'ChaoticArena';
  private weaveModel: BoundaryWeaveModel;
  private readonly physics: CollisionArenaSession | null;
  private readonly clock = new FixedStepClock(1 / 120, 120);
  private readonly files = textFileExchange;
  private stage: MathExhibitStage | null = null;
  private weavePaused = false;
  private weaveSpeed = 1.5;
  private weaveTrails = false;
  private alive = false;
  private mountEpoch = 0;
  private selectedThread = -1;
  private eventOffset = 0;
  private conditions: ConditionLibrary | null = null;
  private notice = '';
  private readonly tasks: ReturnType<typeof arenaTasks>;

  constructor(private readonly weaving: boolean) {
    super();
    this.weaveModel = new BoundaryWeaveModel(weaving);
    this.physics = weaving ? null : new CollisionArenaSession(this.weaveModel);
    this.weaveTrails = !weaving;
    this.tasks = arenaTasks(weaving);
  }

  private get model(): BoundaryWeaveModel {
    return this.physics?.model ?? this.weaveModel;
  }
  private set model(next: BoundaryWeaveModel) {
    if (this.physics) this.physics.replace(next);
    else this.weaveModel = next;
  }
  private get paused(): boolean {
    return this.physics?.paused ?? this.weavePaused;
  }
  private set paused(v: boolean) {
    if (this.physics) this.physics.paused = v;
    else this.weavePaused = v;
  }
  private get speed(): number {
    return this.physics?.speed ?? this.weaveSpeed;
  }
  private set speed(v: number) {
    if (this.physics) this.physics.speed = v;
    else this.weaveSpeed = v;
  }
  private get trails(): boolean {
    return this.physics?.trails ?? this.weaveTrails;
  }
  private set trails(v: boolean) {
    if (this.physics) this.physics.trails = v;
    else this.weaveTrails = v;
  }

  protected onMount(): void {
    this.alive = true;
    this.mountEpoch++;
    this.physics?.activate();
    this.conditions = new ConditionLibrary(
      this.requireContext().storage,
      `module:${this.weaving ? 'boundary-weave' : 'collision-arena'}:conditions-v1`,
      arenaConditionSchema,
    );
  }

  protected onUnmount(): void {
    this.alive = false;
    this.mountEpoch++;
    this.physics?.dispose();
    this.stage?.destroy();
    this.stage = null;
    this.conditions = null;
  }

  pause(): void {
    this.paused = true;
    if (this.alive) this.paint();
  }

  resume(): void {
    this.paused = false;
    if (this.alive) this.paint();
  }

  reset(): void {
    if (this.physics) {
      this.physics.reset();
      this.render(this.requireContext().viewport.current);
    } else {
      this.replace(this.model.preset, true);
    }
  }

  update(dt: number): void {
    const label = `model:${this.weaving ? 'boundary-weave' : 'collision-arena'}`;
    if (
      this.alive &&
      !this.paused &&
      runtimePerformance.measure(label, () =>
        this.physics ? this.physics.update(dt) : this.clock.advance(dt, this.speed, (h) => this.model.advance(h)),
      )
    ) {
      this.paint();
    }
  }

  protected render(viewport: ViewportSnapshot): void {
    const epoch = this.mountEpoch;
    const active = (): boolean => this.alive && this.mountEpoch === epoch;
    this.stage ??= new MathExhibitStage(this.requireRoot());
    const timeline: TimelineActions | undefined = this.physics
      ? {
          seek: (t: number) => {
            if (!active()) return;
            this.requireContext().setPaused?.(true);
            this.physics!.seek(t);
            this.paint();
          },
          play: () => {
            if (!active()) return;
            const paused = !this.paused;
            this.requireContext().setPaused?.(paused);
            this.paused = paused;
            this.paint();
          },
          compareLabel: '接触快照',
          clearLabel: '仅当前球',
          compare: () => {
            if (!active()) return;
            this.physics!.showContact = true;
            this.stage?.setToggleValue('ArenaShowContact', true);
            this.paint();
          },
          clear: () => {
            if (!active()) return;
            this.physics!.showContact = false;
            this.stage?.setToggleValue('ArenaShowContact', false);
            this.paint();
          },
        }
      : undefined;

    const inquiry = this.physicsControls();
    const variantLabels = this.weaving
      ? ['三色夺线', '五色交织', '固定障碍']
      : COLLISION_PRESETS.map((_, index) => ['纯圆壁', '固定障碍', '密集碰撞'][index]);

    const controls: ExhibitControl[] = [
      {
        kind: 'choice',
        id: 'ArenaMode',
        label: '场域构型',
        value: String(this.model.preset),
        options: variantLabels.map((label, index) => ({ value: String(index), label })),
        onChange: (v) => {
          if (active()) this.replace(Number(v));
        },
      },
      ...inquiry.slice(0, 1),
      this.weaving
        ? {
            kind: 'slider',
            id: 'ExhibitPopulation',
            label: '圆周接线点',
            hint: '增加固定锚点，让抢线图案更细密',
            rangeLabels: ['稀疏接线', '密集接线'],
            change: 'live',
            min: 64,
            max: 192,
            step: 16,
            digits: 0,
            value: this.model.threads.length,
            onChange: (value) => {
              if (!active()) return;
              this.model.setAnchorCount(value);
              this.selectedThread = Math.min(this.selectedThread, this.model.threads.length - 1);
              this.paint();
            },
          }
        : {
            kind: 'slider',
            id: 'ExhibitPopulation',
            label: '小球数量',
            hint: '重新生成小球；越多碰撞越频繁',
            rangeLabels: ['稀疏', '密集'],
            change: 'restart',
            min: 3,
            max: 18,
            step: 1,
            digits: 0,
            value: this.model.world.disks.length,
            onChange: (value) => {
              if (!active() || value === this.model.world.disks.length) return;
              this.model = new BoundaryWeaveModel(false, this.model.preset, 128, value);
              this.clock.reset();
              this.stage?.setChoiceValue('ArenaReference', 'free');
              this.stage?.setChoiceValue('ArenaSelectedBall', '0');
              this.paint();
            },
          },
      {
        ...playbackHelp,
        kind: 'slider',
        id: 'ExhibitSpeed',
        label: '播放倍率',
        value: this.speed,
        min: 0.25,
        max: 4,
        step: 0.25,
        unit: '×',
        onChange: (speed) => {
          if (active()) this.speed = speed;
        },
      },
      {
        kind: 'toggle',
        id: 'ExhibitTrails',
        label: '运动轨迹',
        hint: '只改变路径显示，碰撞与接线规则不变',
        value: this.trails,
        onChange: (trails) => {
          if (active()) {
            this.trails = trails;
            this.paint();
          }
        },
      },
      ...inquiry.slice(1),
      ...(this.weaving
        ? ([
            {
              kind: 'action',
              id: 'InspectLastTransfer',
              label: '追踪最近一次夺线',
              onPress: () => {
                if (!active()) return;
                this.selectedThread = this.model.transferHistory[this.model.transferHistory.length - 1]?.thread ?? 0;
                this.eventOffset = 0;
                this.render(this.requireContext().viewport.current);
              },
            },
            {
              kind: 'slider',
              id: 'SelectedThread',
              label: '选中的固定锚点',
              value: Math.max(0, this.selectedThread),
              min: 0,
              max: this.model.threads.length - 1,
              step: 1,
              digits: 0,
              onChange: (v) => {
                if (!active()) return;
                this.selectedThread = Math.round(v);
                this.eventOffset = 0;
                this.paint();
              },
            },
            {
              kind: 'slider',
              id: 'TransferHistoryIndex',
              label: '该锚点历史 · 从最近倒数',
              hint: '只在最近 48 次总事件中检索该锚点；超出时明确无记录，不伪造快照',
              value: this.eventOffset,
              min: 0,
              max: 47,
              step: 1,
              digits: 0,
              advanced: true,
              onChange: (v) => {
                if (!active()) return;
                this.eventOffset = Math.round(v);
                this.paint();
              },
            },
            {
              kind: 'action',
              id: 'ClearTransferFocus',
              label: '恢复整体观察',
              onPress: () => {
                if (active()) {
                  this.selectedThread = -1;
                  this.paint();
                }
              },
            },
          ] as ExhibitControl[])
        : []),
      {
        kind: 'readout',
        id: 'ArenaInspection',
        label: this.weaving ? '实际归属与接触' : '最近接触与能量',
        multiline: true,
      },
      ...taskControls(
        this.tasks,
        () => {
          if (active()) this.render(this.requireContext().viewport.current);
        },
        active,
      ),
      ...conditionControls(this.conditions!, {
        description: '保存当前球位置、速度与接线归属作为新初态；恢复时清空旧历史并暂停，不冒充回放',
        files: this.files,
        isAlive: active,
        capture: () => ({
          values: {
            preset: this.model.preset,
            anchors: this.model.threads.length,
            count: this.model.world.disks.length,
            speed: this.speed,
            trails: this.trails,
          },
          extra: this.model.saveCondition(),
        }),
        apply: (saved) => {
          const v = saved.values;
          const next = new BoundaryWeaveModel(
            this.weaving,
            Number(v.preset),
            Number(v.anchors),
            Number(v.count),
          );
          if (!next.restoreCondition(saved.extra)) throw new Error('球布局或接线条件无效，保留当前实验');
          this.model = next;
          this.speed = Number(v.speed);
          this.trails = v.trails === true;
          this.clock.reset();
          this.selectedThread = -1;
          this.eventOffset = 0;
          this.paused = true;
          this.requireContext().setPaused?.(true);
          this.notice = '已恢复为新初态；历史与碰撞计数从零开始';
          this.render(this.requireContext().viewport.current);
        },
        refresh: () => this.render(this.requireContext().viewport.current),
        notify: (message) => {
          this.notice = message;
          this.paint();
        },
      }),
      { kind: 'readout', id: 'ArenaNotice', label: '本机方案状态', advanced: true, multiline: true },
      {
        kind: 'note',
        id: 'RuntimePerformance',
        label: '运行采样 · 打开时快照',
        advanced: true,
        body: runtimePerformance.describe(),
      },
    ];

    this.stage.layout(
      viewport,
      {
        title: this.weaving ? '圆域连线场 · 夺线演化几何' : '圆域碰撞 · 弹性硬球接触与动量审计',
        subtitle: this.weaving
          ? '圆周锚点固定，小球持续运动；触线让接线归属发生改变。'
          : '真实硬球接触；等质量斜碰、轻重球换能与完整原格回看。',
        readout: this.weaving ? '连线统计' : '能量与接触',
        steps: this.weaving
          ? [
              {
                title: '固定色环就是接线归属图',
                description:
                  '内侧细色环的每个扇段对应一个固定锚点，颜色与所属小球相同。球触碰实际绘制的曲线后该段换色，锚点不会随球或相机移动。',
              },
              {
                title: '视觉夺线不改变碰撞力学',
                description:
                  '底部显示累计夺线次数、模型时间和相对初始动能误差。线只改变归属、不施力；完全弹性碰撞也不等于平均分配能量。',
              },
              {
                title: '改变密度，观察长期演化',
                description:
                  '圆周接线点可从 64 调到 192，密度改变会即时重分接线，但不重开小球运动。切换三色、五色或障碍构型才重建初态。',
              },
            ]
          : [
              {
                title: '从箭头读懂一次碰撞',
                description:
                  '小球箭头表示当前速度，白色短线标出最近接触的法向。冲量只沿法向作用，斜碰撞保留切向速度。',
              },
              {
                title: '动能怎样在颜色之间转移',
                description:
                  '圆周外环按各球动能占比着色。某球变慢时其色段缩小，其他色段增长；完全弹性不等于均分能量。',
              },
              {
                title: '改变边界，比较长期演化',
                description:
                  '圆壁与固定障碍反射只改变方向，不改变撞壁那一球的速率；球—球接触才交换动能。',
              },
            ],
      },
      controls,
      timeline,
    );
    this.paint();
  }

  private replace(index: number, preserveCount = false): void {
    this.model = new BoundaryWeaveModel(
      this.weaving,
      index,
      this.model.threads.length,
      preserveCount ? this.model.world.disks.length : undefined,
    );
    this.selectedThread = -1;
    this.eventOffset = 0;
    this.clock.reset();
    this.render(this.requireContext().viewport.current);
  }

  private physicsControls(): ExhibitControl[] {
    const s = this.physics;
    if (!s) return [];
    const epoch = this.mountEpoch;
    const active = (): boolean => this.alive && this.mountEpoch === epoch;
    const repaint = (): void => {
      if (active()) this.paint();
    };
    return [
      {
        kind: 'choice',
        id: 'ArenaReference',
        label: '参考初态 · 从真实第一次接触开始',
        hint: '选择后重开并暂停；点击运行后自行演化。重置回到同一参考初态。',
        change: 'restart',
        value: s.reference,
        options: arenaReferenceOptions,
        onChange: (id) => {
          if (!active()) return;
          s.selectReference(id);
          this.requireContext().setPaused?.(true);
          this.render(this.requireContext().viewport.current);
        },
      },
      {
        kind: 'choice',
        id: 'ArenaSelectedBall',
        label: '观察当前球',
        hint: '改变球数后可点选；细环不改变力学',
        value: String(s.selectedBall),
        options: s.model.world.disks.map((_, i) => ({ value: String(i), label: arenaBallName(s.model, i) })),
        advanced: true,
        onChange: (id) => {
          if (!active()) return;
          const i = Number(id);
          if (Number.isInteger(i) && i >= 0 && i < s.model.world.disks.length) s.selectBall(i);
          else {
            this.notice = '该球不在当前数量中';
            this.stage?.setChoiceValue('ArenaSelectedBall', String(s.selectedBall));
          }
          this.paint();
        },
      },
      { kind: 'readout', id: 'ArenaBodyInspection', label: '当前球的质量、速度与动能', fullWidth: true, multiline: true },
      {
        kind: 'toggle',
        id: 'ArenaShowContact',
        label: '保留所选接触快照',
        hint: '紫色空心点和箭头属于旧时刻，不是当前球',
        value: s.showContact,
        onChange: (v) => {
          if (active()) {
            s.showContact = v;
            repaint();
          }
        },
      },
      {
        kind: 'action',
        id: 'ArenaRefreshContacts',
        label: '暂停并更新具名接触列表',
        onPress: () => {
          if (active()) {
            this.requireContext().setPaused?.(true);
            s.paused = true;
            this.render(this.requireContext().viewport.current);
          }
        },
      },
      {
        kind: 'choice',
        id: 'ArenaContact',
        label: '检查真实接触 · 只改变观察',
        value: s.contact === null ? 'latest' : String(s.contact),
        options: s.contactOptions,
        onChange: (id) => {
          if (active()) {
            s.selectContact(id);
            s.showContact = true;
            this.stage?.setToggleValue('ArenaShowContact', true);
            this.paint();
          }
        },
      },
      { kind: 'readout', id: 'ArenaContactInspection', label: '碰前、碰后与接触账本', fullWidth: true, multiline: true },
    ];
  }

  private paint(): void {
    const m = this.model;
    const w = m.world;
    const error = diskEnergy(w.disks) / w.initialEnergy - 1;
    const out = runtimePerformance.measure(
      `scene:${this.weaving ? 'boundary-weave' : 'collision-arena'}`,
      () => this.buildScene(),
    );
    this.stage?.render(out);

    const e = [...m.transferHistory].reverse().filter((ev) => ev.thread === this.selectedThread)[this.eventOffset];
    this.stage?.setReadout(
      'ArenaInspection',
      this.weaving
        ? `各色归属 ${m.ownershipCounts().join(' / ')}，总数 ${m.threads.length}。${
            this.selectedThread < 0
              ? '选择固定锚点以核对历史。'
              : e
                ? `锚点 ${e.thread + 1}，t=${e.time.toFixed(4)}：接触距离 ${e.distance.toFixed(5)} ≤ r=${e.radius.toFixed(5)}。`
                : '该锚点在所选历史序号没有记录。'
          }`
        : `真实接触 ${w.collisions} 次；ΔE/E₀=${error.toExponential(3)}；最近事件 ${
            w.lastImpact?.pair ? '球—球' : w.lastImpact ? '固定边界' : '尚无'
          }。`,
    );
    if (this.physics) {
      this.stage?.setReadout('ArenaBodyInspection', arenaBodyDescription(this.physics));
      this.stage?.setReadout('ArenaContactInspection', arenaContactDescription(this.physics));
      this.stage?.updateTimeline(this.physics.timeline);
    }
    this.tasks.evaluate(m);
    this.stage?.setReadout('ExperimentTaskResult', this.tasks.summary());
    this.stage?.setReadout('ArenaNotice', this.notice || '仅本机保存；构型与回放分开');
  }

  private buildScene(): ExperimentScene {
    const m = this.model;
    const w = m.world;
    const r = w.radius + 0.35;
    const out = scene(
      this.weaving ? WEAVE_PRESETS[m.preset] : COLLISION_PRESETS[m.preset],
      this.weaving
        ? `anchors=${m.threads.length} · transfers=${m.transfers}`
        : `collisions=${w.collisions} · t=${fixed(w.time, 2)} s`,
      this.weaving
        ? '小球触及弧线后夺取圆周固定锚点连线；弦本身不施力。'
        : '完全弹性硬球接触；外环各色段面积对应各球当前动能占比。',
      [-r, r, -r, r],
    );

    circle(out, { x: 0, y: 0 }, w.radius, 'white', 0.8);

    const ringParts = this.weaving
      ? m.threads.map((t) => ({ value: 1, ink: DISK_INKS[w.disks[t.owner]?.ink ?? 0] }))
      : w.disks.map((b) => ({ value: diskEnergy([b]), ink: DISK_INKS[b.ink % DISK_INKS.length] }));
    const ringRef = this.weaving ? m.threads.length : Math.max(1e-9, w.initialEnergy);
    for (const seg of annularPartition({ x: 0, y: 0 }, w.radius + 0.16, 0.08, ringParts, ringRef)) {
      if (seg.points.length >= 3) polygon(out, seg.points, seg.ink, 0.75);
    }

    for (const bumper of w.bumpers) {
      circle(out, bumper, bumper.radius, 'white', 0.85);
      body(out, bumper, bumper.radius * 0.25, 'muted');
    }

    if (this.trails) {
      m.trails.forEach((trail, idx) => {
        if (trail.length > 1) {
          const b = w.disks[idx];
          const rgb = exhibitPalette[b.ink % exhibitPalette.length];
          out.shapes.push({
            kind: 'path',
            points: trail,
            color: [rgb[0], rgb[1], rgb[2], 125],
            width: 1.5,
            history: true,
          });
        }
      });
    }

    if (this.weaving) {
      m.curves.forEach((curve, idx) => {
        const owner = m.threads[idx].owner;
        const b = w.disks[owner];
        const rgb = exhibitPalette[b.ink % exhibitPalette.length];
        const highlighted = idx === this.selectedThread;
        out.shapes.push({
          kind: 'path',
          points: curve,
          color: [rgb[0], rgb[1], rgb[2], highlighted ? 245 : 130],
          width: highlighted ? 2.6 : 1.15,
        });
      });
    }

    w.disks.forEach((b) => {
      const rgb = exhibitPalette[b.ink % exhibitPalette.length];
      out.shapes.push({
        kind: 'body',
        points: [{ x: b.x, y: b.y }],
        radius: b.radius,
        color: [rgb[0], rgb[1], rgb[2], 245],
      });
      if (!this.weaving) {
        vector(
          out,
          { x: b.x, y: b.y },
          { x: b.x + b.vx * 0.22, y: b.y + b.vy * 0.22 },
          DISK_INKS[b.ink % DISK_INKS.length],
          0.75,
        );
      }
    });

    if (this.physics) {
      const overlay = arenaInquiryScene(this.physics, out.bounds);
      out.shapes.push(...overlay.shapes);
    } else if (this.selectedThread >= 0 && m.threads[this.selectedThread]) {
      const anchor = m.threads[this.selectedThread].anchor;
      circle(out, anchor, 0.14, 'amber', 0.95);
    }

    const energy = diskEnergy(w.disks);
    out.readouts = [
      { label: 'Model time', value: `${fixed(w.time, 2)} s` },
      { label: 'Collisions', value: String(w.collisions) },
      ...(this.weaving ? [{ label: 'Transfers', value: String(m.transfers) }] : []),
      { label: 'Energy drift', value: `${((energy / w.initialEnergy - 1) * 100).toExponential(2)} %` },
    ];
    return out;
  }
}
