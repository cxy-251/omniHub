import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { webCodecs } from './codecs';
import { feedPath, feedQuery, newSeed, sendEvent, trash as trashItem, like, useGroups, type Domain } from './feed';
import { formatTime, useAudio, type Engine, type Track } from './AudioEngine';
import { mangaHandlesKeyboard } from './mangaState';
import { chip, explain, notify, select, store, stored } from './ui';
import { IconClose } from './ViewerControls';

// 多联放映（短视频与相册共用，与桌面端一致）：2/3 屏并排。
//   shortvideo：视频（只取本浏览器能解码的编码），播完换下一条；横屏只在播放时旋转显示，不改文件
//   gallery：图片只放竖图，按设定秒数自动轮播
// 每屏独立频道；顶栏操作焦点屏（点屏或 1/2/3 选屏）。点赞、回收站、伴听（全局音声，伴听时视频静音）、记住每屏位置。
type Item = { id: string; library_id: string; collection?: string; liked?: boolean; creator_id?: string; title?: string; published?: string; width?: number; height?: number; size?: number };
type Slot = { channel: string; shuffle: boolean; muted: boolean; seed: number; index: number; itemId: string; pos: number };
type Prefs = { screens: number; focusAudio: boolean; slideSeconds: number; slots: Slot[] };
type Album = { id: string; title: string; track_count?: number; cover_path?: string; library_name?: string };
type Artist = Album & { main_artist: boolean };

const newSlot = (): Slot => ({ channel: 'recommend', shuffle: true, muted: false, seed: newSeed(), index: 0, itemId: '', pos: 0 });
const shortcuts: [string, string, boolean?][] = [
  ['1 / 2 / 3', '选焦点屏'], ['Z', '焦点屏点赞 / 取消'], ['← / →', '焦点屏上一条 / 下一条'], ['↑ / ↓', '焦点屏后退 / 前进 5 秒', true],
  ['空格', '焦点屏暂停 / 继续'], ['P', '全部播放 / 全部暂停'], ['Delete', '焦点屏移到回收站（3 秒内按两次）'], ['M', '焦点屏静音 / 取消', true],
  ['B', '伴听暂停 / 继续'], ['Tab', '固定 / 收起顶栏'], ['F', '全屏'], ['? 或 H', '显示 / 隐藏快捷键说明'], ['Esc', '关闭说明 / 退出全屏 / 返回浏览'],
];

type SlotHandle = { step(delta: number, auto?: boolean): void; togglePause(): void; toggleLike(): void; trash(): Promise<void>; seekBy(s: number): void; item?: Item };

function Screen({ domain, slot, index, focused, playing, audible, slideSeconds, onFocus, onChange, register }: {
  domain: Domain; slot: Slot; index: number; focused: boolean; playing: boolean; audible: boolean; slideSeconds: number;
  onFocus(): void; onChange(change: Partial<Slot>): void; register(i: number, h: SlotHandle | undefined): void;
}) {
  const isVideo = domain === 'shortvideo';
  const video = useRef<HTMLVideoElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [item, setItem] = useState<Item>();
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [paused, setPaused] = useState(!playing);
  const [landscape, setLandscape] = useState(false);
  const [loadedImage, setLoadedImage] = useState('');
  const [reload, setReload] = useState(0);   // 移到回收站后重取同一序号（序列少了一条，就是下一条）
  const shownAt = useRef(0);
  const live = useRef({ slot, item, total, paused });
  live.current = { slot, item, total, paused };
  useEffect(() => setPaused(!playing), [playing]);
  useEffect(() => {
    const el = screen.current;
    if (!el) return;
    const update = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // 频道、顺序、序号或种子变化时重新取。
  useEffect(() => {
    const controller = new AbortController();
    const resume = slot.itemId && slot.pos > 1 ? { id: slot.itemId, pos: slot.pos } : undefined;
    setError(''); setItem(undefined);
    const q = feedQuery({ channel: slot.channel, seed: slot.seed, index: slot.index, portrait: !isVideo,
      kind: isVideo ? 'video' : undefined, codecs: isVideo ? webCodecs() : undefined,
      order: slot.shuffle && slot.channel !== 'recommend' ? 'shuffle' : undefined });
    api<{ total: number; item: Item }>(`${feedPath(domain, 'sequence')}?${q}`, { signal: controller.signal }).then(r => {
      setTotal(r.total); setItem(r.item); setLandscape(!!r.item.width && !!r.item.height && r.item.width > r.item.height); shownAt.current = Date.now();
      sendEvent(domain, r.item.id, 'view');
      const v = video.current;
      if (isVideo && v) {
        v.src = `/api/media/shortvideo/stream?${new URLSearchParams({ library_id: r.item.library_id, id: r.item.id, ...(r.item.size ? { v: String(r.item.size) } : {}) })}`;
        v.onloadedmetadata = () => {
          if (v.videoWidth > 0 && v.videoHeight > 0) setLandscape(v.videoWidth > v.videoHeight);
          if (resume && resume.id === r.item.id) v.currentTime = resume.pos;
        };
        if (!live.current.paused) v.play().catch(() => undefined);
      }
    }).catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); });
    return () => { controller.abort(); const v = video.current; if (v) { v.pause(); v.removeAttribute('src'); v.load(); } };
  }, [domain, isVideo, slot.channel, slot.shuffle, slot.seed, slot.index, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { const v = video.current; if (v && v.src) { if (paused) v.pause(); else v.play().catch(() => undefined); } }, [paused]);
  // 记住位置（每 10 秒、以及卸载时）
  useEffect(() => {
    const keep = () => { const { item: it } = live.current; if (it) onChange({ itemId: it.id, pos: Math.floor(video.current?.currentTime ?? 0) }); };
    const timer = window.setInterval(keep, 10000);
    return () => { window.clearInterval(timer); keep(); };
  }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 图片轮播
  useEffect(() => {
    if (isVideo || paused || !item || loadedImage !== item.id) return;
    const timer = window.setTimeout(() => step(1, true), slideSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [isVideo, paused, item, loadedImage, slideSeconds]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = useCallback((delta: number, auto = false) => {
    const { slot: s, item: it, total: n } = live.current;
    if (it && !auto && delta > 0 && Date.now() - shownAt.current < 2000) sendEvent(domain, it.id, 'skip');
    const count = Math.max(1, n);
    onChange({ index: (s.index + delta + count) % count, itemId: '', pos: 0 });
  }, [domain, onChange]);
  useEffect(() => {
    register(index, {
      item,
      step,
      togglePause: () => setPaused(p => !p),
      seekBy: s => { if (video.current) video.current.currentTime += s; },
      toggleLike: () => { const it = live.current.item; if (it) like(domain, it.id, !it.liked).then(() => setItem(cur => cur && cur.id === it.id ? { ...cur, liked: !it.liked } : cur)).catch((e: Error) => notify(explain(e, '点赞'))); },
      trash: () => {
        const it = live.current.item;
        if (!it) return Promise.resolve();
        // 先卸下视频（文件句柄释放后才能移到系统回收站）；失败时重新加载这一条。
        video.current?.removeAttribute('src');
        return trashItem(domain, it.id).then(() => { onChange({ itemId: '', pos: 0 }); setReload(n => n + 1); })
          .catch((e: Error) => { setReload(n => n + 1); throw e; });
      },
    });
    return () => register(index, undefined);
  }, [index, item, step, domain, onChange, register]);

  const caption = !item ? (error || '加载中…') : isVideo
    ? `${item.creator_id?.split('/').slice(1).join(' / ')} · ${item.published} · ${item.title}（${slot.index + 1}/${total}）` : `${slot.index + 1} / ${total}`;
  const original = item ? `/api/media/gallery/original?${new URLSearchParams({ library_id: item.library_id, id: item.id, ...(item.collection ? { collection: item.collection } : {}) })}` : '';
  return <div ref={screen} className={`relative min-w-0 flex-1 overflow-hidden rounded border-2 bg-black ${focused ? 'border-primary' : 'border-transparent'}`} onClick={onFocus}>
    {isVideo
      ? <video ref={video} muted={!audible} playsInline preload="metadata" className={landscape ? 'absolute left-1/2 top-1/2 max-h-none max-w-none object-contain' : 'h-full w-full object-contain'} style={landscape && box.w > 0 ? { width: box.h, height: box.w, transform: 'translate(-50%, -50%) rotate(90deg)' } : undefined} onEnded={() => { sendEvent(domain, live.current.item?.id, 'complete'); step(1, true); }} />
      : item ? <img key={item.id} className="h-full w-full object-contain" src={original} alt="" onLoad={() => setLoadedImage(item.id)} /> : null}
    <p className={`absolute inset-x-0 bottom-0 truncate bg-black/60 px-2 py-0.5 text-xs ${error ? 'text-danger' : 'text-white'}`}>
      {isVideo && !audible ? '🔇 ' : ''}{item?.liked ? '♥ ' : ''}{caption}
    </p>
  </div>;
}

export default function Matrix({ domain, isAdmin = false, loggedIn = false, onExit }: { domain: Domain; isAdmin?: boolean; loggedIn?: boolean; onExit(): void }) {
  const isVideo = domain === 'shortvideo';
  // 多联放映盖住整个窗口，底下的页面不跟着滚
  useEffect(() => { document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = ''; }; }, []);
  const storeKey = isVideo ? 'omnihub.matrix' : 'omnihub.matrix.gallery';
  const [prefs, setPrefs] = useState<Prefs>(() => {
    const saved = stored<Prefs | null>(storeKey, null);
    const slots = (saved?.slots ?? []).map(s => ({ ...newSlot(), ...s, channel: s.channel || 'recommend' })).slice(0, 3);
    while (slots.length < 3) slots.push(newSlot());
    return { screens: saved?.screens ?? 3, focusAudio: saved?.focusAudio ?? true, slideSeconds: saved?.slideSeconds ?? 5, slots };
  });
  useEffect(() => store(storeKey, prefs), [storeKey, prefs]);
  const audio = useAudio();
  const accompanying = !!audio?.playing;
  const { groups, pins } = useGroups(domain, true);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    api<Album[]>('/api/media/audio/albums?limit=100', { signal: controller.signal }).then(setAlbums).catch(() => undefined);
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    api<Artist[]>('/api/media/audio/artists', { signal: controller.signal }).then(setArtists).catch(() => undefined);
    return () => controller.abort();
  }, [audio?.musicCatalogVersion]);
  const musicCollections: Album[] = artists.length && loggedIn ? [
    { id: '@music/liked', title: '我的点赞' },
  ] : [];
  const mainArtists = artists.filter(a => a.main_artist);
  const currentUnlisted = !!audio?.track && ![...musicCollections, ...mainArtists, ...albums].some(a => a.id === audio.albumId);
  const [focused, setFocused] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [help, setHelp] = useState(false);
  const [accompanyOpen, setAccompanyOpen] = useState(false);
  const [toast, setToast] = useState(() => stored('omnihub.matrix.seenHelp', false) ? '' : '按 ? 查看快捷键');
  useEffect(() => { if (audio?.error) setToast(audio.error); }, [audio?.error]);
  useEffect(() => store('omnihub.matrix.seenHelp', true), []);
  const [trashArmed, setTrashArmed] = useState(false);
  const [barShown, setBarShown] = useState(true);
  const [pinned, setPinned] = useState(false);
  const hideTimer = useRef<number | undefined>(undefined);
  // 顶栏到时间自动收起，但鼠标还在顶栏上、或顶栏里的下拉框/输入框还在用（下拉列表展开时鼠标在列表上，
  // 不算在顶栏里）时不收；离开或用完（失去焦点）后再重新计时。
  const bar = useRef<HTMLDivElement>(null);
  const overBar = useRef(false);
  const revealBar = (ms = 1500) => {
    setBarShown(true); window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (overBar.current || bar.current?.contains(document.activeElement)) return;
      setBarShown(false);
    }, ms);
  };
  useEffect(() => { revealBar(3000); return () => window.clearTimeout(hideTimer.current); }, []);
  useEffect(() => { if (!toast) return; const t = window.setTimeout(() => setToast(''), 2200); return () => window.clearTimeout(t); }, [toast]);
  useEffect(() => { if (!trashArmed) return; const t = window.setTimeout(() => setTrashArmed(false), 3000); return () => window.clearTimeout(t); }, [trashArmed]);
  const container = useRef<HTMLDivElement>(null);
  const handles = useRef<(SlotHandle | undefined)[]>([]);
  const [, setRevision] = useState(0);
  const register = useCallback((i: number, h: SlotHandle | undefined) => { handles.current[i] = h; setRevision(r => r + 1); }, []);
  const setSlot = useCallback((i: number, change: Partial<Slot>) => setPrefs(p => ({ ...p, slots: p.slots.map((s, j) => j === i ? { ...s, ...change } : s) })), []);
  const changers = useRef<((c: Partial<Slot>) => void)[]>([]);
  for (let i = 0; i < 3; i++) changers.current[i] ??= (c: Partial<Slot>) => setSlot(i, c);
  const cfg = prefs.slots[focused];
  const focusedHandle = handles.current[focused];

  const channels = loggedIn ? [{ value: 'recommend', label: '推荐' }, { value: 'liked', label: '♥ 我的点赞' }] : [{ value: 'recommend', label: '推荐' }];
  const matrixGroups = isVideo ? groups.filter(g => g.platform !== 'MV') : groups;
  for (const p of [...new Set(matrixGroups.map(g => g.platform))]) if (p) channels.push({ value: `tag:platform:${p}`, label: p });
  const shownGroups = isVideo ? matrixGroups : matrixGroups.filter(g => !g.platform && g.count > 0);
  const groupLabel = (g: { label: string; platform?: string; count: number }) => `${g.platform ? `${g.platform} · ` : ''}${g.label}（${g.count}）`;
  for (const id of pins) { const g = shownGroups.find(x => x.id === id); if (g) channels.push({ value: `group:${g.id}`, label: `📌 ${groupLabel(g)}` }); }
  for (const g of shownGroups) if (!pins.includes(g.id)) channels.push({ value: `group:${g.id}`, label: groupLabel(g) });

  const trashFocused = () => {
    if (!focusedHandle?.item || !isAdmin) return;
    if (trashArmed) {
      setTrashArmed(false);
      focusedHandle.trash().then(() => setToast('已移到回收站')).catch((e: Error) => setToast(/admin/i.test(e.message) ? '只有管理员能移到回收站（需本机或局域网登录）' : `移到回收站失败：${e.message}`));
    } else { setTrashArmed(true); setToast('再按一次移到回收站'); }
  };
  const toggleFullscreen = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void container.current?.requestFullscreen(); };
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e: KeyboardEvent) => {
    const h = handles.current[focused];
    const k = e.key;
    if (k === 'Escape') { if (help) setHelp(false); else if (!document.fullscreenElement) onExit(); return; }
    if (k === '?' || k === 'h' || k === 'H' || k === '/') setHelp(v => !v);
    else if (k === 'Tab') setPinned(v => !v);
    else if (k === 'f' || k === 'F') toggleFullscreen();
    else if (k >= '1' && k <= String(prefs.screens)) setFocused(Number(k) - 1);
    else if (k === 'p' || k === 'P') setPlaying(v => !v);
    else if (k === 'b' || k === 'B') { if (audio?.track) audio.toggle(); else setToast('先在顶栏选择伴听音乐或有声书'); }
    else if (!h) return;
    else if (k === ' ') h.togglePause();
    else if (k === 'ArrowRight') h.step(1);
    else if (k === 'ArrowLeft') h.step(-1);
    else if ((k === 'ArrowUp' || k === 'ArrowDown') && isVideo) h.seekBy(k === 'ArrowUp' ? -5 : 5);
    else if ((k === 'z' || k === 'Z') && loggedIn) { h.toggleLike(); if (h.item) setToast(h.item.liked ? '已取消点赞' : `♥ 已点赞（屏 ${focused + 1}）`); }
    else if (k === 'Delete' && isAdmin) trashFocused();
    else if ((k === 'm' || k === 'M') && isVideo) setSlot(focused, { muted: !prefs.slots[focused].muted });
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (mangaHandlesKeyboard() || (e.target as HTMLElement)?.tagName === 'SELECT' || (e.target as HTMLElement)?.tagName === 'INPUT') return; keys.current(e); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // 随导航收起释放空间，避免侧栏盖住第一屏；浏览器全屏时不保留外部导航/播放器边距。
  return <div ref={container} className="matrix-workspace fixed top-0 z-30 flex flex-col bg-black" style={{ right: 'var(--manga-dock, 0px)' }}>
    <div className="absolute inset-x-0 top-0 z-10 h-3" onMouseEnter={() => revealBar()} onClick={() => revealBar()} />
    <div ref={bar} className={`absolute inset-x-0 top-0 z-20 flex flex-wrap items-center gap-1.5 bg-panel/95 px-2 py-1 ${pinned || barShown ? '' : 'hidden'}`}
      onMouseEnter={() => { overBar.current = true; setBarShown(true); window.clearTimeout(hideTimer.current); }}
      onMouseLeave={() => { overBar.current = false; revealBar(); }}
      onBlur={() => revealBar()}
      onChange={e => { if (e.target instanceof HTMLSelectElement) { e.target.blur(); revealBar(2500); } }}>
      <button className={chip(false)} onClick={onExit}>浏览</button>
      <button className={chip(prefs.screens === 2)} onClick={() => { setPrefs(p => ({ ...p, screens: 2 })); setFocused(f => Math.min(f, 1)); }}>2 屏</button>
      <button className={chip(prefs.screens === 3)} onClick={() => setPrefs(p => ({ ...p, screens: 3 }))}>3 屏</button>
      {isVideo ? <button className={chip(prefs.focusAudio)} onClick={() => setPrefs(p => ({ ...p, focusAudio: !p.focusAudio }))}>焦点出声</button>
        : <button className={chip(false)} onClick={() => setPrefs(p => ({ ...p, slideSeconds: [3, 5, 8, 15][([3, 5, 8, 15].indexOf(p.slideSeconds) + 1) % 4] }))}>{prefs.slideSeconds} 秒/张</button>}
      <button className={chip(playing)} onClick={() => setPlaying(v => !v)} title="P">{playing ? '⏸ 全部暂停' : '▶ 全部播放'}</button>
      <span className="text-sm text-primary">屏 {focused + 1}</span>
      <select className={`${select} max-w-60`} value={cfg.channel} onChange={e => setSlot(focused, { channel: e.target.value, index: 0, itemId: '', pos: 0, seed: newSeed() })}>
        {channels.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select>
      {cfg.channel !== 'recommend' ? <button className={chip(false)} onClick={() => setSlot(focused, { shuffle: !cfg.shuffle, index: 0, itemId: '', pos: 0 })}>{cfg.shuffle ? '随机' : '顺序'}</button> : null}
      <button className={chip(false)} onClick={() => focusedHandle?.step(-1)} title="←">◀</button>
      <button className={chip(false)} onClick={() => focusedHandle?.togglePause()} title="空格">⏯</button>
      <button className={chip(false)} onClick={() => focusedHandle?.step(1)} title="→">▶▶</button>
      {isVideo ? <button className={chip(cfg.muted)} onClick={() => setSlot(focused, { muted: !cfg.muted })} title="M">{cfg.muted ? '🔇' : '🔊'}</button> : null}
      {loggedIn ? <button className={chip(!!focusedHandle?.item?.liked)} disabled={!focusedHandle?.item} onClick={() => focusedHandle?.toggleLike()} title="Z">{focusedHandle?.item?.liked ? '♥ 已赞' : '♡ 点赞'}</button> : null}
      {isAdmin ? <button className={chip(trashArmed)} disabled={!focusedHandle?.item} onClick={trashFocused} title="Delete 按两次">{trashArmed ? '再点一次确认' : '🗑 回收站'}</button> : null}
      {audio && (artists.length || albums.length || currentUnlisted) ? (
        <button
          className={`${chip(accompanying)} flex items-center gap-1.5 max-w-[200px] sm:max-w-[240px]`}
          onClick={() => { setAccompanyOpen(true); setBarShown(true); }}
          title="选择伴听音乐或有声书 (快捷键 B 暂停/继续)"
        >
          <span>🎧 伴听:</span>
          <span className="truncate max-w-[100px] sm:max-w-[150px]">
            {accompanying ? (audio.albumTitle || '播放中') : '关'}
          </span>
          <span className="text-xs opacity-70">▾</span>
        </button>
      ) : null}
      <button className={`${chip(help)} ml-auto`} onClick={() => setHelp(v => !v)} title="? 或 H">⌨ 快捷键</button>
      <button className={chip(false)} onClick={toggleFullscreen} title="F">全屏</button>
      <button className={chip(pinned)} onClick={() => setPinned(v => !v)} title="Tab">📌</button>
    </div>
    <div className="flex min-h-0 flex-1 gap-0.5">
      {prefs.slots.slice(0, prefs.screens).map((s, i) => <Screen key={i} domain={domain} slot={s} index={i} focused={focused === i} playing={playing}
        audible={isVideo && !accompanying && !s.muted && (!prefs.focusAudio || focused === i)} slideSeconds={prefs.slideSeconds}
        onFocus={() => setFocused(i)} onChange={changers.current[i]} register={register} />)}
    </div>
    {toast ? <div className="absolute bottom-10 left-1/2 z-30 -translate-x-1/2 rounded-full border border-primary bg-panel px-4 py-1.5 text-sm">{toast}</div> : null}
    {help ? <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/40" onClick={() => setHelp(false)}>
      <div className="rounded-lg border border-line bg-background p-5">
        <p className="mb-3 font-semibold">快捷键（作用于焦点屏，蓝框的那一屏）</p>
        {shortcuts.filter(s => isVideo || !s[2]).map(([key, desc]) => <p key={key} className="flex items-center gap-3 py-0.5 text-sm">
          <kbd className="w-24 rounded border border-line bg-panel py-0.5 text-center font-mono text-primary">{key}</kbd>{desc}</p>)}
        <p className="mt-2 text-xs text-muted">按 Esc 或点击任意处关闭</p>
      </div>
    </div> : null}
    {accompanyOpen ? (
      <AccompanyModal
        audio={audio}
        albums={albums}
        artists={artists}
        musicCollections={musicCollections}
        onClose={() => setAccompanyOpen(false)}
      />
    ) : null}
  </div>;
}

function AccompanyModal({
  audio,
  albums,
  artists,
  musicCollections,
  onClose,
}: {
  audio: Engine | undefined;
  albums: Album[];
  artists: Artist[];
  musicCollections: Album[];
  onClose(): void;
}) {
  const [tab, setTab] = useState<'book' | 'music'>(() => (albums.length ? 'book' : 'music'));
  const [query, setQuery] = useState('');
  const [selectedAlbum, setSelectedAlbum] = useState<Album | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(false);

  useEffect(() => {
    if (!selectedAlbum) {
      setTracks([]);
      return;
    }
    setLoadingTracks(true);
    const controller = new AbortController();
    (async () => {
      const all: Track[] = [];
      let offset = 0;
      for (let page = 0; page < 10; page++) {
        try {
          const list = await api<Track[]>(
            `/api/media/audio/tracks?${new URLSearchParams({
              path: selectedAlbum.id,
              limit: '100',
              offset: String(offset),
            })}`,
            { signal: controller.signal }
          );
          if (!list || !list.length) break;
          all.push(...list);
          if (list.length < 100) break;
          offset += list.length;
        } catch (_) {
          break;
        }
      }
      if (!controller.signal.aborted) {
        setTracks(all);
        setLoadingTracks(false);
      }
    })();
    return () => controller.abort();
  }, [selectedAlbum?.id]);

  const q = query.trim().toLowerCase();
  const filteredArtists = q ? artists.filter(a => a.title.toLowerCase().includes(q)) : artists;
  const filteredAlbums = q ? albums.filter(a => a.title.toLowerCase().includes(q)) : albums;
  const filteredTracks = q && selectedAlbum
    ? tracks.filter(t => t.title.toLowerCase().includes(q) || String(t.index) === q)
    : tracks;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center items-start pt-12 sm:pt-14 pb-4 px-3 bg-black/75 backdrop-blur-md overflow-hidden"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl h-[72vh] sm:h-[76vh] flex flex-col rounded-2xl border border-[#30363d] bg-[#161b22]/95 shadow-2xl overflow-hidden text-white"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-white/5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-primary text-base shrink-0">🎧</span>
            <h3 className="font-semibold text-base text-[#e6edf3] shrink-0">选择伴听音频</h3>
            {audio?.playing ? (
              <span className="text-xs text-primary bg-primary/20 px-2 py-0.5 rounded-full font-medium truncate max-w-[200px]">
                正在伴听: {audio.albumTitle || audio.track?.title}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            className="p-1 rounded-lg text-[#8b949e] hover:text-white hover:bg-white/10 transition shrink-0"
            onClick={onClose}
            aria-label="关闭"
          >
            <span className="w-5 h-5 flex items-center justify-center [&>svg]:w-5 [&>svg]:h-5"><IconClose /></span>
          </button>
        </div>

        {/* Level 1: Category Tabs + Search */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b border-white/10 bg-black/20">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition flex items-center gap-1.5 ${tab === 'book' ? 'bg-primary text-[#0d1117] shadow-sm font-semibold' : 'text-[#c9d1d9] hover:bg-white/10'}`}
              onClick={() => { setTab('book'); setSelectedAlbum(null); setQuery(''); }}
            >
              <span>📻 有声书 / 广播剧</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${tab === 'book' ? 'bg-black/25 text-white' : 'bg-white/10 text-muted'}`}>{albums.length}</span>
            </button>
            <button
              type="button"
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition flex items-center gap-1.5 ${tab === 'music' ? 'bg-primary text-[#0d1117] shadow-sm font-semibold' : 'text-[#c9d1d9] hover:bg-white/10'}`}
              onClick={() => { setTab('music'); setSelectedAlbum(null); setQuery(''); }}
            >
              <span>🎵 音乐库</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${tab === 'music' ? 'bg-black/25 text-white' : 'bg-white/10 text-muted'}`}>{artists.length}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder={tab === 'book' ? (selectedAlbum ? '搜索集数 / 标题…' : '搜索有声书…') : '搜索歌手…'}
              value={query}
              onChange={e => setQuery(e.target.value)}
              className="bg-black/40 border border-white/15 rounded-lg px-2.5 py-1 text-xs text-[#e6edf3] placeholder:text-muted focus:outline-none focus:border-primary w-28 sm:w-40"
            />
            {audio?.track ? (
              <button
                type="button"
                className="text-xs text-[#ff7b72] hover:underline px-1.5 py-1 shrink-0"
                onClick={() => {
                  if (audio.playing) audio.toggle();
                  onClose();
                }}
              >
                关闭伴听
              </button>
            ) : null}
          </div>
        </div>

        {/* Level 2: Content Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'book' ? (
            selectedAlbum ? (
              /* 进入有声书具体专辑的选集层 */
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-white/5">
                  <button
                    type="button"
                    className="flex items-center gap-1.5 text-xs text-primary hover:underline font-medium"
                    onClick={() => setSelectedAlbum(null)}
                  >
                    <span>← 返回有声书列表</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted truncate max-w-[160px] sm:max-w-xs font-semibold text-[#e6edf3]">
                      《{selectedAlbum.title}》
                    </span>
                    <button
                      type="button"
                      className="px-2.5 py-1 rounded-lg bg-primary/20 hover:bg-primary/30 text-primary text-xs font-medium transition"
                      onClick={() => {
                        audio?.continueAlbum(selectedAlbum.id, selectedAlbum.title);
                        onClose();
                      }}
                    >
                      ▶ 从断点继续
                    </button>
                  </div>
                </div>

                {loadingTracks ? (
                  <div className="py-12 text-center text-muted text-xs">正在加载分集清单…</div>
                ) : filteredTracks.length ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {filteredTracks.map(t => {
                      const isCurrent = audio?.track?.id === t.id;
                      return (
                        <div
                          key={t.id}
                          className={`flex items-center gap-2.5 p-2.5 rounded-xl border transition cursor-pointer select-none ${isCurrent ? 'border-primary bg-primary/20' : 'border-white/10 bg-white/5 hover:border-white/25 hover:bg-white/10'}`}
                          onClick={() => {
                            audio?.open(selectedAlbum.id, selectedAlbum.title, t.index - 1, true);
                            onClose();
                          }}
                        >
                          <span className={`text-xs font-mono w-6 text-center font-bold ${isCurrent ? 'text-primary' : 'text-muted'}`}>
                            {t.index}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className={`text-xs font-medium truncate ${isCurrent ? 'text-primary font-semibold' : 'text-[#e6edf3]'}`}>
                              {t.title}
                            </p>
                            <div className="flex items-center gap-2 mt-0.5 text-[10px] text-[#8b949e]">
                              <span>{formatTime(t.duration)}</span>
                              {t.offset > 3 ? (
                                <span className="text-primary/90">已听至 {formatTime(t.offset)}</span>
                              ) : null}
                            </div>
                          </div>
                          {isCurrent && audio?.playing ? (
                            <span className="text-xs text-primary font-semibold shrink-0 animate-pulse">▶ 正在播</span>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="py-12 text-center text-muted text-xs">没有找到匹配的分集</div>
                )}
              </div>
            ) : filteredAlbums.length ? (
              /* 有声书专辑列表 */
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {filteredAlbums.map(a => {
                  const active = audio?.albumId === a.id;
                  return (
                    <div
                      key={a.id}
                      className={`flex items-center gap-3 p-3 rounded-xl border transition cursor-pointer select-none ${active ? 'border-primary bg-primary/15' : 'border-white/10 bg-white/5 hover:border-white/25 hover:bg-white/10'}`}
                      onClick={() => setSelectedAlbum(a)}
                    >
                      <div className="h-12 w-12 rounded-lg bg-black/40 border border-white/10 flex items-center justify-center shrink-0 overflow-hidden text-xl">
                        {a.cover_path ? (
                          <img src={`/api/media/audio/cover?path=${encodeURIComponent(a.cover_path)}`} alt="" className="h-full w-full object-cover" />
                        ) : (
                          '📻'
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm font-semibold truncate ${active ? 'text-primary' : 'text-[#e6edf3]'}`}>{a.title}</p>
                        <p className="text-xs text-[#8b949e] mt-0.5 truncate">
                          {a.track_count ? `${a.track_count} 集` : '专辑'} {a.library_name ? `· ${a.library_name}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0" onClick={ev => ev.stopPropagation()}>
                        <button
                          type="button"
                          className="px-2 py-1 rounded-lg bg-primary/20 hover:bg-primary/30 text-primary text-xs font-medium transition"
                          onClick={() => {
                            audio?.continueAlbum(a.id, a.title);
                            onClose();
                          }}
                          title="从上次断点继续播放"
                        >
                          {active && audio?.playing ? '伴听中' : '▶ 接着听'}
                        </button>
                        <button
                          type="button"
                          className="p-1 rounded-lg text-[#8b949e] hover:text-white hover:bg-white/10 text-xs transition"
                          onClick={() => setSelectedAlbum(a)}
                          title="选集"
                        >
                          选集 ›
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-10 text-muted text-sm">
                {query ? '没有找到匹配的有声书' : '暂无有声书，可在资源库 standard/ 目录放入有声书'}
              </div>
            )
          ) : (
            <div className="space-y-4">
              {!q ? (
                <div>
                  <p className="text-xs text-muted mb-2 font-medium">快捷播放合集</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <button
                      type="button"
                      className={`p-2.5 rounded-xl border text-left transition ${audio?.albumId === '@music/all' ? 'border-primary bg-primary/20 text-primary' : 'border-white/10 bg-white/5 hover:bg-white/10 text-[#e6edf3]'}`}
                      onClick={() => {
                        audio?.open('@music/all', '全部音乐（随机）', 0, true);
                        onClose();
                      }}
                    >
                      <p className="text-xs font-semibold">🔀 全部音乐</p>
                      <p className="text-[10px] text-muted mt-0.5">随机打乱播放</p>
                    </button>
                    {musicCollections.map(c => (
                      <button
                        key={c.id}
                        type="button"
                        className={`p-2.5 rounded-xl border text-left transition ${audio?.albumId === c.id ? 'border-primary bg-primary/20 text-primary' : 'border-white/10 bg-white/5 hover:bg-white/10 text-[#e6edf3]'}`}
                        onClick={() => {
                          audio?.open(c.id, c.title, 0, true);
                          onClose();
                        }}
                      >
                        <p className="text-xs font-semibold">♥ {c.title}</p>
                        <p className="text-[10px] text-muted mt-0.5">已收藏曲目</p>
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`p-2.5 rounded-xl border text-left transition ${audio?.albumId === '@music/other' ? 'border-primary bg-primary/20 text-primary' : 'border-white/10 bg-white/5 hover:bg-white/10 text-[#e6edf3]'}`}
                      onClick={() => {
                        audio?.open('@music/other', '其他歌手', 0, true);
                        onClose();
                      }}
                    >
                      <p className="text-xs font-semibold">🎶 其他歌手</p>
                      <p className="text-[10px] text-muted mt-0.5">未分类曲目</p>
                    </button>
                  </div>
                </div>
              ) : null}

              <div>
                <p className="text-xs text-muted mb-2 font-medium">
                  {q ? `搜索结果 (${filteredArtists.length})` : `歌手目录 (${artists.length})`}
                </p>
                {filteredArtists.length ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {filteredArtists.map(a => {
                      const active = audio?.albumId === a.id;
                      return (
                        <button
                          key={a.id}
                          type="button"
                          className={`flex items-center gap-2 p-2 rounded-xl border text-left transition ${active ? 'border-primary bg-primary/20 text-primary' : 'border-white/10 bg-white/5 hover:bg-white/10 text-[#e6edf3]'}`}
                          onClick={() => {
                            audio?.open(a.id, a.title, 0, true);
                            onClose();
                          }}
                        >
                          <span className="text-sm shrink-0">🎤</span>
                          <span className="text-xs truncate font-medium flex-1">{a.title}</span>
                          {a.main_artist ? <span className="text-[9px] px-1 bg-white/10 text-muted rounded shrink-0">常用</span> : null}
                          {active && audio?.playing ? <span className="text-[10px] text-primary shrink-0 animate-pulse">▶</span> : null}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-6 text-muted text-sm">没有匹配的歌手</div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
