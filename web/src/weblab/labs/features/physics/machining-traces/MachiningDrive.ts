import type {StudioContext} from '../../../templates/ParametricStudioSpec';
interface DriveEpoch{version:1;time:number;phase:number;angle:number;feed:number;spindle:number}
const slot='machining:milling-drive-v1';
function epoch(c:StudioContext):DriveEpoch|undefined{const value=c.session?.data[slot] as DriveEpoch|undefined;return value?.version===1&&[value.time,value.phase,value.angle,value.feed,value.spindle].every(Number.isFinite)&&value.time>=0&&value.feed>=.25&&value.feed<=2&&Math.abs(value.spindle)<=12?value:undefined;}
/** Uses only the host clock. A parameter edit changes the derivative, not the current position. */
export function millingDrive(c:StudioContext):{phase:number;angle:number}{let e=epoch(c);if(!e||c.time<e.time){e={version:1,time:0,phase:0,angle:0,feed:Number(c.values.feed??1),spindle:Number(c.values.spindle??7)};if(c.session)c.session.data[slot]=e;}
    return{phase:e.phase+(c.time-e.time)*.65*Number(c.values.feed??1),angle:e.angle+(c.time-e.time)*Number(c.values.spindle??7)};}
export function updateMillingDrive(c:StudioContext):void{if(!c.session)return;const e=epoch(c);if(!e||c.time<e.time){millingDrive(c);return;}c.session.data[slot]={version:1,time:c.time,phase:e.phase+(c.time-e.time)*.65*e.feed,angle:e.angle+(c.time-e.time)*e.spindle,feed:Number(c.values.feed??1),spindle:Number(c.values.spindle??7)} satisfies DriveEpoch;}
