import type { MechanicalLinkageKind } from './SliderCrankTypes';

/** One pure source for navigation, parameters and inventory; no native module imports. */
export const MECHANICAL_LINKAGE_TABS: readonly {readonly id:MechanicalLinkageKind;readonly label:string}[] = [
    {id:'slider-crank',label:'曲柄滑块'}, {id:'four-bar',label:'四杆轨迹'},
    {id:'geneva',label:'槽轮分度'}, {id:'scotch-yoke',label:'苏格兰轭'},
    {id:'quick-return',label:'急回机构'}, {id:'ratchet',label:'棘轮棘爪'},
    {id:'cam-follower',label:'凸轮升程'}, {id:'elliptic-gears',label:'椭圆节曲线'},
];
