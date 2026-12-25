// Intersect a sight line with an oriented building volume.
export function hitFraction(a,b,s){
  const ux=s.ux??1, uz=s.uz??0;
  const local=p=>[(p.x-s.x)*ux+(p.z-s.z)*uz,p.y,-(p.x-s.x)*uz+(p.z-s.z)*ux];
  const p=local(a),q=local(b),lo=[-s.hx,s.bottom,-s.hz],hi=[s.hx,s.top,s.hz];
  // A player standing under an overhang must be able to look out from it.
  if(p.every((v,i)=>v>=lo[i]&&v<=hi[i]))return 1;
  let enter=0,exit=1;
  for(let i=0;i<3;i++){
    const d=q[i]-p[i];
    if(Math.abs(d)<1e-8){if(p[i]<lo[i]||p[i]>hi[i])return 1;continue}
    let t0=(lo[i]-p[i])/d,t1=(hi[i]-p[i])/d;
    if(t0>t1)[t0,t1]=[t1,t0];
    enter=Math.max(enter,t0);exit=Math.min(exit,t1);
    if(enter>exit)return 1;
  }
  return enter;
}
export function sightFraction(a,b,solids){
  let f=1;
  for(const s of solids)f=Math.min(f,hitFraction(a,b,s));
  return f;
}
export function clipCamera(a,b,solids,margin=.5){
  const f=sightFraction(a,b,solids);
  if(f===1)return {...b};
  const d=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);
  const t=Math.max(0,f-margin/Math.max(d,.001));
  return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t};
}
export function chooseCamera(a,b,solids){
  let best=b,score=Infinity;
  for(const angle of [0,.45,-.45,.9,-.9,1.4,-1.4,Math.PI]){
    const c=Math.cos(angle),s=Math.sin(angle),x=b.x-a.x,z=b.z-a.z;
    const p={x:a.x+x*c-z*s,y:b.y,z:a.z+x*s+z*c};
    const f=sightFraction(a,p,solids),cost=(1-f)*18+Math.abs(angle)*1.15;
    if(cost<score){score=cost;best=p}
  }
  return clipCamera(a,best,solids);
}
