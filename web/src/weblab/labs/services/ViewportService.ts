export type ViewportBreakpoint = 'compact' | 'medium' | 'wide';
export type ViewportOrientation = 'portrait' | 'landscape';

export interface ViewportInsets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export interface ViewportSnapshot {
  readonly width: number;
  readonly height: number;
  readonly orientation: ViewportOrientation;
  readonly breakpoint: ViewportBreakpoint;
  readonly safeInsets: ViewportInsets;
}

type ViewportListener = (snapshot: ViewportSnapshot) => void;

export interface ViewportSource {
  readonly current: ViewportSnapshot;
  subscribe(listener: ViewportListener, emitImmediately?: boolean): () => void;
}

export function makeViewportSnapshot(width: number, height: number): ViewportSnapshot {
  const w = Math.max(320, Math.round(width));
  const h = Math.max(480, Math.round(height));
  return {
    width: w,
    height: h,
    orientation: w >= h ? 'landscape' : 'portrait',
    breakpoint: w < 720 ? 'compact' : w < 1120 ? 'medium' : 'wide',
    safeInsets: { top: 0, right: 0, bottom: 0, left: 0 },
  };
}

export class WebViewportSource implements ViewportSource {
  private snapshot: ViewportSnapshot;
  private readonly listeners = new Set<ViewportListener>();

  constructor(width = 1280, height = 760) {
    this.snapshot = makeViewportSnapshot(width, height);
  }

  get current(): ViewportSnapshot {
    return this.snapshot;
  }

  update(width: number, height: number): void {
    const next = makeViewportSnapshot(width, height);
    if (next.width === this.snapshot.width && next.height === this.snapshot.height) return;
    this.snapshot = next;
    for (const listener of this.listeners) listener(next);
  }

  subscribe(listener: ViewportListener, emitImmediately = true): () => void {
    this.listeners.add(listener);
    if (emitImmediately) listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
