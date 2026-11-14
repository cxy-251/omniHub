import { label, path, scene, type ExperimentScene, type Ink, type Point } from '../../animation/ExperimentScene';

export interface SignalLane {
    readonly label: string;
    readonly ink: Ink;
    readonly points: readonly Point[];
    readonly current: number;
    /** Caller-owned, fixed reference range. Separate lanes never imply equal physical units. */
    readonly minimum: number;
    readonly maximum: number;
    readonly digits?: number;
    /** Explicitly omit samples outside this lane and mark an overflowing current value, rather than drawing over another lane. */
    readonly overflow?:'mark';
}

/** Linked measurements with separate scales, one shared independent variable and no invented samples. */
export function signalLanes(lanes: readonly SignalLane[], domain: readonly [number, number], cursor: number,
    caption: string): ExperimentScene {
    const [left, right] = domain, span = right - left;
    if (!(span > 0) || ![left,right,cursor].every(Number.isFinite) || lanes.some(l =>
        !Number.isFinite(l.maximum) || !Number.isFinite(l.minimum) || !(l.maximum > l.minimum))) {
        throw new Error('Signal lanes require finite increasing reference ranges');
    }
    const s = scene(caption, '', '', [left - span * .46, right + span * .04, -.6, Math.max(1, lanes.length) - .35]);
    s.independentAxes = true; s.caption = caption;
    const x = Math.max(left, Math.min(right, cursor));
    for (let i = 0; i <= 4; i++) path(s, [{ x: left + span * i / 4, y: -.43 },
        { x: left + span * i / 4, y: lanes.length - .57 }], 'muted', 1, .18);
    lanes.forEach((lane, i) => {
        const center = lanes.length - 1 - i, range = lane.maximum - lane.minimum;
        const project = (value: number): number => center - .35 + .7 * (value - lane.minimum) / range;
        path(s, [{ x: left, y: center }, { x: right, y: center }], 'muted', 1, .25);
        // Missing data is a gap, not zero. Do not join across a solver reset or an absent observation.
        let run: Point[] = [];
        const flush = (): void => { if (run.length > 1) path(s, run, lane.ink, 1.8, .9, false, true); run = []; };
        for (const p of lane.points) {
            if (Number.isFinite(p.x) && Number.isFinite(p.y)&&(lane.overflow!=='mark'||p.y>=lane.minimum&&p.y<=lane.maximum)) run.push({ x: p.x, y: project(p.y) }); else flush();
        }
        flush();
        if (Number.isFinite(lane.current)){
            if(lane.overflow==='mark'&&(lane.current<lane.minimum||lane.current>lane.maximum)){
                const up=lane.current>lane.maximum,y=project(up?lane.maximum:lane.minimum),direction=up?1:-1;
                path(s,[{x:x-span*.018,y:y-direction*.09},{x,y},{x:x+span*.018,y:y-direction*.09}],lane.ink,1.5,.9);
                label(s,up?'↑超量程':'↓超量程',{x:left+span*.5,y:center},lane.ink,0,0,true);
            }else s.shapes.push({ kind: 'particle', points: [{ x, y: project(lane.current) }],pixelRadius: 2.4, ink: lane.ink });
        }
        label(s, `${lane.label} ${Number.isFinite(lane.current) ? lane.current.toFixed(lane.digits ?? 2) : '—'}`,
            { x: left - span * .23, y: center }, lane.ink, 0, 0, true);
    });
    path(s, [{ x, y: -.43 }, { x, y: lanes.length - .57 }], 'white', 1, .45);
    return s;
}
