import type { ExperimentScene, Point } from '../../animation/ExperimentScene';
import type { Node } from '../../core/cc';
import type { ViewportSnapshot } from '../../services/ViewportService';
import type { ControlMode } from './ControlShelfLayout';
import type { TimelineActions, TimelineState } from './EventTimeline';
import type { ExhibitControl } from './ExhibitControls';
import type { FormulaRelations } from './FormulaRelations';
import { focusedScene } from './ObservationFocus';

export interface MathPresentation {
  readonly title: string;
  readonly subtitle: string;
  readonly steps: readonly { readonly title: string; readonly description: string }[];
  readonly readout: string;
  readonly metrics?: boolean;
  readonly compactPlotAspect?: number;
  readonly compactDetail?: boolean;
  readonly compactTimelineDetail?: boolean;
  readonly detailPriority?: boolean;
  readonly observationFirst?: boolean;
  readonly wideDetail?: boolean;
  readonly explanationStepHeight?: number;
  readonly sideControls?: boolean;
  readonly controlColumns?: number;
  readonly compactObservationHeight?: number;
  readonly compactControlsHeight?: number;
  readonly relations?: FormulaRelations;
  readonly observationDetails?: boolean;
  readonly observationLabel?: string;
}

export interface CollectionTabsState {
  readonly tabs: readonly { readonly id: string; readonly label: string }[];
  readonly selectedId: string;
  readonly onSelect: (id: string) => void;
}

export interface ExhibitStageSnapshot {
  readonly presentation: MathPresentation | null;
  readonly controls: readonly ExhibitControl[];
  readonly timelineActions: TimelineActions | null;
  readonly timelineState: TimelineState | null;
  readonly collectionTabs: CollectionTabsState | null;
  readonly scene: ExperimentScene | null;
  readonly selectedObservationId: string | null;
  readonly choiceOverrides: Readonly<Record<string, string>>;
  readonly toggleOverrides: Readonly<Record<string, boolean>>;
  readonly readoutValues: Readonly<Record<string, string>>;
  readonly controlMode: ControlMode;
  readonly revision: number;
}

type Listener = () => void;
type SceneFrameListener = (scene: ExperimentScene | null) => void;

export class MathExhibitStage {
  private presentation: MathPresentation | null = null;
  private controls: readonly ExhibitControl[] = [];
  private timelineActions: TimelineActions | null = null;
  private timelineState: TimelineState | null = null;
  private collectionTabs: CollectionTabsState | null = null;
  private lastScene: ExperimentScene | null = null;
  private focused: ExperimentScene | null = null;
  private selectedObject: string | null = null;
  private choiceOverrides: Record<string, string> = {};
  private toggleOverrides: Record<string, boolean> = {};
  private readoutValues: Record<string, string> = {};
  private controlMode: ControlMode = 'guided';
  private revision = 0;

  private handleCallbacks: { change: (id: string, p: Point) => void; capture: (active: boolean) => void } | null = null;
  private observationCallback: ((id: string) => void) | null = null;
  private sketchCallback: ((p: Point) => void) | null = null;
  private readonly listeners = new Set<Listener>();
  private readonly frameListeners = new Set<SceneFrameListener>();

  constructor(root: Node) {
    root.sink?.bindStage(this);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribeFrames(listener: SceneFrameListener): () => void {
    this.frameListeners.add(listener);
    listener(this.focused);
    return () => {
      this.frameListeners.delete(listener);
    };
  }

  getSnapshot(): ExhibitStageSnapshot {
    return {
      presentation: this.presentation,
      controls: this.controls,
      timelineActions: this.timelineActions,
      timelineState: this.timelineState,
      collectionTabs: this.collectionTabs,
      scene: this.focused,
      selectedObservationId: this.selectedObject,
      choiceOverrides: this.choiceOverrides,
      toggleOverrides: this.toggleOverrides,
      readoutValues: this.readoutValues,
      controlMode: this.controlMode,
      revision: this.revision,
    };
  }

  setControlMode(mode: ControlMode): void {
    if (this.controlMode === mode) return;
    this.controlMode = mode;
    this.emitUi();
  }

  layout(
    _viewport: ViewportSnapshot,
    presentation: MathPresentation,
    controls: readonly ExhibitControl[],
    timeline?: TimelineActions,
  ): void {
    this.presentation = presentation;
    this.controls = controls;
    this.timelineActions = timeline ?? null;
    this.choiceOverrides = {};
    this.toggleOverrides = {};
    if (this.controlMode === 'works' && !controls.some((c) => c.section === 'works')) {
      this.controlMode = 'guided';
    }
    if (this.controlMode === 'precise' && !controls.some((c) => c.advanced && c.section !== 'works')) {
      this.controlMode = 'guided';
    }
    this.emitUi();
  }

  render(scene: ExperimentScene): void {
    const prev = this.focused;
    this.lastScene = scene;
    const next = this.selectedObject ? focusedScene(scene, this.selectedObject) : scene;
    this.focused = next;
    if (scene.readouts.length > 0) {
      this.readoutValues.measurement = `${scene.readouts[0].label}: ${scene.readouts[0].value}`;
    }
    for (const listener of this.frameListeners) listener(next);
    const uiMetaChanged =
      !prev ||
      prev.formula !== next.formula ||
      prev.note !== next.note ||
      prev.notice !== next.notice ||
      prev.title !== next.title ||
      prev.readouts.length !== next.readouts.length ||
      next.readouts.some((r, idx) => prev.readouts[idx]?.label !== r.label || prev.readouts[idx]?.value !== r.value);
    if (uiMetaChanged) this.emitUi();
  }

  updateTimeline(state: TimelineState): void {
    this.timelineState = state;
    this.emitUi();
  }

  setChoiceValue(id: string, value: string): void {
    if (this.choiceOverrides[id] === value) return;
    this.choiceOverrides = { ...this.choiceOverrides, [id]: value };
    this.emitUi();
  }

  setToggleValue(id: string, value: boolean): void {
    if (this.toggleOverrides[id] === value) return;
    this.toggleOverrides = { ...this.toggleOverrides, [id]: value };
    this.emitUi();
  }

  setReadout(id: string, value: string): void {
    if (this.readoutValues[id] === value) return;
    this.readoutValues = { ...this.readoutValues, [id]: value };
    this.emitUi();
  }

  enableHandles(change: (id: string, p: Point) => void, capture: (active: boolean) => void): void {
    this.handleCallbacks = { change, capture };
  }

  enableSketch(callback?: (p: Point) => void): void {
    this.sketchCallback = callback ?? null;
  }

  hasSketch(): boolean {
    return this.sketchCallback !== null;
  }

  setTimelineVisible(visible: boolean): void {
    if (!visible) {
      this.timelineState = null;
      this.emitUi();
    }
  }

  setHeading(title: string, subtitle?: string): void {
    if (!this.presentation) return;
    this.presentation = {
      ...this.presentation,
      title,
      subtitle: subtitle ?? this.presentation.subtitle,
    };
    this.emitUi();
  }

  setCollectionTabs(tabs: CollectionTabsState | null): void {
    this.collectionTabs = tabs;
    this.emitUi();
  }

  dispatchSketchPoint(p: Point): void {
    this.sketchCallback?.(p);
  }

  onObservation(action: (id: string) => void): void {
    this.observationCallback = action;
  }

  dispatchHandleCapture(active: boolean): void {
    this.handleCallbacks?.capture(active);
  }

  dispatchHandleMove(id: string, p: Point): void {
    this.handleCallbacks?.change(id, p);
  }

  dispatchObservationPick(id: string | null): void {
    this.selectedObject = id === this.selectedObject ? null : id;
    if (this.lastScene) this.render(this.lastScene);
    if (id) this.observationCallback?.(id);
    this.emitUi();
  }

  destroy(): void {
    this.handleCallbacks = null;
    this.observationCallback = null;
    this.listeners.clear();
    this.frameListeners.clear();
  }

  private emitUi(): void {
    this.revision += 1;
    for (const listener of this.listeners) listener();
  }
}
