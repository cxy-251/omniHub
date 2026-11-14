import { useEffect, useState } from 'react';
import { button, chip, primaryButton } from '../../../../ui';
import { visibleControls, type ControlMode } from './ControlShelfLayout';
import { timelineStatus } from './EventTimeline';
import type { ExhibitControl } from './ExhibitControls';
import { ExperimentCanvas } from './ExperimentCanvas';
import type { ExhibitStageSnapshot, MathExhibitStage } from './MathExhibitStage';

const ACCENT_TEXT: Record<'cyan' | 'amber' | 'coral' | 'purple', string> = {
  cyan: 'text-sky-300',
  amber: 'text-amber-300',
  coral: 'text-orange-300',
  purple: 'text-violet-300',
};

function ControlCard({
  control,
  choiceOverrides,
  toggleOverrides,
  readoutValues,
}: {
  control: ExhibitControl;
  choiceOverrides: Readonly<Record<string, string>>;
  toggleOverrides: Readonly<Record<string, boolean>>;
  readoutValues: Readonly<Record<string, string>>;
}) {
  const accentClass = ACCENT_TEXT[control.color ?? 'cyan'];
  const hint =
    control.change === 'restart'
      ? `重开 · ${control.hint ?? '改变初始条件'}`
      : control.hint ?? '调整后实时生效';

  const spanClass =
    control.kind === 'note' || control.fullWidth
      ? 'col-span-full'
      : control.kind === 'choice'
        ? 'sm:col-span-2'
        : '';

  if (control.kind === 'slider') {
    const [draft, setDraft] = useState(control.value);
    useEffect(() => setDraft(control.value), [control.value]);
    const fmt = control.format ?? ((v: number) => `${v.toFixed(control.digits ?? 2)}${control.unit ?? ''}`);
    const range = control.rangeLabels ?? [String(control.min), String(control.max)];
    return (
      <div className={`rounded-lg border border-line bg-background/60 p-2.5 ${spanClass}`}>
        <div className="flex items-baseline justify-between gap-2">
          <span className={`text-xs font-medium ${accentClass}`}>{control.label}</span>
          <span className={`font-mono text-xs ${accentClass}`}>{fmt(draft)}</span>
        </div>
        <p className="mt-0.5 text-[11px] text-muted">{hint}</p>
        <input
          type="range"
          className="mt-2 w-full accent-sky-400"
          min={control.min}
          max={control.max}
          step={control.step ?? (control.max - control.min) / 200}
          value={draft}
          onChange={(e) => {
            const v = Number(e.target.value);
            setDraft(v);
            control.onChange(v);
          }}
        />
        <div className="flex justify-between text-[10px] text-muted">
          <span>{range[0]}</span>
          <span>{range[1]}</span>
        </div>
      </div>
    );
  }

  if (control.kind === 'toggle') {
    const val = toggleOverrides[control.id] ?? control.value;
    return (
      <div className={`rounded-lg border border-line bg-background/60 p-2.5 ${spanClass}`}>
        <label className="flex cursor-pointer items-center justify-between gap-2">
          <div>
            <div className={`text-xs font-medium ${accentClass}`}>{control.label}</div>
            <div className="mt-0.5 text-[11px] text-muted">{hint}</div>
          </div>
          <input
            type="checkbox"
            className="h-4 w-4 accent-sky-400"
            checked={val}
            onChange={(e) => control.onChange(e.target.checked)}
          />
        </label>
      </div>
    );
  }

  if (control.kind === 'choice') {
    const current = choiceOverrides[control.id] ?? control.value;
    const optionHint = control.optionHints?.[current];
    return (
      <div className={`rounded-lg border border-line bg-background/60 p-2.5 ${spanClass}`}>
        <div className={`text-xs font-medium ${accentClass}`}>{control.label}</div>
        <p className="mt-0.5 text-[11px] text-muted">{optionHint ?? hint}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {control.options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={chip(current === opt.value)}
              onClick={() => control.onChange(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (control.kind === 'action') {
    return (
      <div className={`flex flex-col justify-between rounded-lg border border-line bg-background/60 p-2.5 ${spanClass}`}>
        <div>
          <div className={`text-xs font-medium ${accentClass}`}>{control.label}</div>
          <p className="mt-0.5 text-[11px] text-muted">{hint}</p>
        </div>
        <button type="button" className={`${button} mt-2 text-xs`} onClick={() => control.onPress()}>
          {control.label}
        </button>
      </div>
    );
  }

  if (control.kind === 'text') {
    const [val, setVal] = useState(control.value);
    useEffect(() => setVal(control.value), [control.value]);
    return (
      <div className={`rounded-lg border border-line bg-background/60 p-2.5 ${spanClass}`}>
        <div className={`text-xs font-medium ${accentClass}`}>{control.label}</div>
        <p className="mt-0.5 text-[11px] text-muted">{hint}</p>
        <input
          type="text"
          maxLength={control.maximum ?? 80}
          className="mt-1.5 w-full rounded border border-line bg-background px-2.5 py-1 text-xs"
          value={val}
          onChange={(e) => setVal(e.target.value)}
          onBlur={() => {
            if (val !== control.value) control.onChange(val);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') control.onChange(val);
          }}
        />
      </div>
    );
  }

  if (control.kind === 'readout') {
    const text = readoutValues[control.id] ?? '—';
    return (
      <div className={`rounded-lg border border-line bg-background/60 p-2.5 ${spanClass}`}>
        <div className={`text-xs font-medium ${accentClass}`}>{control.label}</div>
        <div className="mt-1 whitespace-pre-wrap font-mono text-xs text-slate-200">{text}</div>
      </div>
    );
  }

  return (
    <div className={`rounded-lg border border-line bg-background/60 p-2.5 ${spanClass}`}>
      <div className={`text-xs font-medium ${accentClass}`}>{control.label}</div>
      <p className="mt-1 whitespace-pre-wrap text-xs text-muted">{control.body}</p>
    </div>
  );
}

export function SchemaExhibitHost({ stage }: { stage: MathExhibitStage }) {
  const [snap, setSnap] = useState<ExhibitStageSnapshot>(() => stage.getSnapshot());

  useEffect(() => {
    setSnap(stage.getSnapshot());
    return stage.subscribe(() => setSnap(stage.getSnapshot()));
  }, [stage]);

  const { presentation, controls, timelineActions, timelineState, scene } = snap;
  if (!presentation) return null;

  const hasWorks = controls.some((c) => c.section === 'works');
  const advancedCount = controls.filter((c) => c.advanced && c.section !== 'works').length;
  const shownControls = visibleControls(controls, snap.controlMode);

  const modes: { id: ControlMode; label: string }[] = [{ id: 'guided', label: '直观调整' }];
  if (advancedCount > 0) modes.push({ id: 'precise', label: `精细参数 · ${advancedCount}` });
  if (hasWorks) modes.push({ id: 'works', label: '我的方案' });

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-lg font-semibold text-slate-100">{presentation.title}</h3>
        <p className="text-sm text-muted">{presentation.subtitle}</p>
        {snap.collectionTabs && snap.collectionTabs.tabs.length > 1 ? (
          <div className="flex flex-wrap gap-1.5 pt-1.5">
            {snap.collectionTabs.tabs.map((tab) => {
              const active = tab.id === snap.collectionTabs!.selectedId;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={chip(active)}
                  onClick={() => snap.collectionTabs!.onSelect(tab.id)}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        ) : null}
        {presentation.relations ? (
          <p className="text-xs text-sky-300">
            <span className="mr-2 text-muted">{presentation.relations.object}</span>
            {presentation.relations.items.join(' → ')}
          </p>
        ) : null}
      </div>

      {scene?.notice ? (
        <div className="rounded-md border border-sky-500/40 bg-sky-950/40 px-3 py-2 text-xs text-sky-200">
          {scene.notice}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-3">
          <div className="relative h-[460px] w-full overflow-hidden rounded-xl border border-line bg-[#0b101c] sm:h-[clamp(560px,72vh,820px)]">
            <ExperimentCanvas stage={stage} mode="main" padding={10} />
          </div>
          {scene?.note ? (
            <div className="rounded-lg border border-line bg-panel px-3 py-2 text-xs text-slate-200">
              {scene.note}
            </div>
          ) : null}

          {timelineActions && timelineState ? (
            <div className="space-y-2 rounded-xl border border-line bg-panel p-3">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={primaryButton} onClick={() => timelineActions.play()}>
                  {timelineState.paused ? '运行' : '暂停'}
                </button>
                <button type="button" className={button} onClick={() => timelineActions.compare()}>
                  {timelineActions.compareLabel ?? '保留对照'}
                </button>
                <button type="button" className={button} onClick={() => timelineActions.clear()}>
                  {timelineActions.clearLabel ?? '清除对照'}
                </button>
                <span className="ml-auto font-mono text-xs text-muted">{timelineStatus(timelineState)}</span>
              </div>
              <div className="relative flex items-center">
                <input
                  type="range"
                  className="w-full accent-sky-400"
                  min={timelineState.start}
                  max={Math.max(timelineState.start + 0.001, timelineState.end)}
                  step={0.01}
                  value={Math.max(timelineState.start, Math.min(timelineState.end, timelineState.time))}
                  onChange={(e) => timelineActions.seek(Number(e.target.value))}
                />
              </div>
              {timelineState.events.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {timelineState.events.slice(-8).map((ev, i) => (
                    <button
                      key={`${ev.time}-${i}`}
                      type="button"
                      className="rounded border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-200 hover:bg-amber-500/20"
                      onClick={() => timelineActions.seek(ev.time)}
                    >
                      {ev.time.toFixed(2)}s · {ev.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <aside className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-3.5">
          {scene?.formula ? (
            <div className="rounded-lg border border-line bg-background/60 px-3 py-2 font-mono text-xs text-sky-200">
              {scene.formula}
            </div>
          ) : null}

          {scene?.detail ? (
            <div className="space-y-1">
              {scene.detail.caption ? (
                <div className="text-[11px] text-muted">{scene.detail.caption}</div>
              ) : null}
              <div className="h-[200px] w-full overflow-hidden rounded-lg border border-line bg-[#0b101c]">
                <ExperimentCanvas stage={stage} mode="detail" padding={12} strokeScale={0.9} />
              </div>
            </div>
          ) : null}

          {scene?.readouts?.length ? (
            <dl className="grid grid-cols-1 gap-1.5 rounded-lg border border-line bg-background/50 p-2.5 text-xs">
              {scene.readouts.slice(0, 6).map((r) => (
                <div key={r.label} className="flex items-baseline justify-between gap-2">
                  <dt className="text-muted">{r.label}</dt>
                  <dd className="font-mono text-slate-100">{r.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          <div className="max-h-[260px] space-y-2.5 overflow-y-auto pr-1">
            {presentation.steps.map((step, i) => (
              <div key={i} className="space-y-0.5">
                <h4 className="text-xs font-semibold text-slate-100">{step.title}</h4>
                <p className="text-xs leading-relaxed text-muted">{step.description}</p>
              </div>
            ))}
          </div>
        </aside>
      </div>

      <section className="space-y-3 rounded-xl border border-line bg-panel p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              className={chip(snap.controlMode === m.id)}
              onClick={() => stage.setControlMode(m.id)}
            >
              {m.label}
            </button>
          ))}
          <span className="ml-auto text-xs text-muted">
            {snap.controlMode === 'guided'
              ? '先选场景，再拖动滑块；画面实时反馈'
              : snap.controlMode === 'works'
                ? '命名、保存与导入导出本机方案'
                : '修改初始条件会重新开始；显示选项即时生效'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {shownControls.map((control) => (
            <ControlCard
              key={control.id}
              control={control}
              choiceOverrides={snap.choiceOverrides}
              toggleOverrides={snap.toggleOverrides}
              readoutValues={snap.readoutValues}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
