import type { Point } from '../../../animation/ExperimentScene';
import type { DrivenCavityFlowSnapshot,CavityProbeMeasurement,CavityMeasures } from './DrivenCavityFlowTypes';

/** Bilinear interpolation of the actual Eulerian solver field, in lattice velocity units. */
export function flowVelocity(field: DrivenCavityFlowSnapshot, p: Point): Point {
    const { width, height } = field, x = Math.max(0, Math.min(1, p.x)) * (width - 1), y = Math.max(0, Math.min(1, p.y)) * (height - 1);
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
    const tx = x - x0, ty = y - y0;
    const sample = (a: Float32Array): number => (a[y0 * width + x0] * (1 - tx) + a[y0 * width + x1] * tx) * (1 - ty)
        + (a[y1 * width + x0] * (1 - tx) + a[y1 * width + x1] * tx) * ty;
    return { x: sample(field.velocityX), y: sample(field.velocityY) };
}

/** Instantaneous streamlines, not particle histories; normalized RK2 controls spatial sampling only. */
export function flowStreamlines(field: DrivenCavityFlowSnapshot): Point[][] {
    const seeds: Point[] = [.12,.28,.48,.72,.9].map(x=>({x,y:.88}));
    seeds.push({x:.12,y:.12},{x:.82,y:.12},{x:.5,y:.5},{x:.12,y:.4});
    const lines: Point[][] = [], step = .009;
    for (const seed of seeds) {
        const points: Point[] = [{...seed}]; let p = seed;
        for (let i = 0; i < 420; i++) {
            const first = flowVelocity(field,p), speed = Math.hypot(first.x,first.y); if(speed<1e-8)break;
            const middle={x:p.x+first.x/speed*step/2,y:p.y+first.y/speed*step/2};
            const v=flowVelocity(field,middle), norm=Math.hypot(v.x,v.y);if(norm<1e-8)break;
            const next={x:p.x+v.x/norm*step,y:p.y+v.y/norm*step};
            if(next.x<=.006||next.x>=.994||next.y<=.006||next.y>=.994)break;
            points.push(next);p=next;
            if(i>30&&Math.hypot(p.x-seed.x,p.y-seed.y)<step*.75)break;
        }
        if(points.length>2)lines.push(points);
    }
    return lines;
}
/** Interpolate the actual output and central-difference gradients; incomplete wall stencils stay missing. */
export function flowProbe(field:DrivenCavityFlowSnapshot,p:Point):CavityProbeMeasurement{
    if(![p.x,p.y].every(Number.isFinite)||p.x<0||p.x>1||p.y<0||p.y>1)throw new Error('Flow probe lies outside the normalized lattice');
    const{width:w,height:h}=field,x=p.x*(w-1),y=p.y*(h-1),x0=Math.floor(x),y0=Math.floor(y),x1=Math.min(w-1,x0+1),y1=Math.min(h-1,y0+1),tx=x-x0,ty=y-y0,
        sample=(fn:(x:number,y:number)=>number):number=>(fn(x0,y0)*(1-tx)+fn(x1,y0)*tx)*(1-ty)+(fn(x0,y1)*(1-tx)+fn(x1,y1)*tx)*ty,
        density=sample((x,y)=>field.density[y*w+x]),vorticity=sample((x,y)=>field.vorticity[y*w+x]);
    let gradient:CavityProbeMeasurement['gradient']=null;
    if(x0>=1&&y0>=1&&x1<w-1&&y1<h-1){const derivative=(values:Float32Array,horizontal:boolean):number=>sample((x,y)=>horizontal?(values[y*w+x+1]-values[y*w+x-1])/2:(values[(y+1)*w+x]-values[(y-1)*w+x])/2),duDx=derivative(field.velocityX,true),duDy=derivative(field.velocityX,false),dvDx=derivative(field.velocityY,true),dvDy=derivative(field.velocityY,false);gradient={duDx,duDy,dvDx,dvDy,divergence:duDx+dvDy};}
    return{at:{x:p.x,y:p.y},velocity:flowVelocity(field,p),density,pressure:(density-1)/3,vorticity,gradient};
}
/** Lattice-unit diagnostics, not an engineering energy balance or a discretization-error estimate. */
export function flowMeasures(field:DrivenCavityFlowSnapshot,lidSpeed:number):CavityMeasures{
    const{width:w,height:h}=field,n=w*h,U=Math.abs(lidSpeed),L=h-1;let kinetic=0,enstrophy=0,divergence=0,count=0,maximum=0,minimumDensity=Infinity,maximumDensity=-Infinity;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,rho=field.density[i],ux=field.velocityX[i],uy=field.velocityY[i],omega=field.vorticity[i];if(!Number.isFinite(rho+ux+uy+omega)||rho<=0)throw new Error('Flow diagnostic fields are invalid');kinetic+=.5*rho*(ux*ux+uy*uy);enstrophy+=.5*omega*omega;maximum=Math.max(maximum,Math.hypot(ux,uy));minimumDensity=Math.min(minimumDensity,rho);maximumDensity=Math.max(maximumDensity,rho);
        if(x>0&&x<w-1&&y>0&&y<h-1){const d=(field.velocityX[i+1]-field.velocityX[i-1]+field.velocityY[i+w]-field.velocityY[i-w])/2;divergence+=d*d;count++;}}
    return{kinetic,enstrophy,normalizedKinetic:U>0?kinetic/(n*U*U):null,normalizedEnstrophy:U>0?enstrophy*L*L/(n*U*U):null,divergenceRMS:U>0&&count>0?Math.sqrt(divergence/count)*L/U:null,maximumMach:Math.sqrt(3)*maximum,densityMinimum:minimumDensity,densityMaximum:maximumDensity};
}
/** Same grid and a fixed |U| reference; the lag is owned by the caller, never by render FPS. */
export function flowResidual(field:DrivenCavityFlowSnapshot,baseline:Float32Array,lidSpeed:number):number|null{
    const n=field.width*field.height,U=Math.abs(lidSpeed);if(baseline.length!==2*n||!(U>0))return null;let sum=0;for(let i=0;i<n;i++){const dx=field.velocityX[i]-baseline[2*i],dy=field.velocityY[i]-baseline[2*i+1];if(!Number.isFinite(dx+dy))return null;sum+=dx*dx+dy*dy;}return Math.sqrt(sum/n)/U;
}
