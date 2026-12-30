import { useEffect, useRef, useState } from 'react';
import { api, post, request } from './api';
import { button, chip, explain, notify, select, store, stored } from './ui';

type Game = { id: string; name: string; category: string; library_id: string; favorite?: boolean; marked_delete?: boolean; size_bytes?: number; last_played_at?: string; play_time_sec?: number };
type Grant = { token: string; kind: 'html' | 'retro'; url: string; expires_at: string; system?: string; bios?: string; bios_missing?: string; unsupported?: boolean; bios_lacking?: string[] };
const allCategories = [['rpg', 'RPG'], ['slg', 'SLG'], ['retro', '模拟器']] as const;
const art = (g: Game) => `/api/games/art?${new URLSearchParams({ library_id: g.library_id, id: g.id })}`;
// 模拟器游戏按系列分组（同 omni-deck），卡片上标机种（游戏目录名末尾括号，如 (GBA)）。
const franchises: [string, string, RegExp][] = [
  ['kov', '🐉 三国战纪与街机清版', /valour|oriental legend|warriors of fate|三国|西游/i],
  ['kof', '🥊 拳皇', /fighters|kof|热斗/i],
  ['mslug', '🪖 合金弹头', /metal slug|mslug/i],
  ['pokemon', '🐾 宝可梦', /pokemon|宝可梦|口袋妖怪/i],
  ['zelda', '🗡️ 塞尔达传说', /zelda|塞尔达/i],
  ['mario', '🍄 马里奥与瓦里奥', /mario|wario|yoshi|princess peach|马里奥|瓦里奥|耀西|碧姬/i],
  ['ff', '🔮 最终幻想', /final fantasy|最终幻想/i],
  ['contra', '🔫 魂斗罗', /contra|operation c|魂斗罗/i],
];
const franchiseOf = (g: Game) => franchises.find(([, , re]) => re.test(g.name))?.[0] ?? 'other';
const systemOf = (g: Game) => /\(([^()]+)\)\s*$/.exec(g.name)?.[1] ?? '';
const playUrl = (g: Game) => `/#play/${encodeURIComponent(g.library_id)}/${encodeURIComponent(g.id)}`;

// 网页游戏（RPG/SLG 的 HTML 版与复古模拟器）：服务端一次返回全部（几百个），这里按分类、收藏、名字筛选。
// 点卡片在新标签页打开（GamePlayer），每个标签各自申请、各自释放游戏授权，可以同时开几个。
export default function GameLibrary({ loggedIn = false }: { loggedIn?: boolean }) {
  const [category, setCategory] = useState(() => stored('omnihub.games.category', ''));
  const [query, setQuery] = useState('');
  const [revision, setRevision] = useState(0);
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const presentCats = allCategories.filter(([val]) => games.some(g => g.category === val));
  const markedDeleteCount = games.filter(g => g.marked_delete).length;
  const categories: (readonly [string, string])[] = [
    ['', '全部'],
    ...(loggedIn ? [['fav', '★ 收藏'] as const] : []),
    ...(loggedIn && markedDeleteCount > 0 ? [['delete', `🗑️ 待清理 (${markedDeleteCount})`] as const] : []),
    ...presentCats,
  ];
  const activeCat = categories.some(([val]) => val === category) ? category : '';
  useEffect(() => store('omnihub.games.category', activeCat), [activeCat]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    api<Game[]>('/api/games/list', { signal: controller.signal })
      .then(list => { if (!Array.isArray(list)) throw new Error('游戏清单响应无效'); setGames(list); })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);
  const favorite = (game: Game) => {
    const next = !game.favorite;
    post('/api/games/favorite', { id: game.id, favorite: next })
      .then(() => setGames(list => list.map(g => g.id === game.id ? { ...g, favorite: next } : g)))
      .catch((failure: Error) => notify(explain(failure, '收藏')));
  };
  const markDelete = (game: Game) => {
    const next = !game.marked_delete;
    post('/api/games/mark-delete', { id: game.id, marked: next })
      .then(() => {
        setGames(list => list.map(g => (g.id === game.id ? { ...g, marked_delete: next } : g)));
        notify(next ? `已将《${game.name}》标记为待清理` : `已取消《${game.name}》的待删标记`);
      })
      .catch((failure: Error) => notify(explain(failure, '标记待清理')));
  };
  const deleteGame = (game: Game) => {
    if (!window.confirm(`确认将《${game.name}》移入系统回收站以释放存储空间吗？`)) return;
    post<{ deleted: number; freed_bytes: number }>('/api/games/delete', { id: game.id, library_id: game.library_id })
      .then(res => {
        setGames(list => list.filter(g => g.id !== game.id));
        const sz = res.freed_bytes >= 1e9 ? `${(res.freed_bytes / 1e9).toFixed(2)} GB` : `${(res.freed_bytes / 1e6).toFixed(1)} MB`;
        notify(`已将《${game.name}》移入系统回收站，释放约 ${sz} 空间`);
      })
      .catch((failure: Error) => notify(explain(failure, '删除游戏')));
  };
  const batchDeleteMarked = () => {
    const targets = games.filter(g => g.marked_delete);
    if (!targets.length) return;
    const totalBytes = targets.reduce((sum, g) => sum + (g.size_bytes || 0), 0);
    const sz = totalBytes >= 1e9 ? `${(totalBytes / 1e9).toFixed(2)} GB` : `${(totalBytes / 1e6).toFixed(1)} MB`;
    if (!window.confirm(`确认将全部 ${targets.length} 款待删游戏移入系统回收站吗？\n预计可释放约 ${sz} 存储空间。`)) return;
    post<{ deleted: number; freed_bytes: number }>('/api/games/delete', { ids: targets.map(g => g.id) })
      .then(res => {
        const targetSet = new Set(targets.map(g => g.id));
        setGames(list => list.filter(g => !targetSet.has(g.id)));
        const freed = res.freed_bytes >= 1e9 ? `${(res.freed_bytes / 1e9).toFixed(2)} GB` : `${(res.freed_bytes / 1e6).toFixed(1)} MB`;
        notify(`已清空 ${res.deleted} 款待删游戏，成功释放约 ${freed} 空间！`);
      })
      .catch((failure: Error) => notify(explain(failure, '批量删除游戏')));
  };
  const needle = query.trim().toLowerCase();
  const shown = games.filter(g => (activeCat === 'fav' ? g.favorite : activeCat === 'delete' ? g.marked_delete : !activeCat || g.category === activeCat) && (!needle || g.name.toLowerCase().includes(needle)));
  const isRetroGroupView = (activeCat === 'retro' || (activeCat === '' && presentCats.length === 1 && presentCats[0][0] === 'retro')) && !needle;
  return <section className="space-y-3">
    <div className="flex flex-wrap items-center gap-1.5">
      {categories.map(([value, label]) => <button key={value} className={chip(activeCat === value)} onClick={() => setCategory(value)}>{label}</button>)}
      <input className={`${select} ml-auto w-44`} placeholder="搜索游戏" value={query} onChange={e => setQuery(e.target.value)} />
      <button className={button} disabled={loading} onClick={() => setRevision(value => value + 1)}>刷新</button>
    </div>
    {activeCat === 'delete' ? (
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-[#ff7b72]/40 bg-[#ff7b72]/10 text-sm">
        <div>
          <p className="font-semibold text-[#ff7b72]">
            已标记待清理游戏：{shown.length} 款，共占用 {formatSize(shown.reduce((sum, g) => sum + (g.size_bytes || 0), 0))}
          </p>
          <p className="text-xs text-muted mt-0.5">
            这些是你玩过标记为不好玩、不值得留的游戏。存储紧张时可在此一键移入系统回收站释放物理空间。
          </p>
        </div>
        {shown.length > 0 ? (
          <button
            type="button"
            className="px-3 py-1.5 rounded-lg bg-danger hover:bg-danger/80 text-white text-xs font-medium transition shadow-sm"
            onClick={batchDeleteMarked}
          >
            一键清空全部待删游戏
          </button>
        ) : null}
      </div>
    ) : null}
    {error ? <p role="alert" className="whitespace-pre-wrap text-danger">{error}</p> : null}
    {loading ? <p role="status">正在加载游戏…</p> : isRetroGroupView ? <div className="space-y-4">
      {[...franchises.map(([key, label]) => [key, label] as const), ['other', '🕹️ 其他复古经典'] as const].map(([key, label]) => {
        const list = shown.filter(g => franchiseOf(g) === key);
        return list.length ? <div key={key} className="space-y-2"><h3 className="text-sm font-semibold text-muted">{label} <span className="text-xs">{list.length}</span></h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">{list.map(game => <Card key={game.id} game={game} loggedIn={loggedIn} isDeleteView={false} onFavorite={favorite} onMarkDelete={markDelete} onDelete={deleteGame} />)}</div></div> : null;
      })}
    </div> : <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
      {shown.map(game => <Card key={game.id} game={game} loggedIn={loggedIn} isDeleteView={activeCat === 'delete'} onFavorite={favorite} onMarkDelete={markDelete} onDelete={deleteGame} />)}
      {!shown.length ? <p className="col-span-full text-muted">{activeCat === 'fav' ? '还没有收藏的游戏。' : activeCat === 'delete' ? '还没有标记为待删除的游戏。' : '没有匹配的游戏。'}</p> : null}
    </div>}
  </section>;
}

// 游玩时长（网页与桌面端合计，按账号）。
function playTime(sec: number) {
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60);
  return h > 0 ? `${h} 小时 ${m} 分` : `${Math.max(1, m)} 分钟`;
}

function formatSize(bytes?: number) {
  if (!bytes || bytes <= 0) return '';
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : `${(bytes / 1e6).toFixed(0)} MB`;
}

function Card({
  game,
  loggedIn,
  isDeleteView = false,
  onFavorite,
  onMarkDelete,
  onDelete,
}: {
  game: Game;
  loggedIn: boolean;
  isDeleteView?: boolean;
  onFavorite(g: Game): void;
  onMarkDelete(g: Game): void;
  onDelete(g: Game): void;
}) {
  const system = game.category === 'retro' ? systemOf(game) : '';
  return <article className="group relative overflow-hidden rounded-lg border border-line bg-panel hover:border-primary">
        <a className="block" href={playUrl(game)} target="_blank" rel="noopener" title={`在新标签页打开 ${game.name}`}>
          <div className="relative aspect-[4/3] bg-background">
            <span className="absolute inset-0 flex items-center justify-center p-2 text-center text-sm text-muted">{game.name}</span>
            <img className="absolute inset-0 h-full w-full object-cover" src={art(game)} alt="" loading="lazy" decoding="async" onError={e => { e.currentTarget.style.display = 'none'; }} />
            {system ? <span className="absolute left-1 top-1 rounded bg-black/70 px-1.5 text-xs text-white">{system}</span> : null}
          </div>
          <p className="truncate px-2 pt-1 text-sm">{system ? game.name.replace(/\s*\([^()]+\)\s*$/, '') : game.name}</p>
          <p className="truncate px-2 pb-1.5 text-xs text-muted">
            {game.category === 'retro' ? `模拟器 · ${system || '未知机种'}` : game.category.toUpperCase()}
            {game.size_bytes ? ` · ${formatSize(game.size_bytes)}` : ''}
            {game.play_time_sec ? ` · ${playTime(game.play_time_sec)}` : ''}
          </p>
        </a>
        {loggedIn ? (
          <div className="absolute right-1 top-1 flex items-center gap-1 z-10" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              className={`rounded-full px-1.5 py-0.5 text-xs transition ${game.marked_delete ? 'bg-danger/90 text-white font-bold shadow' : 'bg-black/70 text-white/70 opacity-60 hover:opacity-100'}`}
              onClick={e => { e.preventDefault(); onMarkDelete(game); }}
              title={game.marked_delete ? '已标记待清理（点击取消）' : '标记为待删除（不好玩/不留）'}
            >
              🗑️
            </button>
            <button
              type="button"
              className={`rounded-full bg-black/70 px-1.5 py-0.5 text-xs transition ${game.favorite ? 'text-[#e3b341]' : 'text-white/70 opacity-60 hover:opacity-100'}`}
              onClick={e => { e.preventDefault(); onFavorite(game); }}
              title={game.favorite ? '取消收藏' : '收藏'}
            >
              {game.favorite ? '★' : '☆'}
            </button>
          </div>
        ) : null}
        {isDeleteView ? (
          <div className="p-2 pt-0" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              className="w-full py-1 text-xs rounded-md bg-danger/20 hover:bg-danger text-[#ff7b72] hover:text-white font-medium transition"
              onClick={e => { e.preventDefault(); onDelete(game); }}
            >
              移入回收站
            </button>
          </div>
        ) : null}
      </article>;
}

// GamePlayer：新标签页里的游戏本体，铺满窗口。打开时申请授权，标签关闭（pagehide）时释放。
// 游戏在沙箱 iframe 里运行（不透明源），拿不到 omniHub 的登录凭证和接口。
export function GamePlayer({ libraryId, id }: { libraryId: string; id: string }) {
  const [grant, setGrant] = useState<Grant>();
  const [error, setError] = useState('');
  const [ignoreNoGL, setIgnoreNoGL] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const name = id.slice(id.indexOf('/') + 1);
  useEffect(() => {
    document.title = name;
    const clientID = Array.from(crypto.getRandomValues(new Uint8Array(16)), v => v.toString(16).padStart(2, '0')).join('');
    let current: Grant | undefined;
    const revoke = () => { if (current) void request(`/game-content/${encodeURIComponent(current.token)}/`, { method: 'DELETE', keepalive: true }).catch(() => undefined); current = undefined; };
    const controller = new AbortController();
    api<Grant>('/api/games/web/open', { method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ library_id: libraryId, id, client_id: clientID }) })
      .then(g => {
        if (!g.token || !['html', 'retro'].includes(g.kind) || !g.url.startsWith(`/game-content/${g.token}/`)) throw new Error('游戏入口响应无效');
        current = g; setGrant(g);
      }).catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); });
    window.addEventListener('pagehide', revoke);
    // 游玩时长：标签页在前台时每分钟告诉服务端「还在玩」；关标签时由 revoke 结束计时。
    const ping = window.setInterval(() => {
      if (current && document.visibilityState === 'visible') void request(`/game-content/${encodeURIComponent(current.token)}/__ping`, { method: 'POST' }).catch(() => undefined);
    }, 60_000);
    return () => { controller.abort(); window.clearInterval(ping); window.removeEventListener('pagehide', revoke); revoke(); };
  }, [libraryId, id, name]);
  // 游戏加载后把键盘焦点交给它（不用先点一下画面）。
  const focus = () => frame.current?.focus();
  if (error) return <div className="flex h-screen items-center justify-center bg-black p-6 text-center text-[#ff7b72]">打不开「{name}」：{error}</div>;
  if (!grant) return <div className="flex h-screen items-center justify-center bg-black text-[#8b949e]">正在打开「{name}」…</div>;
  const source = grant.kind === 'html' ? grant.url
    : `/players/${grant.kind}.html?${new URLSearchParams({ url: grant.url, ...(grant.system ? { core: grant.system } : {}), ...(grant.bios ? { bios: grant.bios } : {}) })}`;
  // 模拟器、RPG Maker MZ、Ren'Py 网页版都要 WebGL；浏览器关了图形加速时先说清楚，不让游戏自己报看不懂的错。
  if (!ignoreNoGL && !hasWebGL()) return <div className="flex h-screen items-center justify-center bg-black p-6 text-center leading-relaxed text-[#e6edf3]">
    <div>这个浏览器现在用不了 WebGL，「{name}」大概率会报错或无法开始。<br />
    通常是关了图形加速：Chrome 打开 <code>chrome://settings/system</code>，开启「使用图形加速功能（如果可用）」，然后重启浏览器。<br />
    也可以在 <code>chrome://gpu</code> 查看 WebGL 一栏的状态。<br />
    <button type="button" onClick={() => setIgnoreNoGL(true)} className="mt-4 rounded border border-[#30363d] px-3 py-1 text-[#8b949e] hover:text-[#e6edf3]">仍然打开</button></div>
  </div>;
  if (grant.bios_missing) return <div className="flex h-screen items-center justify-center bg-black p-6 text-center leading-relaxed text-[#e6edf3]">
    <div>「{name}」是街机基板游戏，需要 BIOS 固件 <b>{grant.bios_missing}</b>。<br />
    请把 {grant.bios_missing} 放到资源库的 <code>standalone_games/retro_games/bios/</code> 目录里再打开。</div>
  </div>;
  if (grant.bios_lacking?.length) return <div className="flex h-screen items-center justify-center bg-black p-6 text-center leading-relaxed text-[#e6edf3]">
    <div>「{name}」需要的 BIOS 包 <b>{grant.bios?.slice(grant.bios.lastIndexOf('/') + 1)}</b> 不完整，缺少：<b>{grant.bios_lacking.join('、')}</b>。<br />
    网页模拟器用的是 FBNeo，它的 BIOS 包比 MAME 版多几个文件；请换成 FBNeo 版的包，放到资源库的 <code>standalone_games/retro_games/bios/</code>。<br />
    也可以在 omniHub 桌面客户端里打开：桌面端用 MAME 核心，现有的 pgm.zip 就够用。</div>
  </div>;
  if (grant.unsupported) return <div className="flex h-screen items-center justify-center bg-black p-6 text-center leading-relaxed text-[#e6edf3]">
    <div>「{name}」是 IGS PGM2 二代基板游戏，网页模拟器（FBNeo）没有这个基板的驱动，在浏览器里玩不了。<br />
    在 omniHub 桌面客户端的「游戏 → 模拟器」里打开，会用本机 RetroArch 的 MAME 核心运行。</div>
  </div>;
  return <>
    <iframe ref={frame} title={name} src={source} onLoad={focus} className="fixed inset-0 h-full w-full border-0 bg-black"
      sandbox="allow-scripts allow-pointer-lock allow-modals allow-forms allow-downloads" allow="autoplay; fullscreen; screen-wake-lock *; gamepad *" referrerPolicy="no-referrer" />
    {grant.kind === 'retro' ? <KeyHint /> : null}
  </>;
}

function hasWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

// 模拟器键位（EmulatorJS 默认，可在模拟器右下角菜单的「控制设置」里改）。开始 10 秒显示，之后收起。
function KeyHint() {
  const [shown, setShown] = useState(true);
  useEffect(() => { const t = window.setTimeout(() => setShown(false), 10000); return () => window.clearTimeout(t); }, []);
  if (!shown) return null;
  return <div className="pointer-events-none fixed left-1/2 top-3 z-10 -translate-x-1/2 rounded-lg bg-black/75 px-4 py-2 text-center text-sm text-white">
    方向键 移动 · <b>Z</b> = A（确定）· <b>X</b> = B（取消）· <b>Enter</b> = START · <b>V</b> = SELECT · <b>A</b>/<b>S</b> = X/Y · <b>Q</b>/<b>E</b> = L/R
    <div className="text-xs text-[#8b949e]">手柄直接可用；键位可在模拟器菜单的「控制设置」里改</div>
  </div>;
}
