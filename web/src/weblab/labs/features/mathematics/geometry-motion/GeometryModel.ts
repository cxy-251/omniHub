import type { ExperimentScene } from '../../../animation/ExperimentScene';
import { triangleScene, circleScene } from './ConstructionScenes';
import { curveScene, type CurveOptions } from './CurveScenes';
import { circumcenter as center, cross as crossProduct, cycloid as cycloidPoint, foot as projection,
    radicalAxis as powerAxis, roulette as rollingPoint, triangleAt as movingTriangle } from './GeometryMath';

export type GeometryFamilyId = 'triangle-motion' | 'circle-motion' | 'motion-curves';
export const geometryVariants: Record<GeometryFamilyId, readonly string[]> = {
    'triangle-motion': ['欧拉线', '九点圆', '拿破仑三角形', '西姆松线包络'],
    'circle-motion': ['相交弦定理', '切线等长', '两圆根轴', '整族圆反演'],
    'motion-curves': ['简谐合成', '圆外滚线', '圆内滚线', '轮缘摆线', '内滚织纹'],
};
// Preserve the pure public math API used by existing invariants and feature consumers.
export const circumcenter = center;
export const cross = crossProduct;
export const cycloid = cycloidPoint;
export const foot = projection;
export const radicalAxis = powerAxis;
export const roulette = rollingPoint;
export const triangleAt = movingTriangle;

export function evaluateGeometry(family: GeometryFamilyId, variant: number, time: number, parameter = 1,
    options: CurveOptions = {}): ExperimentScene {
    if (family === 'triangle-motion') return triangleScene(variant, time, parameter, options.construction,options.vertices,options.simsonPoint,options.napoleonSide);
    if (family === 'circle-motion') return circleScene(variant, time, parameter, options.construction,options.circleProbe);
    return curveScene(variant, time, parameter, options);
}
