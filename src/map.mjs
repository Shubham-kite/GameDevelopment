export function drawAreaMap(canvas,bounds,world,outline,player,objective){
  const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  const scale=Math.min((w-12)/(bounds.maxX-bounds.minX),(h-20)/(bounds.maxZ-bounds.minZ));
  const ox=(w-(bounds.maxX-bounds.minX)*scale)/2;
  const oy=(h-(bounds.maxZ-bounds.minZ)*scale)/2+4;
  const point=([x,z])=>[ox+(x-bounds.minX)*scale,oy+(z-bounds.minZ)*scale];
  function line(points,color,width=1,close=false){
    if(!points.length)return;
    ctx.beginPath();
    points.forEach((p,i)=>{const [x,y]=point(p);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});
    if(close)ctx.closePath();
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
    if(close){ctx.fillStyle='#766b52';ctx.fill()}
  }
  function dot(p,r,color){
    const [x,y]=point(p);ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
    ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#272820';ctx.lineWidth=1;ctx.stroke();
  }
  ctx.fillStyle='#50613c';ctx.fillRect(0,0,w,h);
  ctx.strokeStyle='#ffffff16';ctx.lineWidth=1;
  for(let x=-40;x<=40;x+=20)line([[x,bounds.minZ],[x,bounds.maxZ]],'#ffffff16');
  for(let z=-60;z<=50;z+=20)line([[bounds.minX,z],[bounds.maxX,z]],'#ffffff16');
  line([world.camp,...world.route,world.arrival],'#bda576',2);
  line(outline,'#d0c3a0',2,true);
  world.fields.forEach(p=>dot(p,2,'#a8bd65'));
  dot(world.camp,4,'#e6ab59');
  if(objective)dot([objective.x,objective.z],5,'#ffe29a');
  dot([player.x,player.z],4,'#fff');
  ctx.fillStyle='#e9d9b6';ctx.font='bold 10px system-ui';ctx.fillText('N',w-15,12);
}
