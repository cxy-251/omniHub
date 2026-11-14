export interface TimelineEvent {
  time: number;
  label: string;
}

export interface TimelineState {
  start: number;
  end: number;
  time: number;
  paused: boolean;
  events: readonly TimelineEvent[];
  comparison: boolean;
  unit?: string;
  context?: string;
}

export interface TimelineActions {
  seek(time: number): void;
  play(): void;
  compare(): void;
  clear(): void;
  compareLabel?: string;
  clearLabel?: string;
}

export function timelineStatus(state: TimelineState): string {
  const event = [...state.events].reverse().find((e) => e.time <= state.time + 1e-9);
  return `${state.time.toFixed(2)} ${state.unit ?? 's'} · 可回看 ${state.start.toFixed(1)}–${state.end.toFixed(1)} · ${state.context ?? event?.label ?? '释放初态'}`;
}
