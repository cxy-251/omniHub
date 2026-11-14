import { Node } from '../core/cc';
import type { InteractiveModule, ModuleContext } from '../contracts/InteractiveModule';
import type { ViewportSnapshot } from '../services/ViewportService';

export abstract class ResponsiveModule implements InteractiveModule {
  protected context: ModuleContext | null = null;
  protected root: Node | null = null;
  private unsubscribeViewport: (() => void) | null = null;
  protected abstract readonly rootName: string;

  mount(context: ModuleContext): void | Promise<void> {
    if (this.context) throw new Error(`${this.rootName} is already mounted`);
    this.context = context;
    this.root = new Node(this.rootName, context.host.sink);
    this.onMount();
    let initializing = true;
    try {
      this.unsubscribeViewport = context.viewport.subscribe((snapshot) => {
        try {
          if (!this.root) return;
          this.render(snapshot);
        } catch (error) {
          if (initializing) throw error;
          context.reportError(error);
        }
      });
    } finally {
      initializing = false;
    }
  }

  async unmount(): Promise<void> {
    this.unsubscribeViewport?.();
    this.unsubscribeViewport = null;
    try {
      await this.onUnmount();
    } finally {
      this.root?.destroy();
      this.root = null;
      this.context = null;
    }
  }

  protected requireContext(): ModuleContext {
    if (!this.context) throw new Error(`${this.rootName} is not mounted`);
    return this.context;
  }

  protected requireRoot(): Node {
    if (!this.root) throw new Error(`${this.rootName} has no root node`);
    return this.root;
  }

  protected abstract onMount(): void;
  protected abstract render(viewport: ViewportSnapshot): void;
  protected onUnmount(): void | Promise<void> {}
}
