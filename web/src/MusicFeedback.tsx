import { useEffect, useState } from 'react';
import type { Engine } from './AudioEngine';
import { notify } from './ui';
import { IconHeart, IconThumbDown, IconTrash, ViewerIconButton } from './ViewerControls';

export function MusicRatingButtons({
  id,
  engine,
  size = 'sm',
  tooltip = 'up',
  showTrash = true,
}: {
  id: string;
  engine?: Engine;
  size?: 'sm' | 'md';
  tooltip?: 'up' | 'down';
  showTrash?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setArmed(false); }, [id]);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 3000);
    return () => window.clearTimeout(t);
  }, [armed]);
  if (!engine || !engine.music.can_rate || !id.includes(':media_library/audio/music/')) return null;
  const rating = engine.music.ratings[id] ?? 0;
  const rate = (value: number) => {
    void engine.rateMusic(id, rating === value ? 0 : value).catch(() => undefined);
  };
  const doTrash = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (!engine.music.can_trash || busy) return;
    if (!armed) {
      setArmed(true);
      notify('再点一次移到系统回收站');
      return;
    }
    setArmed(false);
    setBusy(true);
    void engine.trashMusic(id).catch((e: Error) => notify(`回收失败：${e.message}`)).finally(() => setBusy(false));
  };
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5" onClick={e => e.stopPropagation()}>
      <ViewerIconButton
        size={size}
        tooltip={tooltip}
        active={rating === 1}
        disabled={!engine.music.can_rate}
        label={rating === 1 ? '取消点赞' : '点赞'}
        onClick={event => {
          event.stopPropagation();
          rate(1);
        }}
      >
        <IconHeart filled={rating === 1} />
      </ViewerIconButton>
      <ViewerIconButton
        size={size}
        tooltip={tooltip}
        danger={rating === -1}
        disabled={!engine.music.can_rate}
        label={rating === -1 ? '取消不喜欢' : '不喜欢'}
        onClick={event => {
          event.stopPropagation();
          rate(-1);
        }}
      >
        <IconThumbDown filled={rating === -1} />
      </ViewerIconButton>
      {showTrash && engine.music.can_trash ? (
        <ViewerIconButton
          size={size}
          tooltip={tooltip}
          danger={armed}
          disabled={busy}
          label={armed ? '确认移到系统回收站' : '移到系统回收站（点两次）'}
          onClick={doTrash}
        >
          <IconTrash />
        </ViewerIconButton>
      ) : null}
    </span>
  );
}
