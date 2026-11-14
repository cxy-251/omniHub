import { getMathView,mathViews } from './MathViewRegistry';

export interface MathTopic {
    readonly id:string;readonly title:string;readonly subtitle:string;readonly cover:string;
    readonly order:number;readonly viewIds:readonly string[];
}
/** Classification is about objects; formulas that explain the same object remain flat, directly selectable tabs. */
export const mathTopics:readonly MathTopic[]=[
    {id:'points-lines',title:'点、直线与变换',subtitle:'投影、反演、极线对偶与仿射坐标变换',cover:'conic-unified',order:10,
        viewIds:['voronoi-lloyd-relaxation','mobius-grid','conic-pencil-degeneration','voronoi-moving-sites','delaunay-edge-flips','power-diagram-regions','conic-distance-ratio','bezier-casteljau','circle-motion:2','circle-motion:3','circle-polar-duality','ellipse-polar-duality','affine-jacobian-grid']},
    {id:'triangle-geometry',title:'三角形与中心',subtitle:'共线、共圆、等边构造与西姆松线包络',cover:'geometry-triangle-motion',order:20,
        viewIds:['triangle-motion:3','triangle-motion:0','triangle-motion:1','triangle-motion:2']},
    {id:'circle-geometry',title:'圆、切线与圆幂',subtitle:'圆幂、反演、极点极线、焦散与渐开线',cover:'geometry-circle-motion',order:30,
        viewIds:['steiner-circle-chain','apollonian-packing','constant-width-support','pappus-circle-chain','circle-motion:0','circle-motion:1','circle-motion:2','circle-motion:3','circle-polar-duality','semicircle-caustic','circle-involute-unwinding']},
    {id:'ellipse-geometry',title:'椭圆',subtitle:'共轭直径、极线、共焦反射、曲率与面积',cover:'ellipse-studio',order:40,
        viewIds:['ellipse-confocal-billiard','cassini-topology','conic-pascal-line','conic-brianchon-point','conic-poncelet-closure','ellipse-foci','ellipse-directrix-ratio','ellipse-parameter','ellipse-conjugate-diameters','ellipse-tangent-support','ellipse-polar-duality',
            'ellipse-reflection','ellipse-area-integral','ellipse-green-boundary-area','ellipse-curvature','conic-distance-ratio']},
    {id:'parabola-geometry',title:'抛物线',subtitle:'焦点准线、弦与切线、穷竭求积与法线包络',cover:'conic-parabola',order:50,
        viewIds:['parabola-focus-directrix','parabola-chord-tangent','parabola-segment-quadrature','parabola-normal-envelope','conic-distance-ratio']},
    {id:'hyperbola-geometry',title:'双曲线',subtitle:'渐近坐标、恒面积、双曲扇形与对数',cover:'conic-hyperbola',order:60,
        viewIds:['hyperbola-distance-difference','hyperbola-tangent-area','hyperbola-asymptotic-product','hyperbola-sector-logarithm','conic-distance-ratio']},
    {id:'curves-and-traces',title:'参数曲线与轨迹',subtitle:'滚动与放绳生成、傅里叶、贝塞尔与超公式',cover:'curve-design',order:70,
        viewIds:['fourier-outline','curve-offset-singularities','newton-root-basins','rational-bezier-conics','bezier-casteljau','gielis-superformula','polar-rose','superellipse',
            'circle-involute-unwinding','motion-curves:4','motion-curves:1','motion-curves:2','motion-curves:3','motion-curves:0','lissajous-curves']},
    {id:'calculus-geometry',title:'微分与积分',subtitle:'导数与局部逼近；换序、换元、边界积分与约束极值',cover:'calculus-regions',order:80,
        viewIds:['green-circulation-flux','convolution-overlap','derivative-first','derivative-second','derivative-third','taylor-local-geometry','gradient-constraint-extrema',
            'integral-single-disk','integral-double-disk','integral-triple-ball','integral-order-curved-region','affine-jacobian-grid',
            'ellipse-green-boundary-area','parabola-segment-quadrature','hyperbola-sector-logarithm']},
];
export function topicModuleIds(topic:MathTopic):readonly string[]{return[...new Set(topic.viewIds.map(id=>getMathView(id).moduleId))];}
// Resolve every reference at startup: missing content is an error, not a silent disappearing tab.
for(const topic of mathTopics){if(new Set(topic.viewIds).size!==topic.viewIds.length)throw new Error(`Duplicate view in ${topic.id}`);topicModuleIds(topic);}
const exposed=new Set(mathTopics.flatMap(topic=>[...topic.viewIds]));
for(const view of mathViews)if(!exposed.has(view.id))throw new Error(`Mathematics view ${view.id} needs an object topic`);
