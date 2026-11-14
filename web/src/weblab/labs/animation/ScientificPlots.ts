import { body, label, path, scene, type ExperimentScene, type Ink, type Point } from './ExperimentScene';

/** A missing observation breaks a measured path; keep finite data and the model's coordinates untouched. */
export function observedPath(s:ExperimentScene,points:Point[],ink:Ink='cyan',width=1.8,opacity=.8,history=false,glow=true):void{
    const finite=(p:Point)=>Number.isFinite(p.x)&&Number.isFinite(p.y);
    if(points.every(finite)){path(s,points,ink,width,opacity,history,glow);return;}
    let run:Point[]=[];const flush=()=>{if(run.length>1)path(s,run,ink,width,opacity,history,glow);run=[];};
    for(const p of points)if(finite(p))run.push(p);else flush();flush();
}

/** Fixed model-unit axes. Bounds belong to the model, never to the current cloud of points. */
export function phasePortrait(points: Point[], current: Point|null, bounds: ExperimentScene['bounds'],
    xLabel: string, yLabel: string, ink: Ink = 'cyan'): ExperimentScene {
    const s = scene('Phase portrait', `${xLabel} · ${yLabel}`, 'Model-derived coordinates', bounds);
    s.independentAxes = true;
    const [left, right, bottom, top] = bounds, x = Math.max(left, Math.min(right, 0)), y = Math.max(bottom, Math.min(top, 0));
    path(s, [{ x: left, y }, { x: right, y }], 'muted', 1, 0.4);
    path(s, [{ x, y: bottom }, { x, y: top }], 'muted', 1, 0.4);
    const finite=(p:Point)=>Number.isFinite(p.x)&&Number.isFinite(p.y);
    observedPath(s,points,ink);
    if(current&&finite(current))body(s,current,(right-left)*.016,'amber');
    label(s, xLabel, { x: right, y }, 'muted', -22, -16);
    label(s, yLabel, { x, y: top }, 'muted', 18, -10);
    return s;
}

export function signalPlot(fn: (phase: number) => number, phase: number, minimum: number, maximum: number,
    labelText: string, ink: Ink = 'cyan',phaseLabel='θ'): ExperimentScene {
    const tau = Math.PI * 2, x = ((phase % tau) + tau) % tau, pad = Math.max(0.1, (maximum - minimum) * 0.18);
    const points = Array.from({ length: 361 }, (_, i) => ({ x: i * tau / 360, y: fn(i * tau / 360) }));
    const s = phasePortrait(points, { x, y: fn(phase) }, [-0.3, tau + 0.3, minimum - pad, maximum + pad], phaseLabel, labelText, ink);
    path(s, [{ x, y: minimum - pad }, { x, y: maximum + pad }], 'amber', 1, 0.45);
    return s;
}
