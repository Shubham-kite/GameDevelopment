export function drawAreaMap(canvas,bounds,forts,player,objective){
  const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  const scale=Math.min((w-22)/(bounds.maxX-bounds.minX),(h-30)/(bounds.maxZ-bounds.minZ));
  const ox=(w-(bounds.maxX-bounds.minX)*scale)/2;
  const oy=(h-(bounds.maxZ-bounds.minZ)*scale)/2+5;
  const point=([x,z])=>[ox+(x-bounds.minX)*scale,oy+(z-bounds.minZ)*scale];
  function line(points,color,width=1,fill=null){
    if(!points.length)return;
    ctx.beginPath();
    points.forEach((p,i)=>{const [x,y]=point(p);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});
    if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  }
  function dot(p,r,color){
    const [x,y]=point(p);ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
    ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#272820';ctx.lineWidth=1;ctx.stroke();
  }
  ctx.fillStyle='#50613c';ctx.fillRect(0,0,w,h);
  for(let x=-100;x<=100;x+=25)line([[x,bounds.minZ],[x,bounds.maxZ]],'#ffffff16');
  for(let z=-75;z<=75;z+=25)line([[bounds.minX,z],[bounds.maxX,z]],'#ffffff16');
  line(forts.map(f=>f.camp),'#bda576',2);
  for(const f of forts){
    line(f.outline,'#d0c3a0',1.5,'#766b52');
    line([f.camp,...f.route,f.arrival],'#bda576',1.5);
    f.fields.forEach(p=>dot(p,2,'#a8bd65'));
    dot(f.camp,3,'#e6ab59');
    const [gx,gy]=point(f.gate);
    ctx.strokeStyle='#f1e1bc';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.moveTo(gx,gy);ctx.lineTo(gx,gy-9);ctx.stroke();
    ctx.fillStyle=f.secured?'#f09a32':'#7092a5';
    ctx.beginPath();ctx.moveTo(gx,gy-9);ctx.lineTo(gx+7,gy-7);
    ctx.lineTo(gx,gy-5);ctx.closePath();ctx.fill();
    const [x,y]=point(f.labelPosition);
    ctx.font='bold 11px system-ui';ctx.textAlign='center';
    ctx.lineWidth=3;ctx.strokeStyle='#34432b';ctx.strokeText(f.name,x,y);
    ctx.fillStyle=f.secured?'#ffcb75':'#f1e1bc';ctx.fillText(f.name,x,y);
  }
  if(objective)dot(objective,4,'#ffe29a');
  dot(player,4,'#fff');
  ctx.textAlign='left';ctx.fillStyle='#e9d9b6';ctx.font='bold 11px system-ui';ctx.fillText('N',w-16,13);
}
