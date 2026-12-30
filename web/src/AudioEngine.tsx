import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, post, request } from './api';
import { notify, store, stored } from './ui';
import { MusicRatingButtons } from './MusicFeedback';
import { audioCoverURL } from './MusicCover';
import { useHash } from './useHash';
import {
  IconCrossfade,
  IconForward30,
  IconPause,
  IconPlay,
  IconQueue,
  IconQueueAdd,
  IconRepeatList,
  IconRepeatOne,
  IconRewind10,
  IconShuffle,
  IconSkipBack,
  IconSkipForward,
  IconSleep,
  IconSpeed,
  IconStop,
  IconClose,
  IconVolume,
  IconMute,
  IconChevronDown,
  IconChevronUp,
  IconPin,
  ViewerIconButton,
  VolumeSliderPill,
} from './ViewerControls';

// 音声播放引擎（全局一份，切换页面不中断；与桌面端同一套断点接口）。
// 断点按账号存服务端：听了不到 3 秒不记，离结尾不到 5 秒算听完。分集按专辑内序号向服务端逐条取。
// 模式：list 列表循环 / single 单集循环 / random 随机。浏览器的 Media Session 接入锁屏与耳机按键（手机上有用）。
export type Track = { index: number; title: string; id: string; ext: string; offset: number; duration: number; lyrics_status?: string; rating?: number; artist?: string; album?: string };
export type MusicState = { ratings: Record<string, number>; can_rate: boolean; can_trash: boolean };
type Mode = 'list' | 'single' | 'random';
const speeds = [1, 1.25, 1.5, 1.75, 2, 0.75];
const sleepChoices = [0, 15, 30, 45, 60];
const crossfadeChoices = [0, 3, 6, 9];
const isMusicTrack = (id?: string) => !!id?.includes(':media_library/audio/music/');
const trackStreamURL = (id: string) => `/api/media/audio/stream?path=${encodeURIComponent(id)}`;

export type QueuedTrack = { uid: string; track: Track; albumId?: string; albumTitle?: string };
type PrefetchedTrack = { albumId: string; albumTitle: string; mode: Mode; fromId: string; pos: number; total: number; track: Track; queueUid?: string };

export type Engine = {
  albumId: string; albumTitle: string; track?: Track; tags: TrackTags; upNext?: Track; queue: QueuedTrack[];
  position: number; total: number;
  playing: boolean; current: number; duration: number; rate: number; mode: Mode; sleepMinutes: number; crossfade: number; error: string;
  volume: number; muted: boolean;
  setVolume(v: number): void; toggleMute(): void;
  open(album: string, title: string, pos: number, autoplay: boolean): void;
  continueAlbum(album: string, title: string): void;
  enqueueNext(track: Track, albumId?: string, albumTitle?: string): void;
  enqueueEnd(track: Track, albumId?: string, albumTitle?: string): void;
  removeQueued(uid: string): void;
  playQueued(uid: string): void;
  clearQueue(): void;
  toggle(): void; seek(seconds: number): void; seekBy(delta: number): void;
  next(): void; previous(): void; stop(skipSave?: boolean): void;
  cycleRate(): void; cycleMode(): void; cycleSleep(): void; cycleCrossfade(): void; setMode(m: Mode): void;
  music: MusicState; musicVersion: number; musicCatalogVersion: number;
  refreshMusic(catalog?: boolean): Promise<void>;
  rateMusic(id: string, rating: number): Promise<void>;
  trashMusic(id: string): Promise<void>;
};

const Context = createContext<Engine | undefined>(undefined);
export const useAudio = () => useContext(Context);

export function formatTime(s: number) {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
  return `${h > 0 ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(sec).padStart(2, '0')}`;
}

export function AudioProvider({ children }: { children: ReactNode }) {
  const slot0 = useRef<HTMLAudioElement>(null);
  const slot1 = useRef<HTMLAudioElement>(null);
  const activeSlot = useRef<0 | 1>(0);
  const getSlot = (s: 0 | 1) => (s === 0 ? slot0.current : slot1.current);
  const activeAudio = () => getSlot(activeSlot.current);

  const [albumId, setAlbumId] = useState('');
  const [albumTitle, setAlbumTitle] = useState('');
  const [track, setTrack] = useState<Track>();
  const [upNext, setUpNext] = useState<Track>();
  const [queue, setQueue] = useState<QueuedTrack[]>([]);
  const [position, setPosition] = useState(-1);
  const [total, setTotal] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(() => stored('omnihub.audio.rate', 1));
  const [mode, setMode] = useState<Mode>(() => stored('omnihub.audio.mode', 'list'));
  const [crossfade, setCrossfade] = useState(() => stored('omnihub.audio.crossfade', 6));
  const [sound, setSound] = useState(() => stored('omnihub.audio.sound', { muted: false, volume: 1 }));
  const [sleepMinutes, setSleepMinutes] = useState(0);
  const [sleepAt, setSleepAt] = useState(0);
  const [error, setError] = useState('');
  const [music, setMusic] = useState<MusicState>({ ratings: {}, can_rate: false, can_trash: false });
  const [musicVersion, setMusicVersion] = useState(0);
  const [musicCatalogVersion, setMusicCatalogVersion] = useState(0);

  const tags = useTrackTags(track?.id);
  const saved = useRef(-1);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const rateRef = useRef(rate);
  rateRef.current = rate;
  const crossfadeRef = useRef(crossfade);
  crossfadeRef.current = crossfade;
  const state = useRef({ albumId, albumTitle, position, total, mode, track });
  state.current = { albumId, albumTitle, position, total, mode, track };

  const prefetchRef = useRef<PrefetchedTrack | null>(null);
  const prefetchKeyRef = useRef('');
  const prefetchCtrlRef = useRef<AbortController | null>(null);
  const fadingFromRef = useRef('');
  const fadeTimerRef = useRef<number | null>(null);
  const queueRef = useRef<QueuedTrack[]>([]);
  queueRef.current = queue;
  const queueSeqRef = useRef(0);
  const playingQueueRef = useRef(false);

  const stopFade = useCallback((resetStandby = true) => {
    if (fadeTimerRef.current !== null) {
      window.clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (resetStandby) {
      const standby = getSlot((1 - activeSlot.current) as 0 | 1);
      if (standby) {
        standby.pause();
        standby.removeAttribute('src');
        standby.load();
      }
    }
    const cur = activeAudio();
    if (cur) {
      cur.muted = soundRef.current.muted;
      cur.volume = Math.max(0, Math.min(1, soundRef.current.volume));
    }
  }, []);

  const clearPrefetch = useCallback(() => {
    prefetchCtrlRef.current?.abort();
    prefetchCtrlRef.current = null;
    prefetchKeyRef.current = '';
    prefetchRef.current = null;
    setUpNext(queueRef.current[0]?.track);
  }, []);

  useEffect(() => store('omnihub.audio.rate', rate), [rate]);
  useEffect(() => store('omnihub.audio.mode', mode), [mode]);
  useEffect(() => store('omnihub.audio.crossfade', crossfade), [crossfade]);
  useEffect(() => store('omnihub.audio.sound', sound), [sound]);
  useEffect(() => {
    const a = activeAudio();
    if (a) a.playbackRate = rate;
  }, [rate, track]);
  useEffect(() => {
    const a = activeAudio();
    if (!a) return;
    a.muted = sound.muted;
    if (fadeTimerRef.current === null) {
      a.volume = Math.max(0, Math.min(1, sound.volume));
    } else {
      const standby = getSlot((1 - activeSlot.current) as 0 | 1);
      if (standby) standby.muted = sound.muted;
    }
  }, [sound, track]);
  useEffect(() => {
    if (prefetchRef.current && prefetchRef.current.mode !== mode) clearPrefetch();
  }, [mode, clearPrefetch]);
  useEffect(() => () => { stopFade(false); clearPrefetch(); }, [stopFade, clearPrefetch]);

  const save = useCallback((forceComplete = false) => {
    const a = activeAudio(), t = state.current.track;
    if (!a || !t || !a.src) return;
    const pos = a.currentTime, dur = Number.isFinite(a.duration) ? a.duration : 0;
    const done = dur > 0 && (forceComplete || pos >= dur - 5);
    if (!forceComplete && pos < 3 && !done) return;
    const offset = done ? dur : Math.floor(pos);
    if (saved.current === offset) return;
    saved.current = offset;
    post('/api/media/audio/progress', { audio_id: t.id, offset, duration: dur }).catch(() => undefined);
  }, []);

  const mountTrackToSlot = useCallback((targetSlot: 0 | 1, t: Track, album: string, title: string, pos: number, count: number, autoplay: boolean, reuseLoadedSrc: boolean, fromQueue = false) => {
    const el = getSlot(targetSlot);
    if (!el) return;
    activeSlot.current = targetSlot;
    playingQueueRef.current = fromQueue;
    if (!fromQueue) {
      setAlbumId(album); setAlbumTitle(title); setPosition(pos); setTotal(count);
    }
    setTrack(t); setError('');
    setCurrent(0); setDuration(Number.isFinite(el.duration) && reuseLoadedSrc ? el.duration : 0);
    saved.current = -1;
    fadingFromRef.current = '';
    const resume = !fromQueue && t.offset > 3 && !(t.duration > 0 && t.offset >= t.duration - 5) ? t.offset : 0;
    const expectedSrc = trackStreamURL(t.id);
    if (!reuseLoadedSrc || !el.getAttribute('src') || el.getAttribute('src') !== expectedSrc) {
      el.preload = 'metadata';
      el.src = expectedSrc;
      el.onloadedmetadata = () => {
        if (activeSlot.current !== targetSlot) return;
        if (resume) el.currentTime = resume;
        el.playbackRate = rateRef.current;
      };
    } else {
      el.onloadedmetadata = null;
      if (el.readyState >= 1) {
        if (resume && Math.abs(el.currentTime - resume) > 1) el.currentTime = resume;
        else if (!resume && el.currentTime > 0.5) el.currentTime = 0;
        el.playbackRate = rateRef.current;
      } else {
        el.onloadedmetadata = () => {
          if (activeSlot.current !== targetSlot) return;
          if (resume) el.currentTime = resume;
          el.playbackRate = rateRef.current;
        };
      }
    }
    el.muted = soundRef.current.muted;
    if (fadeTimerRef.current === null) el.volume = Math.max(0, Math.min(1, soundRef.current.volume));
    if (autoplay) el.play().catch(() => undefined);
    if (!fromQueue) store('omnihub.audio.last', { album, title, pos });
  }, []);

  const load = useCallback((t: Track, album: string, title: string, pos: number, count: number, autoplay: boolean) => {
    save();
    stopFade();
    clearPrefetch();
    mountTrackToSlot(activeSlot.current, t, album, title, pos, count, autoplay, false);
  }, [save, stopFade, clearPrefetch, mountTrackToSlot]);

  const open = useCallback((album: string, title: string, pos: number, autoplay: boolean) => {
    const q = new URLSearchParams({ path: album, limit: '1', offset: String(Math.max(0, pos)) });
    request(`/api/media/audio/tracks?${q}`).then(async response => {
      const list = await response.json() as Track[];
      if (!list.length) { setError('所选列表没有可播放的音频'); return; }
      load(list[0], album, title, Math.max(0, pos), Number(response.headers.get('X-Total-Count') ?? 1), autoplay);
    }).catch((e: Error) => setError(e.message));
  }, [load]);

  const activatePrefetched = useCallback((pref: PrefetchedTrack, withFade: boolean) => {
    const oldSlot = activeSlot.current;
    const newSlot = (1 - oldSlot) as 0 | 1;
    const outgoing = getSlot(oldSlot);
    const incoming = getSlot(newSlot);
    const fromQueue = !!pref.queueUid;
    if (pref.queueUid) {
      const nextQ = queueRef.current.filter(item => item.uid !== pref.queueUid);
      queueRef.current = nextQ;
      setQueue(nextQ);
    }
    if (!incoming) {
      if (fromQueue) {
        load(pref.track, pref.albumId, pref.albumTitle, pref.pos, pref.total, true);
      } else {
        open(pref.albumId, pref.albumTitle, pref.pos, true);
      }
      return;
    }

    save(withFade);
    if (!withFade) {
      stopFade(false);
      if (outgoing) {
        outgoing.pause();
        outgoing.removeAttribute('src');
        outgoing.load();
      }
      clearPrefetch();
      mountTrackToSlot(newSlot, pref.track, pref.albumId, pref.albumTitle, pref.pos, pref.total, true, true, fromQueue);
      return;
    }

    stopFade(false);
    clearPrefetch();
    if (outgoing) outgoing.onloadedmetadata = null;
    incoming.volume = 0;
    mountTrackToSlot(newSlot, pref.track, pref.albumId, pref.albumTitle, pref.pos, pref.total, true, true, fromQueue);
    const fadeDurationMs = crossfadeRef.current * 1000;
    const startedAt = Date.now();
    fadeTimerRef.current = window.setInterval(() => {
      const p = Math.min(1, (Date.now() - startedAt) / fadeDurationMs);
      const targetVol = soundRef.current.muted ? 0 : Math.max(0, Math.min(1, soundRef.current.volume));
      if (outgoing) {
        outgoing.muted = soundRef.current.muted;
        outgoing.volume = targetVol * Math.cos(p * Math.PI / 2);
      }
      incoming.muted = soundRef.current.muted;
      incoming.volume = targetVol * Math.sin(p * Math.PI / 2);
      if (p >= 1 || incoming.paused) {
        if (fadeTimerRef.current !== null) {
          window.clearInterval(fadeTimerRef.current);
          fadeTimerRef.current = null;
        }
        if (outgoing) {
          outgoing.pause();
          outgoing.removeAttribute('src');
          outgoing.load();
          outgoing.volume = targetVol;
        }
        incoming.volume = targetVol;
      }
    }, 50);
  }, [clearPrefetch, load, mountTrackToSlot, open, save, stopFade]);

  const schedulePrefetch = useCallback((curTrack: Track, curDur: number, curPosTime: number) => {
    const s = state.current;
    const head = queueRef.current[0];
    if (s.mode === 'single' || curDur <= 0) return;
    if (!head && s.total <= 1) return;
    if (curDur > 30 && curDur - curPosTime > 18) return;

    if (head) {
      const key = `q|${head.uid}|${curTrack.id}`;
      if (prefetchKeyRef.current === key) return;
      prefetchCtrlRef.current?.abort();
      prefetchKeyRef.current = key;
      const pref: PrefetchedTrack = {
        albumId: s.albumId,
        albumTitle: s.albumTitle,
        mode: s.mode,
        fromId: curTrack.id,
        pos: s.position,
        total: s.total,
        track: head.track,
        queueUid: head.uid,
      };
      prefetchRef.current = pref;
      setUpNext(head.track);
      if (fadeTimerRef.current === null) {
        const standby = getSlot((1 - activeSlot.current) as 0 | 1);
        if (standby) {
          standby.preload = 'auto';
          standby.src = trackStreamURL(head.track.id);
          standby.volume = 0;
          standby.load();
        }
      }
      return;
    }

    const key = `${s.albumId}|${s.mode}|${curTrack.id}`;
    if (prefetchKeyRef.current === key) return;

    prefetchCtrlRef.current?.abort();
    prefetchKeyRef.current = key;
    const controller = new AbortController();
    prefetchCtrlRef.current = controller;

    let nextPos: number;
    if (s.mode === 'random') {
      const r = Math.floor(Math.random() * (s.total - 1));
      nextPos = r >= s.position ? r + 1 : r;
    } else {
      nextPos = (s.position + 1) % s.total;
    }

    const q = new URLSearchParams({ path: s.albumId, limit: '1', offset: String(nextPos) });
    request(`/api/media/audio/tracks?${q}`, { signal: controller.signal }).then(async response => {
      const list = await response.json() as Track[];
      if (controller.signal.aborted || !list.length || queueRef.current.length > 0) return;
      const cur = state.current;
      if (cur.track?.id !== curTrack.id || cur.mode !== s.mode || cur.albumId !== s.albumId) return;
      const nextTrack = list[0];
      const totalCount = Number(response.headers.get('X-Total-Count') ?? cur.total);
      const pref: PrefetchedTrack = {
        albumId: s.albumId,
        albumTitle: s.albumTitle,
        mode: s.mode,
        fromId: curTrack.id,
        pos: nextPos,
        total: totalCount,
        track: nextTrack,
      };
      prefetchRef.current = pref;
      setUpNext(nextTrack);
      // 仅向闲置槽位预热流连接，不触发播放；若正在做上次切歌的淡出则延后，防止覆盖 outgoing 音频流
      if (fadeTimerRef.current === null) {
        const standby = getSlot((1 - activeSlot.current) as 0 | 1);
        if (standby) {
          standby.preload = 'auto';
          standby.src = trackStreamURL(nextTrack.id);
          standby.volume = 0;
          standby.load();
        }
      }
    }).catch(() => undefined);
  }, []);

  // 继续一张专辑：从最近听过的那集的断点接着放；没听过就从第一集开始。
  const continueAlbum = useCallback((album: string, title: string) => {
    type Recent = { audio_id: string; album_id: string };
    api<Recent[]>('/api/media/audio/recent?limit=50').then(recent => {
      const last = recent.find(r => r.album_id === album);
      if (!last) { open(album, title, 0, true); return; }
      const name = last.audio_id.slice(last.audio_id.lastIndexOf('/') + 1);
      const stem = name.slice(0, name.lastIndexOf('.'));
      return api<Track[]>(`/api/media/audio/tracks?${new URLSearchParams({ path: album, limit: '100', q: stem })}`)
        .then(list => { const hit = list.find(t => t.id === last.audio_id); open(album, title, hit ? hit.index - 1 : 0, true); });
    }).catch((e: Error) => setError(e.message));
  }, [open]);

  const enqueueItem = useCallback((t: Track, toFront: boolean, album?: string, title?: string) => {
    if (!state.current.track) {
      load(t, album || t.id, title || t.album || t.artist || t.title, 0, 1, true);
      return;
    }
    const item: QueuedTrack = { uid: `q${++queueSeqRef.current}`, track: t, albumId: album, albumTitle: title };
    const nextQ = toFront ? [item, ...queueRef.current] : [...queueRef.current, item];
    queueRef.current = nextQ;
    setQueue(nextQ);
    if (toFront || nextQ.length === 1) {
      prefetchCtrlRef.current?.abort();
      prefetchKeyRef.current = '';
      prefetchRef.current = null;
      setUpNext(nextQ[0]?.track);
    }
  }, [load]);

  const enqueueNext = useCallback((t: Track, album?: string, title?: string) => enqueueItem(t, true, album, title), [enqueueItem]);
  const enqueueEnd = useCallback((t: Track, album?: string, title?: string) => enqueueItem(t, false, album, title), [enqueueItem]);
  const removeQueued = useCallback((uid: string) => {
    const prevHead = queueRef.current[0]?.uid;
    const nextQ = queueRef.current.filter(item => item.uid !== uid);
    queueRef.current = nextQ;
    setQueue(nextQ);
    if (prevHead === uid || prefetchRef.current?.queueUid === uid) {
      prefetchCtrlRef.current?.abort();
      prefetchKeyRef.current = '';
      prefetchRef.current = null;
      setUpNext(nextQ[0]?.track);
    }
  }, []);
  const clearQueue = useCallback(() => {
    queueRef.current = [];
    setQueue([]);
    if (prefetchRef.current?.queueUid) {
      prefetchCtrlRef.current?.abort();
      prefetchKeyRef.current = '';
      prefetchRef.current = null;
    }
    setUpNext(undefined);
  }, []);
  const playQueued = useCallback((uid: string) => {
    const target = queueRef.current.find(item => item.uid === uid);
    if (!target) return;
    const nextQ = queueRef.current.filter(item => item.uid !== uid);
    queueRef.current = nextQ;
    setQueue(nextQ);
    save();
    stopFade();
    clearPrefetch();
    const s = state.current;
    mountTrackToSlot(activeSlot.current, target.track, s.albumId, s.albumTitle, s.position, s.total, true, false, true);
  }, [clearPrefetch, mountTrackToSlot, save, stopFade]);

  const next = useCallback(() => {
    const s = state.current;
    const head = queueRef.current[0];
    if (head) {
      const pref = prefetchRef.current;
      if (pref && pref.queueUid === head.uid && fadeTimerRef.current === null) {
        activatePrefetched(pref, false);
        return;
      }
      playQueued(head.uid);
      return;
    }
    if (!s.total) return;
    const pref = prefetchRef.current;
    if (pref && s.track && pref.fromId === s.track.id && pref.albumId === s.albumId && pref.mode === s.mode && fadeTimerRef.current === null) {
      activatePrefetched(pref, false);
      return;
    }
    if (s.mode === 'random' && s.total > 1) {
      const r = Math.floor(Math.random() * (s.total - 1));
      open(s.albumId, s.albumTitle, r >= s.position ? r + 1 : r, true);
    } else open(s.albumId, s.albumTitle, (s.position + 1) % s.total, true);
  }, [activatePrefetched, open, playQueued]);
  const previous = useCallback(() => {
    const a = activeAudio(), s = state.current;
    if (!a) return;
    stopFade();
    if (a.currentTime > 5 || s.position <= 0) a.currentTime = 0;
    else open(s.albumId, s.albumTitle, s.position - 1, true);
  }, [open, stopFade]);
  const ended = useCallback(() => {
    save(true);
    const a = activeAudio();
    if (state.current.mode === 'single' && a) { a.currentTime = 0; void a.play(); } else next();
  }, [next, save]);
  const stop = useCallback((skipSave = false) => {
    if (!skipSave) save();
    stopFade(false);
    queueRef.current = [];
    setQueue([]);
    clearPrefetch();
    playingQueueRef.current = false;
    state.current = { ...state.current, track: undefined };
    for (const a of [slot0.current, slot1.current]) {
      if (a) { a.pause(); a.removeAttribute('src'); a.load(); }
    }
    setTrack(undefined); setPosition(-1); setSleepMinutes(0); setSleepAt(0);
    store('omnihub.audio.last', null);
  }, [save, stopFade, clearPrefetch]);
  const refreshMusic = useCallback(async (catalog = false) => {
    const data = await api<MusicState>('/api/media/audio/music/state');
    setMusic(data); setMusicVersion(v => v + 1);
    if (catalog) setMusicCatalogVersion(v => v + 1);
    const s = state.current;
    if (!isMusicTrack(s.track?.id) || playingQueueRef.current || !s.albumId || s.albumId === s.track?.id) return;
    const id = s.track!.id;
    try {
      const response = await request(`/api/media/audio/tracks?${new URLSearchParams({ path: s.albumId, locate: id, limit: '1' })}`);
      const rows = await response.json() as Track[];
      if (state.current.track?.id !== id) return;
      if (rows[0]) {
        setTotal(Number(response.headers.get('X-Total-Count') ?? 0));
        setPosition(rows[0].index - 1);
      }
    } catch {
      // 被动同步目录状态失败时不打断当前播放。
    }
  }, []);
  const rateMusic = useCallback(async (id: string, rating: number) => {
    try { await post('/api/media/audio/music/rating', { id, rating }); await refreshMusic(); }
    catch (e) { setError((e as Error).message); throw e; }
  }, [refreshMusic]);
  const trashMusic = useCallback(async (id: string) => {
    try {
      if ((music.ratings[id] ?? 0) !== -1) {
        await post('/api/media/audio/music/rating', { id, rating: -1 });
      }
      const result = await post<{ moved: string[]; failed: { id: string; error: string }[] }>('/api/media/audio/music/trash', { ids: [id] });
      if (result.failed?.length) {
        throw new Error(result.failed[0].error || '移到回收站失败');
      }
      if (state.current.track?.id === id) {
        if (state.current.total > 1 || queueRef.current.length > 0) next();
        else stop(true);
      }
      await refreshMusic(true);
      notify('已移到系统回收站，可在「回收记录」恢复或彻底删除');
    } catch (e) {
      const msg = (e as Error).message;
      setError(msg);
      throw e;
    }
  }, [music.ratings, next, refreshMusic, stop]);
  useEffect(() => { if (isMusicTrack(track?.id)) void refreshMusic().catch(() => undefined); }, [track?.id, refreshMusic]);

  // 启动时恢复上次的专辑与分集（暂停状态）。
  useEffect(() => {
    const last = stored<{ album: string; title: string; pos: number } | null>('omnihub.audio.last', null);
    if (last) open(last.album, last.title, last.pos, false);
  }, [open]);
  // 播放中每 15 秒存一次断点；离开页面时也存。
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => save(), 15000);
    return () => window.clearInterval(timer);
  }, [playing, save]);
  useEffect(() => {
    const onHide = () => save();
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [save]);
  // 定时关闭
  useEffect(() => {
    if (!sleepAt) return;
    const timer = window.setInterval(() => { if (Date.now() >= sleepAt) { stopFade(); activeAudio()?.pause(); setSleepMinutes(0); setSleepAt(0); } }, 5000);
    return () => window.clearInterval(timer);
  }, [sleepAt, stopFade]);
  // 锁屏 / 耳机按键（Media Session）：补全真实歌手与封面
  useEffect(() => {
    const ms = navigator.mediaSession;
    if (!ms || !track) return;
    const artistName = tags.artist || track.artist || 'omniHub';
    const albumName = tags.album || track.album || albumTitle;
    const artwork = tags.has_cover ? [{ src: new URL(audioCoverURL(track.id), location.origin).href }] : [];
    ms.metadata = new MediaMetadata({ title: track.title, artist: artistName, album: albumName, artwork });
    ms.setActionHandler('play', () => void activeAudio()?.play());
    ms.setActionHandler('pause', () => { stopFade(); activeAudio()?.pause(); });
    ms.setActionHandler('previoustrack', previous);
    ms.setActionHandler('nexttrack', next);
    ms.setActionHandler('seekbackward', () => { const a = activeAudio(); if (a) a.currentTime = Math.max(0, a.currentTime - 10); });
    ms.setActionHandler('seekforward', () => { const a = activeAudio(); if (a) a.currentTime += 30; });
  }, [track, tags, albumTitle, next, previous, stopFade]);

  const handleActiveTimeUpdate = useCallback((el: HTMLAudioElement) => {
    const t = el.currentTime;
    setCurrent(t);
    const dur = Number.isFinite(el.duration) ? el.duration : 0;
    const curTrack = state.current.track;
    if (!curTrack || el.paused || dur <= 0) return;

    schedulePrefetch(curTrack, dur, t);

    const cf = crossfadeRef.current;
    const pref = prefetchRef.current;
    if (
      cf > 0 &&
      isMusicTrack(curTrack.id) &&
      state.current.mode !== 'single' &&
      (queueRef.current.length > 0 || state.current.total > 1) &&
      dur > Math.max(15, cf * 2 + 4) &&
      fadingFromRef.current !== curTrack.id &&
      pref &&
      pref.fromId === curTrack.id &&
      pref.mode === state.current.mode
    ) {
      const remaining = dur - t;
      if (remaining > 0.2 && remaining <= cf) {
        fadingFromRef.current = curTrack.id;
        activatePrefetched(pref, true);
      }
    }
  }, [activatePrefetched, schedulePrefetch]);

  const engine = useMemo<Engine>(() => ({
    albumId, albumTitle, track, tags, upNext, queue, position, total, playing, current, duration, rate, mode, sleepMinutes, crossfade, error,
    volume: sound.volume, muted: sound.muted,
    setVolume: (v: number) => {
      const clamped = Math.max(0, Math.min(1, v));
      const nextMuted = clamped === 0;
      setSound({ muted: nextMuted, volume: clamped });
      const a = activeAudio();
      if (a) {
        a.muted = nextMuted;
        if (fadeTimerRef.current === null) a.volume = clamped;
      }
    },
    toggleMute: () => {
      const nextMuted = !sound.muted;
      const nextVol = !nextMuted && sound.volume === 0 ? 0.6 : sound.volume;
      setSound({ muted: nextMuted, volume: nextVol });
      const a = activeAudio();
      if (a) {
        a.muted = nextMuted;
        if (fadeTimerRef.current === null) a.volume = nextVol;
      }
    },
    open, continueAlbum, enqueueNext, enqueueEnd, removeQueued, playQueued, clearQueue, next, previous, stop,
    music, musicVersion, musicCatalogVersion, refreshMusic, rateMusic, trashMusic,
    toggle: () => {
      const a = activeAudio();
      if (!a) return;
      if (a.paused) void a.play();
      else { stopFade(); a.pause(); }
    },
    seek: s => { stopFade(); if (activeAudio()) activeAudio()!.currentTime = s; },
    seekBy: d => { stopFade(); if (activeAudio()) activeAudio()!.currentTime = Math.max(0, activeAudio()!.currentTime + d); },
    cycleRate: () => setRate(r => speeds[(speeds.indexOf(r) + 1) % speeds.length]),
    setMode,
    cycleMode: () => setMode(m => (['list', 'single', 'random'] as Mode[])[(['list', 'single', 'random'].indexOf(m) + 1) % 3]),
    cycleSleep: () => {
      const n = sleepChoices[(sleepChoices.indexOf(sleepMinutes) + 1) % sleepChoices.length];
      setSleepMinutes(n); setSleepAt(n ? Date.now() + n * 60000 : 0);
    },
    cycleCrossfade: () => setCrossfade(c => crossfadeChoices[(crossfadeChoices.indexOf(c) + 1) % crossfadeChoices.length]),
  }), [albumId, albumTitle, track, tags, upNext, queue, position, total, playing, current, duration, rate, mode, sound, sleepMinutes, crossfade, error, open, continueAlbum, enqueueNext, enqueueEnd, removeQueued, playQueued, clearQueue, next, previous, stop, stopFade, music, musicVersion, musicCatalogVersion, refreshMusic, rateMusic, trashMusic]);

  const audioProps = (slot: 0 | 1) => ({
    preload: 'metadata' as const,
    onPlay: () => { if (activeSlot.current === slot) setPlaying(true); },
    onPause: () => { if (activeSlot.current === slot) { setPlaying(false); save(); } },
    onEnded: () => { if (activeSlot.current === slot) ended(); },
    onTimeUpdate: (e: React.SyntheticEvent<HTMLAudioElement>) => { if (activeSlot.current === slot) handleActiveTimeUpdate(e.currentTarget); },
    onDurationChange: (e: React.SyntheticEvent<HTMLAudioElement>) => {
      if (activeSlot.current === slot) setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0);
    },
    onError: () => { if (activeSlot.current === slot) setError('音频无法播放'); },
  });

  return <Context.Provider value={engine}>
    <audio ref={slot0} {...audioProps(0)} />
    <audio ref={slot1} {...audioProps(1)} />
    {children}
  </Context.Provider>;
}

const modeLabel: Record<Mode, string> = { list: '列表循环', single: '单曲循环', random: '随机播放' };

// 曲目标签：艺人、专辑、风格，以及下载音乐时写进文件的 Last.fm 听众、播放、重播率与来源播放/点赞。
export type TrackTags = { has_cover?: boolean; artist?: string; album?: string; genre?: string; lastfm_listeners?: number; lastfm_playcount?: number; lastfm_replay?: number;
  lastfm_album?: string; source_views?: number; source_likes?: number; source_url?: string; release_date?: string; download_date?: string };

export function formatMetricCount(value?: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '';
  const abs = Math.abs(value);
  if (abs >= 1e8) return `${Number((value / 1e8).toFixed(2))}亿`;
  if (abs >= 1e4) return `${Number((value / 1e4).toFixed(1))}万`;
  return Math.round(value).toLocaleString();
}

export function useTrackTags(id?: string) {
  const [tags, setTags] = useState<TrackTags>({});
  useEffect(() => {
    setTags({});
    if (!id) return;
    const controller = new AbortController();
    api<TrackTags>(`/api/media/audio/metadata?path=${encodeURIComponent(id)}`, { signal: controller.signal }).then(setTags).catch(() => undefined);
    return () => controller.abort();
  }, [id]);
  return tags;
}

// AudioBar：底部播放条，音声播放时在所有页面显示。第二行有标签时显示 艺人 · 风格 · 重播率，悬停看专辑与 Last.fm 数据。
export function AudioBar({ onOpen }: { onOpen(): void }) {
  const hash = useHash();
  return hash.split('?')[0] === '#audio/listen' ? null : <CompactAudioBar onOpen={onOpen} />;
}

function CompactAudioBar({ onOpen }: { onOpen(): void }) {
  const e = useAudio();
  const bar = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(() => stored('omnihub.audio.pinned', false));
  const [expanded, setExpanded] = useState(() => pinned);
  const idleTimer = useRef<number>(0);

  useEffect(() => {
    store('omnihub.audio.pinned', pinned);
    if (pinned) setExpanded(true);
  }, [pinned]);

  const resetIdleTimer = useCallback(() => {
    window.clearTimeout(idleTimer.current);
    if (!pinned) {
      idleTimer.current = window.setTimeout(() => {
        setExpanded(false);
      }, 4200);
    }
  }, [pinned]);

  useEffect(() => {
    if (expanded && !pinned) {
      resetIdleTimer();
    }
    return () => window.clearTimeout(idleTimer.current);
  }, [expanded, pinned, resetIdleTimer]);

  useLayoutEffect(() => {
    const element = bar.current;
    if (!element || !expanded || !pinned) {
      document.documentElement.style.removeProperty('--audio-bar-height');
      return;
    }
    const update = () => document.documentElement.style.setProperty('--audio-bar-height', `${element.getBoundingClientRect().height + 16}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--audio-bar-height');
    };
  }, [expanded, pinned, !!e?.track]);

  if (!e?.track) return null;
  const tags = e.tags;
  const tagLine = [tags.artist, tags.genre?.split(';').slice(0, 3).map(t => t.trim()).join(' · '), tags.lastfm_replay ? `重播 ${tags.lastfm_replay.toFixed(1)}` : '']
    .filter(Boolean).join('  ·  ');
  const tip = [tags.album ? `专辑《${tags.album}》` : '', tags.genre ? `风格：${tags.genre}` : '',
    tags.lastfm_listeners ? `Last.fm：听众 ${formatMetricCount(tags.lastfm_listeners)}，播放 ${formatMetricCount(tags.lastfm_playcount)}${tags.lastfm_replay ? `，听过的人平均听 ${tags.lastfm_replay.toFixed(1)} 遍` : ''}` : '',
    tags.source_views ? `来源：播放 ${formatMetricCount(tags.source_views)}${tags.source_likes ? `，点赞 ${formatMetricCount(tags.source_likes)}` : ''}` : '',
    tags.release_date ? `发布 ${tags.release_date}${tags.download_date ? `  ·  下载 ${tags.download_date}` : ''}` : '',
    `${e.albumTitle}（${e.position + 1}/${e.total}）`].filter(Boolean).join('\n');
  const ModeIcon = e.mode === 'single' ? IconRepeatOne : e.mode === 'random' ? IconShuffle : IconRepeatList;

  // 默认显示极简悬浮胶囊：不占屏幕空间，横竖屏都不遮挡视频/照片/小说
  // 只有主动点击展开按钮「▲」时才打开完整控制卡片，悬停不会误触展开
  if (!expanded) {
    const progressPct = e.duration > 0 ? Math.min(100, (e.current / e.duration) * 100) : 0;
    return (
      <div
        className="audio-mini-capsule"
        aria-label="伴听悬浮胶囊"
      >
        {/* 底边极细微光进度条 */}
        <div className="pointer-events-none absolute bottom-0 left-4 right-4 h-[2px] rounded-full bg-white/10 overflow-hidden">
          <div className="h-full bg-primary transition-all duration-300" style={{ width: `${progressPct}%` }} />
        </div>

        <button
          type="button"
          className="flex items-center gap-1.5 text-left max-w-[130px] sm:max-w-[220px] truncate"
          onClick={onOpen}
          title={`${e.track.title}\n点击打开正在收听`}
        >
          <span className={`text-xs select-none ${e.playing ? 'text-primary animate-pulse' : 'text-muted'}`}>🎵</span>
          <span className="truncate text-xs font-medium text-[#e6edf3]">{e.track.title}</span>
        </button>

        <span className="text-white/20 select-none text-xs">|</span>

        <div className="flex items-center gap-0.5" onClick={ev => ev.stopPropagation()}>
          <button
            type="button"
            className="p-1 rounded-full text-[#adbac7] hover:text-white hover:bg-white/10 active:scale-95 transition"
            onClick={e.previous}
            title="上一首"
            aria-label="上一首"
          >
            <span className="w-3.5 h-3.5 flex items-center justify-center [&>svg]:w-3.5 [&>svg]:h-3.5"><IconSkipBack /></span>
          </button>
          <button
            type="button"
            className="p-1.5 rounded-full text-primary hover:text-white hover:bg-primary/25 active:scale-95 transition"
            onClick={e.toggle}
            title={e.playing ? '暂停' : '播放'}
            aria-label={e.playing ? '暂停' : '播放'}
          >
            <span className="w-4 h-4 flex items-center justify-center [&>svg]:w-4 [&>svg]:h-4">{e.playing ? <IconPause /> : <IconPlay />}</span>
          </button>
          <button
            type="button"
            className="p-1 rounded-full text-[#adbac7] hover:text-white hover:bg-white/10 active:scale-95 transition"
            onClick={e.next}
            title="下一首"
            aria-label="下一首"
          >
            <span className="w-3.5 h-3.5 flex items-center justify-center [&>svg]:w-3.5 [&>svg]:h-3.5"><IconSkipForward /></span>
          </button>
          <button
            type="button"
            className="p-1 rounded-full text-[#adbac7] hover:text-white hover:bg-white/10 active:scale-95 transition"
            onClick={e.toggleMute}
            title={e.muted ? '取消静音' : '静音'}
            aria-label={e.muted ? '取消静音' : '静音'}
          >
            <span className="w-3.5 h-3.5 flex items-center justify-center [&>svg]:w-3.5 [&>svg]:h-3.5">{e.muted ? <IconMute /> : <IconVolume />}</span>
          </button>
        </div>

        <span className="text-white/20 select-none text-xs">|</span>

        <div className="flex items-center gap-0.5" onClick={ev => ev.stopPropagation()}>
          <button
            type="button"
            className="p-1 rounded-full text-[#8b949e] hover:text-primary hover:bg-white/10 active:scale-95 transition"
            onClick={() => setExpanded(true)}
            title="展开详细控制面板"
            aria-label="展开详细控制面板"
          >
            <span className="w-3.5 h-3.5 flex items-center justify-center [&>svg]:w-3.5 [&>svg]:h-3.5"><IconChevronUp /></span>
          </button>
          <button
            type="button"
            className="p-1 rounded-full text-[#8b949e] hover:text-danger hover:bg-white/10 active:scale-95 transition"
            onClick={() => e.stop()}
            title="停止并关闭伴听"
            aria-label="停止并关闭伴听"
          >
            <span className="w-3.5 h-3.5 flex items-center justify-center [&>svg]:w-3.5 [&>svg]:h-3.5"><IconStop /></span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={bar}
      className="audio-bar"
      aria-label="全局伴听播放器"
      onMouseEnter={resetIdleTimer}
      onMouseMove={resetIdleTimer}
      onTouchStart={resetIdleTimer}
    >
      {/* 顶栏：专辑封面 + 歌曲信息 + 窗口控制 */}
      <div className="flex items-center gap-3">
        <div
          className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-black/40 border border-white/10 shadow-sm cursor-pointer"
          onClick={onOpen}
          title="点击打开正在收听页"
        >
          <img
            src={audioCoverURL(e.track.id)}
            alt=""
            className="h-full w-full object-cover"
            onError={(ev) => { (ev.currentTarget as HTMLElement).style.display = 'none'; }}
          />
          <div className="absolute inset-0 flex items-center justify-center text-sm text-muted select-none pointer-events-none">
            🎵
          </div>
        </div>

        <div className="min-w-0 flex-1 cursor-pointer" onClick={onOpen} title={tip}>
          <div className="flex items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-[#e6edf3] hover:text-primary transition">{e.track.title}</span>
            {e.error ? <span className="text-xs text-danger font-normal truncate">({e.error})</span> : null}
          </div>
          <p className="truncate text-xs text-[#8b949e] mt-0.5">
            {tagLine || e.albumTitle ? `${tagLine || e.albumTitle} · 第 ${e.position + 1}/${e.total} 首` : `第 ${e.position + 1}/${e.total} 首`}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            className={`p-1.5 rounded-lg text-xs transition ${pinned ? 'text-primary bg-primary/20 font-medium' : 'text-[#8b949e] hover:text-white hover:bg-white/10'}`}
            onClick={() => { const next = !pinned; setPinned(next); if (!next) resetIdleTimer(); }}
            title={pinned ? '已固定常显 (点击开启自动收起)' : '自动收起模式 (点击固定常显)'}
          >
            <span className="w-4 h-4 flex items-center justify-center [&>svg]:w-4 [&>svg]:h-4"><IconPin pinned={pinned} /></span>
          </button>
          <button
            type="button"
            className="p-1.5 rounded-lg text-[#8b949e] hover:text-white hover:bg-white/10 transition text-xs"
            onClick={() => setExpanded(false)}
            title="收起为胶囊"
          >
            <span className="w-4 h-4 flex items-center justify-center [&>svg]:w-4 [&>svg]:h-4"><IconChevronDown /></span>
          </button>
          <button
            type="button"
            className="p-1.5 rounded-lg text-[#8b949e] hover:text-[#ff7b72] hover:bg-white/10 transition text-xs"
            onClick={() => e.stop()}
            title="停止伴听"
          >
            <span className="w-4 h-4 flex items-center justify-center [&>svg]:w-4 [&>svg]:h-4"><IconClose /></span>
          </button>
        </div>
      </div>

      {/* 中栏：精美播放控制（快退、上一首、主播放/暂停、下一首、快进） */}
      <div className="flex items-center justify-center gap-2 sm:gap-4 py-0.5">
        <button
          type="button"
          className="p-1.5 rounded-full text-[#8b949e] hover:text-white hover:bg-white/10 active:scale-95 transition"
          onClick={() => e.seekBy(-10)}
          title="后退 10 秒"
        >
          <span className="w-4 h-4 flex items-center justify-center [&>svg]:w-4 [&>svg]:h-4"><IconRewind10 /></span>
        </button>
        <button
          type="button"
          className="p-2 rounded-full text-[#c9d1d9] hover:text-white hover:bg-white/10 active:scale-95 transition"
          onClick={e.previous}
          title="上一首"
        >
          <span className="w-5 h-5 flex items-center justify-center [&>svg]:w-5 [&>svg]:h-5"><IconSkipBack /></span>
        </button>
        <button
          type="button"
          className="h-10 w-10 rounded-full bg-primary text-[#0d1117] hover:bg-[#79b8ff] active:scale-95 shadow-md flex items-center justify-center transition"
          onClick={e.toggle}
          title={e.playing ? '暂停' : '播放'}
        >
          <span className="w-5 h-5 flex items-center justify-center [&>svg]:w-5 [&>svg]:h-5">{e.playing ? <IconPause /> : <IconPlay />}</span>
        </button>
        <button
          type="button"
          className="p-2 rounded-full text-[#c9d1d9] hover:text-white hover:bg-white/10 active:scale-95 transition"
          onClick={e.next}
          title="下一首"
        >
          <span className="w-5 h-5 flex items-center justify-center [&>svg]:w-5 [&>svg]:h-5"><IconSkipForward /></span>
        </button>
        <button
          type="button"
          className="p-1.5 rounded-full text-[#8b949e] hover:text-white hover:bg-white/10 active:scale-95 transition"
          onClick={() => e.seekBy(30)}
          title="前进 30 秒"
        >
          <span className="w-4 h-4 flex items-center justify-center [&>svg]:w-4 [&>svg]:h-4"><IconForward30 /></span>
        </button>
      </div>

      {/* 进度条：时间 + 滑条 */}
      <div className="flex items-center gap-2.5 text-xs font-mono text-[#8b949e] select-none px-0.5">
        <span className="tabular-nums w-10 text-right text-[11px]">{formatTime(e.current)}</span>
        <div className="relative flex-1 flex items-center py-1">
          <input
            type="range"
            aria-label="播放进度"
            min={0}
            max={Math.max(1, e.duration)}
            step={1}
            value={e.current}
            onChange={ev => e.seek(Number(ev.target.value))}
            className="w-full h-1.5 rounded-full bg-white/15 appearance-none accent-primary cursor-pointer hover:h-2 transition-all focus:outline-none"
          />
        </div>
        <span className="tabular-nums w-10 text-[11px]">{formatTime(e.duration)}</span>
      </div>

      {/* 底栏：音量、评分与辅助功能快捷胶囊 */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/5 text-xs text-[#8b949e]">
        <div className="flex items-center gap-2">
          <MusicRatingButtons id={e.track.id} engine={e} size="sm" />
          <VolumeSliderPill tooltip="up" volume={e.volume} muted={e.muted} onToggleMute={e.toggleMute} onChangeVolume={e.setVolume} />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full py-0.5">
          <button
            type="button"
            className={`px-2.5 py-1 rounded-full border transition text-xs flex items-center gap-1 ${e.mode !== 'list' ? 'border-primary/50 bg-primary/20 text-primary font-medium' : 'border-white/10 hover:border-white/20 text-[#c9d1d9] hover:text-white'}`}
            onClick={e.cycleMode}
            title={`播放模式：${modeLabel[e.mode]} (点击切换)`}
          >
            <span className="w-3.5 h-3.5 flex items-center justify-center [&>svg]:w-3.5 [&>svg]:h-3.5"><ModeIcon /></span>
            <span>{modeLabel[e.mode]}</span>
          </button>
          <button
            type="button"
            className={`px-2 py-1 rounded-full border transition text-xs ${e.rate !== 1 ? 'border-primary/50 bg-primary/20 text-primary font-medium' : 'border-white/10 hover:border-white/20 text-[#c9d1d9] hover:text-white'}`}
            onClick={e.cycleRate}
            title={`播放倍速：${e.rate}× (点击切换)`}
          >
            {e.rate}×
          </button>
          <button
            type="button"
            className={`px-2.5 py-1 rounded-full border transition text-xs flex items-center gap-1 ${e.crossfade > 0 ? 'border-primary/50 bg-primary/20 text-primary font-medium' : 'border-white/10 hover:border-white/20 text-[#8b949e] hover:text-white'}`}
            onClick={e.cycleCrossfade}
            title={e.crossfade > 0 ? `淡入淡出：${e.crossfade} 秒 (点击切换)` : '淡入淡出：关 (点击开启)'}
          >
            <span className="w-3.5 h-3.5 flex items-center justify-center [&>svg]:w-3.5 [&>svg]:h-3.5"><IconCrossfade /></span>
            <span>{e.crossfade > 0 ? `${e.crossfade}s` : '淡入关'}</span>
          </button>
          {e.queue.length > 0 ? (
            <button
              type="button"
              className="px-2.5 py-1 rounded-full border border-primary/50 bg-primary/20 text-primary text-xs flex items-center gap-1 font-medium transition"
              onClick={onOpen}
              title={`待播队列：${e.queue.length} 首 (点击查看)`}
            >
              <span className="w-3.5 h-3.5 flex items-center justify-center [&>svg]:w-3.5 [&>svg]:h-3.5"><IconQueue /></span>
              <span>{e.queue.length} 首</span>
            </button>
          ) : null}
          <button
            type="button"
            className={`px-2 py-1 rounded-full border transition text-xs flex items-center gap-1 ${e.sleepMinutes > 0 ? 'border-primary/50 bg-primary/20 text-primary font-medium' : 'border-white/10 hover:border-white/20 text-[#8b949e] hover:text-white'}`}
            onClick={e.cycleSleep}
            title={e.sleepMinutes > 0 ? `定时关闭：${e.sleepMinutes} 分钟后` : '定时关闭：关 (点击设置)'}
          >
            <span className="w-3.5 h-3.5 flex items-center justify-center [&>svg]:w-3.5 [&>svg]:h-3.5"><IconSleep /></span>
            {e.sleepMinutes > 0 ? <span>{e.sleepMinutes}m</span> : null}
          </button>
        </div>
      </div>
    </div>
  );
}

/** 列表曲目行共用的「下一首播放」插播按钮。 */
export function QueueTrackButton({ track, albumId, albumTitle, engine }: { track: Track; albumId?: string; albumTitle?: string; engine?: Engine }) {
  const [added, setAdded] = useState(false);
  useEffect(() => {
    if (!added) return;
    const t = window.setTimeout(() => setAdded(false), 1200);
    return () => window.clearTimeout(t);
  }, [added]);
  if (!engine) return null;
  return <ViewerIconButton
    active={added}
    label={added ? '已加入下一首播放' : '下一首播放'}
    onClick={() => { engine.enqueueNext(track, albumId, albumTitle); setAdded(true); }}
  ><IconQueueAdd /></ViewerIconButton>;
}

/** 格式化音频扩展名为大写规格标（如 .flac -> FLAC）。 */
export const formatTrackExt = (ext?: string) => (ext ? ext.replace(/^\./, '').toUpperCase() : '');

/** 列表曲目行共用的音频格式与已记录时长标签。 */
export function TrackMetaBadges({ track }: { track?: Track }) {
  if (!track) return null;
  const ext = formatTrackExt(track.ext);
  const dur = track.duration > 0 ? formatTime(track.duration) : '';
  if (!ext && !dur) return null;
  return <span className="track-meta-badges">
    {ext ? <span className="track-ext-badge">{ext}</span> : null}
    {dur ? <span className="track-duration-label">{dur}</span> : null}
  </span>;
}
