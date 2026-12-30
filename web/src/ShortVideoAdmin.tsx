import { useCallback, useEffect, useState } from 'react';
import { api, post } from './api';
import { useVisiblePolling } from './useVisiblePolling';
import DirectoryPicker from './DirectoryPicker';
import { button, notify, primaryButton } from './ui';
import PhoneThumbnails, { type PhoneReview } from './PhoneThumbnails';

type Stats = { videos: number; videos_probed: number; albums: number; thumbnails: number; thumbnail_failures: number; albums_imported: number; albums_on_disk: number; albums_cleanable: number };
type TranscodePlan = { library_id: string; library: string; platform: string; creator: string; files: number; checked: number; need: number; skip: number; unreadable: number; codec: number; size: number; fps: number; pix_fmt: number; audio: number; ready: boolean };
type Worker = { thumbnails_enabled: boolean; job: string; done: number; total: number; last_job: string; last_error: string; last_note: string; detail?: string; logs?: {time: string; message: string}[]; phone_review?: PhoneReview; transcode_plan?: TranscodePlan };
type Library = { library_id: string; name: string; stats: Stats; error?: string; copy_source?: boolean; fixed?: boolean };
type Status = { worker: Worker; libraries: Library[] | null; copy_targets: { library_id: string; name: string }[] | null; phone_maintenance?: boolean };
type Plan = { files: number; bytes: number; creators: string[] | number | null; conflicts: string[] | null; phone_free?: number; not_on_phone?: number; not_on_keep?: number };
// review：先读出计划给人看，确认后才执行；start 为空表示没有要做的
type Review = { text: string; warn: string; start: string; action: string; body: unknown };

const jobNames: Record<string, string> = { queued: '等待任务', 'phone-thumbs-history': '读取手机回收记录', 'phone-thumbs-plan': '核对手机旧封面', 'phone-thumbs-clean': '回收手机旧封面', 'phone-thumbs-restore': '恢复手机旧封面', scan: '扫描', import: '图集入库', clean: '清理已入库原目录', thumbnails: '生成缩略图', merge: '合并其他设备的数据', copy: '补充到其他资源库', phone: '同步到手机', 'clean-phone': '清理已同步到手机的视频', 'clean-partials': '清理残片文件', 'transcode-plan': '检查要转换的视频', transcode: '转换短视频', 'trash-unreadable': '回收无法读取的视频', 'trash-overlong': '移进系统回收站' };
const gb = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;
const creatorsText = (list: string[]) => list.length ? `\n${list.slice(0, 8).join('、')}${list.length > 8 ? ' 等' : ''}` : '';
const conflictsText = (list: string[]) => list.length ? `${list.length} 个同名文件大小不同，不会覆盖：${list.slice(0, 5).join('、')}` : '';

// ShortVideoAdmin 管理短视频索引：缩略图开关、扫描、图集入库与校验后清理原目录、合并其他设备的数据，
// 以及从下载落地的来源库补充到 SD 卡、同步到手机（与桌面端同一组接口）。有任务时每 2 秒刷新进度。
export default function ShortVideoAdmin() {
  const [status, setStatus] = useState<Status>();
  const [error, setError] = useState('');
  const [confirmClean, setConfirmClean] = useState(false);
  const [review, setReview] = useState<Review>();
  const [unreadableReview, setUnreadableReview] = useState<Review>();
  const [overlongReview, setOverlongReview] = useState<Review>();
  const [emptyTrashReview, setEmptyTrashReview] = useState<Review>();
  const [loading, setLoading] = useState('');
  const [unreadableLoading, setUnreadableLoading] = useState(false);
  const [overlongLoading, setOverlongLoading] = useState(false);
  const [emptyTrashLoading, setEmptyTrashLoading] = useState(false);
  const [merging, setMerging] = useState(false), [mergeTarget, setMergeTarget] = useState('');
  const [actionPending, setActionPending] = useState('');
  const [transcodeLib, setTranscodeLib] = useState(''), [transcodePlatform, setTranscodePlatform] = useState(''), [transcodeCreator, setTranscodeCreator] = useState('');
  const [creators, setCreators] = useState<{ id: string; name: string; platform: string }[]>([]);

  const load = useCallback((signal?: AbortSignal) => api<Status>('/api/media/shortvideo/admin/status', { signal })
    .then(next => {
      setStatus(next);
      setError('');
    })
    .catch((e: Error) => { if (!signal?.aborted) setError(e.message); }), []);

  const libraries = status?.libraries ?? [];
  // 来源库（下载落地的中转库）不生成缩略图、不入库图集，统计里不算它
  const source = libraries.find(l => l.copy_source);
  const processed = libraries.filter(l => !l.copy_source);
  const w = status?.worker;
  const busy = !!w?.job;
  const thumbsRunning = !!w?.thumbnails_enabled && processed.some(l => !l.error && l.stats.thumbnails + l.stats.thumbnail_failures < l.stats.videos + l.stats.albums);
  useVisiblePolling(load, busy || thumbsRunning ? 2000 : null);

  async function act(action: string, body: unknown = {}) {
    try {
      const res = await post<{ ok?: boolean; deleted?: number; freed_bytes?: number }>(`/api/media/shortvideo/admin/${action}`, body);
      if (action === 'trash-bin-empty' && res?.deleted !== undefined) {
        const freedText = (res.freed_bytes ?? 0) >= 1e9 ? `${((res.freed_bytes ?? 0) / 1e9).toFixed(2)} GB` : `${((res.freed_bytes ?? 0) / 1e6).toFixed(1)} MB`;
        notify(`已彻底清空系统回收站 ${res.deleted} 个文件，成功释放 ${freedText} 空间！`);
      }
    } catch (e) { setError((e as Error).message); }
    void load();
  }
  async function plan(action: string, body: unknown, message: string, build: (p: Plan) => Review) {
    setReview(undefined); setLoading(message);
    try { setReview(build(await post<Plan>(`/api/media/shortvideo/admin/${action}`, body))); }
    catch (e) { setReview({ text: (e as Error).message, warn: '', start: '', action: '', body: {} }); }
    finally { setLoading(''); }
  }
  const planCopy = (target: { library_id: string; name: string }) => plan('copy-plan', { to: target.library_id }, '正在比对…', p => {
    const creators = (p.creators as string[] | null) ?? [];
    return { text: `${source!.name} → ${target.name}：${p.files > 0 ? `${creators.length} 个博主，复制 ${p.files} 个文件（${gb(p.bytes)}）${creatorsText(creators)}` : '没有要补充的。'}`,
      warn: conflictsText(p.conflicts ?? []), start: p.files > 0 ? '开始补充' : '', action: 'copy', body: { to: target.library_id } };
  });
  const planPhone = () => plan('phone-plan', {}, '正在连接手机、读取手机上的文件清单（文件多时要十几秒）…', p => {
    const creators = (p.creators as string[] | null) ?? [];
    const free = p.phone_free ?? 0;
    return { text: `${source!.name} → 手机：${p.files > 0 ? `${creators.length} 个博主，复制 ${p.files} 个文件（${gb(p.bytes)}）${creatorsText(creators)}\n传输时别拔线；断了重新点一次，从断点接着传。` : '手机上已经都有了。'}`,
      warn: [free && p.bytes > free - 10 * 1073741824 ? `手机只剩 ${gb(free)}，放不下这次的 ${gb(p.bytes)}：会传到手机剩 10 GB 左右时停下，没传的下次接着传。` : free ? `手机剩余 ${gb(free)}。` : '', conflictsText(p.conflicts ?? [])].filter(Boolean).join('\n'),
      start: p.files > 0 ? '开始同步到手机' : '', action: 'phone', body: {} };
  });
  const planClean = () => plan('clean-plan', {}, '正在连接手机、核对哪些视频手机上已经有了…', p => {
    const kept = [p.not_on_phone ? `手机上还没有（或大小不同）的 ${p.not_on_phone} 个` : '', p.not_on_keep ? `SD 卡已有的博主那边还没补上的 ${p.not_on_keep} 个` : ''].filter(Boolean).join('，');
    return { text: p.files > 0 ? `移进回收站：${p.creators} 个博主的 ${p.files} 个文件（${gb(p.bytes)}），都已在手机上（同名同大小）。downloaded.txt 全部保留。` : '没有可以清理的。',
      warn: kept ? `保留不动：${kept}。` : '', start: p.files > 0 ? '移进回收站' : '', action: 'clean-phone', body: {} };
  });
  const planPartials = () => plan('partials-plan', {}, '正在扫描各短视频库的残片与 0 字节文件…', p => {
    const samples = (p.creators as string[] | null) ?? [];
    const mb = `${(p.bytes / 1e6).toFixed(1)} MB`;
    return {
      text: p.files > 0 ? `扫描到 ${p.files} 个残片/空文件（共 ${mb}）：\n${samples.slice(0, 10).join('\n')}${samples.length > 10 ? '\n…' : ''}` : '没有发现 .part / .ytdl / .temp.mp4 或 0 字节残片文件。',
      warn: p.files > 0 ? '确认后将全部移入系统回收站，正常视频、图集与 downloaded.txt 不受影响。' : '',
      start: p.files > 0 ? '移进回收站' : '',
      action: 'clean-partials',
      body: {},
    };
  });

  const cleanable = processed.reduce((n, l) => n + (l.error ? 0 : l.stats.albums_cleanable), 0);
  const importable = processed.reduce((n, l) => n + (l.error ? 0 : l.stats.albums_on_disk - l.stats.albums_cleanable), 0);
  const mergeTargets = libraries.filter(l => !l.error);
  const transcodeTargets = libraries.filter(l => !l.error && !l.fixed);
  const chosenLib = transcodeLib || transcodeTargets[0]?.library_id || '';
  useEffect(() => {
    if (!chosenLib) { setCreators([]); return; }
    const q = new URLSearchParams({ library_id: chosenLib });
    api<{ id: string; name: string; platform: string }[]>(`/api/media/shortvideo/creators?${q}`).then(setCreators).catch(() => setCreators([]));
  }, [chosenLib]);
  const shortPlatforms = ['抖音', '快手', 'TikTok', '小红书'];
  const shortCreators = creators.filter(c => shortPlatforms.includes(c.platform));
  const platforms = [...new Set(shortCreators.map(c => c.platform).filter(Boolean))];
  const shownCreators = transcodePlatform ? shortCreators.filter(c => c.platform === transcodePlatform) : shortCreators;
  const transcodePlan = w?.transcode_plan;
  const planMatches = !!transcodePlan && transcodePlan.library_id === chosenLib && transcodePlan.platform === transcodePlatform && transcodePlan.creator === transcodeCreator;
  const checking = w?.job === 'transcode-plan' || w?.job === 'transcode';
  const reasonText = (p: TranscodePlan) => [
    p.codec ? `编码不符 ${p.codec}` : '',
    p.size ? `短边大于 720：${p.size}` : '',
    p.fps ? `超过 30 帧：${p.fps}` : '',
    p.pix_fmt ? `像素格式不符 ${p.pix_fmt}` : '',
    p.audio ? `音频不是 AAC：${p.audio}` : '',
  ].filter(Boolean).join('，');
  const checkTranscode = async () => {
    setError('');
    setActionPending('正在启动检查…');
    try {
      await post('/api/media/shortvideo/admin/transcode-plan', { library_id: chosenLib, platform: transcodePlatform, creator: transcodeCreator });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActionPending('');
    }
    void load();
  };
  const startTranscode = async () => {
    setError('');
    setActionPending('正在启动转换…');
    try {
      await post('/api/media/shortvideo/admin/transcode', { library_id: chosenLib, platform: transcodePlatform, creator: transcodeCreator });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActionPending('');
    }
    void load();
  };
  const planUnreadable = async () => {
    setUnreadableReview(undefined); setUnreadableLoading(true);
    try {
      const plan = await post<{ files: { id: string; size: number }[] | null }>('/api/media/shortvideo/admin/unreadable-plan', { library_id: chosenLib, platform: transcodePlatform, creator: transcodeCreator });
      const files = plan.files ?? [];
      setUnreadableReview({
        text: files.length ? `移进短视频回收站：${files.length} 个无法读取的视频。\n${files.map(file => file.id).join('\n')}` : '没有无法读取的视频。',
        warn: files.length ? '文件还在，可以在短视频页的回收站里恢复。照片回收站不动。' : '',
        start: files.length ? '移进回收站' : '',
        action: 'trash-unreadable',
        body: { library_id: chosenLib, platform: transcodePlatform, creator: transcodeCreator },
      });
    } catch (e) { setUnreadableReview({ text: (e as Error).message, warn: '', start: '', action: '', body: {} }); }
    finally { setUnreadableLoading(false); }
  };
  const planOverlong = async () => {
    setOverlongReview(undefined);
    setOverlongLoading(true);
    try {
      const res = await post<{ files: number; bytes: number; samples: { id: string; title: string; duration: number; size: number }[] | null }>(
        '/api/media/shortvideo/admin/overlong-plan',
        { library_id: chosenLib, platform: transcodePlatform, creator: transcodeCreator }
      );
      const samples = res.samples ?? [];
      const mb = `${(res.bytes / 1e6).toFixed(1)} MB`;
      const gbText = res.bytes >= 1e9 ? `${(res.bytes / 1e9).toFixed(2)} GB` : mb;
      setOverlongReview({
        text: res.files > 0
          ? `扫描到 ${res.files} 个超长视频（时长 > 60 秒，共 ${gbText}）：\n${samples.map(s => `• ${s.id}（${Math.floor(s.duration / 60)}分${Math.round(s.duration % 60)}秒 · ${(s.size / 1e6).toFixed(1)} MB）`).join('\n')}${res.files > samples.length ? `\n…等共 ${res.files} 个` : ''}`
          : '没有发现时长超过 1 分钟的短视频。',
        warn: res.files > 0
          ? '【存放说明】点击「移进系统回收站」后：\n• 电脑端（Deck）：文件安全移入操作系统的系统废纸篓（~/.local/share/Trash）；\n• 手机端（Android）：文件安全移入手机资源库根目录的安全隔离区（.Trash-xxx/）；\n文件移入后立刻离开短视频库（downloaded.txt 完整保留），不再在网页列表中出现。\n注意：物理闪存空间只有在清空回收站后才会真正释放！'
          : '',
        start: res.files > 0 ? '移进系统回收站' : '',
        action: 'trash-overlong',
        body: { library_id: chosenLib, platform: transcodePlatform, creator: transcodeCreator },
      });
    } catch (e) {
      setOverlongReview({ text: (e as Error).message, warn: '', start: '', action: '', body: {} });
    } finally {
      setOverlongLoading(false);
    }
  };
  const planEmptyTrash = async () => {
    setEmptyTrashReview(undefined);
    setEmptyTrashLoading(true);
    try {
      const st = await post<{ files: number; bytes: number; dirs: string[] }>('/api/media/shortvideo/admin/trash-bin-status', { library_id: chosenLib });
      if (!st.files) {
        notify('当前系统回收站为空，无需清理');
        return;
      }
      const mb = `${(st.bytes / 1e6).toFixed(1)} MB`;
      const gbText = st.bytes >= 1e9 ? `${(st.bytes / 1e9).toFixed(2)} GB` : mb;
      setEmptyTrashReview({
        text: `当前系统回收站（目录：${st.dirs.join('、') || '系统废纸篓'}）共存放了 ${st.files} 个已回收文件（约 ${gbText}）。\n确认彻底清空回收站并释放物理存储空间吗？`,
        warn: '【不可撤回提示】确认后文件将从物理闪存/固态硬盘中彻底永久删除，真正释放磁盘空间。清除后无法再通过回收站恢复！作者目录下的 downloaded.txt 保持完好，插件不会重新下载。',
        start: '彻底清空回收站',
        action: 'trash-bin-empty',
        body: { library_id: chosenLib },
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEmptyTrashLoading(false);
    }
  };
  return <section className="space-y-4">
    {error ? <p role="alert" className="text-danger">{error}</p> : null}
    <div className="space-y-3 rounded-lg border border-line bg-panel p-4">
      <label className="flex items-center gap-3"><input type="checkbox" checked={!!w?.thumbnails_enabled} disabled={!w} onChange={e => void act('thumbnails', { enabled: e.target.checked })} />
        <span>生成缩略图</span></label>
      <details className="settings-help"><summary>缩略图生成说明</summary><p>后台逐个生成并存入数据库，已有旧封面直接转存。手机电池温度到 40°C 暂停，降到 37°C 以下继续。关闭后停止生成，已有缩略图仍可使用。</p></details>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={busy} onClick={() => void act('scan')}>重新扫描</button>
        <button className={button} disabled={busy || importable <= 0} onClick={() => void act('import')}>图集入库（{importable}）</button>
        <button className={button} disabled={busy || cleanable === 0} onClick={() => setConfirmClean(true)}>清理已入库原目录（{cleanable}）</button>
        <button className={button} disabled={busy || !!loading} onClick={() => void planPartials()}>清理残片文件</button>
        <button className={button} disabled={busy || !mergeTargets.length} onClick={() => { setMerging(m => !m); setMergeTarget(t => t || mergeTargets[0]?.library_id || ''); }}>合并其他设备的数据…</button>
        {busy && w?.job !== 'thumbnails' ? <button className={button} onClick={() => void act('cancel')}>取消当前任务</button> : null}
      </div>
      {confirmClean ? <div className="rounded-md border border-primary p-3 text-sm">
        <p>逐个核对原目录与 albums.db 中的入库内容（文件名、数量、SHA-256），完全一致的目录移入系统回收站；有任何差异的保留不动。背景音乐 mp3 不受影响。</p>
        <div className="mt-2 flex flex-wrap gap-2"><button className={primaryButton} onClick={() => { setConfirmClean(false); void act('clean'); }}>校验并移入回收站</button><button className={button} onClick={() => setConfirmClean(false)}>取消</button></div>
      </div> : null}
      {merging ? <div className="space-y-2 rounded-md border border-line p-3 text-sm">
        <p className="text-muted">视频和没入库的图集是文件，直接拷进对应博主目录再「重新扫描」即可。已入库并清理了原目录的图集只在数据库里：选一个装着另一台设备 albums.db（同目录的 index.db、thumbnails.db 一起）的文件夹并进来。同一作品内容不同时保留本库的。</p>
        {mergeTargets.length > 1 ? <label className="flex items-center gap-2">合并到<select className="rounded border border-line bg-background px-2 py-1" value={mergeTarget} onChange={e => setMergeTarget(e.target.value)}>{mergeTargets.map(l => <option key={l.library_id} value={l.library_id}>{l.name}</option>)}</select></label> : null}
        <DirectoryPicker onPick={path => { setMerging(false); void act('merge', { library_id: mergeTarget, path }); }} onCancel={() => setMerging(false)} />
      </div> : null}
      <div className="space-y-2 border-t border-line pt-3">
        <h3 className="font-semibold">转换短视频</h3>
        <p className="text-sm text-muted">只转换选中媒体库里的短视频，也就是抖音、快手、TikTok、小红书。MV 不是短视频，不转换。检查用数据库里的编码和分辨率：只转换短边大于 720 的 H.264 和 HEVC，编码保持原样。H.264 用 CRF 24，HEVC 用 CRF 28。转换后的视频码率不超过原片（按 92% 上限封顶），原片码率更低时不把码率抬上去。已经要转换的视频，如果超过 30 帧，转换时改到 30 帧。转换后必须比原片小，否则保留原片并记录跳过，下次不会重复转换。横竖屏不在转码时改。探测和替换后会把编码、帧率、码率写进数据库。SD 卡上的库保持不动。</p>
        <div className="flex flex-wrap gap-2">
          <select aria-label="要转换的媒体库" className="rounded border border-line bg-background px-2 py-1" value={chosenLib} onChange={e => { setTranscodeLib(e.target.value); setTranscodeCreator(''); setOverlongReview(undefined); setUnreadableReview(undefined); setEmptyTrashReview(undefined); }}>
            {transcodeTargets.map(l => <option key={l.library_id} value={l.library_id}>{l.name}</option>)}
          </select>
          <select aria-label="平台" className="rounded border border-line bg-background px-2 py-1" value={transcodePlatform} onChange={e => { setTranscodePlatform(e.target.value); setTranscodeCreator(''); setOverlongReview(undefined); setUnreadableReview(undefined); setEmptyTrashReview(undefined); }}>
            <option value="">全部平台</option>
            {platforms.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
          <select aria-label="博主" className="rounded border border-line bg-background px-2 py-1" value={transcodeCreator} onChange={e => { setTranscodeCreator(e.target.value); setOverlongReview(undefined); setUnreadableReview(undefined); setEmptyTrashReview(undefined); }}>
            <option value="">全部博主</option>
            {shownCreators.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button className={button} disabled={busy || !!actionPending || !!loading || !chosenLib} onClick={() => void checkTranscode()}>{actionPending && actionPending.includes('检查') ? actionPending : '检查要转换的视频'}</button>
          <button className={button} disabled={busy || !!actionPending || !!loading || unreadableLoading || !chosenLib} onClick={() => void planUnreadable()}>回收无法读取的视频</button>
          <button className={button} disabled={busy || !!actionPending || !!loading || overlongLoading || !chosenLib} onClick={() => void planOverlong()}>{overlongLoading ? '正在核对…' : '扫描超长视频 (> 1分钟)'}</button>
          <button className={button} disabled={busy || !!actionPending || !!loading || emptyTrashLoading || !chosenLib} onClick={() => void planEmptyTrash()}>{emptyTrashLoading ? '正在检查回收站…' : '清空系统回收站'}</button>
        </div>
        {unreadableLoading ? <p role="status" className="text-sm">正在核对无法读取的视频…</p> : null}
        {overlongLoading ? <p role="status" className="text-sm">正在核对时长超过 1 分钟的短视频…</p> : null}
        {emptyTrashLoading ? <p role="status" className="text-sm">正在读取系统回收站占用…</p> : null}
        {unreadableReview ? <div className="space-y-2 rounded-md border border-primary p-3 text-sm">
          <p className="whitespace-pre-line break-all">{unreadableReview.text}</p>
          {unreadableReview.warn ? <p className="whitespace-pre-line break-all text-[#d29922]">{unreadableReview.warn}</p> : null}
          <div className="flex flex-wrap gap-2">
            {unreadableReview.start ? <button className={primaryButton} disabled={busy} onClick={() => { void act(unreadableReview.action, unreadableReview.body); setUnreadableReview(undefined); }}>{unreadableReview.start}</button> : null}
            <button className={button} onClick={() => setUnreadableReview(undefined)}>{unreadableReview.start ? '取消' : '知道了'}</button>
          </div>
        </div> : null}
        {overlongReview ? <div className="space-y-2 rounded-md border border-primary p-3 text-sm">
          <p className="whitespace-pre-line break-all">{overlongReview.text}</p>
          {overlongReview.warn ? <p className="whitespace-pre-line break-all text-[#d29922]">{overlongReview.warn}</p> : null}
          <div className="flex flex-wrap gap-2">
            {overlongReview.start ? <button className={primaryButton} disabled={busy} onClick={() => { void act(overlongReview.action, overlongReview.body); setOverlongReview(undefined); }}>{overlongReview.start}</button> : null}
            <button className={button} onClick={() => setOverlongReview(undefined)}>{overlongReview.start ? '取消' : '知道了'}</button>
          </div>
        </div> : null}
        {emptyTrashReview ? <div className="space-y-2 rounded-md border border-[#ff7b72] bg-panel p-3 text-sm">
          <p className="whitespace-pre-line break-all">{emptyTrashReview.text}</p>
          {emptyTrashReview.warn ? <p className="whitespace-pre-line break-all text-[#ff7b72] font-semibold">{emptyTrashReview.warn}</p> : null}
          <div className="flex flex-wrap gap-2">
            {emptyTrashReview.start ? <button className="rounded bg-danger px-3 py-1 text-sm text-white font-medium" disabled={busy} onClick={() => { void act(emptyTrashReview.action, emptyTrashReview.body); setEmptyTrashReview(undefined); }}>{emptyTrashReview.start}</button> : null}
            <button className={button} onClick={() => setEmptyTrashReview(undefined)}>取消</button>
          </div>
        </div> : null}
        {libraries.some(l => l.fixed) ? <p className="text-sm text-muted">保持不动：{libraries.filter(l => l.fixed).map(l => l.name).join('、')}</p> : null}
        {checking ? <div className="space-y-2">
          <p className="whitespace-pre-line text-sm" role="status">{`正在${jobNames[w?.job ?? ''] ?? w?.job}：${w?.done ?? 0}/${w?.total ?? 0}${w?.detail ? `\n${w.detail}` : ''}`}</p>
          <button className={button} onClick={() => void act('cancel')}>取消当前任务</button>
        </div> : null}
        {planMatches && transcodePlan ? <div className="space-y-2 rounded-md border border-primary p-3 text-sm">
          <p className="whitespace-pre-line">{transcodePlan.ready
            ? `${transcodePlan.library}：共 ${transcodePlan.files} 个视频，要转换 ${transcodePlan.need} 个，可跳过 ${transcodePlan.skip} 个${transcodePlan.unreadable ? `，无法读取 ${transcodePlan.unreadable} 个` : ''}。${reasonText(transcodePlan) ? `\n${reasonText(transcodePlan)}。一个视频可以同时算进多项。` : ''}\n检查用的是数据库里的编码和分辨率。只转换短边大于 720 的 H.264 和 HEVC，编码保持原样。超过 30 帧只在转换该视频时改到 30 帧。${transcodePlan.need ? '\n核对通过而且比原片小，才替换原片，并更新 index.db 里的大小、编码、分辨率、帧率和码率。没有变小就保留原片。已有封面留着，只改封面记录的文件大小和修改时间。' : '\n没有要转换的视频。'}`
            : `${checking ? '正在检查' : '检查未完成'} ${transcodePlan.checked}/${transcodePlan.files}，目前要转换 ${transcodePlan.need} 个，可跳过 ${transcodePlan.skip} 个。`}</p>
          {transcodePlan.ready && transcodePlan.need > 0 ? <p className="text-[#d29922]">SD 卡上的短视频库不会被改。albums.db 里的图集不动。横竖方向不改。</p> : null}
          {transcodePlan.ready && transcodePlan.need > 0 ? <button className={primaryButton} disabled={busy || !!actionPending} onClick={() => void startTranscode()}>{actionPending && actionPending.includes('转换') ? actionPending : '开始转换'}</button> : null}
        </div> : null}
        {w?.logs?.length ? <div>
          <p className="text-sm">过程日志（最近 {w.logs.length} 条）</p>
          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-background p-2 text-xs">{w.logs.map(l => `${l.time} ${l.message}`).join('\n')}</pre>
        </div> : null}
        {!checking ? <p className="whitespace-pre-line text-sm" role="status">
          {!w ? '正在读取…' : w.job && w.job !== 'thumbnails' ? `正在${jobNames[w.job] ?? w.job}：${w.done}/${w.total}${w.detail ? `\n${w.detail}` : ''}` : w.detail ? w.detail : w.last_job ? `上次${jobNames[w.last_job] ?? w.last_job}：${w.last_note || '完成'}` : '空闲'}
        </p> : null}
        {w?.last_error ? <p className="whitespace-pre-wrap break-all text-sm text-danger">{w.last_error}</p> : null}
      </div>
      {source ? <div className="space-y-2 border-t border-line pt-3">
        <h3 className="font-semibold">短视频移动</h3>
        <div className="flex flex-wrap gap-2">
          {(status?.copy_targets ?? []).map(t => <button key={t.library_id} className={button} disabled={busy || !!loading} onClick={() => void planCopy(t)}>{source.name} → {t.name}</button>)}
          <button className={button} disabled={busy || !!loading} onClick={() => void planPhone()}>{source.name} → 手机（数据线）</button>
          <button className={button} disabled={busy || !!loading} onClick={() => void planClean()}>清理已同步到手机的视频</button>
        </div>
        <p className="whitespace-pre-line text-sm text-muted">{`新下载的视频在「${source.name}」，这里只做中转：不生成缩略图、不入库图集。每个按钮先列出要做的事，确认后才执行；中断后再点一次接着做。只处理浏览器插件下载的平台（抖音、快手、TikTok、小红书），MV 等不动。
• 补到 SD 卡：只补 SD 卡已有的博主。• 补到手机：所有博主都补；数据线断了会等手机重新连上接着传。目标没有的文件才复制，写完核对大小再放进去；同名但大小不同的不覆盖，只列出来；不删除目标的任何文件。
• downloaded.txt 只留在「${source.name}」（浏览器插件按它判断下过没有）。
• 清理：手机上有同名同大小的文件、且 SD 卡已有的博主那边也补上了，才移进回收站；downloaded.txt 全部保留。`}</p>
      </div> : null}
      {loading ? <p role="status" className="text-sm">{loading}</p> : null}
      {status?.phone_maintenance ? <PhoneThumbnails busy={busy} review={w?.phone_review} act={act} /> : null}
      {review ? <div className="space-y-2 rounded-md border border-primary p-3 text-sm">
        <p className="whitespace-pre-line break-all">{review.text}</p>
        {review.warn ? <p className="whitespace-pre-line break-all text-[#d29922]">{review.warn}</p> : null}
        <div className="flex flex-wrap gap-2">
          {review.start ? <button className={primaryButton} disabled={busy} onClick={() => { void act(review.action, review.body); setReview(undefined); }}>{review.start}</button> : null}
          <button className={button} onClick={() => setReview(undefined)}>{review.start ? '取消' : '知道了'}</button>
        </div>
      </div> : null}
    </div>
    <div className="grid gap-3 md:grid-cols-2">{libraries.map(lib => <article key={lib.library_id} className="rounded-lg border border-line bg-panel p-4 text-sm">
      <h3 className="mb-2 font-semibold">{lib.name}</h3>
      {lib.error ? <p className="text-muted">{lib.error}</p> : lib.copy_source ? <ul className="space-y-1">
        <li>视频 {lib.stats.videos}，图集 {lib.stats.albums}</li>
        <li className="text-muted">新下载的中转区：不生成缩略图、不入库图集</li>
      </ul> : <ul className="space-y-1">
        <li>视频 {lib.stats.videos}，图集 {lib.stats.albums}</li>
        <li>编码/尺寸已探测 {lib.stats.videos_probed} / {lib.stats.videos}（后台自动进行，用于竖屏与浏览器解码过滤）</li>
        <li>缩略图 {lib.stats.thumbnails} / {lib.stats.videos + lib.stats.albums}{lib.stats.thumbnail_failures ? `（${lib.stats.thumbnail_failures} 个源文件无法解码）` : ''}</li>
        <li>图集已入库 {lib.stats.albums_imported}，原目录仍在磁盘 {lib.stats.albums_on_disk}</li>
      </ul>}
    </article>)}</div>
  </section>;
}
