import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { api } from './api';
import { formatMetricCount, formatTime, formatTrackExt, useAudio, type Engine } from './AudioEngine';
import { MusicRatingButtons } from './MusicFeedback';
import MusicCover, { audioCoverURL } from './MusicCover';
import {
  IconClose,
  IconCrossfade,
  IconForward30,
  IconPause,
  IconPlay,
  IconQueue,
  IconRepeatList,
  IconRepeatOne,
  IconRewind10,
  IconShuffle,
  IconSkipBack,
  IconSkipForward,
  IconSleep,
  IconSpeed,
  IconStop,
  ViewerIconButton,
  VolumeSliderPill,
} from './ViewerControls';

type Lyric = { time: number; text: string };
type Lyrics = { synced: boolean; lines: Lyric[] | null };
const modeNames = { list: '列表循环', single: '单曲循环', random: '随机播放' };
const rowHeight = 52;

type AmbientPalette = { a: string; b: string };
const defaultAmbient: AmbientPalette = { a: 'transparent', b: 'transparent' };

function rgbToAmbient(r: number, g: number, b: number, alpha: number): string {
  // 压暗高光并适度拉饱和，保证深色底板上文字对比度清晰且泛光柔和
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const avg = (max + min) / 2;
  const boost = 1.28;
  const sr = Math.min(255, Math.max(0, Math.round(avg + (r - avg) * boost)));
  const sg = Math.min(255, Math.max(0, Math.round(avg + (g - avg) * boost)));
  const sb = Math.min(255, Math.max(0, Math.round(avg + (b - avg) * boost)));
  const lum = (0.299 * sr + 0.587 * sg + 0.114 * sb) || 1;
  const cap = lum > 155 ? 155 / lum : lum < 55 ? 55 / lum : 1;
  return `rgba(${Math.min(255, Math.round(sr * cap))}, ${Math.min(255, Math.round(sg * cap))}, ${Math.min(255, Math.round(sb * cap))}, ${alpha})`;
}

function useCoverAmbient(coverPath?: string): AmbientPalette {
  const [palette, setPalette] = useState<AmbientPalette>(defaultAmbient);
  useEffect(() => {
    if (!coverPath) { setPalette(defaultAmbient); return; }
    let cancelled = false;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled) return;
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        const buckets = new Map<number, { r: number; g: number; b: number; w: number }>();
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue;
          const r = data[i], g = data[i + 1], b = data[i + 2];
          const max = Math.max(r, g, b), min = Math.min(r, g, b);
          const lum = (max + min) / 2;
          if (lum < 20 || lum > 238) continue;
          const sat = max === 0 ? 0 : (max - min) / max;
          const weight = 0.35 + sat * 2.4;
          const key = ((r >> 5) << 10) | ((g >> 5) << 5) | (b >> 5);
          const cur = buckets.get(key) ?? { r: 0, g: 0, b: 0, w: 0 };
          cur.r += r * weight; cur.g += g * weight; cur.b += b * weight; cur.w += weight;
          buckets.set(key, cur);
        }
        const ranked = Array.from(buckets.values())
          .map(c => ({ r: c.r / c.w, g: c.g / c.w, b: c.b / c.w, w: c.w }))
          .sort((x, y) => y.w - x.w);
        if (!ranked.length) {
          setPalette({ a: 'rgba(64, 96, 128, 0.22)', b: 'rgba(36, 56, 78, 0.16)' });
          return;
        }
        const first = ranked[0];
        const second = ranked.find(c => Math.hypot(c.r - first.r, c.g - first.g, c.b - first.b) > 55) ?? ranked[1] ?? first;
        setPalette({
          a: rgbToAmbient(first.r, first.g, first.b, 0.28),
          b: rgbToAmbient(second.r, second.g, second.b, 0.2),
        });
      } catch {
        setPalette(defaultAmbient);
      }
    };
    img.onerror = () => { if (!cancelled) setPalette(defaultAmbient); };
    img.src = audioCoverURL(coverPath);
    return () => { cancelled = true; };
  }, [coverPath]);
  return palette;
}

function LyricsView({ engine, id }: { engine: Engine; id: string }) {
  const [data, setData] = useState<Lyrics>(), [error, setError] = useState(''), [revision, setRevision] = useState(0);
  const [follow, setFollow] = useState(true), [top, setTop] = useState(0), [height, setHeight] = useState(400);
  const box = useRef<HTMLDivElement>(null);
  const scrolledOnce = useRef(false);
  useEffect(() => {
    const controller = new AbortController(); setError(''); scrolledOnce.current = false;
    api<Lyrics>(`/api/media/audio/lyrics?path=${encodeURIComponent(id)}`, { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) setData(value); })
      .catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [id, revision]);
  const lines = data?.lines ?? [];
  // Server returns sorted timestamps; a long LRC file need not be scanned on
  // every audio timeupdate. Only the visible lyric rows become DOM nodes.
  let low = 0, high = lines.length;
  while (low < high) { const mid = (low + high) >>> 1; if (lines[mid].time <= engine.current + .2) low = mid + 1; else high = mid; }
  const current = data?.synced ? low - 1 : -1;
  useEffect(() => {
    const el = box.current; if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.clientHeight)); observer.observe(el);
    return () => observer.disconnect();
  }, [data]);
  const padY = data?.synced ? Math.max(24, Math.round(height / 2 - rowHeight / 2)) : 0;
  useEffect(() => {
    if (!follow || current < 0 || document.hidden || !box.current) return;
    const behavior: ScrollBehavior = scrolledOnce.current ? 'smooth' : 'instant';
    scrolledOnce.current = true;
    box.current.scrollTo({ top: Math.max(0, padY + current * rowHeight + rowHeight / 2 - height / 2), behavior });
  }, [current, follow, height, padY]);
  const first = Math.max(0, Math.floor((top - padY) / rowHeight) - 3);
  const last = Math.min(lines.length, Math.ceil((top - padY + height) / rowHeight) + 3);
  return <div className="listening-lyrics">
    <div className="lyrics-heading"><h2>{data?.synced ? '同步歌词' : '歌词'}</h2>{data?.synced && !follow ? <button className="workbench-button" onClick={() => setFollow(true)}>跟随播放</button> : null}</div>
    {error ? <div className="lyrics-empty" role="alert"><p>歌词暂时无法读取</p><p className="text-muted text-sm">{error}</p><button className="workbench-button" onClick={() => setRevision(v => v + 1)}>重试</button></div>
      : !data ? <div className="lyrics-empty" role="status">正在读取歌词…</div>
      : !lines.length ? <div className="lyrics-empty"><p>这首音频还没有歌词</p><p className="text-muted text-sm">你仍然可以继续收听。</p></div>
      : !data.synced ? <div className="lyrics-scroll lyrics-plain" tabIndex={0} aria-label="纯文本歌词">{lines.map(l => l.text).join('\n')}</div>
      : <div ref={box} className="lyrics-scroll lyrics-synced" tabIndex={0} aria-label="同步歌词" onScroll={e => setTop(e.currentTarget.scrollTop)}
        onWheel={() => setFollow(false)} onTouchMove={() => setFollow(false)} onKeyDown={e => { if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(e.key)) setFollow(false); }}>
        <div className="lyrics-canvas" style={{ height: lines.length * rowHeight + padY * 2 }}>
          {lines.slice(first, last).map((line, index) => {
            const i = first + index;
            return <button key={i} className="lyric-line" title={line.text} aria-current={i === current ? 'true' : undefined} style={{ top: padY + i * rowHeight, height: rowHeight }}
              onClick={() => { engine.seek(line.time); setFollow(true); }}><span>{line.text || '♪'}</span></button>;
          })}
        </div>
      </div>}
    {lines.length ? <p className="lyrics-hint">{data?.synced ? '点击歌词跳转播放位置' : '纯文本歌词，暂无时间轴'}</p> : null}
  </div>;
}

function QueueView({ engine, onClose }: { engine: Engine; onClose(): void }) {
  return <div className="listening-lyrics">
    <div className="lyrics-heading">
      <h2>待播队列{engine.queue.length ? ` (${engine.queue.length})` : ''}</h2>
      <div className="flex items-center gap-2">
        {engine.queue.length ? <button className="workbench-button" onClick={engine.clearQueue}>清空队列</button> : null}
        <button className="workbench-button" onClick={onClose}>返回歌词</button>
      </div>
    </div>
    <div className="lyrics-scroll queue-scroll">
      {!engine.queue.length ? <div className="queue-empty">
        <p>待播队列为空</p>
        <p className="text-muted text-sm">在音乐库或专辑曲目右侧点击「下一首播放」即可插播到这里。</p>
      </div> : <div className="queue-list">
        {engine.queue.map((item, idx) => <div key={item.uid} className="queue-row">
          <button className="queue-row-play" onClick={() => engine.playQueued(item.uid)} title={`立即播放：${item.track.title}`}>
            <span className="queue-row-index">{idx + 1}</span>
            <span className="queue-row-info">
              <strong>{item.track.title}</strong>
              <small>{[item.track.artist, item.albumTitle || item.track.album].filter(Boolean).join(' · ')}</small>
            </span>
          </button>
          <ViewerIconButton label="从队列移除" onClick={() => engine.removeQueued(item.uid)}><IconClose /></ViewerIconButton>
        </div>)}
      </div>}
    </div>
    {engine.upNext ? <p className="lyrics-hint">下一首：{engine.upNext.title}</p> : null}
  </div>;
}

function CurrentTrack({ engine, showQueue, onToggleQueue }: { engine: Engine; showQueue: boolean; onToggleQueue(): void }) {
  const track = engine.track!;
  const tags = engine.tags;
  const ModeIcon = engine.mode === 'single' ? IconRepeatOne : engine.mode === 'random' ? IconShuffle : IconRepeatList;
  const genres = tags.genre?.split(';').map(t => t.trim()).filter(Boolean).slice(0, 3).join(' / ');
  const ext = formatTrackExt(track.ext);
  const totalSec = engine.duration > 0 ? engine.duration : track.duration;
  const subMeta = [ext, totalSec > 0 ? formatTime(totalSec) : '', genres, tags.release_date ? `发行 ${tags.release_date}` : '', tags.download_date ? `入库 ${tags.download_date}` : ''].filter(Boolean);
  const metrics = [
    tags.source_views ? { label: `播放 ${formatMetricCount(tags.source_views)}`, title: `来源播放 ${tags.source_views.toLocaleString()}` } : null,
    tags.source_likes ? { label: `点赞 ${formatMetricCount(tags.source_likes)}`, title: `来源点赞 ${tags.source_likes.toLocaleString()}` } : null,
    tags.lastfm_replay ? { label: `重播 ${tags.lastfm_replay.toFixed(1)}×`, title: `Last.fm 听过的人平均听 ${tags.lastfm_replay.toFixed(2)} 遍` } : null,
    tags.lastfm_playcount ? { label: `Last.fm ${formatMetricCount(tags.lastfm_playcount)} 播`, title: `Last.fm 总播放 ${tags.lastfm_playcount.toLocaleString()}` } : null,
    tags.lastfm_listeners ? { label: `听众 ${formatMetricCount(tags.lastfm_listeners)}`, title: `Last.fm 听众 ${tags.lastfm_listeners.toLocaleString()}` } : null,
  ].filter((m): m is { label: string; title: string } => m !== null);
  const safeSourceUrl = tags.source_url && /^https?:\/\//i.test(tags.source_url) ? tags.source_url : '';
  return <>
    <div className="listening-grid">
      <div className="listening-artwork"><MusicCover path={tags.has_cover ? track.id : undefined} />
        <h2>{track.title}</h2>
        <p>{[tags.artist || track.artist, tags.album || track.album || engine.albumTitle].filter(Boolean).join(' · ')}</p>
        {subMeta.length ? <p className="listening-submeta">{subMeta.join(' · ')}</p> : null}
        {metrics.length || safeSourceUrl ? <div className="listening-metrics">
          {metrics.map(m => <span key={m.label} className="listening-metric" title={m.title}>{m.label}</span>)}
          {safeSourceUrl ? <a className="listening-metric listening-metric-link" href={safeSourceUrl} target="_blank" rel="noreferrer">原链接</a> : null}
        </div> : null}
        <div className="listening-rating"><MusicRatingButtons id={track.id} engine={engine} size="md" tooltip="down" /></div>
        {engine.upNext ? <button className="listening-upnext" onClick={engine.next} title={`立即切换：${engine.upNext.title}`}>下一首：{engine.upNext.title}</button> : null}
      </div>
      {showQueue ? <QueueView engine={engine} onClose={onToggleQueue} /> : <LyricsView engine={engine} id={track.id} />}
    </div>
    <div className="listening-controls">
      {engine.error ? <p className="text-danger" role="alert">{engine.error}</p> : null}
      <div className="listening-progress"><span>{formatTime(engine.current)}</span><input type="range" aria-label="播放进度" min={0} max={Math.max(1, engine.duration)} step={.1} value={Math.min(engine.current, Math.max(1, engine.duration))} disabled={!engine.duration} onChange={e => engine.seek(Number(e.target.value))} /><span>{formatTime(engine.duration)}</span></div>
      <div className="listening-actions">
        <div className="transport-controls">
          <ViewerIconButton tooltip="up" label="上一首" onClick={engine.previous}><IconSkipBack /></ViewerIconButton>
          <ViewerIconButton tooltip="up" label="后退 10 秒" onClick={() => engine.seekBy(-10)}><IconRewind10 /></ViewerIconButton>
          <ViewerIconButton tooltip="up" size="lg" primary label={engine.playing ? '暂停' : '播放'} onClick={engine.toggle}>{engine.playing ? <IconPause /> : <IconPlay />}</ViewerIconButton>
          <ViewerIconButton tooltip="up" label="前进 30 秒" onClick={() => engine.seekBy(30)}><IconForward30 /></ViewerIconButton>
          <ViewerIconButton tooltip="up" label="下一首" onClick={engine.next}><IconSkipForward /></ViewerIconButton>
        </div>
        <div className="playback-options">
          <VolumeSliderPill tooltip="up" volume={engine.volume} muted={engine.muted} onToggleMute={engine.toggleMute} onChangeVolume={engine.setVolume} />
          <ViewerIconButton tooltip="up" active={engine.mode !== 'list'} label={`模式：${modeNames[engine.mode]} (点击切换)`} onClick={engine.cycleMode}><ModeIcon /></ViewerIconButton>
          <ViewerIconButton tooltip="up" active={engine.crossfade > 0} badge={engine.crossfade > 0 ? `${engine.crossfade}s` : undefined} label={engine.crossfade > 0 ? `音乐淡入淡出衔接：${engine.crossfade} 秒 (点击切换)` : '音乐淡入淡出衔接：关 (点击开启)'} onClick={engine.cycleCrossfade}><IconCrossfade /></ViewerIconButton>
          <ViewerIconButton tooltip="up" active={showQueue || engine.queue.length > 0} badge={engine.queue.length > 0 ? String(engine.queue.length) : undefined} label={showQueue ? '查看歌词' : `待播队列${engine.queue.length ? `（${engine.queue.length} 首）` : ''}`} onClick={onToggleQueue}><IconQueue /></ViewerIconButton>
          <ViewerIconButton tooltip="up" active={engine.rate !== 1} badge={engine.rate !== 1 ? `${engine.rate}×` : undefined} label={`倍速：${engine.rate}× (点击切换)`} onClick={engine.cycleRate}><IconSpeed /></ViewerIconButton>
          <ViewerIconButton tooltip="up" active={engine.sleepMinutes > 0} badge={engine.sleepMinutes ? `${engine.sleepMinutes}m` : undefined} label={engine.sleepMinutes ? `定时关闭：${engine.sleepMinutes} 分钟后` : '定时关闭'} onClick={engine.cycleSleep}><IconSleep /></ViewerIconButton>
          <ViewerIconButton tooltip="up" label="停止播放" onClick={() => engine.stop()}><IconStop /></ViewerIconButton>
        </div>
      </div>
    </div>
  </>;
}

/** A dedicated view of the same player used by collections and accompaniment. */
export default function ListeningPage() {
  const engine = useAudio();
  const [showQueue, setShowQueue] = useState(false);
  const ambient = useCoverAmbient(engine?.track && engine.tags.has_cover ? engine.track.id : undefined);
  if (!engine?.track) return <div className="music-empty"><h2>选一首，开始收听</h2><p>从音乐库或专辑中播放，歌词和播放控制会出现在这里。</p><a className="workbench-button primary" href="#audio/library">浏览音乐库</a></div>;
  return <div className="listening-stage" style={{ '--ambient-a': ambient.a, '--ambient-b': ambient.b } as CSSProperties}>
    <CurrentTrack key={engine.track.id} engine={engine} showQueue={showQueue} onToggleQueue={() => setShowQueue(v => !v)} />
  </div>;
}
