import type { MathPresentation } from '../../../ui/experiment/MathExhibitStage';
import type { MechanicalLinkageKind } from './SliderCrankTypes';
const guide=(title:string,subtitle:string,constraint:string,output:string):MathPresentation=>({
    title,subtitle,readout:'Output',detailPriority:true,observationFirst:true,explanationStepHeight:120,steps:[
        {title:'约束怎样决定运动',description:constraint},
        {title:'对照一整圈的输出',description:output},
    ],
});
export const mechanismPresentations:Readonly<Record<MechanicalLinkageKind,MathPresentation>>={
    'slider-crank':guide('曲柄滑块：圆周变成往复','保持杆长和导轨约束，比较转角与滑块行程。',
        '曲柄匀速转动，连杆两端距离固定，滑块只能沿导轨移动；闭环求出每一帧的位置。',
        '改变几何比例比较行程非对称性；青色输出、紫色速度、金色加速度分行采用独立刻度，白游标对应同一输入角；不可把三行的高度当成同一单位。'),
    'four-bar':guide('四杆机构：定点描出曲线','连杆上的点跟随闭环运动，不是独立绘图笔。',
        '两个支座固定，四边长度恒定；圆交点决定连杆连接位置，描线点固定在连杆上。',
        '调整构型比较耦合曲线的形状。副图横轴是一整圈输入角，不是另一次模拟；不包含驱动扭矩或接触力。'),
    geneva:guide('槽轮：连续输入，间歇输出','驱动销进入槽口时分度，离开后从动轮停歇。',
        '销和槽的啮合区间决定输出角；固定轮轴不移动，槽随从动轮一起转动。',
        '用一圈输出检查运动段与停歇段，观察分度角和速度变化。这里是理想运动学，不模拟销槽冲击或间隙。'),
    'scotch-yoke':guide('苏格兰轭：分离圆周分量','竖槽吸收销的上下运动，滑架只作水平往复。',
        '销在固定半径圆周上转动，同时沿滑架竖槽滑动；水平输出等于 r cosθ。',
        '位置正弦、速度与它错开四分之一周期。改变电机转速不会改变行程，却会改变速度与加速度幅值。'),
    'quick-return':guide('急回机构：去程与回程不同快','曲柄的等角速度，通过摆杆变成不等时往复。',
        '曲柄销沿摆杆槽滑动，固定摆杆支点决定角度范围，再经连杆推动滑块。',
        '比较两端换向之间的输入转角和急回比；杆长与支点距离始终由同一闭环构型核验。'),
    ratchet:guide('棘轮：往复输入，单向分度','棘爪推动与回退阶段分开，输出轮只朝一个方向前进。',
        '画面使用预设棘爪啮合与分度规律；固定止回爪和驱动爪各有作用，不是完整刚体接触求解。',
        '检查前进段与保持段，改变转速比较节奏。齿数控制每次分度，不把预设输出宣称为摩擦与冲击计算结果。'),
    'cam-follower':guide('凸轮：把轮廓读成升程','尖顶从动件沿半径方向，读取同一个凸轮轮廓。',
        '轮廓和从动件位置来自同一个升程函数；这里不是带有限滚子半径的接触模型。',
        '在整周期小图里找到升、停、回、停；三行位置、速度、加速度各有自己的固定范围，白游标与主图相位一致，停歇区的两条导数应为零。'),
    'elliptic-gears':guide('椭圆节曲线：转速比持续改变','两条椭圆围绕焦点转动，瞬时节半径之和保持中心距。',
        '输入输出以焦点为转轴，不是绕几何中心旋转；节圆接触速度相等，ω₂/ω₁=−r₁/r₂。',
        '比较均匀输入与非均匀输出，调节偏心率查看速度比变化。画面是理想节曲线，不宣称绘出了完整加工齿形。'),
};
