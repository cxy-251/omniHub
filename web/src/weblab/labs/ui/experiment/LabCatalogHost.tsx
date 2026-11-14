import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { button, chip, primaryButton } from '../../../../ui';
import {
  isPausable,
  isResettable,
  isUpdatable,
  type InteractiveModule,
  type LabManifest,
  type ModuleContext,
} from '../../contracts/InteractiveModule';
import { AppState } from '../../core/AppState';
import { Node } from '../../core/cc';
import { StorageService } from '../../services/StorageService';
import { WebViewportSource } from '../../services/ViewportService';
import type { MathExhibitStage } from './MathExhibitStage';
import { SchemaExhibitHost } from './SchemaExhibitHost';

export function LabCatalogHost({ manifest }: { manifest: LabManifest }) {
  const modules = manifest.modules;
  const [activeId, setActiveId] = useState<string>(() => modules[0]?.id ?? '');
  const [stage, setStage] = useState<MathExhibitStage | null>(null);
  const [paused, setPaused] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const moduleRef = useRef<InteractiveModule | null>(null);
  const pausedRef = useRef(false);

  const storage = useMemo(() => new StorageService(`omnihub-${manifest.definition.id}`), [manifest.definition.id]);
  const appState = useMemo(() => new AppState(), []);
  const viewport = useMemo(() => new WebViewportSource(1200, 760), []);

  const activeDef = useMemo(
    () => modules.find((m) => m.id === activeId) ?? modules[0] ?? null,
    [modules, activeId],
  );

  const applyPaused = useCallback((next: boolean) => {
    pausedRef.current = next;
    setPaused(next);
    const mod = moduleRef.current;
    if (mod && isPausable(mod)) {
      if (next) mod.pause();
      else mod.resume();
    }
  }, []);

  const handleReset = useCallback(() => {
    const mod = moduleRef.current;
    if (mod && isResettable(mod)) {
      mod.reset();
    }
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    viewport.update(el.clientWidth || 1200, el.clientHeight || 760);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) viewport.update(rect.width, Math.max(540, rect.height));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewport]);

  useEffect(() => {
    if (!activeDef) return;
    let disposed = false;
    setStage(null);
    setErrorMsg(null);
    pausedRef.current = false;
    setPaused(false);

    const mod = activeDef.create();
    moduleRef.current = mod;
    appState.setActiveModule(activeDef.id, activeDef.title);

    const host = new Node(activeDef.id, {
      bindStage: (nextStage) => {
        if (!disposed) setStage(nextStage as MathExhibitStage);
      },
    });

    const context: ModuleContext = {
      host,
      moduleId: activeDef.id,
      guide: activeDef.guide,
      viewport,
      storage,
      input: { available: true },
      appState,
      open: async (id) => {
        if (modules.some((m) => m.id === id)) setActiveId(id);
      },
      openLab: async () => undefined,
      back: async () => undefined,
      home: async () => undefined,
      setPaused: (next) => applyPaused(next),
      reportError: (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (!disposed) setErrorMsg(msg);
        appState.setError(err);
      },
    };

    try {
      void mod.mount(context);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (!pausedRef.current && isUpdatable(mod)) {
        try {
          mod.update(dt);
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : String(err));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      moduleRef.current = null;
      try {
        void mod.unmount();
      } catch {
        // 忽略卸载清理异常
      }
    };
  }, [activeDef, appState, applyPaused, modules, storage, viewport]);

  if (!activeDef) {
    return <div className="p-4 text-sm text-muted">暂无可用实验模块</div>;
  }

  return (
    <div ref={containerRef} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel px-4 py-3">
        <div>
          <h2 className="text-base font-semibold text-slate-100">{manifest.definition.title}</h2>
          <p className="text-xs text-muted">{manifest.definition.description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {modules.map((m) => (
            <button
              key={m.id}
              type="button"
              className={chip(m.id === activeDef.id)}
              onClick={() => setActiveId(m.id)}
            >
              {m.title}
            </button>
          ))}
          <button
            type="button"
            className={primaryButton}
            onClick={() => applyPaused(!paused)}
          >
            {paused ? '继续' : '暂停'}
          </button>
          <button type="button" className={button} onClick={handleReset}>
            重置
          </button>
        </div>
      </div>

      {errorMsg ? (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
          {errorMsg}
        </div>
      ) : null}

      {stage ? (
        <SchemaExhibitHost stage={stage} />
      ) : (
        <div className="rounded-xl border border-line bg-panel p-6 text-sm text-muted">
          正在初始化实验舞台…
        </div>
      )}
    </div>
  );
}
