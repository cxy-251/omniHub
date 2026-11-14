import type { ControlHelp } from '../../../ui/experiment/ControlShelfLayout';
import type { MechanicsFamilyId } from './MechanicsModel';
type Guide=ControlHelp & { label:string };
const restarted=(guides:readonly Guide[],variant:number):Guide=>({...guides[variant],change:'restart'});

/** One meaningful physical lever for each scene; playback remains a separate, explicitly visual lever. */
export function mechanicsControlGuide(family: MechanicsFamilyId, variant: number): ControlHelp & { label: string } {
    if(family==='kinetic-tracks') return {label:'重力强度',hint:variant===3?'重力越强，抛物线越低、射程越短':'改变真实运动节奏，轨道保持不变',rangeLabels:['轻重力','强重力'],change:'restart'};
    if(family==='oscillator-fields') return restarted([
        {label:'重力强度',hint:'改变整组摆的周期，摆长保持不变',rangeLabels:['慢节奏','快节奏']},
        {label:'弹簧耦合强度',hint:'越强，两个物体交换振动越快',rangeLabels:['弱耦合','强耦合'],color:'purple'},
        {label:'振动模式',hint:'切换固定端链的节点、振型与固有频率',rangeLabels:['模式 1','模式 4']},
        {label:'驱动频率',hint:'接近不同固有频率时，响应幅度改变',rangeLabels:['低频驱动','高频驱动']},
    ],variant);
    if(family==='collision-machines') return restarted([
        {label:'释放高度 · 角度',hint:'抬得越高，碰撞前的速度越大',rangeLabels:['低处释放','高处释放'],color:'amber'},
        {label:'初始球速',hint:'改变真实入射速度，仍保持弹性碰撞',rangeLabels:['轻碰','快碰']},
        {label:'两球质量比',hint:'改变碰撞后两球如何分配速度',rangeLabels:['左球较轻','左球较重']},
        {label:'小球数量',hint:'重新生成粒子；数量越多，碰撞越密集',rangeLabels:['稀疏','密集']},
    ],variant);
    return variant===0?{label:'连杆 / 曲柄比例',hint:'改变机构比例及滑块的非匀速运动',rangeLabels:['短连杆','长连杆'],change:'restart'}
        :{label:'电机角速度',hint:'改变真实电机速度，机构比例保持不变',rangeLabels:['低转速','高转速'],change:'restart'};
}
