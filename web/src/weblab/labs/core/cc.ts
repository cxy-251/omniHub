export class Color {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;

  constructor(r = 255, g = 255, b = 255, a = 255) {
    this.r = Math.max(0, Math.min(255, Math.round(r)));
    this.g = Math.max(0, Math.min(255, Math.round(g)));
    this.b = Math.max(0, Math.min(255, Math.round(b)));
    this.a = Math.max(0, Math.min(255, Math.round(a)));
  }

  toCSS(alphaScale = 1): string {
    const alpha = Math.max(0, Math.min(1, (this.a / 255) * alphaScale));
    return `rgba(${this.r}, ${this.g}, ${this.b}, ${alpha.toFixed(4)})`;
  }
}

export type ExhibitSink = {
  bindStage(stage: unknown): void;
};

/** 替代 Cocos 场景节点：Web 端仅作为挂载目标句柄传递，不构建引擎节点树。 */
export class Node {
  constructor(
    public readonly name = 'WebHost',
    public readonly sink?: ExhibitSink,
  ) {}

  destroy(): void {}
}
