import { Color } from '../../core/cc';
import type { Ink } from '../../animation/ExperimentScene';

export const workbenchInk: Readonly<Record<Ink, Color>> = {
  cyan: new Color(72, 217, 236),
  purple: new Color(174, 147, 255),
  coral: new Color(255, 170, 131),
  amber: new Color(246, 198, 107),
  white: new Color(234, 242, 255),
  muted: new Color(156, 172, 191),
  grid: new Color(48, 62, 82),
};

export const workbenchSurface = {
  background: new Color(16, 20, 31),
  stage: new Color(17, 26, 40),
  panel: new Color(26, 35, 51),
  border: workbenchInk.grid,
} as const;

export function tint(ink: Ink, alpha = 1): Color {
  const c = workbenchInk[ink];
  return new Color(c.r, c.g, c.b, Math.round(255 * alpha));
}
