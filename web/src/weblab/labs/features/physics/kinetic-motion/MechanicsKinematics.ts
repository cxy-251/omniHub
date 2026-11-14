import type {Point} from '../../../animation/ExperimentScene';
const tau=2*Math.PI,origin={x:0,y:0};
export function sliderCrank(theta:number,ratio:number){const radius=.9,length=ratio*radius;
    return{crank:{x:radius*Math.cos(theta),y:radius*Math.sin(theta)},slider:{x:radius*Math.cos(theta)+Math.sqrt(length*length-radius*radius*Math.sin(theta)**2),y:0},radius,length};}
export function fourBar(theta:number){
    const a={x:-1.5,y:-.6},d={x:1.5,y:-.6},b={x:a.x+.8*Math.cos(theta),y:a.y+.8*Math.sin(theta)},dx=d.x-b.x,dy=d.y-b.y,len=Math.hypot(dx,dy),q=(2.7**2-1.7**2+len*len)/(2*len),h=Math.sqrt(Math.max(0,2.7**2-q*q));
    return{a,b,c:{x:b.x+q*dx/len-h*dy/len,y:b.y+q*dy/len+h*dx/len},d};
}
export function couplerPoint(theta:number,along=.55,normal=.22):Point{const q=fourBar(theta),u={x:q.c.x-q.b.x,y:q.c.y-q.b.y};return{x:q.b.x+along*u.x-normal*u.y,y:q.b.y+along*u.y+normal*u.x};}
/** Cam derivatives belong to each smooth interval. Acceleration at joins has no unique value. */
export function camProfile(angle:number){const a=((angle%tau)+tau)%tau,near=[0,Math.PI,1.25*Math.PI,1.75*Math.PI,tau].some(b=>Math.abs(a-b)<1e-10);let lift=0,d1=0,d2=0,phase='低位停歇';
    if(a<Math.PI){lift=.4*(1-Math.cos(a));d1=.4*Math.sin(a);d2=.4*Math.cos(a);phase='升程';}
    else if(a<1.25*Math.PI){lift=.8;phase='高位停歇';}
    else if(a<1.75*Math.PI){const b=2*(a-1.25*Math.PI);lift=.4*(1+Math.cos(b));d1=-.8*Math.sin(b);d2=-1.6*Math.cos(b);phase='回程';}
    return{lift,d1,d2:near?null:d2,phase};
}
export function camLift(angle:number):number{return camProfile(angle).lift;}
const norm=(p:Point)=>Math.hypot(p.x,p.y),sub=(a:Point,b:Point)=>({x:a.x-b.x,y:a.y-b.y}),dot=(a:Point,b:Point)=>a.x*b.x+a.y*b.y;
export function classicKinematics(variant:number,angle:number,parameter:number,along=.55,normal=.22){
    const omega=variant===0?1:parameter;let point:Point,input:Point,d1:Point,d2:Point|null,closure=0,phase='连续运动';
    if(variant===0){const q=sliderCrank(angle,parameter),r=q.radius,L=q.length,s=Math.sin(angle),c=Math.cos(angle),h=Math.sqrt(L*L-r*r*s*s),offset=-L/2;
        point={x:q.slider.x+offset,y:0};input={x:q.crank.x+offset,y:q.crank.y};d1={x:-r*s-r*r*s*c/h,y:0};d2={x:-r*c-r*r*(c*c-s*s)/h-r**4*s*s*c*c/h**3,y:0};closure=Math.abs(norm(sub(q.slider,q.crank))-L);
    }else if(variant===1){input={x:1.2*Math.cos(angle),y:1.2*Math.sin(angle)};point={x:input.x,y:0};d1={x:-1.2*Math.sin(angle),y:0};d2={x:-1.2*Math.cos(angle),y:0};closure=Math.abs(input.x-point.x);
    }else if(variant===2){const q=fourBar(angle),u=sub(q.c,q.b),w=sub(q.c,q.d),b1={x:-.8*Math.sin(angle),y:.8*Math.cos(angle)},b2={x:-.8*Math.cos(angle),y:-.8*Math.sin(angle)},det=u.x*w.y-u.y*w.x;
        const solve=(r1:number,r2:number):Point=>({x:(r1*w.y-u.y*r2)/det,y:(u.x*r2-r1*w.x)/det}),c1=solve(dot(u,b1),0),relative=sub(c1,b1),c2=solve(dot(u,b2)-dot(relative,relative),-dot(c1,c1));
        const combine=(a:Point,b:Point):Point=>({x:a.x+along*(b.x-a.x)-normal*(b.y-a.y),y:a.y+along*(b.y-a.y)+normal*(b.x-a.x)});
        point=couplerPoint(angle,along,normal);input=q.b;d1=combine(b1,c1);d2=combine(b2,c2);closure=Math.max(Math.abs(norm(u)-2.7),Math.abs(norm(w)-1.7));
    }else{const q=camProfile(Math.PI/2-angle);point={x:0,y:1+q.lift};input={x:.6*Math.cos(angle),y:.6*Math.sin(angle)};d1={x:0,y:-q.d1};d2=q.d2===null?null:{x:0,y:q.d2};phase=q.phase;}
    return{point,input,d1,d2,velocity:{x:d1.x*omega,y:d1.y*omega},acceleration:d2&&{x:d2.x*omega*omega,y:d2.y*omega*omega},closure,phase,omega};
}
