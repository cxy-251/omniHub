import type { ControlHelp } from './ControlShelfLayout';

export interface ParameterHelp extends ControlHelp {
    readonly label?: string;
    readonly options?: Readonly<Record<string, string>>;
    readonly optionHints?: Readonly<Record<string, string>>;
}
/** Feature-owned teaching copy and priorities; never changes a parameter's range, unit, or equation. */
export interface ParameterPresentation {
    readonly common: readonly string[];
    readonly help: Readonly<Record<string, ParameterHelp>>;
}

export const playbackHelp: ParameterHelp = {
    label: '播放倍率', hint: '只改变观看速度，不改变物理条件', rangeLabels: ['慢放', '快放'], change: 'live',
};
