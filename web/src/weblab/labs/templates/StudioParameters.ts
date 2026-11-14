import type { ParameterSchema } from '../parameters/ParameterSchema';
export const studioPlayback:ParameterSchema=[
    {kind:'number',key:'speed',label:'播放倍率',defaultValue:1.5,minimum:0.25,maximum:4,step:0.05,decimals:2,unit:'×'},
    {kind:'toggle',key:'showGuides',label:'辅助构造',defaultValue:true},
    {kind:'toggle',key:'showHistory',label:'轨迹',defaultValue:true},
];
export const studioDisplayHelp={
    showGuides:{label:'辅助构造',hint:'显示约束、投影或参考轮廓，不改变计算结果',change:'live' as const},
    showHistory:{label:'轨迹与包络',hint:'隐藏历史或完整曲线，专看当前运动',change:'live' as const},
};
