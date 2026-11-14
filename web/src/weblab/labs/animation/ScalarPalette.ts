const sequential = [[16,24,49],[51,44,105],[78,79,160],[55,145,182],[83,212,207],[236,239,170]];
const diverging = [[60,97,194],[74,158,206],[25,37,58],[180,92,151],[255,161,111]];
/** One interpolation function is used by the field texture and its numeric color key. */
export function scalarColor(value:number, signed=false):readonly number[]{
    const ramp=signed?diverging:sequential,p=Math.max(0,Math.min(1,value))*(ramp.length-1),i=Math.min(ramp.length-2,Math.floor(p)),t=p-i;
    return ramp[i].map((a,k)=>Math.round(a+(ramp[i+1][k]-a)*t));
}
