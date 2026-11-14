/** Renderer-independent world geometry. All readouts belong to this sample. */
export interface Point { x: number; y: number }
export type Ink = 'cyan' | 'purple' | 'coral' | 'amber' | 'white' | 'muted' | 'grid';
export interface SceneShape {
    /** Feature-authored semantic relations; never inferred from colour or shape order. */
    objectIds?:readonly string[];
    kind: 'path' | 'polygon' | 'plate' | 'wheel' | 'circle' | 'body' | 'rod' | 'support' | 'spring' | 'block' | 'rotor' | 'vector' | 'rail' | 'particle';
    points: Point[];
    radius?: number;
    /** Observation markers may use a fixed screen radius; this never changes their data coordinates. */
    pixelRadius?: number;
    width?: number;
    height?: number;
    ink?: Ink;
    opacity?: number;
    history?: boolean;
    glow?: boolean;
    glowStrength?: number;
    angle?: number;
    rotorStyle?: 'disc' | 'shell' | 'ring';
    color?: readonly number[];
}
export interface SceneLabel { text: string; at: Point; ink?: Ink; dx?: number; dy?: number;
    objectIds?:readonly string[];
    /** Measurement layouts reserve their own slots. Clamp them, but do not nudge them around moving marks. */
    pinned?: boolean }
/** Interactive targets stay in model coordinates; hit radii belong to the native plot surface. */
export interface SceneHandle { readonly id:string;readonly at:Point;readonly ink?:Ink }
export interface SceneObservation {readonly id:string;readonly label:string;readonly at:Point;readonly description:string;
    readonly formula?:string;readonly readoutLabels?:readonly string[]}
export interface ExperimentScene {
    title: string;
    formula: string;
    note: string;
    /** Host-owned operation feedback has priority over a selected object's scientific explanation. */
    notice?:string;
    bounds: [number, number, number, number];
    shapes: SceneShape[];
    labels: SceneLabel[];
    readouts: { label: string; value: string }[];
    handles?:readonly SceneHandle[];
    observations?:readonly SceneObservation[];
    /** Optional model-supplied detail camera; never inferred by the renderer. */
    detail?: ExperimentScene;
    /** Optional short, native plot caption. Separate from the scientific labels inside its axes. */
    caption?: string;
    /** Charts can use independent axes with unlike units. Scientific geometry always keeps equal scale. */
    independentAxes?: boolean;
    /** Scalar values on a fixed lattice. Non-finite entries are missing/transparent, not physical zeros. */
    field?: { columns: number; rows: number; values: Float32Array; minimum: number; maximum: number;
        bounds: [number, number, number, number]; diverging?: boolean;colors?:readonly (readonly number[])[];
        /** Category lattices default to nearest sampling; continuous fields default to linear. */
        sampling?:'linear'|'nearest';
        /** Opt-in revision of values. Omit for mutable fields without a reliable dirty signal. */
        revision?:number|string };
}
export function scene(title: string, formula: string, note: string,
    bounds: ExperimentScene['bounds'] = [-5.5, 5.5, -3.2, 3.2]): ExperimentScene {
    return { title, formula, note, bounds, shapes: [], labels: [], readouts: [] };
}
export function path(s: ExperimentScene, points: Point[], ink: Ink = 'cyan', width = 2,
    opacity = 1, history = false, glow = false, glowStrength?: number): void {
    s.shapes.push({ kind: 'path', points, ink, width, opacity, history, glow, glowStrength });
}
export function circle(s: ExperimentScene, at: Point, radius: number, ink: Ink = 'purple', opacity = 1): void {
    s.shapes.push({ kind: 'circle', points: [at], radius, ink, opacity, width: 2 });
}
export function polygon(s: ExperimentScene, points: Point[], ink: Ink, opacity = 0.08): void {
    s.shapes.push({ kind: 'polygon', points, ink, opacity });
}
export function body(s: ExperimentScene, at: Point, radius = 0.12, ink: Ink = 'coral'): void {
    s.shapes.push({ kind: 'body', points: [at], radius, ink });
}
export function rod(s: ExperimentScene, a: Point, b: Point, ink: Ink = 'white'): void {
    s.shapes.push({ kind: 'rod', points: [a, b], ink });
}
export function support(s: ExperimentScene, a: Point, b: Point, ink: Ink = 'white'): void {
    s.shapes.push({ kind: 'support', points: [a, b], ink });
}
export function spring(s: ExperimentScene, a: Point, b: Point, ink: Ink = 'purple'): void {
    s.shapes.push({ kind: 'spring', points: [a, b], ink });
}
export function block(s: ExperimentScene, at: Point, width: number, height: number, ink: Ink = 'purple'): void {
    s.shapes.push({ kind: 'block', points: [at], width, height, ink });
}
export function rotor(s: ExperimentScene, at: Point, radius: number, angle: number,
    ink: Ink = 'cyan', rotorStyle: SceneShape['rotorStyle'] = 'disc'): void {
    s.shapes.push({ kind: 'rotor', points: [at], radius, angle, ink, rotorStyle });
}
export function profiledWheel(s:ExperimentScene,center:Point,profile:Point[],bore:number,ink:Ink='cyan'):void{
    s.shapes.push({kind:'wheel',points:[center,...profile],radius:bore,ink});
}
export function vector(s: ExperimentScene, a: Point, b: Point, ink: Ink = 'cyan', opacity = 0.85): void {
    s.shapes.push({ kind: 'vector', points: [a, b], ink, opacity });
}
export function rail(s: ExperimentScene, points: Point[], ink: Ink = 'white'): void {
    s.shapes.push({ kind: 'rail', points, ink });
}
export function label(s: ExperimentScene, text: string, at: Point, ink: Ink = 'white', dx = 12, dy = 12, pinned = false): void {
    s.labels.push({ text, at, ink, dx, dy, ...(pinned ? { pinned: true } : {}) });
}
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
export const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
export const mix = (a: Point, b: Point, t = 0.5): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const polar = (center: Point, radius: number, angle: number): Point => ({ x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) });
export const fixed = (n: number, digits = 3): string => Math.abs(n) < Math.pow(10, -digits) / 2 ? (0).toFixed(digits) : n.toFixed(digits);
