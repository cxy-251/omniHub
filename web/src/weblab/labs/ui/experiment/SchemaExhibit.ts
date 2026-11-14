import type { ExperimentScene, Point } from '../../animation/ExperimentScene';
import type { Node } from '../../core/cc';
import type { ParameterController } from '../../parameters/ParameterController';
import type { ParameterSchema } from '../../parameters/ParameterSchema';
import type { ViewportSnapshot } from '../../services/ViewportService';
import type { TimelineActions, TimelineState } from './EventTimeline';
import type { ExhibitControl } from './ExhibitControls';
import { MathExhibitStage, type MathPresentation } from './MathExhibitStage';
import type { ParameterPresentation } from './ParameterPresentation';

export function parameterControls(
  schema: ParameterSchema,
  model: ParameterController,
  changed: (key: string) => void,
  presentation?: ParameterPresentation,
): ExhibitControl[] {
  const ordered = presentation
    ? [...schema].sort((a, b) => {
        const rank = (key: string): number =>
          presentation.common.includes(key) ? presentation.common.indexOf(key) : 100;
        return rank(a.key) - rank(b.key);
      })
    : schema;
  return ordered.map((definition) => {
    const help = presentation?.help[definition.key];
    const shared = {
      hint: definition.description,
      ...help,
      label: help?.label ?? definition.label,
      advanced: presentation ? !presentation.common.includes(definition.key) : false,
    };
    const onChange = (value: unknown): void => {
      if (model.set(definition.key, value)) changed(definition.key);
    };
    if (definition.kind === 'number') {
      return {
        ...shared,
        kind: 'slider',
        id: definition.key,
        min: definition.minimum,
        max: definition.maximum,
        value: model.getNumber(definition.key),
        step: definition.step,
        digits: definition.decimals,
        unit: definition.unit,
        format: definition.formatValue,
        onChange,
      };
    }
    if (definition.kind === 'toggle') {
      return {
        ...shared,
        kind: 'toggle',
        id: definition.key,
        value: model.getBoolean(definition.key),
        onChange,
      };
    }
    return {
      ...shared,
      kind: 'choice',
      id: definition.key,
      value: model.getString(definition.key),
      options: definition.options.map((option) => ({
        ...option,
        label: help?.options?.[option.value] ?? option.label,
      })),
      onChange,
    };
  });
}

export class SchemaExhibit {
  private readonly stage: MathExhibitStage;
  private viewport: ViewportSnapshot | null = null;
  private compactAspect: number | undefined;
  private timeline: TimelineActions | undefined;
  private handleActions: { change: (id: string, p: Point) => void; capture: (active: boolean) => void } | undefined;
  private observationAction: ((id: string) => void) | undefined;

  constructor(
    root: Node,
    private readonly schema: ParameterSchema,
    private readonly model: ParameterController,
    private readonly changed: (key: string) => void,
    private presentation: MathPresentation,
    private readonly extras: () => ExhibitControl[] = () => [],
    private readonly parameters?: ParameterPresentation,
  ) {
    this.stage = new MathExhibitStage(root);
  }

  layout(viewport: ViewportSnapshot): void {
    this.viewport = viewport;
    const extras = this.extras();
    const before = extras.filter((c) => c.placement !== 'after-parameters');
    const after = extras.filter((c) => c.placement === 'after-parameters');
    this.stage.layout(
      viewport,
      {
        compactPlotAspect: 1.5,
        compactDetail: true,
        ...this.presentation,
        ...(this.compactAspect ? { compactPlotAspect: this.compactAspect } : {}),
        metrics: true,
      },
      [
        ...before,
        ...parameterControls(this.schema, this.model, this.changed, this.parameters),
        { kind: 'readout', id: 'measurement', label: this.presentation.readout, advanced: true, hint: '与当前画面同步的测量值' },
        ...after,
      ],
      this.timeline,
    );
    if (this.handleActions) this.stage.enableHandles(this.handleActions.change, this.handleActions.capture);
    if (this.observationAction) this.stage.onObservation(this.observationAction);
  }

  render(scene: ExperimentScene): void {
    this.stage.render(scene);
  }

  enableTimeline(actions: TimelineActions): void {
    this.timeline = actions;
  }

  updateTimeline(state: TimelineState): void {
    this.stage.updateTimeline(state);
  }

  setChoiceValue(id: string, value: string): void {
    this.stage.setChoiceValue(id, value);
  }

  setToggleValue(id: string, value: boolean): void {
    this.stage.setToggleValue(id, value);
  }

  setReadout(id: string, value: string): void {
    this.stage.setReadout(id, value);
  }

  enableHandles(change: (id: string, p: Point) => void, capture: (active: boolean) => void): void {
    this.handleActions = { change, capture };
    if (this.viewport) this.stage.enableHandles(change, capture);
  }

  onObservation(action: (id: string) => void): void {
    this.observationAction = action;
    if (this.viewport) this.stage.onObservation(action);
  }

  setCompactAspect(aspect: number): void {
    if (Number.isFinite(aspect) && aspect > 0) this.compactAspect = aspect;
  }

  setPresentation(presentation: MathPresentation): void {
    this.presentation = presentation;
  }

  refresh(): void {
    if (this.viewport) this.layout(this.viewport);
  }

  destroy(): void {
    this.handleActions = undefined;
    this.observationAction = undefined;
    this.stage.destroy();
    this.viewport = null;
  }
}
