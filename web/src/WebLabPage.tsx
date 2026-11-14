import { Suspense, useEffect, useState } from 'react';
import { lazyPage, PageBoundary, PageLoading } from './PageBoundary';

const RubiksLab = lazyPage(() => import('./weblab/RubiksLab'));
const FluidLab = lazyPage(() => import('./weblab/FluidLab'));
const GpuLifeLab = lazyPage(() => import('./weblab/GpuLifeLab'));
const MathLabWorkspace = lazyPage(() => import('./weblab/LabsWorkspace').then((m) => ({ default: m.MathLabWorkspace })));
const PhysicsLabWorkspace = lazyPage(() => import('./weblab/LabsWorkspace').then((m) => ({ default: m.PhysicsLabWorkspace })));
const SlideDeckLab = lazyPage(() => import('./weblab/SlideDeckLab'));
const Web3DStudioLab = lazyPage(() => import('./weblab/Web3DStudioLab'));

const ALL_SUBTABS = [
  ['rubiks', '3D 魔方'],
  ['fluid', 'WebGL 流体'],
  ['life', 'GPU 生命实验室'],
  ['math', '数学实验室'],
  ['physics', '物理实验室'],
  ['slides', '网页幻灯片'],
  ['studio', 'Web3D 展廊'],
] as const;

type SubTabId = typeof ALL_SUBTABS[number][0];

export default function WebLabPage({ sections }: { sections: string[] }) {
  const hasNewLabPerms = sections.includes('weblab/life');
  const visibleTabs = ALL_SUBTABS.filter(([id]) => {
    if (sections.includes(`weblab/${id}`)) return true;
    if (!hasNewLabPerms && id === 'life' && sections.includes('weblab/studio')) {
      return true;
    }
    return false;
  });

  const fromHash = (): SubTabId | undefined => {
    const sub = window.location.hash.split('/')[1];
    return ALL_SUBTABS.find(([id]) => id === sub)?.[0];
  };

  const [tab, setTab] = useState<SubTabId>(() => fromHash() ?? 'rubiks');

  useEffect(() => {
    const sync = () => {
      const next = fromHash();
      if (next) setTab(next);
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  const current: SubTabId | undefined = visibleTabs.some(([id]) => id === tab)
    ? tab
    : visibleTabs[0]?.[0];

  if (!current) {
    return <p className="text-sm text-muted">当前账号没有可访问的实验室子模块。</p>;
  }

  return (
    <div className="space-y-4">
      <nav className="settings-tabs" aria-label="实验室子模块">
        {visibleTabs.map(([id, label]) => (
          <a key={id} href={`#weblab/${id}`} aria-current={current === id ? 'page' : undefined} onClick={() => setTab(id)}>
            {label}
          </a>
        ))}
      </nav>

      <PageBoundary key={current} name={ALL_SUBTABS.find(([id]) => id === current)?.[1]}>
        <Suspense fallback={<PageLoading />}>
          {current === 'rubiks' ? <RubiksLab /> : null}
          {current === 'fluid' ? <FluidLab /> : null}
          {current === 'life' ? <GpuLifeLab /> : null}
          {current === 'math' ? <MathLabWorkspace /> : null}
          {current === 'physics' ? <PhysicsLabWorkspace /> : null}
          {current === 'slides' ? <SlideDeckLab /> : null}
          {current === 'studio' ? <Web3DStudioLab /> : null}
        </Suspense>
      </PageBoundary>
    </div>
  );
}
