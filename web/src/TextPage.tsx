import { useEffect, useRef, useState } from 'react';
import { api, request } from './api';
import { usePaged } from './paged';
import VirtualGrid from './VirtualGrid';
import ChannelBar from './ChannelBar';
import { button, chip, divider, notify, select, store, stored } from './ui';
import './novels.css';

const NOVEL_FONT_SHEETS = [
  '/vendor/fonts/lxgw-wenkai-screen/font.css',
  '/vendor/fonts/ma-shan-zheng/font.css',
];

function ensureNovelFontsLoaded(doc: Document = document) {
  if (!doc.head) return;
  for (const href of NOVEL_FONT_SHEETS) {
    if (doc.head.querySelector(`link[data-omnihub-font="${href}"]`)) continue;
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.omnihubFont = href;
    doc.head.appendChild(link);
  }
}

// 文本页：小说（书架 + EPUB/TXT 阅读器，进度与桌面端共用）与文档（media_library/docs 目录浏览，md/rst 整篇渲染）。
type Novel = { id: string; title: string; category: string; format: string; library_id: string; chapter_index?: number };
type Category = { category: string; count: number };

export default function TextPage({ active }: { active: boolean }) {
  const [part, setPart] = useState<'novels' | 'docs'>(() => linkedDoc() ? 'docs' : linkedBook() ? 'novels' : stored('omnihub.text.part', 'novels'));
  useEffect(() => store('omnihub.text.part', part), [part]);
  if (!active) return null;
  // 小说/文档的切换放进各自工具条的最前面，不单独占一行。
  const switcher = <>
    <button className={chip(part === 'novels')} onClick={() => { setPart('novels'); window.history.replaceState(null, '', '#text'); }}>小说</button>
    <button className={chip(part === 'docs')} onClick={() => setPart('docs')}>文档</button>
  </>;
  return <section className="space-y-2">
    {part === 'novels' ? <Novels switcher={switcher} /> : <Docs switcher={switcher} />}
  </section>;
}

// ---------- 小说 ----------
// 每本书有可分享的地址 #text/book/<书 ID>。
const bookPrefix = '#text/book/';
function linkedBook(): Novel | undefined {
  if (!window.location.hash.startsWith(bookPrefix)) return undefined;
  const id = decodeURIComponent(window.location.hash.slice(bookPrefix.length));
  const name = id.slice(id.lastIndexOf('/') + 1), dot = name.lastIndexOf('.');
  return { id, title: dot > 0 ? name.slice(0, dot) : name, category: '', format: dot > 0 ? name.slice(dot + 1).toLowerCase() : '', library_id: id.slice(0, id.indexOf(':')) };
}
function Novels({ switcher }: { switcher: React.ReactNode }) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [recent, setRecent] = useState<Novel[]>([]);
  const [category, setCategory] = useState(() => stored('omnihub.text.category', '__recent'));
  const [book, setBook] = useState<Novel | undefined>(linkedBook);
  const [error, setError] = useState('');
  // 一级分组：standard（标准）与 nsfw 分开浏览、分开搜索；nsfw 只有等级够的账号才会出现。
  const [group, setGroup] = useState(() => stored('omnihub.text.group', 'standard'));
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => ensureNovelFontsLoaded(document), []);
  useEffect(() => store('omnihub.text.category', category), [category]);
  useEffect(() => store('omnihub.text.group', group), [group]);
  useEffect(() => { const t = window.setTimeout(() => setSearch(query.trim()), 300); return () => window.clearTimeout(t); }, [query]);
  useEffect(() => {
    const hash = book ? bookPrefix + encodeURIComponent(book.id) : '#text';
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
  }, [book]);
  useEffect(() => {
    if (book) return;
    const controller = new AbortController();
    api<Category[] | null>('/api/media/text/novel-categories', { signal: controller.signal }).then(list => setCategories(list ?? [])).catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); });
    api<Novel[]>('/api/media/text/recent', { signal: controller.signal }).then(setRecent).catch(() => undefined);
    return () => controller.abort();
  }, [book]);
  const groupOf = (c: string) => c.split('/')[0];
  const groups = [...new Set(categories.map(c => groupOf(c.category)))].sort((a, b) => (a === 'standard' ? -1 : b === 'standard' ? 1 : a.localeCompare(b)));
  const currentGroup = groups.includes(group) ? group : groups[0] ?? 'standard';
  const inGroup = categories.filter(c => groupOf(c.category) === currentGroup);
  const showRecent = !search && category === '__recent';
  const endpoint = book ? '' : search ? `/api/media/text/novels?${new URLSearchParams({ group: currentGroup, q: search })}`
    : showRecent ? '' : `/api/media/text/novels?category=${encodeURIComponent(category)}`;
  const paged = usePaged<Novel>(endpoint);
  const shownRecent = recent.filter(b => groupOf(b.category) === currentGroup);
  if (book) return <BookReader book={book} onClose={() => setBook(undefined)} />;
  const total = showRecent ? shownRecent.length : paged.total;
  const item = (i: number) => showRecent ? shownRecent[i] : paged.item(i);
  const groupName = (g: string) => g === 'nsfw' ? 'NSFW' : g === 'standard' ? '标准' : g || '未分组';
  const latestBook = !search && !showRecent ? shownRecent[0] : undefined;
  return <div className="space-y-2.5">
    {/* 一行：小说 | 文档 ‖ 标准 | NSFW ‖ 搜索 */}
    <div className="flex flex-wrap items-center gap-1.5">
      {switcher}
      {groups.length > 1 ? <><span className={divider} />{groups.map(g => <button key={g} className={`rounded-md px-2.5 py-0.5 text-sm ${g === currentGroup ? 'bg-panel text-primary' : 'text-muted hover:text-foreground'}`}
        onClick={() => { setGroup(g); setCategory('__recent'); }}>{groupName(g)}</button>)}</> : null}
      <span className={divider} />
      <div className="flex items-center gap-1">
        <input className={`${select} w-44`} placeholder={`搜索${groupName(currentGroup)}书名`} value={query} onChange={e => setQuery(e.target.value)} />
        {query ? <button className="rounded px-1.5 py-0.5 text-xs text-muted hover:text-foreground" onClick={() => setQuery('')} title="清空搜索">✕</button> : null}
      </div>
      {search ? <span className="text-xs text-muted">{paged.total} 本</span> : null}
    </div>
    {!search ? <ChannelBar groups={inGroup.map(c => ({ id: c.category, label: c.category.split('/').pop() || '未分类', count: c.count }))} pins={[]}
      basicItems={[{ channel: '__recent', label: '最近阅读' }]} channel={showRecent ? '__recent' : `group:${category}`} onPick={value => setCategory(value.startsWith('group:') ? value.slice(6) : '__recent')} /> : null}
    {latestBook ? <div className="novel-resume-banner">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">上次读到 · 第 {(latestBook.chapter_index ?? 0) + 1} 章</p>
        <p className="truncate text-sm font-medium" style={{ fontFamily: "'LXGW WenKai Screen', 'Noto Serif CJK SC', serif" }}>{latestBook.title}</p>
      </div>
      <button className={button} onClick={() => setBook(latestBook)}>继续阅读</button>
    </div> : null}
    {error || paged.error ? <p className="text-sm text-danger">{error || paged.error}</p> : null}
    {showRecent && !shownRecent.length ? <p className="text-sm text-muted">{categories.length ? '还没有阅读记录（登录后才会记录进度）。从上面选一个分类。' : '没有小说。'}</p> : null}
    <VirtualGrid total={total} minColumnWidth={142} aspect={3 / 4} extraHeight={52} gap={12} render={i => {
      const b = item(i);
      if (!b) return <div className="h-full rounded-[10px] border border-line bg-panel" />;
      return <button className="novel-cover-card" onClick={() => setBook(b)}>
        <div className="novel-cover-art">
          <BookCover title={b.title} />
          {b.format === 'epub' ? <img className="absolute inset-0 h-full w-full object-cover" src={`/api/media/text/epub/cover?path=${encodeURIComponent(b.id)}`} alt="" loading="lazy" decoding="async" /> : null}
          <span className="novel-format-badge">{b.format.toUpperCase()}</span>
        </div>
        <div className="novel-card-meta">
          <p className="novel-card-title">{b.title}</p>
          <p className="novel-card-sub">{showRecent ? `读到第 ${(b.chapter_index ?? 0) + 1} 章` : search ? b.category.split('/').pop() : (b.category.split('/').pop() || b.format.toUpperCase())}</p>
        </div>
      </button>;
    }} />
  </div>;
}

const COVER_PALETTES = [
  'linear-gradient(155deg, #2b3c4d 0%, #18232e 100%)', // 青黛墨蓝
  'linear-gradient(155deg, #3c4b39 0%, #1f291e 100%)', // 松烟竹青
  'linear-gradient(155deg, #54322b 0%, #2d1814 100%)', // 朱砂古褐
  'linear-gradient(155deg, #47394d 0%, #241b28 100%)', // 紫檀暗韵
  'linear-gradient(155deg, #4b4232 0%, #262118 100%)', // 古茶宣褐
  'linear-gradient(155deg, #2d3e3b 0%, #172120 100%)', // 苍翠黛绿
];

// 没有封面时生成线装题签风封面（EPUB 无封面时接口返回透明图，盖在上面不影响）。
function BookCover({ title }: { title: string }) {
  let h = 0;
  for (const c of title) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const bg = COVER_PALETTES[h % COVER_PALETTES.length];
  return <div className="novel-spine-cover" style={{ background: bg }}>
    <div className="novel-title-plaque">{title}</div>
  </div>;
}

type Epub = { title: string; author: string; asset_base: string; chapters: { title: string; entry: string }[] };
type Saved = { position: { start_line: number; byte_offset: number; chapter_index: number; scroll_ratio: number } | null; can_save: boolean; file_version?: string };

function BookReader({ book, onClose }: { book: Novel; onClose(): void }) {
  const [saved, setSaved] = useState<Saved>();
  const [error, setError] = useState('');
  const look = useLook();
  useEffect(() => {
    ensureNovelFontsLoaded(document);
    if (!sessionStorage.getItem('omnihub.novel.hint')) {
      sessionStorage.setItem('omnihub.novel.hint', '1');
      notify('轻点屏幕中间呼出目录与排版，点两侧翻屏');
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    api<Saved>(`/api/media/text/progress?document_id=${encodeURIComponent(book.id)}`, { signal: controller.signal })
      .then(setSaved).catch((e: Error) => { if (!controller.signal.aborted) { setError(`读取进度失败：${e.message}`); setSaved({ position: null, can_save: false }); } });
    return () => controller.abort();
  }, [book.id]);
  const save = (body: Record<string, number>) => {
    if (!saved?.can_save) return;
    request('/api/media/text/progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ document_id: book.id, start_line: 1, byte_offset: 0, chapter_index: 0, scroll_ratio: 0, ...body }) })
      .then(() => setError('')).catch((e: Error) => setError(`进度保存失败：${e.message}`));
  };
  const bg = look.theme.stage;
  if (!saved) {
    return <div className="novel-reader-viewport" style={{ background: bg, color: look.theme.text }}>
      <div className="novel-hud-top" style={{ background: look.theme.dark ? 'rgba(20, 24, 30, 0.92)' : 'rgba(246, 240, 228, 0.92)' }}>
        <button className="novel-hud-btn" onClick={onClose}>← 书架</button>
        <div className="novel-hud-title"><h2>{book.title}</h2></div>
      </div>
      <div className="flex flex-1 items-center justify-center"><p role="status" className="text-sm opacity-75">正在打开…</p></div>
    </div>;
  }
  return book.format === 'epub'
    ? <EpubReader book={book} saved={saved} save={save} onClose={onClose} look={look} error={error} />
    : <TxtReader book={book} saved={saved} save={save} onClose={onClose} look={look} error={error} />;
}

type FontId = 'wenkai' | 'mashanzheng' | 'serif' | 'sans';
type ThemeId = 'ink' | 'paper' | 'sage' | 'sepia';
type WidthId = 'narrow' | 'medium' | 'wide';

const FONTS: { id: FontId; label: string; family: string; previewFamily: string }[] = [
  { id: 'wenkai', label: '文楷', family: "'LXGW WenKai Screen', 'KaiTi', 'STKaiti', 'Noto Serif CJK SC', serif", previewFamily: "'LXGW WenKai Screen', serif" },
  { id: 'mashanzheng', label: '毛笔楷书', family: "'Ma Shan Zheng', 'LXGW WenKai Screen', 'KaiTi', 'STKaiti', serif", previewFamily: "'Ma Shan Zheng', serif" },
  { id: 'serif', label: '宋体', family: "'Noto Serif CJK SC', 'Songti SC', 'SimSun', Georgia, serif", previewFamily: "'Noto Serif CJK SC', serif" },
  { id: 'sans', label: '黑体', family: "'Noto Sans CJK SC', 'PingFang SC', 'Microsoft YaHei', sans-serif", previewFamily: "'Noto Sans CJK SC', sans-serif" },
];

const THEMES: { id: ThemeId; label: string; dark: boolean; stage: string; page: string; text: string; muted: string; border: string; link: string }[] = [
  { id: 'ink', label: '墨夜', dark: true, stage: '#12151a', page: '#171b21', text: '#dad4c8', muted: '#8c877c', border: '#2a303b', link: '#7dc4a8' },
  { id: 'paper', label: '宣纸', dark: false, stage: '#eae2d0', page: '#f8f3e8', text: '#2b241d', muted: '#7a6f62', border: '#ddd2bc', link: '#2d6a56' },
  { id: 'sage', label: '竹青', dark: false, stage: '#d3dec9', page: '#e6efdd', text: '#1f2d22', muted: '#5a6b5d', border: '#c0cfb4', link: '#1f6448' },
  { id: 'sepia', label: '羊皮', dark: false, stage: '#e3d3b6', page: '#f0e3ca', text: '#3a2a19', muted: '#7a6650', border: '#d1bc99', link: '#7a451c' },
];

const LINE_HEIGHTS = [
  { value: 1.65, label: '紧凑' },
  { value: 1.9, label: '舒朗' },
  { value: 2.2, label: '宽松' },
];

const LETTER_SPACINGS = [
  { value: 0, label: '标准' },
  { value: 0.03, label: '微疏' },
  { value: 0.06, label: '疏朗' },
];

const WIDTHS: { id: WidthId; label: string; css: string }[] = [
  { id: 'narrow', label: '窄栏', css: '36em' },
  { id: 'medium', label: '适中', css: '46em' },
  { id: 'wide', label: '宽栏', css: '58em' },
];

// 阅读器外观（字体、纸张主题、字号、行距、字距、版宽）保存在本浏览器。
function useLook() {
  const [size, setSize] = useState(() => stored('omnihub.text.size', 19));
  const [themeId, setThemeId] = useState<ThemeId>(() => {
    const saved = stored<ThemeId | ''>('omnihub.text.theme', '');
    if (saved && THEMES.some(t => t.id === saved)) return saved;
    return stored('omnihub.text.night', true) ? 'ink' : 'paper';
  });
  const [fontId, setFontId] = useState<FontId>(() => stored<FontId>('omnihub.text.font', 'wenkai'));
  const [lineHeight, setLineHeight] = useState(() => stored('omnihub.text.lineHeight', 1.9));
  const [letterSpacing, setLetterSpacing] = useState(() => stored('omnihub.text.letterSpacing', 0.03));
  const [widthId, setWidthId] = useState<WidthId>(() => stored<WidthId>('omnihub.text.width', 'medium'));
  const [open, setOpen] = useState(false);

  useEffect(() => store('omnihub.text.size', size), [size]);
  useEffect(() => store('omnihub.text.theme', themeId), [themeId]);
  useEffect(() => store('omnihub.text.font', fontId), [fontId]);
  useEffect(() => store('omnihub.text.lineHeight', lineHeight), [lineHeight]);
  useEffect(() => store('omnihub.text.letterSpacing', letterSpacing), [letterSpacing]);
  useEffect(() => store('omnihub.text.width', widthId), [widthId]);

  const theme = THEMES.find(t => t.id === themeId) ?? THEMES[0];
  const font = FONTS.find(f => f.id === fontId) ?? FONTS[0];
  const width = WIDTHS.find(w => w.id === widthId) ?? WIDTHS[1];

  const trigger = (
    <button className="novel-hud-btn" aria-expanded={open} onClick={() => setOpen(v => !v)} title="排版与字体设置">
      Aa 排版
    </button>
  );

  const panel = open ? (
    <div className="novel-popover" role="dialog" aria-label="排版设置" onClick={e => e.stopPropagation()}>
      <div className="novel-setting-group">
        <div className="novel-setting-label">正文书法与阅读字体</div>
        <div className="novel-option-grid">
          {FONTS.map(f => (
            <button key={f.id} className={`novel-opt-btn${f.id === font.id ? ' is-active' : ''}`}
              style={{ fontFamily: f.previewFamily }}
              onClick={() => setFontId(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <div className="novel-setting-group">
        <div className="novel-setting-label">纸张与护眼配色</div>
        <div className="novel-option-grid">
          {THEMES.map(t => (
            <button key={t.id} className={`novel-opt-btn${t.id === theme.id ? ' is-active' : ''}`}
              onClick={() => setThemeId(t.id)}>
              <span className="novel-theme-dot" style={{ background: t.page }} />
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="novel-setting-group">
        <div className="novel-setting-label">字号</div>
        <div className="novel-option-row">
          <button className={button} onClick={() => setSize(s => Math.max(14, s - 2))}>A−</button>
          <span className="min-w-12 text-center text-sm">{size}px</span>
          <button className={button} onClick={() => setSize(s => Math.min(34, s + 2))}>A+</button>
        </div>
      </div>
      <div className="novel-setting-group">
        <div className="novel-setting-label">行距</div>
        <div className="novel-option-row">
          {LINE_HEIGHTS.map(lh => (
            <button key={lh.value} className={`novel-opt-btn${lineHeight === lh.value ? ' is-active' : ''}`}
              onClick={() => setLineHeight(lh.value)}>
              {lh.label}
            </button>
          ))}
        </div>
      </div>
      <div className="novel-setting-group">
        <div className="novel-setting-label">字距（练字/赏字呼吸感）</div>
        <div className="novel-option-row">
          {LETTER_SPACINGS.map(ls => (
            <button key={ls.value} className={`novel-opt-btn${letterSpacing === ls.value ? ' is-active' : ''}`}
              onClick={() => setLetterSpacing(ls.value)}>
              {ls.label}
            </button>
          ))}
        </div>
      </div>
      <div className="novel-setting-group">
        <div className="novel-setting-label">版心宽度（桌面）</div>
        <div className="novel-option-row">
          {WIDTHS.map(w => (
            <button key={w.id} className={`novel-opt-btn${w.id === width.id ? ' is-active' : ''}`}
              onClick={() => setWidthId(w.id)}>
              {w.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  ) : null;

  return { size, theme, font, lineHeight, letterSpacing, width, trigger, panel, closePanel: () => setOpen(false), open };
}

type LookState = ReturnType<typeof useLook>;

function EpubReader({ book, saved, save, onClose, look, error: saveError }: {
  book: Novel; saved: Saved; save(body: Record<string, number>): void; onClose(): void; look: LookState; error: string;
}) {
  const [info, setInfo] = useState<Epub>();
  const [chapter, setChapter] = useState(saved.position?.chapter_index ?? 0);
  const [error, setError] = useState('');
  const [hud, setHud] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const tocActive = useRef<HTMLButtonElement>(null);
  const restore = useRef(saved.position?.scroll_ratio ?? 0);
  const ratio = useRef(0);
  const hudRef = useRef({ hud, tocOpen, open: look.open });
  hudRef.current = { hud, tocOpen, open: look.open };

  useEffect(() => {
    const controller = new AbortController();
    api<Epub>(`/api/media/text/epub/book?path=${encodeURIComponent(book.id)}`, { signal: controller.signal })
      .then(next => { setInfo(next); setChapter(c => Math.min(c, Math.max(0, next.chapters.length - 1))); })
      .catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [book.id]);

  // 翻章立即存一次；章内滚动停下 1 秒后存；离开时再存。
  const latest = useRef({ chapter, save });
  latest.current = { chapter, save };
  useEffect(() => () => latest.current.save({ chapter_index: latest.current.chapter, scroll_ratio: ratio.current }), []);

  const go = (index: number) => {
    if (!info || index < 0 || index >= info.chapters.length) return;
    restore.current = 0; ratio.current = 0; setChapter(index);
    save({ chapter_index: index, scroll_ratio: 0 });
  };
  const keys = useRef(go);
  keys.current = go;

  useEffect(() => {
    if (tocOpen) tocActive.current?.scrollIntoView({ block: 'center' });
  }, [tocOpen]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (tocOpen) setTocOpen(false);
        else if (look.open) look.closePanel();
        else if (hud) setHud(false);
        else onClose();
        return;
      }
      if ((e.target as HTMLElement).tagName === 'SELECT') return;
      if (e.key === 'ArrowLeft') keys.current(latest.current.chapter - 1);
      else if (e.key === 'ArrowRight') keys.current(latest.current.chapter + 1);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [hud, tocOpen, look, onClose]);

  // 章节页面同源（sandbox 允许同源、禁止脚本），加载后注入离线字体、排版与纸张配色。
  const styleFrame = () => {
    const doc = frame.current?.contentDocument;
    if (!doc?.documentElement) return;
    ensureNovelFontsLoaded(doc);
    let style = doc.getElementById('omnihub-look') as HTMLStyleElement | null;
    if (!style) { style = doc.createElement('style'); style.id = 'omnihub-look'; doc.head?.appendChild(style); }
    const t = look.theme;
    style.textContent = `
      html {
        font-size: ${look.size}px !important;
        background: ${t.stage} !important;
        color-scheme: ${t.dark ? 'dark' : 'light'};
      }
      body {
        max-width: ${look.width.css} !important;
        min-height: 100vh !important;
        margin: 0 auto !important;
        padding: 2em 2.4em 4.5em !important;
        background: ${t.page} !important;
        color: ${t.text} !important;
        border-left: 1px solid ${t.border} !important;
        border-right: 1px solid ${t.border} !important;
        line-height: ${look.lineHeight} !important;
        letter-spacing: ${look.letterSpacing}em !important;
        font-size: 1rem !important;
        font-family: ${look.font.family} !important;
        text-rendering: optimizeLegibility;
      }
      body, p, div, span, li, blockquote, dd, dt, td, th, h1, h2, h3, h4, h5, h6 {
        font-family: ${look.font.family} !important;
        color: inherit !important;
        border-color: ${t.border} !important;
      }
      p, div, span, li, blockquote, dd, dt, td, th, h1, h2, h3, h4, h5, h6 {
        background-color: transparent !important;
      }
      p { line-height: ${look.lineHeight} !important; margin: 0.65em 0 !important; }
      h1, h2, h3 { line-height: 1.4 !important; margin: 1.1em 0 0.7em !important; font-weight: 600 !important; }
      h1 { font-size: 1.4em !important; padding-bottom: 0.35em !important; border-bottom: 1px solid ${t.border} !important; }
      h2 { font-size: 1.22em !important; }
      blockquote { border-left: 3px solid ${t.border} !important; padding-left: 1em !important; color: ${t.muted} !important; }
      pre, code { font-family: ui-monospace, "Cascadia Code", "DejaVu Sans Mono", monospace !important; letter-spacing: 0 !important; }
      a { color: ${t.link} !important; text-decoration: underline; }
      img { display: block; max-width: 100%; height: auto; margin: 0.8em auto; border-radius: 6px; }
      @media (max-width: 760px) {
        html { background: ${t.page} !important; }
        body {
          max-width: none !important;
          margin: 0 !important;
          padding: 18px 18px 56px !important;
          border: 0 !important;
        }
      }
    `;
  };
  useEffect(styleFrame, [look.size, look.theme, look.font, look.lineHeight, look.letterSpacing, look.width]); // eslint-disable-line react-hooks/exhaustive-deps

  const onLoad = () => {
    styleFrame();
    const win = frame.current?.contentWindow, doc = frame.current?.contentDocument;
    if (!win || !doc) return;
    const max = () => Math.max(1, doc.documentElement.scrollHeight - win.innerHeight);
    if (restore.current > 0) win.scrollTo(0, restore.current * max());
    let timer = 0;
    win.addEventListener('scroll', () => {
      ratio.current = Math.min(1, win.scrollY / max());
      window.clearTimeout(timer);
      timer = window.setTimeout(() => latest.current.save({ chapter_index: latest.current.chapter, scroll_ratio: ratio.current }), 1000);
    });
    let downX = 0, downY = 0;
    doc.addEventListener('pointerdown', e => { downX = e.clientX; downY = e.clientY; });
    doc.addEventListener('click', e => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 10) return;
      if (win.getSelection()?.toString()) return;
      if ((e.target as HTMLElement | null)?.closest('a, button, input, select, summary')) return;
      if (hudRef.current.tocOpen || hudRef.current.open || hudRef.current.hud) {
        setTocOpen(false);
        look.closePanel();
        setHud(false);
        return;
      }
      const x = e.clientX, w = win.innerWidth || 1;
      if (x < w * 0.22) {
        if (win.scrollY <= 2) keys.current(latest.current.chapter - 1);
        else win.scrollBy({ top: -win.innerHeight * 0.88, behavior: 'smooth' });
      } else if (x > w * 0.78) {
        if (win.scrollY + win.innerHeight >= doc.documentElement.scrollHeight - 4) keys.current(latest.current.chapter + 1);
        else win.scrollBy({ top: win.innerHeight * 0.88, behavior: 'smooth' });
      } else {
        setHud(true);
      }
    });
    win.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Escape') {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: e.key }));
      }
    });
  };

  const t = look.theme;
  const hudSurface = t.dark ? 'rgba(20, 24, 30, 0.92)' : 'rgba(246, 240, 228, 0.94)';
  const currentTitle = info?.chapters[chapter]?.title || '';

  return <div className="novel-reader-viewport" style={{ background: t.stage, color: t.text }}>
    {error ? <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-danger">{error}</p>
      <button className={button} onClick={onClose}>← 返回书架</button>
    </div> : !info ? <div className="flex flex-1 items-center justify-center"><p role="status" className="text-sm opacity-75">正在打开…</p></div>
      : !info.chapters.length ? <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6">
        <p className="opacity-75">这本书没有可显示的章节。</p>
        <button className={button} onClick={onClose}>← 返回书架</button>
      </div> : <>
        <div className="novel-reader-stage">
          <iframe ref={frame} key={chapter} onLoad={onLoad} className="novel-stage-frame" title={currentTitle}
            sandbox="allow-same-origin" src={info.asset_base + info.chapters[chapter].entry.split('/').map(encodeURIComponent).join('/')} />
        </div>

        {!hud ? <div className="novel-quiet-status" style={{ color: t.muted }}>
          <span>{currentTitle}</span>
          <span>{chapter + 1}/{info.chapters.length}</span>
        </div> : null}

        {hud ? <>
          <div className="novel-hud-top" style={{ background: hudSurface, color: t.text }}>
            <button className="novel-hud-btn" onClick={onClose}>← 书架</button>
            <div className="novel-hud-title">
              <h2>{info.title || book.title}</h2>
              {info.author ? <p>{info.author}{!saved.can_save ? ' · 未登录不存进度' : ''}</p> : !saved.can_save ? <p>未登录不存进度</p> : null}
            </div>
            {saveError ? <span className="text-xs text-danger">{saveError}</span> : null}
            <button className="novel-hud-btn" onClick={() => { look.closePanel(); setTocOpen(true); }}>目录</button>
            {look.trigger}
          </div>

          <div className="novel-hud-bottom" style={{ background: hudSurface, color: t.text }}>
            <div className="novel-hud-chapter-row">
              <button className="novel-hud-btn" disabled={chapter === 0} onClick={() => go(chapter - 1)}>上一章</button>
              <span className="novel-hud-chapter-name">{chapter + 1}/{info.chapters.length} · {currentTitle}</span>
              <button className="novel-hud-btn" disabled={chapter >= info.chapters.length - 1} onClick={() => go(chapter + 1)}>下一章</button>
            </div>
          </div>
        </> : null}

        {look.panel}

        {tocOpen ? <>
          <div className="novel-toc-backdrop" onClick={() => setTocOpen(false)} />
          <aside className="novel-toc-drawer" aria-label="章节目录">
            <div className="novel-toc-header">
              <span className="truncate font-semibold" style={{ fontFamily: "'LXGW WenKai Screen', serif" }}>目录（{info.chapters.length}）</span>
              <button className={button} onClick={() => setTocOpen(false)}>关闭</button>
            </div>
            <div className="novel-toc-list">
              {info.chapters.map((c, i) => (
                <button key={i} ref={i === chapter ? tocActive : undefined}
                  className={`novel-toc-item${i === chapter ? ' is-active' : ''}`}
                  onClick={() => { go(i); setTocOpen(false); setHud(false); }}>
                  {i + 1}. {c.title}
                </button>
              ))}
            </div>
          </aside>
        </> : null}
      </>}
  </div>;
}

type Chunk = { lines: string[]; start_line: number; start_offset: number; total_lines: number; next_offset: number; has_more: boolean };

// TXT：按 300 行一段读取，进度记行号与字节偏移（与桌面端、旧网页端同一字段）。
function TxtReader({ book, saved, save, onClose, look, error: saveError }: {
  book: Novel; saved: Saved; save(body: Record<string, number>): void; onClose(): void; look: LookState; error: string;
}) {
  const [cursor, setCursor] = useState({ line: saved.position?.start_line ?? 1, offset: saved.position?.byte_offset ?? 0 });
  const [chunk, setChunk] = useState<Chunk>();
  const [history, setHistory] = useState<{ line: number; offset: number }[]>([]);
  const [error, setError] = useState('');
  const [hud, setHud] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const downPt = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const controller = new AbortController();
    api<Chunk>(`/api/media/text/chunk?path=${encodeURIComponent(book.id)}&start=${cursor.line}&limit=300${cursor.offset >= 0 ? `&offset=${cursor.offset}` : ''}`, { signal: controller.signal })
      .then(next => {
        setChunk(next); setError('');
        body.current?.scrollTo(0, 0);
        save({ start_line: next.start_line, byte_offset: next.start_offset });
      }).catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [book.id, cursor]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (look.open) look.closePanel();
        else if (hud) setHud(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [hud, look, onClose]);

  const prev = () => { setCursor(history.at(-1) ?? { line: Math.max(1, cursor.line - 300), offset: -1 }); setHistory(h => h.slice(0, -1)); };
  const next = () => { if (!chunk?.has_more) return; setHistory(h => [...h.slice(-255), { line: chunk.start_line, offset: chunk.start_offset }]); setCursor({ line: chunk.start_line + chunk.lines.length, offset: chunk.next_offset }); };

  const onBodyClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (Math.hypot(e.clientX - downPt.current.x, e.clientY - downPt.current.y) > 10) return;
    if (window.getSelection()?.toString()) return;
    if ((e.target as HTMLElement | null)?.closest('a, button, input, select')) return;
    if (look.open || hud) { look.closePanel(); setHud(false); return; }
    const scroller = body.current;
    const w = window.innerWidth || 1;
    if (scroller && e.clientX < w * 0.22) {
      if (scroller.scrollTop <= 2 && cursor.line > 1) prev();
      else scroller.scrollBy({ top: -scroller.clientHeight * 0.88, behavior: 'smooth' });
    } else if (scroller && e.clientX > w * 0.78) {
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4 && chunk?.has_more) next();
      else scroller.scrollBy({ top: scroller.clientHeight * 0.88, behavior: 'smooth' });
    } else {
      setHud(true);
    }
  };

  const t = look.theme;
  const hudSurface = t.dark ? 'rgba(20, 24, 30, 0.92)' : 'rgba(246, 240, 228, 0.94)';

  return <div className="novel-reader-viewport" style={{ background: t.stage, color: t.text }}>
    <div className="novel-reader-stage">
      <div ref={body} className="novel-txt-scroll"
        onPointerDown={e => { downPt.current = { x: e.clientX, y: e.clientY }; }}
        onClick={onBodyClick}>
        {error ? <p className="p-6 text-danger">{error}</p> : null}
        <div className="novel-txt-page" style={{
          maxWidth: look.width.css,
          background: t.page,
          color: t.text,
          border: `1px solid ${t.border}`,
          fontFamily: look.font.family,
          fontSize: look.size,
          lineHeight: look.lineHeight,
          letterSpacing: `${look.letterSpacing}em`,
        }}>
          {chunk?.lines.join('\n') ?? '正在读取…'}
        </div>
      </div>
    </div>

    {!hud ? <div className="novel-quiet-status" style={{ color: t.muted }}>
      <span>{book.title}</span>
      <span>{chunk ? `第 ${chunk.start_line} 行${chunk.total_lines ? ` / ${chunk.total_lines}` : ''}` : ''}</span>
    </div> : null}

    {hud ? <>
      <div className="novel-hud-top" style={{ background: hudSurface, color: t.text }}>
        <button className="novel-hud-btn" onClick={onClose}>← 书架</button>
        <div className="novel-hud-title">
          <h2>{book.title}</h2>
          {!saved.can_save ? <p>未登录不存进度</p> : null}
        </div>
        {saveError ? <span className="text-xs text-danger">{saveError}</span> : null}
        {look.trigger}
      </div>
      <div className="novel-hud-bottom" style={{ background: hudSurface, color: t.text }}>
        <div className="novel-hud-chapter-row">
          <button className="novel-hud-btn" disabled={cursor.line <= 1} onClick={prev}>上一段</button>
          <span className="novel-hud-chapter-name">{chunk ? `第 ${chunk.start_line} 行${chunk.total_lines ? ` / 共 ${chunk.total_lines} 行` : ''}` : '正在读取…'}</span>
          <button className="novel-hud-btn" disabled={!chunk?.has_more} onClick={next}>下一段</button>
        </div>
      </div>
    </> : null}

    {look.panel}
  </div>;
}

// ---------- 文档 ----------
type DocEntry = { name: string; path: string; is_dir: boolean; size?: number; library?: string };

const docName = (p: string) => p.slice(p.lastIndexOf('/') + 1);
// 每篇文档有可分享的地址 #text/doc/<逻辑路径>。
const docPrefix = '#text/doc/';
const linkedDoc = () => window.location.hash.startsWith(docPrefix) ? decodeURIComponent(window.location.hash.slice(docPrefix.length)) : '';
const parentDir = (p: string) => { const parent = p.slice(0, p.lastIndexOf('/')); return parent.endsWith(':media_library/docs') ? '' : parent; };
// 逻辑路径「库ID:media_library/docs/a/b.md」上解析相对链接；越出 docs 根目录的返回空。
function resolveDocLink(from: string, href: string) {
  const colon = from.indexOf(':');
  const lib = from.slice(0, colon), rel = from.slice(colon + 1);
  const target = decodeURIComponent(new URL(href.split('#')[0], `http://x/${rel.split('/').map(encodeURIComponent).join('/')}`).pathname.slice(1));
  return target.startsWith('media_library/docs/') ? `${lib}:${target}` : '';
}

function Docs({ switcher }: { switcher: React.ReactNode }) {
  const [doc, setDoc] = useState(() => linkedDoc() || stored('omnihub.docs.open', ''));
  const [dir, setDir] = useState(() => linkedDoc() ? parentDir(linkedDoc()) : stored('omnihub.docs.dir', ''));
  const [entries, setEntries] = useState<DocEntry[]>([]);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  // 输入框：当前目录即时筛选；同时按文件名搜索全部文档（停顿 300ms 后请求），结果显示在下面。
  const [hits, setHits] = useState<DocEntry[]>();
  useEffect(() => {
    const q = filter.trim();
    if (!q) { setHits(undefined); return; }
    const controller = new AbortController();
    const t = window.setTimeout(() => {
      api<DocEntry[]>(`/api/media/text/docs?q=${encodeURIComponent(q)}`, { signal: controller.signal }).then(setHits).catch(() => undefined);
    }, 300);
    return () => { window.clearTimeout(t); controller.abort(); };
  }, [filter]);
  useEffect(() => store('omnihub.docs.dir', dir), [dir]);
  useEffect(() => {
    store('omnihub.docs.open', doc);
    const hash = doc ? docPrefix + encodeURIComponent(doc) : '#text';
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
  }, [doc]);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    api<DocEntry[]>(`/api/media/text/docs${dir ? `?dir=${encodeURIComponent(dir)}` : ''}`, { signal: controller.signal })
      .then(setEntries).catch((e: Error) => { if (!controller.signal.aborted) { setEntries([]); setError(e.message); if (dir) setDir(''); } });
    return () => controller.abort();
  }, [dir]);
  const files = entries.filter(e => !e.is_dir);
  // 打开文档时，左侧目录切到它所在的目录，便于上一篇/下一篇。
  const open = (path: string) => { setDoc(path); setDir(parentDir(path)); };
  const index = files.findIndex(f => f.path === doc);
  const crumbs = dir ? dir.slice(dir.indexOf(':') + 1).split('/').slice(2) : [];
  const shown = filter ? entries.filter(e => e.name.toLowerCase().includes(filter.toLowerCase())) : entries;
  return <div className={`grid gap-3 ${doc ? 'md:grid-cols-[16rem_1fr]' : ''}`}>
    <aside className={`min-w-0 space-y-1 ${doc ? 'hidden md:block md:sticky md:top-14 md:max-h-[calc(100vh-5rem)] md:overflow-y-auto md:overflow-x-hidden' : ''}`}>
      <div className="flex flex-wrap items-center gap-1 break-all text-sm">
        {switcher}<span className={`${divider} mx-1`} />
        <button className="text-primary hover:underline" onClick={() => setDir('')}>文档</button>
        {crumbs.map((c, i) => <span key={i} className="flex items-center gap-1"><span className="text-muted">/</span>
          <button className="text-primary hover:underline" onClick={() => setDir(dir.slice(0, dir.indexOf(':') + 1) + 'media_library/docs/' + crumbs.slice(0, i + 1).join('/'))}>{c}</button></span>)}
      </div>
      <input className={`${select} w-full`} placeholder="搜索文档（文件名）" value={filter} onChange={e => setFilter(e.target.value)} />
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      {!error && !entries.length ? <p className="text-sm text-muted">这里没有文档。</p> : null}
      <div className={doc ? '' : 'grid gap-1 sm:grid-cols-2 lg:grid-cols-3'}>
        {shown.map(e => <button key={e.path} className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm ${e.path === doc ? 'bg-panel text-primary' : 'hover:bg-panel'}`}
          onClick={() => { setFilter(''); if (e.is_dir) setDir(e.path); else setDoc(e.path); }}>
          <span className="shrink-0">{e.is_dir ? '📁' : /\.rst$/i.test(e.name) ? '📘' : '📄'}</span><span className="min-w-0 truncate">{e.name}</span>
        </button>)}
      </div>
      {hits ? <div className="space-y-0.5 border-t border-line pt-2">
        <p className="text-xs text-muted">全部文档中匹配 {hits.length}{hits.length >= 300 ? '+' : ''} 篇</p>
        {hits.filter(h => !shown.some(e => e.path === h.path)).map(h => <button key={h.path} className={`block w-full rounded px-2 py-1 text-left text-sm ${h.path === doc ? 'bg-panel text-primary' : 'hover:bg-panel'}`}
          onClick={() => open(h.path)} title={h.path.slice(h.path.indexOf(':') + 1)}>
          <span className="block truncate">{h.name}</span>
          <span className="block truncate text-xs text-muted">{h.path.slice(h.path.indexOf(':') + 1).split('/').slice(2, -1).join(' / ')}</span>
        </button>)}
      </div> : null}
    </aside>
    {doc ? <DocReader key={doc} path={doc} onOpen={open} onClose={() => setDoc('')}
      prev={index > 0 ? files[index - 1].path : undefined} next={index >= 0 && index < files.length - 1 ? files[index + 1].path : undefined} /> : null}
  </div>;
}

type TocItem = { id: string; text: string; level: number };

function copyCodeText(text: string): boolean {
  if (navigator.clipboard && window.isSecureContext) {
    void navigator.clipboard.writeText(text);
    return true;
  }
  const area = document.createElement('textarea');
  area.value = text;
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  area.remove();
  return ok;
}

function DocReader({ path, onOpen, onClose, prev, next }: { path: string; onOpen(path: string): void; onClose(): void; prev?: string; next?: string }) {
  const [html, setHtml] = useState<string>();
  const [error, setError] = useState('');
  const [toc, setToc] = useState<TocItem[]>([]);
  const [activeTocId, setActiveTocId] = useState<string>('');
  const [showToc, setShowToc] = useState(() => stored<string>('omnihub.docs.toc', '1') === '1');
  const [wideMode, setWideMode] = useState(() => stored<string>('omnihub.docs.wide', '0') === '1');
  const [fontSize, setFontSize] = useState(() => Number(stored('omnihub.docs.size', '15')) || 15);
  const article = useRef<HTMLElement>(null);

  useEffect(() => store('omnihub.docs.toc', showToc ? '1' : '0'), [showToc]);
  useEffect(() => store('omnihub.docs.wide', wideMode ? '1' : '0'), [wideMode]);
  useEffect(() => store('omnihub.docs.size', String(fontSize)), [fontSize]);

  useEffect(() => {
    const controller = new AbortController();
    setHtml(undefined);
    setToc([]);
    request(`/api/media/text/raw?path=${encodeURIComponent(path)}`, { signal: controller.signal })
      .then(r => r.text())
      .then(async text => {
        const render = await import('./docs/render');
        const lower = path.toLowerCase();
        const out = lower.endsWith('.rst') ? await render.renderRstDoc(text) : lower.endsWith('.txt') ? `<pre>${render.escapeHtml(text)}</pre>` : await render.renderMarkdownDoc(text);
        if (!controller.signal.aborted) setHtml(out);
      }).catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [path]);

  useEffect(() => {
    if (html === undefined || !article.current) return;
    window.scrollTo(0, 0);
    const root = article.current;
    void import('./docs/render').then(r => article.current && r.drawDiagrams(article.current));

    // 1. Extract headings (h1, h2, h3) and assign stable anchor IDs for TOC
    const headings = [...root.querySelectorAll<HTMLElement>('h1, h2, h3')];
    const items: TocItem[] = [];
    headings.forEach((h, idx) => {
      const txt = (h.textContent || '').trim();
      if (!txt) return;
      if (!h.id) {
        h.id = `doc-sec-${idx + 1}`;
      }
      const level = Number(h.tagName.slice(1)) || 2;
      items.push({ id: h.id, text: txt, level });
    });
    setToc(items);
    setActiveTocId(items[0]?.id || '');

    // 2. Inject language badge + copy button header bar into all <pre> blocks
    const pres = [...root.querySelectorAll<HTMLElement>('pre')];
    pres.forEach(pre => {
      if (pre.dataset.enhanced === '1') return;
      pre.dataset.enhanced = '1';
      const codeEl = pre.querySelector('code');
      const cls = codeEl?.className || '';
      const langMatch = cls.match(/(?:language-|lang-)([\w-]+)/i);
      const lang = (langMatch?.[1] || 'code').toUpperCase();

      const wrapper = document.createElement('div');
      wrapper.className = 'my-3 overflow-hidden rounded-lg border border-line bg-[#0d1117]';

      const bar = document.createElement('div');
      bar.className = 'flex items-center justify-between border-b border-line/70 bg-panel px-3 py-1 text-xs text-muted';

      const langSpan = document.createElement('span');
      langSpan.className = 'font-mono text-[11px] uppercase tracking-wider';
      langSpan.textContent = lang;

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'rounded border border-line px-2 py-0.5 text-xs text-foreground hover:border-primary hover:text-primary';
      copyBtn.textContent = '复制代码';
      copyBtn.onclick = ev => {
        ev.stopPropagation();
        const raw = codeEl ? codeEl.textContent || '' : pre.textContent || '';
        copyCodeText(raw);
        copyBtn.textContent = '已复制';
        window.setTimeout(() => { copyBtn.textContent = '复制代码'; }, 1500);
      };

      bar.appendChild(langSpan);
      bar.appendChild(copyBtn);
      pre.parentNode?.insertBefore(wrapper, pre);
      wrapper.appendChild(bar);
      pre.style.margin = '0';
      pre.style.border = 'none';
      pre.style.borderRadius = '0';
      wrapper.appendChild(pre);
    });
  }, [html]);

  // Update active TOC heading on window scroll
  useEffect(() => {
    if (!toc.length) return;
    const onScroll = () => {
      const root = article.current;
      if (!root) return;
      let current = toc[0].id;
      for (const item of toc) {
        const el = document.getElementById(item.id);
        if (el && el.getBoundingClientRect().top <= 110) {
          current = item.id;
        }
      }
      setActiveTocId(current);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [toc]);

  const onClick = (e: React.MouseEvent) => {
    const anchor = (e.target as HTMLElement).closest('a[href^="#"]:not([data-doc])');
    if (anchor) {
      e.preventDefault();
      const id = decodeURIComponent(anchor.getAttribute('href')!.slice(1));
      [...article.current!.querySelectorAll('[id]')].find(el => el.id === id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const a = (e.target as HTMLElement).closest('a[data-doc]');
    if (!a) return;
    e.preventDefault();
    const target = resolveDocLink(path, a.getAttribute('data-doc') ?? '');
    if (target) onOpen(target); else setError('链接指向文档目录以外，无法打开');
  };

  const jumpToHeading = (id: string) => {
    setActiveTocId(id);
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const nav = <div className="flex flex-wrap items-center gap-1.5">
    <button className={button} onClick={onClose}>← 目录</button>
    <button className={button} disabled={!prev} onClick={() => prev && onOpen(prev)} title={prev ? docName(prev) : ''}>上一篇</button>
    <button className={button} disabled={!next} onClick={() => next && onOpen(next)} title={next ? docName(next) : ''}>下一篇</button>
  </div>;

  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2">
      {nav}
      <h2 className="min-w-0 flex-1 truncate font-semibold text-sm">{docName(path)}</h2>
      <div className="flex items-center gap-1.5 text-xs">
        <button className={button} onClick={() => setFontSize(s => Math.max(12, s - 1))}>A-</button>
        <span className="w-9 text-center font-mono text-muted">{fontSize}px</span>
        <button className={button} onClick={() => setFontSize(s => Math.min(22, s + 1))}>A+</button>
        <button className={chip(wideMode)} onClick={() => setWideMode(w => !w)}>{wideMode ? '宽屏' : '适中'}</button>
        {toc.length > 0 ? (
          <button className={chip(showToc)} onClick={() => setShowToc(v => !v)}>
            大纲 ({toc.length})
          </button>
        ) : null}
      </div>
    </div>
    {error ? <p className="text-danger">{error}</p> : null}
    {html === undefined && !error ? <p role="status">正在渲染…</p> : null}
    {html !== undefined ? (
      <div className={`grid gap-4 ${showToc && toc.length > 0 ? 'xl:grid-cols-[minmax(0,1fr)_15rem]' : ''}`}>
        <article
          ref={article}
          className={`doc-body min-w-0 rounded-lg border border-line bg-panel p-5 ${wideMode ? 'max-w-none' : 'max-w-4xl'}`}
          style={{ fontSize }}
          onClick={onClick}
          dangerouslySetInnerHTML={{ __html: html }}
        />
        {showToc && toc.length > 0 ? (
          <aside className="hidden xl:block xl:sticky xl:top-14 xl:max-h-[calc(100vh-5rem)] xl:overflow-y-auto rounded-lg border border-line bg-panel p-3 space-y-1.5 self-start">
            <div className="text-xs font-semibold text-muted pb-1 border-b border-line">文章大纲</div>
            <nav className="space-y-0.5">
              {toc.map(item => (
                <button
                  key={item.id}
                  onClick={() => jumpToHeading(item.id)}
                  className={`block w-full truncate rounded px-2 py-1 text-left text-xs transition ${
                    activeTocId === item.id
                      ? 'bg-primary/15 text-primary font-medium'
                      : 'text-muted hover:bg-background hover:text-foreground'
                  }`}
                  style={{ paddingLeft: `${(item.level - 1) * 10 + 8}px` }}
                  title={item.text}
                >
                  {item.text}
                </button>
              ))}
            </nav>
          </aside>
        ) : null}
      </div>
    ) : null}
    {html !== undefined ? nav : null}
  </div>;
}
