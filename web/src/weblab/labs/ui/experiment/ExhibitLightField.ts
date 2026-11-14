/** Display-space light samples. No DOM/canvas, animation state or collision geometry here. */
export const exhibitPalette: readonly (readonly [number, number, number])[] = [
    [255, 124, 87], [61, 220, 243], [255, 199, 94], [183, 151, 255], [117, 236, 180], [231, 241, 255],
];
export function haloAlpha(x: number, y: number): number {
    const r2 = x * x + y * y;
    return Math.max(0, Math.exp(-r2 * 6) - Math.exp(-6)) / (1 - Math.exp(-6));
}
/** Unit sphere with a broad white softbox reflection, diffuse colour and a restrained rim. */
export function sphereSample(x: number, y: number, rgb: readonly number[], size: number): readonly number[] {
    const r2 = x * x + y * y;
    if (r2 >= 1) return [0, 0, 0, 0];
    const z = Math.sqrt(1 - r2);
    const diffuse = Math.max(0, -0.42 * x + 0.5 * y + 0.758 * z);
    const half = Math.max(0, -0.224 * x + 0.267 * y + 0.937 * z);
    const specular = Math.min(0.94, Math.pow(half, 22) * 0.79 + Math.pow(half, 8) * 0.18);
    const rim = Math.pow(1 - z, 3) * 0.12;
    const shade = 0.70 + diffuse * 0.30;
    const channels = rgb.map(c => Math.round(Math.min(255, c * shade * (1 - specular) + 255 * specular + c * rim)));
    return [...channels, Math.round(Math.min(1, (1 - Math.sqrt(r2)) * size / 2) * 255)];
}
export function lightPixels(size: number, sample: (x: number, y: number) => readonly number[]): Uint8Array {
    const pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        // Texture rows go top to bottom; light coordinates go bottom to top.
        pixels.set(sample((x + 0.5) * 2 / size - 1, 1 - (y + 0.5) * 2 / size), (y * size + x) * 4);
    }
    return pixels;
}
