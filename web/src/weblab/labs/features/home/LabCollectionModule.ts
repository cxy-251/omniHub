import {
  isPausable,
  isResettable,
  isUpdatable,
  type InteractiveModule,
  type ModuleContext,
  type Pausable,
  type Resettable,
  type Updatable,
} from '../../contracts/InteractiveModule';
import { Node } from '../../core/cc';
import type { MathExhibitStage } from '../../ui/experiment/MathExhibitStage';

export interface CollectionTab {
  readonly id: string;
  readonly label: string;
  readonly moduleId: string;
  create(): InteractiveModule;
}

/** Web collection host: delegates stage binding while attaching a sub-experiment switcher. */
export class LabCollectionModule implements InteractiveModule, Updatable, Pausable, Resettable {
  private context: ModuleContext | null = null;
  private child: InteractiveModule | null = null;
  private transition: Promise<void> = Promise.resolve();
  private generation = 0;
  private selected = 0;
  private paused = false;
  private mounted = false;
  private ready = false;

  constructor(
    private readonly id: string,
    private readonly tabs: readonly CollectionTab[],
    private readonly rememberFrom: readonly string[] = [],
  ) {
    if (!tabs.length) throw new Error(`Collection ${id} has no experiment tabs`);
  }

  async mount(context: ModuleContext): Promise<void> {
    this.context = context;
    this.mounted = true;
    let remembered = context.storage.get<string>(`ui:collection-tab:${this.id}`, '');
    if (!remembered) {
      for (const source of this.rememberFrom) {
        const previous = context.storage.get<string>(`ui:collection-tab:${source}`, '');
        if (this.tabs.some((tab) => tab.id === previous)) {
          remembered = previous;
          break;
        }
      }
    }
    this.selected = Math.max(0, this.tabs.findIndex((tab) => tab.id === remembered));
    await this.select(this.selected);
  }

  select(index: number): Promise<void> {
    if (!this.mounted || index < 0 || index >= this.tabs.length) return Promise.resolve();
    const generation = ++this.generation;
    this.ready = false;
    this.selected = index;

    const change = async (): Promise<void> => {
      if (!this.mounted || generation !== this.generation) return;
      await this.disposeChild();
      const context = this.context;
      if (!this.mounted || generation !== this.generation || !context) return;

      const tab = this.tabs[index];
      const mod = tab.create();
      this.child = mod;
      const tabItems = this.tabs.map((item) => ({ id: item.id, label: item.label }));
      const host = new Node(`TabHost:${tab.id}`, {
        bindStage: (stage) => {
          if (!this.mounted || generation !== this.generation) return;
          const exhibitStage = stage as MathExhibitStage;
          if (typeof exhibitStage?.setCollectionTabs === 'function') {
            exhibitStage.setCollectionTabs({
              tabs: tabItems,
              selectedId: tab.id,
              onSelect: (nextId) => {
                const nextIndex = this.tabs.findIndex((item) => item.id === nextId);
                if (nextIndex >= 0 && nextIndex !== this.selected) {
                  void this.select(nextIndex).catch((error) => this.context?.reportError(error));
                }
              },
            });
          }
          context.host.sink?.bindStage(stage);
        },
      });

      try {
        await mod.mount({
          ...context,
          host,
          moduleId: tab.moduleId,
          open: (id) => (this.mounted && generation === this.generation ? context.open(id) : Promise.resolve()),
          openLab: (labId, id) =>
            this.mounted && generation === this.generation ? context.openLab(labId, id) : Promise.resolve(),
          back: () => (this.mounted && generation === this.generation ? context.back() : Promise.resolve()),
          home: () => (this.mounted && generation === this.generation ? context.home() : Promise.resolve()),
          setPaused: (paused) => {
            if (this.mounted && generation === this.generation) context.setPaused?.(paused);
          },
          reportError: (error) => {
            if (this.mounted && generation === this.generation) context.reportError(error);
          },
        });
        if (!this.mounted || generation !== this.generation) {
          await this.disposeChild();
          return;
        }
        if (isPausable(mod)) {
          if (this.paused) mod.pause();
          else mod.resume();
        }
        this.ready = true;
        context.storage.set(`ui:collection-tab:${this.id}`, tab.id);
      } catch (error) {
        await this.disposeChild();
        if (this.mounted && generation === this.generation) throw error;
      }
    };

    const result = this.transition.then(change, change);
    this.transition = result.catch(() => undefined);
    return result;
  }

  update(dt: number): void {
    if (this.ready && !this.paused && this.child && isUpdatable(this.child)) {
      this.child.update(dt);
    }
  }

  pause(): void {
    this.paused = true;
    if (this.ready && this.child && isPausable(this.child)) this.child.pause();
  }

  resume(): void {
    this.paused = false;
    if (this.ready && this.child && isPausable(this.child)) this.child.resume();
  }

  reset(): void {
    if (this.ready && this.child && isResettable(this.child)) this.child.reset();
  }

  async unmount(): Promise<void> {
    this.mounted = false;
    ++this.generation;
    await this.transition;
    await this.disposeChild();
    this.context = null;
  }

  private async disposeChild(): Promise<void> {
    const child = this.child;
    this.child = null;
    this.ready = false;
    if (child) await child.unmount();
  }
}
