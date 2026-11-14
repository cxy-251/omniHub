import type { ScrollPosition } from '../ScrollGeometry';

export type ControlMode = 'guided' | 'precise' | 'works';
export interface ControlShelfState {
    mode: ControlMode;
    positions: Partial<Record<ControlMode, ScrollPosition>>;
    geometry?:Partial<Record<ControlMode,{width:number;height:number}>>;
}
export interface ControlHelp {
    readonly hint?: string;
    readonly rangeLabels?: readonly [string, string];
    readonly color?: 'cyan' | 'amber' | 'coral' | 'purple';
    readonly advanced?: boolean;
    readonly change?: 'live' | 'restart';
    readonly section?:'works';
    readonly fullWidth?:boolean;
    /** Host adapters may put supporting diagnostics after scientific parameters without changing control identity. */
    readonly placement?:'after-parameters';
}

/** Flow layout in content coordinates. Choice options stay inline, never over the experiment/header. */
export function controlShelfLayout(controls: readonly { kind: string; options?: readonly unknown[]; body?: string;multiline?:boolean;lines?:number;fullWidth?:boolean }[], width: number, maximumColumns=5) {
    const capacity = width < 440 ? (width >= 280 ? 2 : 1) : Math.min(5, Math.max(2, Math.floor(width / 210)));
    const limit=Number.isFinite(maximumColumns)?Math.max(1,Math.floor(maximumColumns)):5;
    const columns = Math.max(1,Math.min(capacity,limit,controls.reduce((sum,control)=>sum+(control.kind==='choice'?2:1),0)));
    const columnWidth = width / columns;
    const cells: { index: number; x: number; top: number; width: number; height: number; optionColumns: number }[] = [];
    let column = 0, top = 0, rowHeight = 0;
    controls.forEach((control, index) => {
        const span = control.kind === 'note'||control.fullWidth ? columns : control.kind === 'choice' ? Math.min(2, columns) : 1;
        if (column + span > columns) { top += rowHeight + 8; column = 0; rowHeight = 0; }
        const cellWidth = columnWidth * span - 8;
        const capacity = Math.max(1,Math.min(3,Math.floor((cellWidth-20)/112)));
        const optionColumns = control.options?.length===4&&capacity===3?2:capacity;
        const height = control.kind === 'choice'
            ? 64 + Math.ceil((control.options?.length ?? 0) / optionColumns) * 48
            : control.kind === 'note' ? 52 + Math.ceil((control.body?.length ?? 0) / Math.max(1,Math.floor((cellWidth-24)/14))) * 22 : control.multiline?76+16*Math.max(3,Math.min(18,Math.floor(Number.isFinite(control.lines)?control.lines!:5))):136;
        cells.push({ index, x: -width / 2 + columnWidth * column + (cellWidth + 8) / 2,
            top, width: cellWidth, height, optionColumns });
        column += span; rowHeight = Math.max(rowHeight, height);
        if (column === columns) { top += rowHeight + 8; column = 0; rowHeight = 0; }
    });
    return { cells, height: Math.max(1, top + (rowHeight || -8)), columns };
}

export function visibleControls<T extends { advanced?: boolean;section?:'works' }>(controls: readonly T[], mode: ControlMode): T[] {
    return controls.filter(control => mode==='works'?control.section==='works':control.section!=='works'&&(mode === 'precise' ? control.advanced : !control.advanced));
}
