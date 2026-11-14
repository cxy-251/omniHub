import type { StudioObject } from '../../../templates/ParametricStudioSpec';

export const ellipseObject:StudioObject={id:'ellipse',label:'同一椭圆 · 参数联动',keys:['eccentricity','speed','ellipseProbeAutomatic','ellipseProbeAngle'],
    bounds:[-3.4,3.4,-3.4,3.4],compactPlotAspect:1.1,
    chain:['半轴 a,b','焦距 c','离心率 e','切线','面积','曲率']};
export const parabolaObject:StudioObject={id:'parabola',label:'同一抛物线 · 参数联动',keys:['focal','speed'],
    bounds:[-3.2,3.2,-1.8,3.8],compactPlotAspect:1.1,
    chain:['焦点与准线','y=x²/4f','弦','切线','反射']};
export const hyperbolaObject:StudioObject={id:'hyperbola',label:'同一双曲线 · 参数联动',keys:['eccentricity','speed','probeBranch'],
    bounds:[-3.3,3.8,-4.2,4.2],compactPlotAspect:1.15,
    chain:['a²+b²=c²','e=c/a','渐近线','切线','恒面积']};
export const unifiedConicObject:StudioObject={id:'unified-conic',label:'同一焦点与准线',keys:['eccentricity','speed'],
    bounds:[-4.8,5.2,-4,4],compactPlotAspect:1.3,
    chain:['焦点 F','准线 d','PF=e·dist(P,d)','三类圆锥曲线']};
export const derivativeObject:StudioObject={id:'derivative-chain',label:'同一函数 · 连续求导',keys:['weight','speed','functionFamily','calculusAutomatic','calculusPosition'],
    bounds:[-4,4,-3.7,8.5],compactPlotAspect:1.1,
    chain:['函数 f','切线 f′','凹凸 f″','凹凸变化 f‴']};
export const integralObject:StudioObject={id:'weighted-disks',label:'同一密度 · 区域到切片',keys:['radius','density','aspect','partitions','speed','calculusAutomatic','calculusPosition','integralProbeRadius','integralProbeAngle'],
    bounds:[-3,3,-3,3],
    chain:['竖条积分','圆盘面元 dA','球的截面','体元 dV']};
