import * as THREE from 'three';
import {createFieldTimers} from './fields.mjs';
import {Soundscape} from './audio.mjs';
import {drawAreaMap} from './map.mjs';
import {chooseCamera,clipCamera} from './camera.mjs';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone as cloneSkinned} from 'three/addons/utils/SkeletonUtils.js';

const canvas = document.getElementById('world');
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe3b58d);
scene.fog = new THREE.FogExp2(0xd7d4be, .0038);
const camera = new THREE.PerspectiveCamera(55, 1, .1, 450);
const clock = new THREE.Clock();
const el = id => document.getElementById(id);
const compactUI=matchMedia('(max-width: 650px), (pointer: coarse)');
function arrangeControls(){
  if(compactUI.matches){
    el('mapPanel').open=false;
    el('mapPanel').classList.remove('expanded');
    el('mapExpand').textContent='Expand map';el('mapExpand').setAttribute('aria-expanded','false');
  }else{
    el('mapPanel').open=true;
  }
}
arrangeControls();
compactUI.addEventListener('change',arrangeControls);
let settingsOpen=false;
function setSettings(value){
  settingsOpen=value;
  el('settings').hidden=!value;
  el('settingsGear').setAttribute('aria-expanded',String(value));
  el('restartConfirm').hidden=true;
  if(value){
    keys.clear();
    el('sound').focus();
  }else el('settingsGear').focus();
}
el('settingsGear').onclick=()=>setSettings(true);
el('closeSettings').onclick=()=>setSettings(false);
el('cancelRestart').onclick=()=>{el('restartConfirm').hidden=true;el('restart').focus()};
el('restart').onclick=()=>{el('restartConfirm').hidden=false;el('confirmRestart').focus()};
el('confirmRestart').onclick=()=>{setSettings(false);restart()};
const sound=new Soundscape();
el('sound').onclick=async()=>{
  try{
    const enabled=await sound.toggle();
    el('sound').textContent=enabled?'Sound on':'Sound off';
    el('sound').setAttribute('aria-pressed',String(enabled));
    if(enabled)sound.event('chapter');
  }catch{
    el('sound').textContent='Sound unavailable';
    el('sound').disabled=true;
  }
};
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
let viewingFort=false,viewStart=0;
function setFortView(value){
  viewingFort=value;viewStart=performance.now()/1000;
  el('fortView').textContent=value?'Return to player':'View fort';
  el('fortView').setAttribute('aria-pressed',String(value));
  if(value)sound.event('chapter');
}
el('fortView').onclick=()=>{setFortView(!viewingFort);setSettings(false)};
el('mapExpand').onclick=()=>{
  const expanded=el('mapPanel').classList.toggle('expanded');
  keys.clear();
  el('mapExpand').textContent=expanded?'Close map':'Expand map';
  el('mapExpand').setAttribute('aria-expanded',String(expanded));
};
let seed = 17;
function rand(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
const V = (x,y,z) => new THREE.Vector3(x,y,z);
const worlds=[
  {camp:[-29,19],spawn:[-22,25],turn:0,fields:[[-32,27],[-22,17],[-24,6]],
    route:[[-23,12],[-8,11],[3,9],[3,-2]],fog:0xd3b79a,sky:0x769aa8},
  {camp:[30,17],spawn:[24,24],turn:Math.PI,fields:[[34,24],[24,11],[30,2]],
    route:[[19,11],[5,9],[3,-2]],fog:0xc8bd9c,sky:0x729cab},
  {camp:[0,-55],spawn:[8,-50],turn:Math.PI/2,fields:[[-8,-58],[9,-55],[17,-48]],
    route:[[26,-48],[28,-23],[23,1],[3,9],[3,-2]],fog:0xb9b9ae,sky:0x829da9}
];
// Each destination has its own entrance and courtyard landmarks.
const sites=[
  {gate:[0,-9.5],arrival:[0,-3],training:[-9,-17],pavilion:[-9,-20],shop:[-3,-16],rest:[0,-25]},
  {gate:[8,-11],arrival:[8,-16],training:[-15,-24],pavilion:[-15,-27],shop:[4,-23],rest:[-7,-32]},
  {gate:[-6,-13],arrival:[-6,-18],training:[5,-27],pavilion:[5,-30],shop:[-3,-22],rest:[0,-36]}
];
// Shared geographic coordinates. Scene coordinates are rebased at each camp.
const origins=[[-65,20],[0,0],[65,-25]];
const geographicBounds={minX:-145,maxX:145,minZ:-120,maxZ:95};
const battleSites=sites.map(s=>[s.gate[0],s.gate[1]+8]);
sites.forEach((s,i)=>s.arrival=battleSites[i].slice());
worlds[1].route=[[19,11],[14,1],[8,-5]];
worlds[2].route=[[26,-48],[28,-23],[16,1],[-6,2],[-6,-7]];
worlds.forEach((w,i)=>w.arrival=sites[i].arrival);
const MAP={...geographicBounds};
let sharedTerrain=null;
function setMapOrigin(ch){
  const [x,z]=origins[ch];
  Object.assign(MAP,{minX:geographicBounds.minX-x,maxX:geographicBounds.maxX-x,
    minZ:geographicBounds.minZ-z,maxZ:geographicBounds.maxZ-z});
  if(sharedTerrain)sharedTerrain.position.set(-x,0,-z);
}
let mapOutline=[],travelRoad=null;
function campPoint(ch,dx=0,dz=0){
  const w=worlds[ch],c=Math.cos(w.turn),s=Math.sin(w.turn);
  return [w.camp[0]+dx*c-dz*s,w.camp[1]+dx*s+dz*c];
}
// Village threatened by raiders and the camp's alarm drum in each chapter.
const villageTargets=[[-26,34],[46,28],[-20,-68]];
const alarmPosts=[0,1,2].map(ch=>campPoint(ch,3.5,-2.5));
// Procedural surface detail: tileable value-noise canvases used as PBR-style
// detail maps (no external assets, keeps the static Pages deployment tiny).
function noiseCanvas(size,lo,hi,cell){
  const cv=document.createElement('canvas');cv.width=cv.height=size;
  const g=cv.getContext('2d'),img=g.createImageData(size,size);
  const gw=size/cell,grid=[];
  for(let i=0;i<gw*gw;i++)grid.push(Math.random());
  const at=(ix,iy)=>grid[(((iy%gw)+gw)%gw)*gw+(((ix%gw)+gw)%gw)];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let gx=x/cell,gy=y/cell;
    const ix=Math.floor(gx),iy=Math.floor(gy);
    let fx=gx-ix,fy=gy-iy;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
    const a=at(ix,iy),b=at(ix+1,iy),c=at(ix,iy+1),d=at(ix+1,iy+1);
    const n=(a+(b-a)*fx+(c-a)*fy+(a-b-c+d)*fx*fy)*.85+Math.random()*.15;
    const v=Math.round((lo+(hi-lo)*n)*255),o=(y*size+x)*4;
    img.data[o]=img.data[o+1]=img.data[o+2]=v;img.data[o+3]=255;
  }
  g.putImageData(img,0,0);
  return cv;
}
function canvasTexture(canvas,rx=1,ry=1){
  const t=new THREE.CanvasTexture(canvas);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.colorSpace=THREE.SRGBColorSpace;
  t.repeat.set(rx,ry);
  t.anisotropy=4;
  return t;
}
const detailCanvas=noiseCanvas(256,.82,1,16);
const terrainCanvas=noiseCanvas(256,.62,1,32);
let detailTex=null;
function getDetailTex(){if(!detailTex)detailTex=canvasTexture(detailCanvas);return detailTex}
const terrainTex=canvasTexture(terrainCanvas,170,170);
const waterTex=canvasTexture(noiseCanvas(256,.5,.95,24),3,3);
const waterMat=new THREE.MeshStandardMaterial({color:0x39655e,map:waterTex,roughness:.18,metalness:.05,transparent:true,opacity:.93});

const mats = new Map();
function mat(color, opts={}){
  const key=color+JSON.stringify(opts);
  if(!mats.has(key))mats.set(key,new THREE.MeshStandardMaterial({color,map:getDetailTex(),roughness:.88,flatShading:true,...opts}));
  return mats.get(key);
}
function mesh(parent,geo,color,x,y,z,opts={}){
  const m=new THREE.Mesh(geo,mat(color,opts));m.position.set(x,y,z);
  m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
}
const cube=new THREE.BoxGeometry(1,1,1);

// Collision-aware placement for villages and vegetation.
// All coordinates are in scene space (where huts and trees actually render in
// every chapter), so checks stay frame-independent.
const occupiedAreas=[];
function canPlace(x,z,radius,padding=2){
  return occupiedAreas.every(area=>{
    const distance=Math.hypot(x-area.x,z-area.z);
    return distance>=radius+area.radius+padding;
  });
}
function reserveArea(x,z,radius,kind='misc'){
  occupiedAreas.push({x,z,radius,kind});
}
function clearAreas(kind){
  for(let i=occupiedAreas.length-1;i>=0;i--)
    if(occupiedAreas[i].kind===kind)occupiedAreas.splice(i,1);
}
function block(p,x,y,z,w,h,d,c){
  const m=mesh(p,cube,c,x,y+h/2,z);m.scale.set(w,h,d);return m;
}
function cone(p,x,y,z,r1,r2,h,c,n=7){
  return mesh(p,new THREE.CylinderGeometry(r1,r2,h,n),c,x,y+h/2,z);
}
const sunDir=new THREE.Vector3(-.48,.62,.62).normalize();
const sky = new THREE.Mesh(new THREE.SphereGeometry(300,32,18),new THREE.ShaderMaterial({
  side:THREE.BackSide,depthWrite:false,fog:false,
  uniforms:{top:{value:new THREE.Color(0x5e90b0)},horizon:{value:new THREE.Color(0xf3d2a4)},
    low:{value:new THREE.Color(0xb7b8a6)},sunDir:{value:sunDir}},
  vertexShader:`varying vec3 dir;
    void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
  fragmentShader:`uniform vec3 top;uniform vec3 horizon;uniform vec3 low;uniform vec3 sunDir;varying vec3 dir;
    void main(){vec3 d=normalize(dir);float h=d.y;vec3 c=mix(horizon,top,smoothstep(0.0,0.72,h));
    c=mix(c,low,1.0-smoothstep(-0.35,0.0,h));
    float glow=pow(max(dot(d,sunDir),0.0),10.0)*.42+pow(max(dot(d,sunDir),0.0),160.0)*.9;
    c+=vec3(1.0,.82,.55)*glow;
    gl_FragColor=vec4(c,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`
}));
scene.add(sky);
scene.add(new THREE.HemisphereLight(0xffe4c2,0x8196a4,1.35));
const sun=new THREE.DirectionalLight(0xffe0ad,2.6);
sun.position.set(-35,60,24);sun.castShadow=true;
sun.shadow.mapSize.set(compactUI.matches?512:1024,compactUI.matches?512:1024);
Object.assign(sun.shadow.camera,{left:-55,right:55,top:55,bottom:-55,near:1,far:180});
sun.shadow.bias=-.0004;sun.shadow.normalBias=.05;scene.add(sun);
scene.add(sun.target);
const fill=new THREE.DirectionalLight(0xa6d6ff,.7);fill.position.set(30,20,-40);scene.add(fill);

// Image-based lighting from a tiny generated sky gradient (no HDR download):
// gives stone, water and metal believable ambient reflections.
{
  const envCanvas=document.createElement('canvas');envCanvas.width=512;envCanvas.height=256;
  const eg=envCanvas.getContext('2d');
  const grad=eg.createLinearGradient(0,0,0,256);
  grad.addColorStop(0,'#7fa8c8');grad.addColorStop(.48,'#d9e4e2');grad.addColorStop(.55,'#f3d9ae');
  grad.addColorStop(.62,'#8a7a58');grad.addColorStop(1,'#5d6b4a');
  eg.fillStyle=grad;eg.fillRect(0,0,512,256);
  const envTex=new THREE.CanvasTexture(envCanvas);
  envTex.mapping=THREE.EquirectangularReflectionMapping;
  envTex.colorSpace=THREE.SRGBColorSpace;
  const pmrem=new THREE.PMREMGenerator(renderer);
  scene.environment=pmrem.fromEquirectangular(envTex).texture;
  if('environmentIntensity' in scene)scene.environmentIntensity=.45;
  envTex.dispose();pmrem.dispose();
}

// Smooth rolling Sahyadri hills framing a flat playable plateau (Slow Roads feel).
const landscape=new THREE.Group();scene.add(landscape);
const smoothstep=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
const fortPlateaus=[[0,0],[65,-20],[130,-45],[-65,20],[-130,45],[-65,-25],[65,-25]];
function terrainY(x,z){
  const dist=Math.max(Math.abs(x)-52,z-44,-68-z,0);
  let flat=1;
  for(const [fx,fz] of fortPlateaus)
    flat=Math.min(flat,smoothstep(22,40,Math.hypot(x-fx,z-fz)));
  const blend=smoothstep(0,34,dist)*flat;
  const hills=Math.sin(x*.032+z*.021)*Math.cos(z*.037-x*.014)*11
    +Math.sin(x*.075-z*.055)*3.8+Math.cos(x*.017+z*.029)*7;
  const r=Math.hypot(x,z),a=Math.atan2(z,x);
  const far=smoothstep(175,310,r)*(18+12*Math.sin(a*6+.7)+8*Math.cos(a*11-1.2));
  return blend*(hills-2.5)+far;
}
const groundGeo=new THREE.PlaneGeometry(640,640,200,200);
groundGeo.rotateX(-Math.PI/2);
const pos=groundGeo.attributes.position;
for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),z=pos.getZ(i);
  pos.setY(i,terrainY(x,z));
}
groundGeo.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(pos.count*3),3));
groundGeo.computeVertexNormals();
const ground=new THREE.Mesh(groundGeo,new THREE.MeshStandardMaterial({vertexColors:true,map:terrainTex,roughness:.96}));
ground.receiveShadow=true;landscape.add(ground);
const groundPalettes=[
  {low:0x5f8040,high:0x93a855,rock:0x7a7865,haze:0xc5c9b4},
  {low:0x678042,high:0xb0a764,rock:0x867d66,haze:0xd6cdb4},
  {low:0x557954,high:0x8fa26a,rock:0x707b73,haze:0xc3cec8}
];
function colorGround(ch){
  const pal=groundPalettes[ch],low=new THREE.Color(pal.low),high=new THREE.Color(pal.high);
  const rock=new THREE.Color(pal.rock),haze=new THREE.Color(pal.haze),attr=groundGeo.attributes.color,c=new THREE.Color();
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i),y=pos.getY(i);
    const wave=Math.sin(x*.06+z*.045)*.5+Math.cos(z*.09-x*.032)*.3+.2;
    c.copy(low).lerp(high,Math.max(0,Math.min(1,.42+wave*.3+y*.012)));
    if(y<-6)c.lerp(rock,.35);
    const slope=Math.abs(y-terrainY(x+2,z))+Math.abs(y-terrainY(x,z+2));
    if(slope>1.4)c.lerp(rock,Math.min(.65,(slope-1.4)*.16));
    c.lerp(haze,smoothstep(175,310,Math.hypot(x,z))*.62);
    attr.setXYZ(i,c.r,c.g,c.b);
  }
  attr.needsUpdate=true;
}
colorGround(0);
function ridge(x,z,r,h,col){
  const verts=[],indices=[],n=13;
  for(let j=0;j<4;j++){
    const t=j/3;
    for(let k=0;k<n;k++){
      const a=k/n*Math.PI*2,rr=r*(1-t*.48)*(.78+rand()*.35);
      verts.push(x+Math.cos(a)*rr+t*r*.11,-22+t*h+(j===0?0:rand()*h*.12),z+Math.sin(a)*rr*.78);
    }
  }
  for(let j=0;j<3;j++)for(let k=0;k<n;k++){
    const a=j*n+k,b=j*n+(k+1)%n;indices.push(a,b,a+n,b,b+n,a+n);
  }
  for(let k=1;k<n-1;k++)indices.push(3*n,3*n+k,3*n+k+1);
  const g=new THREE.BufferGeometry();g.setIndex(indices);g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));g.computeVertexNormals();
  const m=mesh(landscape,g,col,0,0,0,{side:THREE.DoubleSide});m.castShadow=false;
}
for(let i=0;i<38;i++){
  const a=i/38*Math.PI*2,r=290+rand()*35;
  ridge(Math.cos(a)*r,Math.sin(a)*r,18+rand()*26,26+rand()*28,[0x7c9081,0x8a9c88,0x94a498][i%3]);
}

// Soft winding paths are thin ribbons laid across the plateau.
function path(points,width,color,parent=landscape){
  const curve=new THREE.CatmullRomCurve3(points.map(([x,z])=>V(x,.035,z)));
  const v=[],idx=[];
  for(let i=0;i<=80;i++){
    const t=i/80,p=curve.getPoint(t),d=curve.getTangent(t);
    const w=width*(.94+.06*Math.sin(i*.8));
    v.push(p.x-d.z*w,.04,p.z+d.x*w,p.x+d.z*w,.04,p.z-d.x*w);
    if(i<80){const n=i*2;idx.push(n,n+1,n+2,n+1,n+3,n+2)}
  }
  const g=new THREE.BufferGeometry();g.setIndex(idx);g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.computeVertexNormals();
  const m=mesh(parent,g,color,0,0,0,{side:THREE.DoubleSide});m.castShadow=false;return m;
}
const mainRoad=path([[1,38],[2,24],[-2,10],[0,-8],[0,-24],[0,-38]],2.0,0xb19b70);
path([[-16,15],[-10,14],[-4,13],[0,12]],1.1,0xa79367);
const courtShape=new THREE.Shape();
[[-15,-13],[-16,-25],[-12,-36],[-5,-39],[8,-37],[15,-30],[16,-20],[11,-13]].forEach(([x,z],i)=>{
  if(i===0)courtShape.moveTo(x,-z);else courtShape.lineTo(x,-z);
});
courtShape.closePath();
const courtyard=mesh(landscape,new THREE.ShapeGeometry(courtShape),0x9b8b63,0,.025,0,{side:THREE.DoubleSide});
courtyard.rotation.x=-Math.PI/2;courtyard.castShadow=false;

let fort=new THREE.Group();scene.add(fort);
let flags=[], remoteFlags=[], walls=[], cameraSolids=[];
const fortCache=[],securedForts=new Set(),remoteLayer=new THREE.Group();
scene.add(remoteLayer);
let connectingRoad=null;
function cameraBox(x,z,hx,hz,bottom,top,ux=1,uz=0){
  cameraSolids.push({x,z,hx,hz,bottom,top,ux,uz});
}
const stoneColors=[0x77796b,0x858473,0x92907c,0x6e7265,0x9a9682];
// Subtle, original basalt grain, generated locally for the masonry.
const stoneCanvas=document.createElement('canvas');
stoneCanvas.width=stoneCanvas.height=128;
const stoneCtx=stoneCanvas.getContext('2d'),grain=stoneCtx.createImageData(128,128);
for(let i=0;i<grain.data.length;i+=4){
  const v=205+Math.floor(rand()*50);
  grain.data.set([v,v,v,255],i);
}
stoneCtx.putImageData(grain,0,0);
const stoneTexture=new THREE.CanvasTexture(stoneCanvas);
stoneTexture.colorSpace=THREE.SRGBColorSpace;
for(const c of [...stoneColors,0x555b50,0x858572]){
  const m=mat(c);m.map=stoneTexture;m.needsUpdate=true;
}
function wall(x,z,w,d,h){
  cameraBox(x,z,w/2,d/2,0,h+.8);
  walls.push({x:x-w/2,z:z-d/2,w,d});
  block(fort,x,0,z,w,h,d,0x555b50);
  // Staggered masonry on the two exposed faces.
  const longX=w>d,L=longX?w:d,unit=1.65;
  for(let row=0;row<Math.floor(h/.72);row++){
    const count=Math.ceil(L/unit);
    for(let j=0;j<count;j++){
      const start=-L/2+j*unit,sz=Math.min(unit-.055,L/2-start);
      if(sz<=0)continue;
      const offset=start+sz/2;
      block(fort,x+(longX?offset:0),row*.72+.035,z+(longX?0:offset),
        longX?sz:w+.045,.66,longX?d+.045:sz,stoneColors[Math.floor(rand()*stoneColors.length)]);
    }
  }
  for(let a=-L/2+.4;a<L/2-.25;a+=1.65){
    block(fort,x+(longX?a:0),h,z+(longX?0:a),longX?.88:w,.75,longX?d:.88,0x858572);
  }
}
function rampart(ax,az,bx,bz,h=3.6){
  const dx=bx-ax,dz=bz-az,L=Math.hypot(dx,dz),angle=-Math.atan2(dz,dx);
  cameraBox((ax+bx)/2,(az+bz)/2,L/2+.15,1,0,h+.9,dx/L,dz/L);
  walls.push({ax,az,bx,bz,r:1.0});
  function stoneAt(t,y,w,hh,d,c){
    const m=block(fort,ax+dx*t,y,az+dz*t,w,hh,d,c);m.rotation.y=angle;
  }
  stoneAt(.5,0,L+.25,h,1.25,0x555b50);
  // A wider plinth follows the ridge beneath the courses.
  stoneAt(.5,0,L+.3,.7,1.85,0x77796b);
  for(let row=1;row<Math.floor(h/.65);row++){
    let at=0;
    while(at<L-.03){
      const len=Math.min(L-at, .95+rand()*.95);
      stoneAt((at+len/2)/L,row*.65,len-.035,.62,1.29,stoneColors[Math.floor(rand()*stoneColors.length)]);
      at+=len;
    }
  }
  const n=Math.max(1,Math.floor(L/1.65));
  for(let i=0;i<n;i++)stoneAt((i+.5)/n,h,.85,.65+rand()*.15,1.25,0x858572);
}
function tower(x,z){
  cameraBox(x,z,2.35,2.35,0,6.5);
  walls.push({cx:x,cz:z,r:2.1});
  cone(fort,x,0,z,1.9,2.6,1.1,0x77796b,16);
  cone(fort,x,1.1,z,1.85,1.95,4.2,0x555b50,16);
  for(let row=0;row<6;row++){
    const r=1.98-row*.018;
    for(let j=0;j<14;j++){
      const a=(j+(row%2)*.5)/14*Math.PI*2;
      const m=block(fort,x+Math.cos(a)*r,1.15+row*.68,z+Math.sin(a)*r,.86,.64,.2,
        stoneColors[Math.floor(rand()*stoneColors.length)]);
      m.rotation.y=-a-Math.PI/2;
    }
  }
  cone(fort,x,5.25,z,2.18,2.05,.3,0x858572,16);
  for(let j=0;j<10;j++){
    const a=j/10*Math.PI*2;
    const m=block(fort,x+Math.cos(a)*1.8,5.55,z+Math.sin(a)*1.8,.8,.7,.65,0x858572);
    m.rotation.y=-a-Math.PI/2;
  }
}
function gate(ch){
  cameraBox(0,-9.5,4.8,1.7,4.3,7.7);
  wall(-4.2,-9.5,1.5,3.2,4.8);wall(4.2,-9.5,1.5,3.2,4.8);
  // Individual basalt voussoirs give the doorway a rounded arch.
  for(let i=0;i<13;i++){
    const a=i/13*Math.PI,b=(i+1)/13*Math.PI-.008,s=new THREE.Shape();
    s.moveTo(Math.cos(a)*2.75,Math.sin(a)*2.75);
    for(let j=1;j<=3;j++){const t=a+(b-a)*j/3;s.lineTo(Math.cos(t)*2.75,Math.sin(t)*2.75)}
    for(let j=3;j>=0;j--){const t=a+(b-a)*j/3;s.lineTo(Math.cos(t)*3.65,Math.sin(t)*3.65)}
    s.closePath();
    mesh(fort,new THREE.ExtrudeGeometry(s,{depth:3,bevelEnabled:false}),stoneColors[i%stoneColors.length],0,2.1,-11);
  }
  block(fort,0,5.65,-9.5,9.6,.45,3.3,0x858572);
  for(let x=-4;x<=4;x+=1.6)block(fort,x,6.1,-9.5,.85,.65,1.3,0x858572);
  if(ch===1){
    block(fort,0,6.75,-9.5,8.6,.28,2.8,0x77796b);
    for(const x of [-3.7,3.7])cone(fort,x,7.03,-9.5,.32,.55,.8,0x858473,8);
  }
  if(ch===2){
    block(fort,0,6.75,-9.5,6.8,.32,2.4,0x77796b);
    for(const x of [-2.5,0,2.5])block(fort,x,7.07,-9.5,1,.55,1.2,0x858572);
  }
  if(ch===1){
    // Broad stepped shoulders distinguish the capital's entrance.
    wall(-7.2,-9.5,3.5,4.2,3.5);
    wall(7.2,-9.5,3.5,4.2,3.5);
    for(const x of [-7.2,7.2])tower(x,-9.5);
  }
  if(ch===2){
    // An additional turn in the approach gives the ridge gate a narrow forecourt.
    wall(-5.9,-6.6,1.4,4.3,3.2);
    wall(5.9,-6.6,1.4,4.3,3.2);
  }
}
function spur(x,z,rx,rz){
  const g=new THREE.CylinderGeometry(1,1,1,20,5);
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const px=p.getX(i),pz=p.getZ(i),t=p.getY(i)+.5,a=Math.atan2(pz,px);
    const r=(1.35-.36*t)*(1+.08*Math.sin(a*5)+.06*Math.cos(a*3));
    p.setXYZ(i,px*rx*r,-22+t*21+Math.sin(a*4)*t*.35,pz*rz*r);
  }
  g.computeVertexNormals();mesh(fort,g,0x666554,x,0,z);
  const cap=mesh(fort,new THREE.CylinderGeometry(1,1,.35,20),0x758846,x,-.9,z);
  cap.scale.set(rx*.96,1,rz*.96);
}
function crag(x,z,rx,rz,h,color){
  const g=new THREE.CylinderGeometry(.62,1,1,13,4),p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const a=Math.atan2(p.getZ(i),p.getX(i)),t=p.getY(i)+.5;
    const n=1+.13*Math.sin(a*5)+.08*Math.cos(a*3);
    p.setXYZ(i,p.getX(i)*rx*n,t*h+Math.sin(a*4)*t*h*.055,p.getZ(i)*rz*n);
  }
  g.computeVertexNormals();mesh(fort,g,color,x,-.12,z);
  const cap=mesh(fort,new THREE.CylinderGeometry(1,1,.22,13),0x758849,x,h-.04,z);
  cap.scale.set(rx*.62,1,rz*.62);
  walls.push({ellipse:true,cx:x,cz:z,rx:rx*.95,rz:rz*.95});
}
function scenicPeak(x,z,rx,rz,h,color){
  const g=new THREE.CylinderGeometry(.5,1,1,15,4),p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const a=Math.atan2(p.getZ(i),p.getX(i)),t=p.getY(i)+.5;
    const n=1+.13*Math.sin(a*5)+.09*Math.cos(a*3);
    p.setXYZ(i,p.getX(i)*rx*n,-26+t*(h+26)+Math.sin(a*4)*t*1.1,p.getZ(i)*rz*n);
  }
  g.computeVertexNormals();mesh(fort,g,color,x,0,z);
}
function addWorldLandmarks(ch){
  if(ch===0){
    // Long basalt shoulders around Torna's broad ridge.
    crag(-45,-20,3.8,17,5.8,0x6d7058);
    crag(43,-32,4.5,19,4.7,0x74725c);
    crag(-39,-48,6,9,3.5,0x74725c);
  }else if(ch===1){
    const shore=mesh(fort,new THREE.CylinderGeometry(1,1,.12,32),0x817858,-37,.05,-31);
    shore.scale.set(8,1,14);
    const water=mesh(fort,new THREE.CylinderGeometry(1,1,.08,32),0x638c91,-37,.14,-31);
    water.scale.set(7.5,1,13.3);
    walls.push({ellipse:true,cx:-37,cz:-31,rx:7.5,rz:13.3});
    crag(43,-18,4,15,7,0x686c50);
    crag(39,-47,6,9,4.5,0x737557);
  }else{
    for(let i=0;i<5;i++)crag(-43,-40+i*8,3.5,5,5+(i%3)*2,0x686c62);
    crag(44,-39,4,14,8,0x626960);
    crag(42,12,4.5,11,4,0x71766a);
  }
}
function configureWorld(ch){
  const w=worlds[ch];
  mainRoad.visible=ch===0;courtyard.visible=ch===0;
  scene.fog.color.setHex(w.fog);
  scene.background.setHex(w.fog);
  sky.material.uniforms.top.value.setHex(w.sky);
  sky.material.uniforms.horizon.value.setHex([0xf3d2a4,0xe9d1a8,0xd6d5c5][ch]);
  const stonePalettes=[
    stoneColors,
    [0x70786b,0x808772,0x90937d,0x687264,0x9a9b82],
    [0x646962,0x747971,0x84877b,0x5d645e,0x929487]
  ];
  stoneColors.forEach((c,i)=>mat(c).color.setHex(stonePalettes[ch][i]));
  colorGround(ch);
  scene.fog.color.setHex([0xd7d4be,0xd9cfb6,0xcbd4cd][ch]);
  w.fields.forEach(([x,z],i)=>{
    plots[i].x=x;plots[i].z=z;cropGroups[i].position.set(x,0,z);
  });
  if(travelRoad){
    scene.remove(travelRoad);
    travelRoad.traverse(o=>{if(o.geometry)o.geometry.dispose()});
  }
  travelRoad=new THREE.Group();scene.add(travelRoad);
  path([w.camp,...w.route,sites[ch].arrival],1.05,0xa79367,travelRoad);
  for(const field of w.fields)path([w.camp,[(w.camp[0]+field[0])/2,(w.camp[1]+field[1])/2],field],.65,0xa79367,travelRoad);
}
function shrine(x,z,y=0){
  cameraBox(x,z,2.2,2.2,y,y+5);
  block(fort,x,y,z,4.2,.32,4.2,0x858572);
  block(fort,x,y+.32,z,3.4,1.8,3.4,0x92907c);
  block(fort,x,y+.35,z+1.72,1.1,1.45,.12,0x4c4d42);
  for(let i=0;i<4;i++){
    const r=2.55-i*.46;
    const tier=cone(fort,x,y+2.12+i*.68,z,r*.78,r,.7,0x858473,4);
    tier.rotation.y=Math.PI/4;
    block(fort,x,y+2.1+i*.68,z,r*1.42,.11,r*1.42,0x9a9682);
  }
  cone(fort,x,y+4.9,z,.06,.28,.5,0xb49252,8);
}
function marathaFlag(m){
  if(m.userData.maratha)return;
  const p=m.geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const t=(p.getX(i)+1.3)/2.6;
    p.setY(i,p.getY(i)*(1-t*.98));
  }
  p.needsUpdate=true;
  m.material=mat(0xf09a32,{side:THREE.DoubleSide});
  m.userData.maratha=true;
}
function banner(x,z,y,color=0xf09a32){
  cone(fort,x,y,z,.055,.075,4,0x6c4930,6);
  const g=new THREE.PlaneGeometry(2.6,1.3,14,5);
  const m=mesh(fort,g,color,x+1.3,y+3.15,z,{side:THREE.DoubleSide});
  m.name='fort-flag';
  if(color===0xf09a32)marathaFlag(m);
  flags.push({mesh:m,base:g.attributes.position.array.slice(),height:m.position.y});
}
function house(x,z){
  cameraBox(x,z,2.35,1.9,0,3.2);
  block(fort,x,0,z,4,1.7,3,0xc1a27a);
  const roof=cone(fort,x,1.7,z,0,3.3,1.35,0x994d32,4);
  roof.rotation.y=Math.PI/4;roof.scale.z=.82;
  block(fort,x,1.64,z,4.45,.16,3.45,0x684730);
  block(fort,x,0,z+1.53,.8,1.3,.08,0x624936);
  for(const dx of [-1.35,1.35]){
    block(fort,x+dx,.75,z+1.55,.62,.62,.09,0x624936);
    block(fort,x+dx,.72,z+1.62,.74,.09,.15,0x8b6542);
  }
}
function trainingHouse(x,z){
  cameraBox(x,z,3.5,2.8,2.8,4.5);
  // Open timber pavilion and an adjoining practice courtyard.
  block(fort,x,0,z,6.5,.24,5.2,0x77796b);
  block(fort,x,.24,z,6.1,.12,4.8,0x9a8764);
  for(const dx of [-2.7,0,2.7])for(const dz of [-2.05,2.05]){
    block(fort,x+dx,.36,z+dz,.5,.24,.5,0x858473);
    cone(fort,x+dx,.6,z+dz,.15,.19,2.3,0x785335,8);
    walls.push({cx:x+dx,cz:z+dz,r:.25});
  }
  block(fort,x,2.8,z,6.6,.25,5.3,0x694830);
  const roof=cone(fort,x,3.05,z,0,4.8,1.35,0x994d32,4);
  roof.rotation.y=Math.PI/4;roof.scale.z=.82;
  for(let i=0;i<3;i++)block(fort,x,.08+i*.08,z+3.0-i*.28,2.3,.08,.65,0x858473);
}
let foundationMeshes=[];
function campTent(x,z){
  cameraBox(x,z,1.8,1.8,0,2.1);
  block(fort,x,0,z,3.2,.16,3.1,0x806b48);
  const roof=cone(fort,x,.16,z,0,2.5,1.85,0xc7aa76,4);
  roof.rotation.y=Math.PI/4;
  block(fort,x,.16,z+1.77,.78,.85,.09,0x66513a);
}
function planningCamp(ch){
  for(const [dx,dz] of [[-9,6],[-9,0],[-5,-4]]){
    const [x,z]=campPoint(ch,dx,dz);campTent(x,z);
  }
  const [x,z]=campPoint(ch,-3,1);
  for(const dx of [-.8,.8])for(const dz of [-.5,.5])block(fort,x+dx,.12,z+dz,.14,.7,.14,0x785335);
  block(fort,x,.82,z,2.2,.13,1.6,0x785335);
  block(fort,x,.95,z,1.7,.025,1.15,0xd2b77c);
  // Alarm dhol beside the camp, used to call the Mavalas when raiders strike.
  const [ax,az]=alarmPosts[ch];
  block(fort,ax,0,az,1.1,.22,1.1,0x806b48);
  const drum=cone(fort,ax,.4,az,.42,.46,.9,0x8b3a2a,10);
  drum.rotation.z=Math.PI/2;
  for(const sx of [-.34,.34])block(fort,ax+sx,.22,az,.1,.42,.1,0x6b4a30);
}
function buildFort(ch){
  setMapOrigin(ch);
  scene.remove(fort);
  fort.traverse(o=>{if(o.geometry&&o.geometry!==cube)o.geometry.dispose()});
  fort=new THREE.Group();scene.add(fort);walls=[];flags=[];cameraSolids=[];
  configureWorld(ch);planningCamp(ch);
  const outlines=[
    [[-4,-9.5],[-16,-12],[-21,-19],[-19,-31],[-12,-39],[0,-42],[15,-37],[21,-29],[16,-16],[4,-9.5]],
    [[4,-11],[-12,-15],[-24,-22],[-23,-34],[-12,-42],[3,-43],[19,-36],[25,-25],[19,-16],[12,-11]],
    [[-10,-13],[-14,-19],[-13,-29],[-11,-38],[-4,-47],[5,-46],[12,-36],[13,-24],[6,-18],[-2,-13]]
  ];
  const edge=outlines[ch];
  mapOutline=edge;
  if(ch!==0){
    const shape=new THREE.Shape();
    edge.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));
    shape.closePath();
    const yard=mesh(fort,new THREE.ShapeGeometry(shape),ch===1?0x998b67:0x858369,0,.025,0,{side:THREE.DoubleSide});
    yard.rotation.x=-Math.PI/2;yard.castShadow=false;
  }
  for(let i=0;i<edge.length-1;i++)rampart(...edge[i],...edge[i+1],3.4+(i%3)*.2);
  const bastions=[[1,3,5,7,8],[1,2,4,5,7,8],[1,3,5,8]][ch];
  for(const i of bastions)tower(...edge[i]);
  const [gx,gz]=sites[ch].gate,dx=gx,dz=gz+9.5;
  const childStart=fort.children.length,wallStart=walls.length,solidStart=cameraSolids.length;
  gate(ch);
  for(const m of fort.children.slice(childStart)){m.position.x+=dx;m.position.z+=dz}
  for(const w of walls.slice(wallStart)){
    if(w.cx!==undefined){w.cx+=dx;w.cz+=dz}
    else{w.x+=dx;w.z+=dz}
  }
  for(const s of cameraSolids.slice(solidStart)){s.x+=dx;s.z+=dz}
  banner(gx,gz,6.7,securedForts.has(ch)?0xf09a32:[0x527b9a,0x66866c,0x80628f][ch]);
  if(ch===0){
    // Torna's long, irregular machis extend from the central ridge.
    spur(-29,-24,8,18);spur(28,-29,7,16);
    rampart(-17,-20,-24,-16,2.4);rampart(-24,-16,-32,-19,2.4);
    rampart(16,-26,25,-22,2.4);rampart(25,-22,32,-30,2.4);
    tower(-31,-19);tower(31,-30);
    shrine(-9,-29);
  }
  if(ch===1){
    // Rajgad's raised Balekilla, temple and lake are inspired by its landmarks.
    spur(-30,-22,8,20);spur(30,-24,8,21);
    rampart(-17,-24,-30,-28,2.5);rampart(17,-24,30,-27,2.5);
    block(fort,-8,0,-34,12,2.6,10,0x77796b);
    block(fort,-8,2.6,-34,12.4,.3,10.4,0x858572);
    shrine(-8,-34,2.9);
    for(let i=0;i<5;i++)block(fort,-2+i*.55,0,-31,.6,2.8-i*.5,2,0x858473);
    const bank=mesh(fort,new THREE.CylinderGeometry(1,1,.25,20),0x77796b,8,.12,-27);
    bank.scale.set(4.8,1,6);
    const lake=new THREE.Mesh(new THREE.CylinderGeometry(1,1,.08,20),waterMat);
    lake.position.set(8,.28,-27);lake.scale.set(4.4,1,5.5);
    lake.receiveShadow=true;fort.add(lake);
  }
  if(ch===2){
    // Sinhagad's steep basalt shoulders and water reservoirs.
    spur(-27,-26,6,21);spur(27,-27,6,20);
    shrine(-9,-31);
    for(let i=0;i<3;i++){
      block(fort,8,0,-23-i*3.8,4,.35,3.1,0x77796b);
      block(fort,8,.35,-23-i*3.8,3.4,.06,2.5,0x668c88);
    }
  }
  addWorldLandmarks(ch);
  if(ch===0)for(let i=0;i<4;i++)house(-15+i*5.4,5);
  if(ch===1)for(const [x,z] of [[-14,-18],[-19,-25],[-19,-31]])house(x,z);
  if(ch===2)for(const [x,z] of [[8,-21],[8,-27],[6,-35]])house(x,z);
  const site=sites[ch];
  trainingHouse(...site.pavilion);
  // Supply counter and a small quarters building in the courtyard.
  const [sx,sz]=site.shop;
  block(fort,sx,0,sz,1.7,.75,1.1,0x80613c);
  block(fort,sx,.75,sz,1.9,.12,1.25,0xb19466);
  block(fort,sx+.4,.87,sz,.55,.42,.55,0x9c7545);
  if(ch!==1)house(...site.rest);
  // Batch static masonry by material to keep draw calls low.
  fort.updateMatrixWorld(true);
  const animated=new Set(flags.map(f=>f.mesh)),batches=new Map();
  for(const m of [...fort.children]){
    if(animated.has(m)||!m.isMesh)continue;
    const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    if(!batches.has(m.material))batches.set(m.material,[]);
    batches.get(m.material).push(g);
    fort.remove(m);
  }
  for(const [material,parts] of batches){
    const merged=mergeGeometries(parts,false);
    const m=new THREE.Mesh(merged,material);m.castShadow=true;m.receiveShadow=true;fort.add(m);
    parts.forEach(g=>g.dispose());
  }
  // Keep huts clear of the camp and fort structures. Drop last chapter's hut
  // reservations first so revisiting a chapter reuses the same spots.
  clearAreas('hut');clearAreas('camp');
  const [cx,cz]=worlds[ch].camp;
  reserveArea(cx,cz,9,'camp');
  addVillageHuts(ch);
  // Foundation stones at camp, revealed one by one during Rajgad's build task.
  foundationMeshes=[];
  for(let i=0;i<8;i++){
    const [sx,sz]=campPoint(ch,5.5+(i%4)*1.15,4.5+((i/4)|0)*1.5);
    const stone=mesh(fort,cube,0x8f8874,sx,terrainY(sx,sz),sz);
    stone.name='foundation';
    stone.scale.set(.95,.5,1.15);stone.visible=false;
    foundationMeshes.push(stone);
  }
  // Static fort geometry is baked into merged meshes: freeze local matrices
  // (flag meshes stay live for the capture animation).
  const flagMeshes=new Set(flags.map(f=>f.mesh));
  fort.traverse(o=>{if(o.isMesh&&!flagMeshes.has(o))o.matrixAutoUpdate=false});
  if(fortCache.length===3)showOtherForts(ch);
}

function copyStatic(root){
  const copy=root.clone(true);
  copy.traverse(o=>{if(o.geometry&&o.geometry!==cube)o.geometry=o.geometry.clone()});
  return copy;
}
function peripheralTrees(){
  const group=new THREE.Group(),positions=[];
  for(let i=0;i<28;i++){
    const side=i%2?1:-1;
    positions.push([side*(32+(i%5)*1.5),-42+Math.floor(i/2)*4.8]);
  }
  const dummy=new THREE.Object3D();
  for(const [geo,color,y,scale] of [
    [new THREE.CylinderGeometry(.12,.2,1.8,6),0x725337,.9,[1,1,1]],
    [new THREE.IcosahedronGeometry(1,0),0x718b43,2.4,[1.2,1.6,1.2]]
  ]){
    const m=new THREE.InstancedMesh(geo,mat(color),positions.length);
    positions.forEach(([x,z],i)=>{
      dummy.position.set(x,y,z);dummy.rotation.y=i*1.7;
      dummy.scale.set(...scale);dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);
    });
    m.castShadow=true;m.receiveShadow=true;group.add(m);
  }
  return group;
}
// Village huts placed outside forts and in jungle clearings (simple wada-style).
function addVillageHuts(ch){
  const [ox,oz]=origins[ch];
  const clusters=[
    {cx:-24,cz:36,count:6,spread:11,rot:0.2},
    {cx:46,cz:28,count:5,spread:10,rot:-0.4},
    {cx:-60,cz:-10,count:5,spread:12,rot:0.8},
    {cx:76,cz:-58,count:5,spread:12,rot:-0.2},
    {cx:-20,cz:-68,count:4,spread:9.5,rot:1.1},
    {cx:-88,cz:36,count:4,spread:10.5,rot:0.5},
    {cx:100,cz:18,count:4,spread:10,rot:-0.9},
    {cx:22,cz:60,count:4,spread:9.5,rot:0.3},
    {cx:-105,cz:-35,count:3,spread:9.5,rot:-0.6},
    {cx:120,cz:-10,count:3,spread:9.5,rot:0.7},
  ];
  const wood=0x6b4a30, dark=0x3d2c20, stone=0x8f8874;
  const wallCols=[0xd8b88f,0xc9a47a,0xdfc59a,0xd2b28a];
  const roofCols=[0xa65a3a,0x8f4f36,0xb06645,0x9a583f];
  // Batch village geometry by shared material: one merged mesh per colour
  // instead of hundreds of individual draw calls.
  const batches=new Map(),pose=new THREE.Object3D();
  // Yaw first, then pitch: roof panels must pitch around their own local X
  // axis after yawing with the hut, otherwise rotated huts get skewed roofs.
  pose.rotation.order='YXZ';
  const boxG=(w,h,d)=>{const g=cube.clone();g.scale(w,h,d);return g};
  const cylG=(rt,rb,h,seg)=>new THREE.CylinderGeometry(rt,rb,h,seg);
  const add=(geo,material,x,y,z,rx=0,ry=0,rz=0)=>{
    const g=geo.index?geo.toNonIndexed():geo;
    if(g!==geo)geo.dispose();
    pose.position.set(x,y,z);pose.rotation.set(rx,ry,rz);pose.scale.set(1,1,1);
    pose.updateMatrix();g.applyMatrix4(pose.matrix);
    if(!batches.has(material))batches.set(material,[]);
    batches.get(material).push(g);
  };
  let seed=1337+ch*97;
  const rnd=()=>{seed=(seed*1664525+1013904223)>>>0; return seed/4294967296;};

  const placeHut=(gx,gz,scBase,rotBase)=>{
    // gx,gz are local/chapter coords; convert to geographic for terrain & plateau checks.
    const wx=gx+ox, wz=gz+oz;
    if(nearPlateau(wx,wz)) return null;
    if(Math.abs(gx)>150 || gz>85 || gz<-110) return null;
    if(Math.hypot(gx-worlds[ch].camp[0],gz-worlds[ch].camp[1])<12) return null;
    const rot=rotBase+(rnd()-.5)*0.8;
    const sc=scBase*(0.85+rnd()*0.35);
    const w=(2.6+rnd()*1.2)*sc, d=(2.1+rnd()*0.8)*sc, wh=(1.35+rnd()*0.35)*sc;
    // Ground height as rendered: the terrain mesh is displaced in scene
    // coordinates, so sample terrainY at the hut's scene position — and at
    // its footprint corners, taking the lowest, so no corner floats on a slope.
    const cosR=Math.cos(rot),sinR=Math.sin(rot);
    let groundY=Infinity,groundMax=-Infinity;
    for(const lx of [-w/2,0,w/2])for(const lz of [-d/2,0,d/2]){
      const gy=terrainY(gx+lx*cosR+lz*sinR,gz-lx*sinR+lz*cosR);
      groundY=Math.min(groundY,gy);groundMax=Math.max(groundMax,gy);
    }
    // Too steep: even a grounded hut looks like it's hovering from downhill.
    if(groundMax-groundY>1.1)return null;
    const y=groundY;
    // Corner radius of the full footprint (walls + roof overhang + porch),
    // so rotated neighbouring huts can't interpenetrate.
    const houseRadius=.5*Math.hypot(w+.7,d+1.5)+.4;
    // Huts must fully clear other huts/camp, but only their trunks matter for
    // trees: canopy overhanging a roof edge looks natural, a trunk through
    // the walls does not. Full-canopy checks would reject every hut in
    // forested areas.
    const clearOfHut=occupiedAreas.every(area=>{
      const r=area.kind==='tree'?area.radius*.45:area.radius;
      const pad=area.kind==='tree'?1.2:2.5;
      return Math.hypot(gx-area.x,gz-area.z)>=houseRadius+r+pad;
    });
    if(!clearOfHut)return null;
    const wall=mat(wallCols[(rnd()*wallCols.length)|0]);
    const roof=mat(roofCols[(rnd()*roofCols.length)|0]);
    const woodM=mat(wood,{roughness:.95});
    const stoneM=mat(stone,{roughness:1});
    const darkM=mat(dark,{roughness:.95});
    // Embed into slope so huts don't float on uneven terrain.
    const y0=y-0.4;
    add(cylG(1.5*sc,1.8*sc,.18,10),mat(0x9b865f,{roughness:1}),gx,y0+.09,gz,0,rot,0); // packed earth
    add(boxG(w+.35,.65,d+.35),stoneM,gx,y0+.1,gz,0,rot,0); // raised stone plinth
    add(boxG(w,wh,d),wall,gx,y0+.32+wh/2,gz,0,rot,0);
    const rh=0.9*sc, ov=0.34*sc, run=d/2+ov, slope=Math.hypot(run,rh), pitch=Math.atan2(rh,run);
    const cos=Math.cos(rot), sin=Math.sin(rot);
    const off=(lx,lz)=>[gx+lx*cos+lz*sin, gz-lx*sin+lz*cos];
    let [rx,rz]=off(0,run/2); add(boxG(w+.6,.1,slope),roof,rx,y0+.32+wh+rh/2,rz,pitch,rot,0);
    [rx,rz]=off(0,-run/2); add(boxG(w+.6,.1,slope),roof,rx,y0+.32+wh+rh/2,rz,-pitch,rot,0);
    [rx,rz]=off(0,0); add(boxG(w+.65,.1,.14),mat(0x6f4030),rx,y0+.32+wh+rh,rz,0,rot,0);
    [rx,rz]=off(0,d/2+.04); add(boxG(.68*sc,1.05*sc,.08),darkM,rx,y0+.32+.52*sc,rz,0,rot,0);
    [rx,rz]=off(0,d/2+.34); add(boxG(.95*sc,.12,.45*sc),stoneM,rx,y0+.1,rz,0,rot,0);
    for(const sx of [-1,1]){ [rx,rz]=off(sx*(w/2-.05), d/2-.05); add(boxG(.1,wh,.1),woodM,rx,y0+.32+wh/2,rz,0,rot,0); }
    [rx,rz]=off(0,d/2+.48); add(boxG(w*.72,.06,.75*sc),woodM,rx,y0+.32+wh*.72,rz,0,rot,0);
    if(rnd()<0.55){ [rx,rz]=off(w/2+0.9,(rnd()-.5)*d*0.5); add(cylG(.08,.36,.78*sc,7),mat(0xc9ab5f,{roughness:1}),rx,y0+.4*sc,rz,0,rot,0); }
    if(rnd()<0.45){ [rx,rz]=off(-w/2-0.8,(rnd()-.5)*d); add(cylG(.04,.05,.85*sc,6),woodM,rx,y0+.42*sc,rz,0,rot,0); }
    // small hearth stone near some homes
    if(rnd()<0.35){ [rx,rz]=off(-w/2-1.2,0.2); add(boxG(.5,.18,.5),mat(0x7a7068,{roughness:1}),rx,y0+.09,rz,0,rot,0); }
    reserveArea(gx,gz,houseRadius,'hut');
    return {x:gx,z:gz,y:y0,rot,sc,w,d};
  };

  const villagers=[];
  // Place villagers on a ring OUTSIDE the hut walls — centred jitter hid most inside.
  const pushVillager=(h,gap,smin,smax)=>{
    const a=rnd()*Math.PI*2;
    const lx=Math.cos(a)*(h.w/2+gap),lz=Math.sin(a)*(h.d/2+gap);
    const cos=Math.cos(h.rot),sin=Math.sin(h.rot);
    villagers.push({x:h.x+lx*cos+lz*sin,z:h.z-lx*sin+lz*cos,rot:rnd()*Math.PI*2,s:smin+rnd()*(smax-smin)});
  };
  for(const cl of clusters){
    // Golden-angle spiral gives even spacing; jittered retries dodge trees/camps.
    for(let i=0;i<cl.count;i++){
      const baseA=cl.rot+i*2.39996;
      const baseR=cl.spread*(0.38+0.62*Math.sqrt(i/Math.max(1,cl.count-1)));
      let h=null;
      for(let attempt=0;attempt<40&&!h;attempt++){
        const wide=attempt>=20;
        const a=baseA+(rnd()-.5)*(wide?2.2:1.1), r=Math.max(2,baseR+(rnd()-.5)*(wide?7:3.2));
        h=placeHut(cl.cx+Math.cos(a)*r, cl.cz+Math.sin(a)*r, 1, cl.rot);
      }
      if(!h)continue;
      if(villagers.length < 42 && rnd() < 0.9)pushVillager(h,.9,.85,.97);
      if(villagers.length < 42 && rnd() < 0.5)pushVillager(h,1.5,.8,.9);
    }
  }
  const jungle=[[-80,-38],[98,-72],[-98,12],[58,38],[-42,-78],[112,12],[-112,-58],[88,58],[-62,60],[48,-88],[-28,72],[122,-32],[-125,5],[70,78]];
  for(const [gx,gz] of jungle){
    let h=null;
    for(let attempt=0;attempt<12&&!h;attempt++)
      h=placeHut(gx+(rnd()-.5)*5,gz+(rnd()-.5)*5,0.88,rnd()*Math.PI);
    if(h && villagers.length < 52 && rnd() < 0.9)pushVillager(h,.8,.82,.92);
    if(h && villagers.length < 52 && rnd() < 0.45)pushVillager(h,1.3,.8,.9);
  }

  // Villagers (simple standing civilians) near huts.
  for(const v of villagers){
    const y=terrainY(v.x,v.z)-0.18;
    const body=mat([0xd97842,0x5f7a46,0xc86b3a,0x8a6a4a,0x6f7f8f,0xc59a6a][(rnd()*6)|0],{roughness:.95});
    const skin=mat(0x8a5a3c,{roughness:.9});
    const turban=mat([0xe08a3a,0xf0a040,0xd46d3b,0xe6d8b5,0xd98a52][(rnd()*5)|0],{roughness:.95});
    const cloth=mat(0xe8dcc8,{roughness:1});
    add(boxG(.18*v.s,.45*v.s,.18*v.s),cloth,v.x-0.08*v.s,y+.225*v.s,v.z,0,v.rot,0);
    add(boxG(.18*v.s,.45*v.s,.18*v.s),cloth,v.x+0.08*v.s,y+.225*v.s,v.z,0,v.rot,0);
    add(boxG(.42*v.s,.55*v.s,.24*v.s),body,v.x,y+.45*v.s+.275*v.s,v.z,0,v.rot,0);
    add(boxG(.24*v.s,.26*v.s,.22*v.s),skin,v.x,y+1.02*v.s,v.z,0,v.rot,0);
    add(boxG(.28*v.s,.14*v.s,.26*v.s),turban,v.x,y+1.2*v.s,v.z,0,v.rot,0);
    if(rnd()<0.35) add(boxG(.18*v.s,.18*v.s,.18*v.s),mat(0x7a5a3a,{roughness:1}),v.x+0.28*v.s,y+.55*v.s,v.z+0.05*v.s,0,v.rot,0);
    if(rnd()<0.2) add(cylG(.03,.03,.7*v.s,5),mat(0x6b4a30,{roughness:.95}),v.x-0.24*v.s,y+.55*v.s,v.z,0.2,v.rot,0); // staff
  }

  // Visual threat: hostile scouts lurking near villages (enemy will attack village).
  const ambush=[[-70,-52,0.4],[-62,-58,-0.6],[108,-64,2.2],[60,46,-1.2],[-92,26,0.9],[32,64,-0.3],[-22,-74,1.7],[118,28,1.1],[-118,-10,-0.8]];
  for(const [gx,gz,rot] of ambush){
    const wx=gx+ox,wz=gz+oz;
    if(nearPlateau(wx,wz)) continue;
    const y=terrainY(gx,gz)-0.18;
    const s=0.92;
    const dark=mat(0x5a3a2a,{roughness:.95});
    const skin=mat(0x7a5238,{roughness:.9});
    const cloth=mat(0x6b5a48,{roughness:1});
    const metal=mat(0x9a9a96,{roughness:.5,metalness:.35});
    const woodM2=mat(0x6b4a30,{roughness:.95});
    add(boxG(.18*s,.45*s,.18*s),cloth,gx-0.08*s,y+.225*s,gz,0,rot,0);
    add(boxG(.18*s,.45*s,.18*s),cloth,gx+0.08*s,y+.225*s,gz,0,rot,0);
    add(boxG(.42*s,.55*s,.24*s),dark,gx,y+.72*s,gz,0,rot,0);
    add(boxG(.24*s,.26*s,.22*s),skin,gx,y+1.02*s,gz,0,rot,0);
    add(boxG(.28*s,.12*s,.26*s),mat(0x7a3f2f,{roughness:.95}),gx,y+1.19*s,gz,0,rot,0);
    add(cylG(.03,.03,1.7*s,6),woodM2,gx+0.24*s,y+.95*s,gz+0.05*s,0.12,rot,0);
    add(boxG(.06*s,.28*s,.02*s),metal,gx+0.24*s,y+1.82*s,gz+0.05*s,0.12,rot,0);
  }

  for(const [material,parts] of batches){
    const merged=mergeGeometries(parts,false);
    if(merged){
      const m=new THREE.Mesh(merged,material);
      m.name='village'; // stripped from remote-fort cache copies (heights are chapter-local)
      m.castShadow=true;m.receiveShadow=true;fort.add(m);
    }
    parts.forEach(g=>g.dispose());
  }
}

function cacheForts(){
  for(let ch=0;ch<3;ch++){
    buildFort(ch);
    const group=new THREE.Group();
    group.add(copyStatic(fort),copyStatic(travelRoad),peripheralTrees());
    // Village huts/foundation stones are grounded for their own chapter only;
    // never render them in offset remote copies.
    const strip=[];
    group.traverse(o=>{if(o.name==='village'||o.name==='foundation')strip.push(o)});
    strip.forEach(o=>o.parent?.remove(o));
    if(ch===0)group.add(copyStatic(mainRoad),copyStatic(courtyard));
    for(const crop of cropGroups)group.add(copyStatic(crop));
    fortCache.push({group,outline:mapOutline.map(p=>p.slice()),
      walls:walls.map(w=>({...w})),solids:cameraSolids.map(s=>({...s}))});
  }
}
function showOtherForts(ch){
  for(const f of remoteFlags)f.mesh.geometry.dispose();
  remoteFlags=[];
  remoteLayer.clear();
  const [ox,oz]=origins[ch];
  for(let i=0;i<3;i++){
    if(i===ch)continue;
    const dx=origins[i][0]-ox,dz=origins[i][1]-oz;
    const group=fortCache[i].group.clone(true);
    group.position.set(dx,0,dz);
    group.traverse(o=>{
      if(o.name==='fort-flag'){
        o.geometry=o.geometry.clone();
        if(securedForts.has(i))marathaFlag(o);
        remoteFlags.push({mesh:o,base:o.geometry.attributes.position.array.slice()});
      }
    });
    remoteLayer.add(group);
    for(const w of fortCache[i].walls){
      const v={...w};
      if(v.cx!==undefined){v.cx+=dx;v.cz+=dz}
      else if(v.ax!==undefined){v.ax+=dx;v.bx+=dx;v.az+=dz;v.bz+=dz}
      else{v.x+=dx;v.z+=dz}
      walls.push(v);
    }
    for(const s of fortCache[i].solids)cameraSolids.push({...s,x:s.x+dx,z:s.z+dz});
  }
  if(connectingRoad){
    scene.remove(connectingRoad);
    connectingRoad.traverse(o=>{if(o.geometry)o.geometry.dispose()});
  }
  connectingRoad=new THREE.Group();scene.add(connectingRoad);
  const camps=worlds.map((w,i)=>[w.camp[0]+origins[i][0]-ox,w.camp[1]+origins[i][1]-oz]);
  path([camps[0],[-62-ox,48-oz],camps[1]],1.25,0xa79367,connectingRoad);
  path([camps[1],[40-ox,12-oz],[84-ox,-35-oz],camps[2]],1.25,0xa79367,connectingRoad);
}

// Instanced trees and grass, with a gentle wind in the grass vertex shader.
function instances(geometry,material,transforms,cast=false){
  const m=new THREE.InstancedMesh(geometry,material,transforms.length);
  const dummy=new THREE.Object3D();
  transforms.forEach((t,i)=>{
    dummy.position.set(t.x,t.y,t.z);dummy.rotation.set(0,t.a||0,0);
    dummy.scale.set(...(t.s||[1,1,1]));dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);
    if(t.c!==undefined)m.setColorAt(i,new THREE.Color(t.c));
  });
  m.castShadow=cast;m.receiveShadow=true;m.matrixAutoUpdate=false;scene.add(m);return m;
}
const trunks=[],leaves=[];
function nearTravel(x,z){
  return worlds.some(w=>{
    const route=[w.camp,...w.route,w.arrival];
    return route.some(([ax,az],i)=>{
      if(i===0)return Math.hypot(x-ax,z-az)<14;
      const [bx,bz]=route[i-1],dx=ax-bx,dz=az-bz;
      const t=Math.max(0,Math.min(1,((x-bx)*dx+(z-bz)*dz)/(dx*dx+dz*dz)));
      return Math.hypot(x-bx-t*dx,z-bz-t*dz)<4;
    })||w.fields.some(([a,b])=>Math.hypot(x-a,z-b)<5);
  });
}
for(let i=0;i<410;i++){
  const x=(rand()-.5)*100,z=(rand()-.5)*100;
  if(Math.abs(x)>23||z< -43||z>39)continue;
  if(Math.abs(x)<20&&z> -43&&z<31)continue;
  const h=.7+rand()*.8,a=rand()*6.28;
  // Reserve in scene coords (where these trees render in every chapter) so
  // village huts keep clear of the canopy.
  const treeR=1.7*h;
  if(!canPlace(x,z,treeR,.8))continue;
  reserveArea(x,z,treeR,'tree');
  trunks.push({x,y:0,z,a,s:[h,h,h]});
  for(let j=0;j<3;j++){
    const angle=a+j*2.1;
    leaves.push({x:x+Math.cos(angle)*h*.55,y:(1.7+j*.48)*h,z:z+Math.sin(angle)*h*.55,
      a:angle,s:[h*(1.25-j*.18),h*(1.4-j*.15),h*(1.2-j*.15)],
      c:[0x57783a,0x6f8a42,0x84974b][Math.floor(rand()*3)]});
  }
}
for(let i=0;i<700;i++){
  const x=(rand()-.5)*80,z=rand()*112-61;
  if(Math.abs(x)<23&&z> -43&&z<39||nearTravel(x,z))continue;
  const h=.85+rand()*1.1,a=rand()*6.28;
  const treeR=1.7*h;
  if(!canPlace(x,z,treeR,.8))continue;
  reserveArea(x,z,treeR,'tree');
  trunks.push({x,y:0,z,a,s:[h,h,h]});
  for(let j=0;j<3;j++){
    const angle=a+j*2.1;
    leaves.push({x:x+Math.cos(angle)*h*.55,y:(1.7+j*.48)*h,z:z+Math.sin(angle)*h*.55,
      a:angle,s:[h*(1.25-j*.18),h*(1.4-j*.15),h*(1.2-j*.15)],
      c:[0x57783a,0x6f8a42,0x84974b][Math.floor(rand()*3)]});
  }
}
instances(new THREE.CylinderGeometry(.10,.18,2,6),mat(0x725337),trunks.map(t=>({...t,y:t.s[1]})),true);
instances(new THREE.IcosahedronGeometry(1,0),mat(0xffffff),leaves,true);
const blades=[];
for(let i=0;i<4;i++){
  const a=i*1.57,dx=Math.cos(a)*.13,dz=Math.sin(a)*.13;
  blades.push(-dz,0,dx,dz,0,-dx,dx*1.9,.55+i*.05,dz*1.9);
}
const grassGeo=new THREE.BufferGeometry();
grassGeo.setAttribute('position',new THREE.Float32BufferAttribute(blades,3));grassGeo.computeVertexNormals();
const wind={value:0};
const grassMat=new THREE.MeshStandardMaterial({color:0xffffff,side:THREE.DoubleSide,flatShading:true,roughness:1});
grassMat.onBeforeCompile=s=>{
  s.uniforms.uTime=wind;
  s.vertexShader='uniform float uTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    float gust=sin(uTime*1.8+instanceMatrix[3].x*.42+instanceMatrix[3].z*.31);
    transformed.x += gust * position.y * .23;
  `);
};
const tufts=[];
for(let i=0;i<9000;i++){
  const x=(rand()-.5)*46,z=rand()*82-43;
  if(Math.abs(x)<19&&z< -8)continue;
  if(Math.abs(x-Math.sin(z*.12)*1.3)<2.7)continue;
  if(x<2&&x> -16&&z>2&&z<9)continue;
  if(x> -12&&x<1&&z>12&&z<16)continue;
  const h=.38+rand()*.65;
  tufts.push({x,y:.01,z,a:rand()*6.28,s:[h,h,h],c:[0x829b45,0x668838,0x9aa54d,0x718e3e][Math.floor(rand()*4)]});
}
for(let i=0;i<7000;i++){
  const x=(rand()-.5)*94,z=rand()*120-65;
  if(Math.abs(x)<23&&z> -43&&z<39||nearTravel(x,z))continue;
  const h=.38+rand()*.65;
  tufts.push({x,y:.01,z,a:rand()*6.28,s:[h,h,h],c:[0x829b45,0x668838,0x9aa54d,0x718e3e][Math.floor(rand()*4)]});
}
// Spatial batches let Three.js cull distant grass on the expanded maps.
const grassTiles=new Map();
for(const tuft of tufts){
  const key=Math.floor(tuft.x/60)+','+Math.floor(tuft.z/60);
  if(!grassTiles.has(key))grassTiles.set(key,[]);
  grassTiles.get(key).push(tuft);
}
for(const tile of grassTiles.values())instances(grassGeo,grassMat,tile);

// Forested rolling hills with broadleaf canopies, tall conifers and bamboo groves.
const hillEdge=(x,z)=>Math.max(Math.abs(x)-52,z-44,-68-z,0);
const nearPlateau=(x,z)=>fortPlateaus.some(([fx,fz])=>Math.hypot(x-fx,z-fz)<32);
const hillTrunks=[],hillLeaves=[],hillPines=[],hillBamboo=[],hillBambooLeaves=[];
const hillGreens=[0x4c7139,0x5f8441,0x73914a,0x8aa054,0x5b7c43];
const pineGreens=[0x3d6138,0x49703f,0x587e47];
for(let i=0;i<820;i++){
  const x=(rand()-.5)*470,z=(rand()-.5)*470,d=hillEdge(x,z);
  if(d<9||Math.hypot(x,z)>265||nearPlateau(x,z))continue;
  const y=terrainY(x,z),h=1+rand()*1.7,a=rand()*6.28,kind=rand();
  // Reserve the canopy footprint (global coords) so huts keep clear of trees.
  const treeR=1.6*h;
  if(!canPlace(x,z,treeR,.8))continue;
  reserveArea(x,z,treeR,'tree');
  if(kind<.56){
    hillTrunks.push({x,y:y+h*.9,z,a,s:[h*.55,h*1.8,h*.55]});
    for(let j=0;j<2;j++){
      const ang=a+j*2.4,rr=h*.52;
      hillLeaves.push({x:x+Math.cos(ang)*rr,y:y+(1.95+j*.42)*h,z:z+Math.sin(ang)*rr,
        a:ang,s:[h*1.2,h*1.3,h*1.15],
        c:hillGreens[Math.floor(rand()*hillGreens.length)]});
    }
  }else if(kind<.84){
    hillTrunks.push({x,y:y+h*.8,z,a,s:[h*.45,h*1.6,h*.45]});
    for(let j=0;j<2;j++)
      hillPines.push({x,y:y+(1.2+j*.95)*h,z,a:a+j*.5,
        s:[h*(1.15-j*.28),h*(1.1-j*.15),h*(1.15-j*.28)],
        c:pineGreens[Math.floor(rand()*pineGreens.length)]});
  }else{
    for(let j=0;j<2;j++){
      const bx=x+(rand()-.5)*1.4,bz=z+(rand()-.5)*1.4,bh=h*(.9+rand()*.5);
      hillBamboo.push({x:bx,y:y+bh*1.2,z:bz,a:rand()*6.28,s:[1,bh*2.4,1]});
      hillBambooLeaves.push({x:bx,y:y+bh*2.25,z:bz,a:rand()*6.28,s:[.65,bh*.6,.65],
        c:hillGreens[Math.floor(rand()*hillGreens.length)]});
    }
  }
}
instances(new THREE.CylinderGeometry(.11,.18,1,6),mat(0x6d5237),hillTrunks);
instances(new THREE.IcosahedronGeometry(1,0),mat(0xffffff),hillLeaves);
instances(new THREE.ConeGeometry(1,1,7),mat(0xffffff),hillPines);
instances(new THREE.CylinderGeometry(.045,.055,1,5),mat(0x88a259),hillBamboo);
instances(new THREE.ConeGeometry(1,1,5),mat(0xffffff),hillBambooLeaves);
const hillGrass=new Map();
for(let i=0;i<2600;i++){
  const x=(rand()-.5)*440,z=(rand()-.5)*440;
  if(hillEdge(x,z)<5||Math.hypot(x,z)>225||nearPlateau(x,z))continue;
  const key=Math.floor(x/90)+','+Math.floor(z/90);
  if(!hillGrass.has(key))hillGrass.set(key,[]);
  const h=.45+rand()*.8;
  hillGrass.get(key).push({x,y:terrainY(x,z)+.01,z,a:rand()*6.28,s:[h,h,h],
    c:[0x829b45,0x668838,0x9aa54d,0x718e3e][Math.floor(rand()*4)]});
}
for(const tile of hillGrass.values())instances(grassGeo,grassMat,tile);

// Vegetation between the forts stays in geographic coordinates during travel.
sharedTerrain=new THREE.Group();scene.add(sharedTerrain);
{
  let n=93471;
  const random=()=>{n=(n*1664525+1013904223)>>>0;return n/4294967296};
  const tiles=new Map(),dummy=new THREE.Object3D();
  const colors=[0x829b45,0x668838,0x9aa54d,0x718e3e].map(c=>new THREE.Color(c));
  const campLocations=worlds.map((w,i)=>V(w.camp[0]+origins[i][0],0,w.camp[1]+origins[i][1]));
  const roadSamples=[
    [campLocations[0],V(-62,0,48),campLocations[1]],
    [campLocations[1],V(40,0,12),V(84,0,-35),campLocations[2]]
  ].flatMap(points=>new THREE.CatmullRomCurve3(points).getPoints(90));
  for(let i=0;i<8500;i++){
    const x=geographicBounds.minX+random()*(geographicBounds.maxX-geographicBounds.minX);
    const z=geographicBounds.minZ+random()*(geographicBounds.maxZ-geographicBounds.minZ);
    if(origins.some(([ox,oz])=>Math.hypot(x-ox,z-oz+14)<37))continue;
    if(worlds.some((w,j)=>Math.hypot(x-origins[j][0]-w.camp[0],z-origins[j][1]-w.camp[1])<13))continue;
    if(roadSamples.some(p=>(p.x-x)**2+(p.z-z)**2<7))continue;
    const key=Math.floor(x/72)+','+Math.floor(z/72);
    if(!tiles.has(key))tiles.set(key,[]);
    tiles.get(key).push([x,z,.35+random()*.6,random()*6.28,Math.floor(random()*4)]);
  }
  for(const tile of tiles.values()){
    const m=new THREE.InstancedMesh(grassGeo,grassMat,tile.length);
    tile.forEach(([x,z,h,a,c],i)=>{
      dummy.position.set(x,.01,z);dummy.rotation.y=a;dummy.scale.setScalar(h);
      dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);m.setColorAt(i,colors[c]);
    });
    sharedTerrain.add(m);
  }
}
const rocks=[];
for(let i=0;i<180;i++){
  const x=(rand()-.5)*45,z=rand()*80-41;
  if(Math.abs(x)<19&&z< -8||Math.abs(x)<4||x<2&&x> -16&&z>2&&z<17)continue;
  const r=.1+rand()*.5;
  rocks.push({x,y:r*.15,z,a:rand()*6.28,s:[r*1.4,r*.6,r],c:0x88836b});
}
instances(new THREE.DodecahedronGeometry(1,0),mat(0xffffff),rocks,true);
const flowerStems=[],petals=[];
for(let i=0;i<360;i++){
  const x=(rand()-.5)*43,z=rand()*43-6;
  if(Math.abs(x)<4||x<3&&x> -17&&z>2&&z<9||x<1&&x> -12&&z>12&&z<16)continue;
  const h=.42+rand()*.25;
  flowerStems.push({x,y:h/2,z,s:[1,h,1]});
  const color=rand()<.55?0xf0b84d:0xd99599;
  petals.push({x,y:h,z,s:[.13,.075,.13],a:rand()*6,c:color});
}
instances(new THREE.CylinderGeometry(.018,.025,1,4),mat(0x6e873e),flowerStems);
instances(new THREE.IcosahedronGeometry(1,0),mat(0xffffff),petals);

const flyers=[];
const wingGeo=new THREE.BufferGeometry();
wingGeo.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,.38,.08,-.16,.28,0,.16],3));
wingGeo.computeVertexNormals();
const wingMat=mat(0xe8a044,{side:THREE.DoubleSide});
for(let i=0;i<12;i++){
  const root=new THREE.Group(),left=new THREE.Mesh(wingGeo,wingMat),right=new THREE.Mesh(wingGeo,wingMat);
  right.scale.x=-1;root.add(left,right);scene.add(root);
  flyers.push({root,left,right,x:(rand()-.5)*36,z:rand()*31-5,phase:rand()*6.28});
}

// Cloud banks and drifting motes add movement at different depths.
const clouds=new THREE.Group();scene.add(clouds);
const cloudMat=new THREE.MeshBasicMaterial({color:0xfff1dc,transparent:true,opacity:.62,depthWrite:false,fog:true});
const cloudGeo=new THREE.IcosahedronGeometry(1,1);
const cloudDummy=new THREE.Object3D(),cloudPuffs=[];
for(let i=0;i<22;i++){
  const a=rand()*6.28,r=75+rand()*175,x=Math.cos(a)*r,z=Math.sin(a)*r,y=22+rand()*46;
  for(let j=0;j<3;j++)
    cloudPuffs.push({x:x+j*5,y:y+rand()*2,z:z+rand()*4,sx:7+rand()*10,sy:1+rand()*2.4,sz:4+rand()*6});
}
const cloudMesh=new THREE.InstancedMesh(cloudGeo,cloudMat,cloudPuffs.length);
cloudPuffs.forEach((p,i)=>{
  cloudDummy.position.set(p.x,p.y,p.z);cloudDummy.scale.set(p.sx,p.sy,p.sz);
  cloudDummy.updateMatrix();cloudMesh.setMatrixAt(i,cloudDummy.matrix);
});
cloudMesh.frustumCulled=false;clouds.add(cloudMesh);
const moteCount=180,moteGeo=new THREE.BufferGeometry(),motePos=[];
for(let i=0;i<moteCount;i++)motePos.push((rand()-.5)*48,rand()*6,(rand()-.5)*80);
moteGeo.setAttribute('position',new THREE.Float32BufferAttribute(motePos,3));
const motes=new THREE.Points(moteGeo,new THREE.PointsMaterial({color:0xffdb8a,size:.065,transparent:true,opacity:.75,depthWrite:false}));
scene.add(motes);

// Painted mist sheets drift across the valleys beyond the playable ridge.
const mistCanvas=document.createElement('canvas');mistCanvas.width=256;mistCanvas.height=64;
const mistCtx=mistCanvas.getContext('2d'),mistGrad=mistCtx.createRadialGradient(128,32,0,128,32,125);
mistGrad.addColorStop(0,'rgba(240,222,190,.55)');mistGrad.addColorStop(1,'rgba(240,222,190,0)');
mistCtx.fillStyle=mistGrad;mistCtx.fillRect(0,0,256,64);
const mistTex=new THREE.CanvasTexture(mistCanvas);mistTex.colorSpace=THREE.SRGBColorSpace;
const mistMat=new THREE.SpriteMaterial({map:mistTex,transparent:true,opacity:.38,depthWrite:false});
const mist=[];
for(let i=0;i<12;i++){
  const a=i/12*Math.PI*2,r=43+rand()*35;
  const m=new THREE.Sprite(mistMat),x=Math.cos(a)*r,z=Math.sin(a)*r;
  m.position.set(x,-5+rand()*8,z);m.scale.set(20+rand()*23,2+rand()*3,1);
  scene.add(m);mist.push({m,x});
}
const ripples=[];
function harvestEffect(x,z){
  const group=new THREE.Group();group.position.set(x,.12,z);scene.add(group);
  const material=new THREE.MeshBasicMaterial({color:0xffdf83,transparent:true,opacity:.9,side:THREE.DoubleSide,depthWrite:false});
  const ring=new THREE.Mesh(new THREE.RingGeometry(.9,1,40),material);
  ring.rotation.x=-Math.PI/2;group.add(ring);
  ripples.push({group,material,start:performance.now()});
}
function chapterCard(n){
  const card=el('chapterCard');
  el('cardNumber').textContent='CHAPTER '+(n+1);
  el('cardTitle').textContent=chapters[n].name;
  el('cardSubtitle').textContent=chapters[n].subtitle.split(' · ').slice(1).join(' · ');
  card.classList.remove('play');void card.offsetWidth;card.classList.add('play');
  sound.event('chapter');
}

// Detailed procedural Mavala warrior, inspired by period Maratha sculpture.
// Parts are collected per colour and merged so the figure stays lightweight.
const smooth={flatShading:false,roughness:.76};
const geoCache=new Map();
function cachedGeo(key,make){
  if(!geoCache.has(key))geoCache.set(key,make());
  return geoCache.get(key);
}
const _sculptDummy=new THREE.Object3D();
const sculptMats=new Map();
function sculptMat(opts){
  const key=JSON.stringify(opts);
  if(!sculptMats.has(key))sculptMats.set(key,new THREE.MeshStandardMaterial({
    vertexColors:true,roughness:opts.roughness??.85,metalness:opts.metalness??0,
    flatShading:opts.flatShading??false}));
  return sculptMats.get(key);
}
function sculptor(){
  const buckets=new Map();
  const add=(color,geo,x=0,y=0,z=0,rx=0,ry=0,rz=0,sx=1,sy=1,sz=1,opts=smooth)=>{
    // Bucket by material options only; colour is baked as a vertex attribute
    // so a whole figure part becomes one draw call per option set.
    const key=JSON.stringify(opts);
    const g=geo.clone();
    _sculptDummy.position.set(x,y,z);_sculptDummy.rotation.set(rx,ry,rz);
    _sculptDummy.scale.set(sx,sy,sz);_sculptDummy.updateMatrix();
    g.applyMatrix4(_sculptDummy.matrix);
    const c=new THREE.Color(color),n=g.attributes.position.count;
    const cols=new Float32Array(n*3);
    for(let i=0;i<n;i++){cols[i*3]=c.r;cols[i*3+1]=c.g;cols[i*3+2]=c.b}
    g.setAttribute('color',new THREE.BufferAttribute(cols,3));
    if(!buckets.has(key))buckets.set(key,{opts,geos:[]});
    buckets.get(key).geos.push(g);
  };
  const lathe=(color,points,seg,x,y,z,rx=0,ry=0,rz=0,sx=1,sy=1,sz=1,opts=smooth)=>
    add(color,new THREE.LatheGeometry(points.map(([r,h])=>new THREE.Vector2(r,h)),seg),x,y,z,rx,ry,rz,sx,sy,sz,opts);
  const torus=(color,r,tube,seg,x,y,z,rx=Math.PI/2,ry=0,rz=0,sx=1,sy=1,sz=1,opts=smooth)=>
    add(color,new THREE.TorusGeometry(r,tube,6,seg),x,y,z,rx,ry,rz,sx,sy,sz,opts);
  const box=(color,w,h,d,x,y,z,rx=0,ry=0,rz=0,sx=1,sy=1,sz=1,opts=smooth)=>
    add(color,new THREE.BoxGeometry(w,h,d),x,y,z,rx,ry,rz,sx,sy,sz,opts);
  const ball=(color,r,seg,x,y,z,rx=0,ry=0,rz=0,sx=1,sy=1,sz=1,opts=smooth)=>
    add(color,new THREE.SphereGeometry(r,seg,Math.max(6,seg>>1)),x,y,z,rx,ry,rz,sx,sy,sz,opts);
  const cyl=(color,r1,r2,h,seg,x,y,z,rx=0,ry=0,rz=0,sx=1,sy=1,sz=1,opts=smooth)=>
    add(color,new THREE.CylinderGeometry(r1,r2,h,seg),x,y,z,rx,ry,rz,sx,sy,sz,opts);
  const flush=parent=>{
    for(const {opts,geos} of buckets.values()){
      const merged=geos.length===1?geos[0]:mergeGeometries(geos,false);
      if(!merged)continue;
      const m=new THREE.Mesh(merged,sculptMat(opts));
      m.castShadow=true;m.receiveShadow=true;parent.add(m);
      if(geos.length>1)geos.forEach(g=>g.dispose());
    }
    buckets.clear();
  };
  return {add,lathe,torus,box,ball,cyl,flush};
}
// Maratha pheta: wrapped folds, broad front pleat, gold band, back tail and kalgi.
function pheta(s,y,turban,trim,plume,fine=true,x=0,z=0){
  s.lathe(turban,[[.19,-.06],[.235,-.02],[.245,.06],[.225,.14],[.17,.19],[.03,.21]],fine?14:9,x,y,z);
  for(let i=0;i<(fine?4:2);i++){
    s.torus(turban,.205+i*.007,.035,fine?14:9,x,y-.01+i*.045,z,
      Math.PI/2+(i%2?.1:-.1),0,(i-1.5)*.085,1,1,1);
  }
  for(let i=0;i<(fine?3:1);i++)
    s.box(turban,.19,.075,.055,x,y+.015-i*.042,z+.205-i*.012,-.12+i*.08,0,0);
  s.torus(trim,.218,.014,fine?14:9,x,y+.055,z,Math.PI/2,.12,-.08);
  s.box(turban,.12,.27,.045,x,y-.15,z-.19,.32,0,0);
  if(fine)s.box(turban,.09,.22,.035,x-.05,y-.17,z-.17,.36,.2,.1);
  if(plume){
    s.cyl(0xc94b2b,.012,.045,.2,7,x,y+.27,z-.02,-.28,0,0);
    s.ball(0xf2d79b,.032,7,x,y+.36,z-.06,0,0,0,.5,1.3);
  }
}
// Sculpted head with nose, brows, eyes, moustache, ears and tilak.
function face(s,hero,skin,hair,fine=true){
  s.cyl(skin,.075,.09,.15,fine?10:7,0,1.44,0);
  s.ball(skin,.185,fine?14:9,0,1.61,0,0,0,0,1,1.13,1.03);
  s.ball(skin,.125,fine?10:7,0,1.49,.045,0,0,0,1,.85,1.05);
  s.cyl(skin,.028,.018,.075,6,0,1.585,.185,.22,0,0);
  for(const side of [-1,1]){
    if(fine){
      s.ball(hair,.032,8,side*.072,1.642,.166,0,0,-side*.22,1.6,.35,.6);
      s.ball(0x271b15,.017,7,side*.07,1.615,.178,0,0,0,1,.75,.65);
      s.ball(skin,.038,8,side*.185,1.59,-.01,0,0,side*.2,.55,1,1);
      if(hero)s.torus(0xe9b95a,.024,.008,8,side*.19,1.555,-.01,0,Math.PI/2,0);
    }
    // Curled moustache: two tapered swept wings.
    s.cyl(hair,.016,.006,.13,6,side*.078,1.518,.18,0,0,-side*1.15);
    if(fine)s.cyl(hair,.009,.004,.07,6,side*.145,1.53,.165,0,0,-side*.45);
  }
  if(hero){
    s.box(0xd9482f,.018,.065,.012,0,1.695,.178,-.1,0,0);
    s.box(0xd9482f,.048,.014,.012,0,1.715,.178);
    s.box(hair,.055,.04,.03,0,1.475,.145);
  }
}
function character(hero,fine=hero){
  const root=new THREE.Group();scene.add(root);
  const body=new THREE.Group();root.add(body);
  const skin=hero?0xb98059:0xb07a55,hair=0x2c1d16;
  const cloth=hero?0xd98a30:0xa38a60;
  const turban=hero?0xe5a03c:0xc1a06c,trim=hero?0xf0c46a:0x9b7d4f;
  const dhoti=hero?0xe8d8b8:0xd8c6a4,red=0x9c4b2c,gold=0xe5b85c;
  const s=sculptor();
  // Pleated dhoti with kumkum border and angarkha coat with flared hem.
  s.lathe(dhoti,[[.19,.32],[.215,.42],[.225,.62],[.245,.82],[.255,.94]],fine?14:9,0,0,0);
  if(fine)for(let i=0;i<10;i++){
    const a=i*Math.PI/5;
    s.cyl(dhoti,.028,.035,.56,5,Math.sin(a)*.228,.62,Math.cos(a)*.228,0,a,0);
  }
  s.torus(red,.235,.022,fine?16:10,0,.36,0);
  if(fine)s.torus(gold,.238,.008,16,0,.395,0);
  s.lathe(cloth,[[.27,.86],[.275,.96],[.245,1.08],[.275,1.24],[.295,1.35],[.22,1.42]],fine?16:10,0,0,0);
  s.torus(red,.272,.014,fine?16:10,0,.9,0);
  if(fine){
    s.torus(gold,.115,.018,12,0,1.4,.035,Math.PI/2-.28,0,0,.95,1,.7);
    s.box(cloth,.075,.42,.025,0,1.17,.265,-.06,0,0);
    for(let i=0;i<3;i++)s.ball(gold,.014,7,0,1.04+i*.11,.28);
    s.torus(gold,.12,.012,12,0,1.38,0);
  }
  s.box(hero?0xe5a03c:0xc2a87e,.44,.085,.4,0,1.36,0,0,0,0);
  s.torus(red,.252,.04,fine?16:10,0,1.0,0);
  s.box(red,.095,.58,.05,-.05,1.16,.245,.08,0,.42);
  if(fine){
    s.box(red,.12,.42,.045,-.24,.75,.14,.12,0,-.12);
    s.box(gold,.025,.42,.05,-.3,.75,.14,.12,0,-.12);
  }
  face(s,hero,skin,hair,fine);
  pheta(s,1.76,turban,trim,hero,fine);
  // Round dhal shield, bhala spear and curved talwar for the hero.
  if(hero){
    s.lathe(0x6b442c,[[0,-.045],[.13,-.04],[.22,-.015],[.245,.02]],16,-.44,1.06,.14,0,0,-.24);
    s.torus(gold,.235,.022,16,-.44,1.06,.14,0,-.24,0);
    s.ball(gold,.075,10,-.47,1.06,.19,0,-.24,0,.25,1,.25);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      s.ball(gold,.014,6,-.44+Math.cos(a)*.2,1.06+Math.sin(a)*.2,.16);
    }
    s.cyl(0x6b4a2e,.025,.027,1.85,7,.43,.92,.14);
    s.lathe(0xc4ccd2,[[0,.0],[.045,.04],[.062,.13],[.03,.23],[0,.28]],8,.43,1.85,.14);
    s.torus(gold,.032,.012,8,.43,1.82,.14,Math.PI/2,0,0);
    s.box(0xd98a30,.02,.2,.11,.43,1.72,.14);
    const sabre=new THREE.CatmullRomCurve3([
      new THREE.Vector3(-.34,.99,.05),new THREE.Vector3(-.4,.9,.19),
      new THREE.Vector3(-.44,.78,.28),new THREE.Vector3(-.41,.68,.25)]);
    s.add(0xbfc7cd,new THREE.TubeGeometry(sabre,10,.018,5,false));
    s.cyl(0x5a3b26,.03,.028,.24,6,-.33,1.03,.03,.35,0,.4);
  }
  s.flush(body);
  const legs=[],arms=[];
  for(const side of [-1,1]){
    const leg=new THREE.Group();leg.position.set(side*.14,.76,0);body.add(leg);
    const ls=sculptor();
    ls.cyl(dhoti,.12,.095,.28,fine?9:6,0,-.14,0);
    ls.cyl(skin,.075,.068,.35,fine?9:6,0,-.42,0);
    if(fine){
      ls.cyl(0xe4d6bd,.08,.075,.28,9,0,-.45,0);
      for(let i=0;i<3;i++)ls.torus(0xd2bfa1,.078,.009,9,0,-.34-i*.09,0);
      ls.cyl(gold,.012,.012,.1,6,0,-.615,.09,Math.PI/2,0,0);
    }
    ls.ball(0x5a3b26,.09,8,0,-.64,.025,0,0,0,1,.7,1.55);
    ls.flush(leg);legs.push(leg);
    const arm=new THREE.Group();arm.position.set(side*.32,1.34,0);body.add(arm);
    const as=sculptor();
    as.ball(cloth,.1,fine?9:6,0,-.045,0,0,0,0,1,.9,1);
    as.cyl(cloth,.095,.082,.25,fine?9:6,0,-.17,0);
    if(fine){
      as.torus(gold,.09,.014,10,0,-.27,0);
      as.torus(gold,.07,.015,10,0,-.19,0);
      as.torus(gold,.062,.011,10,0,-.55,0);
    }
    as.cyl(skin,.066,.058,.32,fine?9:6,0,-.42,0);
    as.ball(skin,.068,8,0,-.62,.01,0,0,0,1,1.15,.9);
    as.flush(arm);arm.rotation.z=side*.1;arms.push(arm);
  }
  const capeGeo=new THREE.PlaneGeometry(.56,.83,4,6);
  const cape=mesh(body,capeGeo,hero?0xc77a27:0x80694c,0,1.02,-.28,{side:THREE.DoubleSide});
  cape.rotation.x=.15;
  return {root,body,legs,arms,cape};
}
const hero=character(true),npc=character(false);

// Mounted Mavalas follow the courtyard loop with articulated legs and tails.
const ovalGeo=new THREE.SphereGeometry(1,10,8);
function oval(parent,x,y,z,sx,sy,sz,color){
  const m=mesh(parent,ovalGeo,color,x,y,z);m.scale.set(sx,sy,sz);return m;
}
function mountedMavala(coat,cloth){
  const root=new THREE.Group(),body=new THREE.Group(),legs=[];
  scene.add(root);root.add(body);
  oval(body,0,1.12,0,.34,.44,.78,coat);
  const neck=oval(body,0,1.43,.57,.22,.52,.25,coat);neck.rotation.x=.5;
  const head=oval(body,0,1.72,.82,.2,.28,.25,coat);head.rotation.x=-.3;
  oval(body,0,1.61,1.02,.16,.17,.22,coat);
  const mane=oval(body,0,1.53,.48,.09,.45,.15,0x463429);mane.rotation.x=.5;
  for(const side of [-1,1]){
    const ear=cone(body,side*.11,1.88,.78,.025,.065,.23,coat,5);ear.rotation.z=-side*.13;
    oval(body,side*.18,1.75,.94,.025,.035,.035,0x2e2822);
    for(const z of [-.47,.47]){
      const leg=new THREE.Group();leg.position.set(side*.21,1.05,z);body.add(leg);
      cone(leg,0,-.89,0,.105,.07,.89,coat,7);
      oval(leg,0,-.96,.035,.095,.09,.14,0x493a30);
      legs.push(leg);
    }
  }
  const tail=new THREE.Group();tail.position.set(0,1.25,-.67);body.add(tail);
  const tuft=oval(tail,0,-.3,-.14,.105,.39,.11,0x463429);tuft.rotation.x=.3;
  // Decorated saddlecloth in kumkum red and saffron.
  oval(body,0,1.46,-.09,.4,.095,.46,0xb4492c);
  oval(body,0,1.5,-.09,.36,.05,.41,0xd98a30);
  // Seated Mavala: angarkha, white dhoti, patka and pheta turban.
  cone(body,0,1.56,-.08,.22,.29,.58,cloth,8);
  cone(body,0,1.64,-.08,.24,.24,.08,0x8e462b,8);
  const sash=block(body,0,1.89,.14,.07,.42,.05,0xa13f2b);sash.rotation.z=.45;
  oval(body,0,2.28,-.07,.17,.21,.17,0xb98059);
  block(body,0,2.3,.09,.035,.05,.02,0xd9482f);
  const ms=sculptor();
  pheta(ms,2.42,0xe3a34b,0xf2c66d,cloth===0xd98a30,false,0,-.07);
  for(const side of [-1,1])
    ms.cyl(0x2c1d16,.014,.006,.12,6,side*.065,2.19,.08,0,0,-side*1.15);
  ms.flush(body);
  for(const side of [-1,1]){
    const thigh=oval(body,side*.26,1.56,-.05,.12,.12,.33,0xe8d8b8);thigh.rotation.x=.3;
    cone(body,side*.34,1.15,.13,.08,.075,.37,0xe0c59c,7);
    oval(body,side*.34,1.13,.2,.085,.07,.16,0x624832);
    const arm=oval(body,side*.27,1.88,.08,.085,.25,.085,cloth);arm.rotation.x=-.6;
  }
  oval(body,-.4,1.88,-.12,.075,.22,.22,0x785337);
  oval(body,-.45,1.88,-.12,.05,.075,.075,0xe5b85c);
  // Bhala lance held forward with a small saffron pennant.
  const lance=new THREE.Group();lance.position.set(.38,1.85,.02);lance.rotation.x=1.02;
  body.add(lance);
  cone(lance,0,-.55,0,.026,.026,2.05,0x6b4a2e,5);
  cone(lance,0,1.5,0,.06,.005,.24,0xb9c0c4,5);
  block(lance,0,1.25,0,.02,.18,.11,0xd98a30);
  return {root,body,legs,tail};
}
const riders=[
  mountedMavala(0x916043,0xd98a30),
  mountedMavala(0x554033,0xc77a2e),
  mountedMavala(0xb49b78,0xe0a044)
];
// Mounted groups used only in the chapter encounter scenes.
const encounterRiders=[
  mountedMavala(0x916043,0xd98a30),
  mountedMavala(0x554033,0xc77a2e),
  mountedMavala(0xb49b78,0xe0a044),
  mountedMavala(0x705344,0x668ca0)
];
encounterRiders.forEach(r=>r.root.visible=false);
function animateEncounterRiders(t,active){
  encounterRiders.forEach((r,i)=>{
    r.root.visible=active;
    if(!active)return;
    const [cx,center]=battleSites[chapter];
    const side=i%2?1:-1, lane=Math.floor(i/2);
    const a=t*.65+i*1.8;
    r.root.position.set(cx+side*(7.5+lane*2)+Math.sin(a)*.8,0,center+Math.cos(a)*3);
    r.root.rotation.y=Math.atan2(Math.cos(a)*.8,-Math.sin(a)*3);
    r.body.position.y=Math.abs(Math.sin(t*5+i))*.045;
    r.legs.forEach((leg,j)=>leg.rotation.x=Math.sin(t*5+j*2.1+i)*.3);
    r.tail.rotation.z=Math.sin(t*2+i)*.15;
  });
}
const roamers=Array.from({length:5},()=>character(false,false));
const trainees=Array.from({length:3},()=>character(false,true));
const campers=Array.from({length:3},()=>character(false,false));
// Working villagers: farmers who hoe the fields and carry harvests to camp,
// plus villagers roaming between village, camp and fields.
const farmers=Array.from({length:3},()=>{
  const r=character(false,false);
  const bundle=mesh(r.body,cube,0xc9a95f,0,1.02,.34);
  bundle.scale.set(.36,.28,.24);bundle.visible=false;
  const hoe=new THREE.Group();hoe.position.set(0,-.1,.08);r.arms[1].add(hoe);
  const shaft=mesh(hoe,new THREE.CylinderGeometry(.022,.026,1.15,5),0x6b4a30,0,-.45,.12);
  shaft.rotation.x=.5;
  const blade=mesh(hoe,cube,0x9a9a96,0,-.92,.4);blade.scale.set(.16,.05,.2);
  return {...r,bundle,hoe,_px:0,_pz:0};
});
const villageRoamers=Array.from({length:3},()=>{const r=character(false,false);r._px=0;r._pz=0;return r});
// Animals: hero's dog, a village dog, and a grazing cow.
function makeDog(coat,dark){
  const root=new THREE.Group();scene.add(root);
  const bodyM=mesh(root,cube,coat,0,.42,0);bodyM.scale.set(.3,.32,.62);
  const chest=mesh(root,cube,coat,0,.46,.22);chest.scale.set(.34,.36,.3);
  const head=new THREE.Group();head.position.set(0,.58,.42);root.add(head);
  const skull=mesh(head,cube,coat,0,0,0);skull.scale.set(.26,.24,.26);
  const snout=mesh(head,cube,dark,0,-.03,.2);snout.scale.set(.15,.13,.2);
  const nose=mesh(head,cube,0x2c1d16,0,-.01,.31);nose.scale.set(.07,.06,.05);
  for(const sx of [-1,1]){
    const ear=mesh(head,cube,dark,sx*.1,.16,-.02);ear.scale.set(.07,.16,.05);ear.rotation.z=sx*.25;
    const eye=mesh(head,cube,0x1c130e,sx*.08,.03,.13);eye.scale.set(.035,.035,.02);
  }
  const tail=new THREE.Group();tail.position.set(0,.52,-.32);root.add(tail);
  const tailMesh=mesh(tail,cube,coat,0,.09,-.08);tailMesh.scale.set(.06,.22,.06);tailMesh.rotation.x=-.5;
  const legs=[];
  for(const [lx,lz] of [[-.11,.2],[.11,.2],[-.11,-.22],[.11,-.22]]){
    const leg=new THREE.Group();leg.position.set(lx,.3,lz);root.add(leg);
    const lm=mesh(leg,cube,dark,0,-.15,0);lm.scale.set(.09,.3,.09);
    legs.push(leg);
  }
  return {root,head,tail,legs,_step:0,_init:false};
}
function makeCow(){
  const root=new THREE.Group();scene.add(root);
  const hide=0xd9d0bf,dark=0x8a7a63;
  const body=mesh(root,cube,hide,0,.95,0);body.scale.set(.78,.85,1.5);
  const hump=mesh(root,cube,hide,0,1.32,.45);hump.scale.set(.5,.3,.5);
  const head=new THREE.Group();head.position.set(0,1.18,.82);root.add(head);
  const skull=mesh(head,cube,hide,0,0,.1);skull.scale.set(.42,.46,.42);
  const muzzle=mesh(head,cube,0xc4a189,0,-.12,.36);muzzle.scale.set(.3,.26,.28);
  for(const sx of [-1,1]){
    const horn=mesh(head,new THREE.ConeGeometry(.05,.24,5),0xe8e0cc,sx*.2,.24,.02);horn.rotation.z=sx*-.7;
    const ear=mesh(head,cube,dark,sx*.28,.02,0);ear.scale.set(.16,.05,.12);
  }
  const tail=new THREE.Group();tail.position.set(0,1.25,-.75);root.add(tail);
  const tm=mesh(tail,cube,dark,0,-.35,-.05);tm.scale.set(.06,.75,.06);
  for(const [lx,lz] of [[-.26,.5],[.26,.5],[-.26,-.5],[.26,-.5]]){
    const leg=mesh(root,cube,dark,lx,.3,lz);leg.scale.set(.13,.62,.13);
  }
  return {root,head,tail};
}
// More NPCs at other locations: road walkers, gate sentries, hamlet idlers, shrine priest.
const routeWalkers=Array.from({length:3},()=>{const r=character(false,false);r._px=0;r._pz=0;return r});
const gateSentries=Array.from({length:2},()=>{const r=character(false,false);r._px=0;r._pz=0;return r});
const villageIdlers=Array.from({length:4},()=>{const r=character(false,false);r._px=0;r._pz=0;return r});
const shrinePriest=character(false,true);
// Extra villagers gathered at daily-life spots: fort market pair, village well, field edge.
const extraVillagers=Array.from({length:4},()=>{const r=character(false,false);r._px=0;r._pz=0;return r});
const heroDog=makeDog(0xb08954,0x6e5233);
const villageDog=makeDog(0x7a5c42,0x4a3826);
const villageCow=makeCow();
// Hostile raiders used only in the village defense event.
const raiderTipGeo=new THREE.ConeGeometry(.07,.24,5);
const raidActors=Array.from({length:5},()=>{
  const root=new THREE.Group();scene.add(root);
  const dark=mat(0x543027,{roughness:.95}),skin=mat(0x8a5a3c,{roughness:.9}),
    cloth=mat(0x6d5b46,{roughness:1}),cap=mat(0x8f3228,{roughness:.95}),
    steel=mat(0xb9c0c4,{roughness:.45,metalness:.4}),wood=mat(0x6b4a30,{roughness:.95});
  const legs=[];
  const torso=new THREE.Mesh(cube,dark);torso.scale.set(.48,.62,.28);torso.position.y=.85;
  const head=new THREE.Mesh(cube,skin);head.scale.set(.26,.28,.24);head.position.y=1.3;
  const turban=new THREE.Mesh(cube,cap);turban.scale.set(.32,.15,.3);turban.position.y=1.48;
  const sash=new THREE.Mesh(cube,cloth);sash.scale.set(.5,.12,.3);sash.position.y=.64;
  const spear=new THREE.Mesh(cube,wood);spear.scale.set(.05,1.75,.05);spear.position.set(.32,.95,.08);spear.rotation.z=.1;
  const tip=new THREE.Mesh(raiderTipGeo,steel);tip.position.set(.41,1.87,.08);tip.rotation.z=.1;
  root.add(torso,head,turban,sash,spear,tip);
  for(const side of [-1,1]){
    const leg=new THREE.Mesh(cube,cloth);leg.scale.set(.18,.55,.18);leg.position.set(side*.13,.28,0);
    root.add(leg);legs.push(leg);
  }
  root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});
  root.visible=false;
  return {root,legs};
});
// Smoke columns and a red beacon mark the attacked village during a raid.
const raidSmoke=new THREE.Group();scene.add(raidSmoke);
const raidSmokeSprites=[];
{
  const smokeMat=new THREE.SpriteMaterial({map:mistTex,color:0x57463a,transparent:true,opacity:.62,depthWrite:false});
  for(let i=0;i<5;i++){
    const s=new THREE.Sprite(smokeMat);
    s.scale.set(4.6,7.5,1);s.userData.phase=i*1.37;
    raidSmoke.add(s);raidSmokeSprites.push(s);
  }
}
raidSmoke.visible=false;
const raidBeacon=mesh(scene,new THREE.OctahedronGeometry(.48),0xff5a3c,0,-50,0,{emissive:0xff3c1e,emissiveIntensity:1.4});
raidBeacon.castShadow=false;raidBeacon.visible=false;
// Dust bursts where blades meet during the village fight.
const clashBursts=[];
for(let i=0;i<10;i++){
  const s=new THREE.Sprite(new THREE.SpriteMaterial({map:mistTex,color:0xd8c49a,transparent:true,opacity:0,depthWrite:false}));
  s.visible=false;s.userData={age:0,active:false};scene.add(s);clashBursts.push(s);
}
function spawnClash(x,z){
  const s=clashBursts.find(b=>!b.userData.active)||clashBursts[0];
  s.userData.active=true;s.userData.age=0;
  s.position.set(x,terrainY(x,z)+.9,z);
  s.scale.set(1.2,.9,1);s.material.opacity=.75;s.visible=true;
}
// Drop-in CC BY Mavala GLB (assets/mavala.glb or embedded base64).
// Falls back silently to the original procedural characters when absent.
const mavalaMixers=[];
function installMavalaModel(){
  const loader=new GLTFLoader();
  const apply=gltf=>{
    const src=gltf.scene;
    const box=new THREE.Box3().setFromObject(src);
    const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
    const scale=1.85/(size.y||1);
    const targets=compactUI.matches?[hero,...roamers.slice(0,2)]:[hero,...roamers,...trainees,...campers];
    for(const actor of targets){
      const model=actor===hero?src:cloneSkinned(src);
      model.scale.setScalar(scale);
      model.position.set(-center.x*scale,-box.min.y*scale,-center.z*scale);
      model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});
      actor.body.clear();actor.body.add(model);actor.customModel=true;
      if(gltf.animations?.length){
        const mixer=new THREE.AnimationMixer(model);
        mixer.clipAction(gltf.animations[0]).play();
        mavalaMixers.push(mixer);
      }
    }
    const credit=el('modelCredit');if(credit)credit.hidden=false;
  };
  const parse=buf=>loader.parse(buf,'',apply,e=>console.warn('Mavala model could not be parsed:',e));
  const b64=window.MAVALA_MODEL_BASE64;
  if(b64){
    try{
      const bin=atob(b64),arr=new Uint8Array(bin.length);
      for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
      parse(arr.buffer);return;
    }catch(e){console.warn('Embedded Mavala data invalid:',e)}
  }
  // file:// blocks fetch of sibling files; offline use relies on the embedded data.
  if(location.protocol==='file:')return;
  fetch('assets/mavala.glb').then(r=>r.ok?r.arrayBuffer():null).then(b=>{if(b)parse(b)}).catch(()=>{});
}
installMavalaModel();
let lifeLastT=0;
// Village life: farmers work the fields, villagers roam, dogs run, cow grazes.
function animateVillageLife(t){
  const dt=Math.min(Math.max(0,t-lifeLastT),.05);lifeLastT=t;
  const lifeVisible=!['battle','march','travel','trainingActive'].includes(phase);
  const smooth01=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
  const trot=[0,Math.PI,Math.PI,0];
  farmers.forEach((r,i)=>{
    r.root.visible=lifeVisible;
    if(!lifeVisible)return;
    const plot=plots[i%plots.length];
    const hoeSpot={x:plot.x+(i-1)*1.9,z:plot.z+2.3};
    const camp=worlds[chapter].camp;
    const cyc=((t*.045+i*.37)%1+1)%1;
    let x,z,walking=false,hoeing=false,carrying=false;
    if(cyc<.45){x=hoeSpot.x+Math.sin(t*.7+i*2)*.25;z=hoeSpot.z+Math.cos(t*.9+i)*.2;hoeing=true}
    else if(cyc<.58){const p=smooth01((cyc-.45)/.13);x=THREE.MathUtils.lerp(hoeSpot.x,camp[0]-2,p);z=THREE.MathUtils.lerp(hoeSpot.z,camp[1]+2.5,p);walking=true;carrying=true}
    else if(cyc<.66){x=camp[0]-2;z=camp[1]+2.5;carrying=true}
    else{const p=smooth01((cyc-.66)/.34);x=THREE.MathUtils.lerp(camp[0]-2,hoeSpot.x,p);z=THREE.MathUtils.lerp(camp[1]+2.5,hoeSpot.z,p);walking=true}
    const moved=Math.hypot(x-r._px,z-r._pz);
    if(moved>.001)r.root.rotation.y=Math.atan2(x-r._px,z-r._pz);
    else if(hoeing)r.root.rotation.y=Math.atan2(plot.x-x,plot.z-z)+Math.sin(t*.8+i)*.25;
    r._px=x;r._pz=z;
    r.root.position.set(x,terrainY(x,z),z);
    r.bundle.visible=carrying;
    r.hoe.visible=hoeing;
    const swing=walking?Math.min(1,moved*22):0;
    if(!r.customModel){
      r.legs.forEach((leg,j)=>leg.rotation.x=walking?Math.sin(t*9+i*2+j*Math.PI)*.42*swing:0);
      if(hoeing){
        const s=Math.sin(t*2.3+i*1.4);
        r.arms.forEach((arm,j)=>arm.rotation.x=-.75+s*.7+(j?-.12:.05));
        r.body.rotation.x=.28+.16*s;
      }else if(carrying){
        r.arms.forEach(arm=>arm.rotation.x=-.95);
        r.body.rotation.x=.08;
      }else if(walking){
        r.arms.forEach((arm,j)=>arm.rotation.x=Math.sin(t*9+i*2+j*Math.PI)*.3*swing);
        r.body.rotation.x=.04;
      }else{r.body.rotation.x=0;r.arms.forEach(arm=>arm.rotation.x=0)}
    }
  });
  villageRoamers.forEach((r,i)=>{
    r.root.visible=lifeVisible;
    if(!lifeVisible)return;
    const village=villageTargets[chapter],camp=worlds[chapter].camp,plot=plots[i%plots.length];
    const pts=[[village[0]+3,village[1]+2],[camp[0]+4,camp[1]-3],[plot.x-3,plot.z+3]];
    const u=((t*.018+i*.33)%1+1)%1;
    const seg=Math.floor(u*3)%3,frac=smooth01(u*3-Math.floor(u*3));
    const a=pts[seg],b=pts[(seg+1)%3];
    const x=THREE.MathUtils.lerp(a[0],b[0],frac),z=THREE.MathUtils.lerp(a[1],b[1],frac);
    const moved=Math.hypot(x-r._px,z-r._pz);
    if(moved>.001)r.root.rotation.y=Math.atan2(x-r._px,z-r._pz);
    r._px=x;r._pz=z;
    r.root.position.set(x,terrainY(x,z),z);
    const amp=Math.min(1,moved*26);
    if(!r.customModel){
      r.legs.forEach((leg,j)=>leg.rotation.x=Math.sin(t*8.4+i*2+j*Math.PI)*.4*amp);
      r.arms.forEach((arm,j)=>arm.rotation.x=Math.sin(t*8.4+i*2+j*Math.PI)*.26*amp);
    }
  });
  // Travellers walking the camp-to-fort road, back and forth
  routeWalkers.forEach((r,i)=>{
    r.root.visible=lifeVisible;
    if(!lifeVisible)return;
    const w=worlds[chapter];
    const pts=[[w.camp[0],w.camp[1]],...w.route,[w.arrival[0],w.arrival[1]]];
    let total=0;
    for(let s=0;s<pts.length-1;s++)total+=Math.hypot(pts[s+1][0]-pts[s][0],pts[s+1][1]-pts[s][1]);
    const span=total*2;
    let d=(((t*1.1+i*37)%span)+span)%span;
    if(d>total)d=span-d;
    let acc=0,x=pts[0][0],z=pts[0][1];
    for(let s=0;s<pts.length-1;s++){
      const [ax,az]=pts[s],[bx,bz]=pts[s+1];
      const len=Math.hypot(bx-ax,bz-az);
      if(d<=acc+len){const f=len?(d-acc)/len:0;x=ax+(bx-ax)*f;z=az+(bz-az)*f;break}
      acc+=len;x=bx;z=bz;
    }
    const moved=Math.hypot(x-r._px,z-r._pz);
    if(moved>.001)r.root.rotation.y=Math.atan2(x-r._px,z-r._pz);
    r._px=x;r._pz=z;
    r.root.position.set(x,terrainY(x,z),z);
    const amp=Math.min(1,moved*26);
    if(!r.customModel){
      r.legs.forEach((leg,j)=>leg.rotation.x=Math.sin(t*8+i*2+j*Math.PI)*.4*amp);
      r.arms.forEach((arm,j)=>arm.rotation.x=Math.sin(t*8+i*2+j*Math.PI)*.26*amp);
    }
  });
  // Gate sentries pacing across the fort entrance
  gateSentries.forEach((r,i)=>{
    r.root.visible=lifeVisible;
    if(!lifeVisible)return;
    const g=sites[chapter].gate;
    const p=(((t*.07+i*.5)%1)+1)%1;
    const tri=p<.5?p*2:2-p*2;
    const x=g[0]-5.5+11*tri,z=g[1]+3.2+(i?1.3:-.4);
    r.root.position.set(x,terrainY(x,z),z);
    r.root.rotation.y=p<.5?Math.PI/2:-Math.PI/2;
    if(!r.customModel){
      r.legs.forEach((leg,j)=>leg.rotation.x=Math.sin(t*7.6+i*2+j*Math.PI)*.38);
      r.arms.forEach((arm,j)=>arm.rotation.x=Math.sin(t*7.6+i*2+j*Math.PI)*.18);
    }
  });
  // Villagers idling and chatting in the hamlet centre
  villageIdlers.forEach((r,i)=>{
    r.root.visible=lifeVisible;
    if(!lifeVisible)return;
    const [vx,vz]=villageTargets[chapter];
    const a=t*.05+i*2.4;
    const x=vx+Math.cos(a)*(2.2+i*1.5),z=vz+Math.sin(a)*(2.2+i*1.5);
    const moved=Math.hypot(x-r._px,z-r._pz);
    if(moved>.001)r.root.rotation.y=Math.atan2(x-r._px,z-r._pz);
    r._px=x;r._pz=z;
    r.root.position.set(x,terrainY(x,z),z);
    if(!r.customModel){
      r.legs.forEach((leg,j)=>leg.rotation.x=Math.sin(t*7+i*2+j*Math.PI)*.3*Math.min(1,moved*26));
      r.arms.forEach((arm,j)=>arm.rotation.x=-.3+Math.sin(t*1.7+i*2+j*1.3)*.35);
    }
  });
  // Villagers gathered at daily-life spots around the world
  extraVillagers.forEach((r,i)=>{
    r.root.visible=lifeVisible;
    if(!lifeVisible)return;
    const anchors=[
      [sites[chapter].shop[0]+.8,sites[chapter].shop[1]+2.2],
      [sites[chapter].shop[0]-1.4,sites[chapter].shop[1]+2.6],
      [villageTargets[chapter][0]+2.5,villageTargets[chapter][1]-2],
      [plots[1].x-3,plots[1].z+2]
    ];
    const [ax,az]=anchors[i%anchors.length];
    const a=t*.07+i*1.9;
    const x=ax+Math.cos(a)*1.3,z=az+Math.sin(a)*1.1;
    const moved=Math.hypot(x-r._px,z-r._pz);
    if(moved>.001)r.root.rotation.y=Math.atan2(x-r._px,z-r._pz);
    r._px=x;r._pz=z;
    r.root.position.set(x,terrainY(x,z),z);
    if(!r.customModel){
      const amp=Math.min(1,moved*26);
      r.legs.forEach((leg,j)=>leg.rotation.x=Math.sin(t*8+i*2+j*Math.PI)*.35*amp);
      if(i===2){
        // Pumping water at the village well
        r.arms.forEach(arm=>arm.rotation.x=-1.1+Math.sin(t*2.4)*.5);
      }else{
        // Market/field chatter: expressive arm gestures
        r.arms.forEach((arm,j)=>arm.rotation.x=-.35+Math.sin(t*1.9+i*2.2+j*1.4)*.4);
      }
    }
  });
  // Shrine priest bowing at worship
  {
    const spots=[[-9,-26.2,0],[-8,-31.2,2.9],[-9,-28.2,0]];
    const [sx,sz,sy]=spots[chapter];
    shrinePriest.root.visible=lifeVisible;
    if(lifeVisible){
      shrinePriest.root.position.set(sx,sy,sz);
      shrinePriest.root.rotation.y=Math.PI;
      const bow=Math.max(0,Math.sin(t*.55))**3;
      shrinePriest.body.rotation.x=bow*.5;
      if(!shrinePriest.customModel)shrinePriest.arms.forEach(arm=>arm.rotation.x=-bow*.9-.15);
    }
  }
  // Hero's dog trots alongside him everywhere
  {
    const d=heroDog;
    if(!d._init){d.root.position.set(player.x-2,0,player.z-1);d._init=true}
    const fx=Math.sin(heading),fz=Math.cos(heading);
    const tx=player.x-fx*1.7-fz*.95,tz=player.z-fz*1.7+fx*.95;
    const dx=tx-d.root.position.x,dz=tz-d.root.position.z,dist=Math.hypot(dx,dz);
    if(dist>.15){
      const step=Math.min(dist,Math.max(.4,dt*11));
      d.root.position.x+=dx/dist*step;d.root.position.z+=dz/dist*step;
      d._step+=step*3.2;
      d.root.rotation.y=Math.atan2(dx,dz);
    }
    d.root.position.y=terrainY(d.root.position.x,d.root.position.z);
    const movingNow=dist>.4;
    d.legs.forEach((leg,j)=>leg.rotation.x=movingNow?Math.sin(d._step+trot[j])*.55:0);
    d.tail.rotation.z=Math.sin(t*(movingNow?9:5))*.4;
    d.head.rotation.x=movingNow?.05:Math.sin(t*1.3)*.07;
  }
  // Village dog patrols the hamlet; cow grazes nearby
  {
    const d=villageDog;
    d.root.visible=lifeVisible;
    if(lifeVisible){
      const [vx,vz]=villageTargets[chapter];
      const a=t*.14;
      const x=vx+Math.cos(a)*5.2,z=vz+Math.sin(a)*4.2;
      d._step+=dt*7;
      d.root.position.set(x,terrainY(x,z),z);
      d.root.rotation.y=Math.atan2(-Math.sin(a)*5.2,Math.cos(a)*4.2);
      d.legs.forEach((leg,j)=>leg.rotation.x=Math.sin(d._step+trot[j])*.5);
      d.tail.rotation.z=Math.sin(t*7)*.45;
    }
    const c=villageCow;
    c.root.visible=lifeVisible;
    if(lifeVisible){
      const [vx,vz]=villageTargets[chapter];
      const x=vx-6.5,z=vz+4.5;
      c.root.position.set(x,terrainY(x,z),z);
      c.root.rotation.y=.7;
      c.head.rotation.x=.55+.38*Math.sin(t*.45);
      c.tail.rotation.z=Math.sin(t*1.7)*.3;
    }
  }
}
function animateCourtyard(t){
  riders.forEach((r,i)=>{
    const a=t*.075+i*Math.PI*2/3,rx=4.5,rz=6;
    r.root.position.set(1.5+rx*Math.cos(a),0,-21+rz*Math.sin(a));
    r.root.rotation.y=Math.atan2(-rx*Math.sin(a),rz*Math.cos(a));
    r.body.position.y=Math.abs(Math.sin(t*4+i))*.045;
    r.legs.forEach((leg,j)=>leg.rotation.x=Math.sin(t*4+j*2.1+i)*.3);
    r.tail.rotation.z=Math.sin(t*2+i)*.15;
  });
  roamers.forEach((r,i)=>{
    const a=t*.105+i*Math.PI*2/5,rx=2.2,rz=3.6;
    r.root.position.set(1.5+rx*Math.cos(a),0,-21+rz*Math.sin(a));
    r.root.rotation.y=Math.atan2(-rx*Math.sin(a),rz*Math.cos(a));
    r.legs.forEach((leg,j)=>leg.rotation.x=Math.sin(t*8+i+j*Math.PI)*.3);
    r.arms.forEach((arm,j)=>arm.rotation.x=Math.sin(t*8+i+j*Math.PI)*.2);
  });
  trainees.forEach((r,i)=>{
    const [x,z]=sites[chapter].pavilion;
    r.root.position.set(x-2+i*1.8,.36,z-.65);
    r.root.visible=phase!=='battle';
    r.root.rotation.y=Math.PI;
    r.body.position.y=Math.abs(Math.sin(t*2+i))*.035;
    if(!r.customModel){
      r.legs.forEach((leg,j)=>leg.rotation.x=Math.sin(t*2+i+j*Math.PI)*.14);
      r.arms.forEach((arm,j)=>arm.rotation.x=Math.sin(t*2+i+j*Math.PI)*.6);
    }
  });
  campers.forEach((r,i)=>{
    r.root.visible=['talk','raid','hub','ready'].includes(phase);
    const [x,z]=campPoint(chapter,-5+i*1.4,-1+i*1.2);
    if(phase==='raid'&&raidState?.alarmed){
      const [vx,vz]=raidState.village,p=Math.min(1,(raidState.time-raidState.alarmTime)/2.6);
      r.root.position.set(THREE.MathUtils.lerp(x,vx+(i-1)*1.5,p),0,
        THREE.MathUtils.lerp(z,vz+(i-1)*1.5,p));
      r.root.rotation.y=Math.atan2(vx-x,vz-z);
      r.legs.forEach((leg,j)=>leg.rotation.x=Math.sin(t*9+i+j*Math.PI)*.45);
      if(p>=1){
        // Arrived: engage the nearest raider with sword strikes
        let best=null,bd=Infinity;
        for(const ra of raidState.raiders){
          if(ra.cleared)continue;
          const d=Math.hypot(ra.x-r.root.position.x,ra.z-r.root.position.z);
          if(d<bd){bd=d;best=ra}
        }
        if(best){
          r.root.rotation.y=Math.atan2(best.x-r.root.position.x,best.z-r.root.position.z);
          r.arms.forEach((arm,j)=>arm.rotation.x=-1.1+Math.sin(t*7.5+i*2.1+j*Math.PI)*.95);
          r.legs.forEach(leg=>leg.rotation.x=0);
        }
      }
    }else{
      r.root.position.set(x,0,z);
      r.root.rotation.y=.7+i*.5+worlds[chapter].turn;
      r.arms.forEach((arm,j)=>arm.rotation.x=Math.sin(t*1.8+i+j)*.08);
      r.legs.forEach(leg=>leg.rotation.x=0);
    }
  });
}
const ring=new THREE.Mesh(new THREE.RingGeometry(.65,.76,40),new THREE.MeshBasicMaterial({color:0xffc65e,transparent:true,opacity:.85,side:THREE.DoubleSide}));
ring.rotation.x=-Math.PI/2;scene.add(ring);
const beacon=new THREE.Group();scene.add(beacon);
const gem=mesh(beacon,new THREE.OctahedronGeometry(.3),0xffc75d,0,0,0,{emissive:0xff8c21,emissiveIntensity:1});
gem.castShadow=false;

// Harvest plots use instancing so the crop rows remain inexpensive to draw.
const plots=[{x:-12,z:21},{x:9,z:15},{x:-8,z:-1}];
const cropGroups=[];
for(const plot of plots){
  const group=new THREE.Group();group.position.set(plot.x,0,plot.z);scene.add(group);cropGroups.push(group);
  block(group,0,0,0,4.8,.025,3.4,0x806140);
  const stalk=new THREE.InstancedMesh(new THREE.CylinderGeometry(.018,.025,.7,4),mat(0x9a9a45),96);
  const grain=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),mat(0xd5a649),96);
  const d=new THREE.Object3D();
  for(let i=0;i<96;i++){
    const x=(i%12-5.5)*.38,z=(Math.floor(i/12)-3.5)*.39,h=.9+rand()*.2;
    d.position.set(x,.35*h,z);d.scale.set(1,h,1);d.updateMatrix();stalk.setMatrixAt(i,d.matrix);
    d.position.y=.74*h;d.scale.set(.09,.21*h,.09);d.updateMatrix();grain.setMatrixAt(i,d.matrix);
  }
  stalk.castShadow=grain.castShadow=true;group.add(stalk,grain);
}

// Stylized Mavalas in angarkha, white dhoti, patka, pheta turban, dhal & bhala.
const unitCount=24, unitParts=[];
function unitPart(geometry,color,count=unitCount){
  const m=new THREE.InstancedMesh(geometry,mat(color),count);
  // Instance transforms change across the whole map every frame.
  m.frustumCulled=false;m.castShadow=true;m.visible=false;scene.add(m);unitParts.push(m);return m;
}
const unitDhoti=unitPart(new THREE.CylinderGeometry(.24,.27,.4,7),0xffffff);
const unitBody=unitPart(new THREE.CylinderGeometry(.24,.3,.64,7),0xffffff);
const unitSash=unitPart(new THREE.BoxGeometry(.085,.6,.055).rotateZ(.48),0xffffff);
const unitHead=unitPart(new THREE.IcosahedronGeometry(.18,1),0xb98059);
const unitPheta=unitPart(new THREE.TorusGeometry(.18,.06,5,10),0xffffff);
const unitPhetaTop=unitPart(new THREE.CylinderGeometry(.15,.19,.09,8),0xffffff);
const unitPhetaTail=unitPart(new THREE.BoxGeometry(.12,.24,.05),0xffffff);
const unitLeg=unitPart(new THREE.CylinderGeometry(.075,.065,.55,5),0xd7bd95,unitCount*2);
const unitArm=unitPart(new THREE.CylinderGeometry(.075,.065,.43,5),0xffffff,unitCount*2);
const unitFoot=unitPart(new THREE.BoxGeometry(.15,.12,.29),0x604733,unitCount*2);
const unitBelt=unitPart(new THREE.CylinderGeometry(.265,.28,.1,7),0x8e462b);
// Round dhal shield with a brass rim and boss, plus a bhala spear.
const unitShield=unitPart(new THREE.SphereGeometry(1,12,8),0xffffff);
const unitShieldRim=unitPart(new THREE.TorusGeometry(.245,.028,5,12),0xe5b85c);
const unitBoss=unitPart(new THREE.SphereGeometry(1,8,6),0xffffff);
const unitSpear=unitPart(new THREE.CylinderGeometry(.022,.022,1.55,5),0x6b4a2e);
const unitSpearTip=unitPart(new THREE.ConeGeometry(.055,.22,5),0xb9c0c4);
const unitPennant=unitPart(new THREE.BoxGeometry(.025,.16,.1),0xffffff);
const unitDummy=new THREE.Object3D(), units=[];
function posePart(part,i,x,y,z,sx=1,sy=1,sz=1,angle=0,tilt=0){
  unitDummy.position.set(x,y,z);unitDummy.scale.set(sx,sy,sz);
  unitDummy.rotation.set(tilt,angle,0,'YXZ');unitDummy.updateMatrix();part.setMatrixAt(i,unitDummy.matrix);
}
function poseShield(i,x,y,z,angle,size){
  const sx=x-Math.cos(angle)*.36*size+Math.sin(angle)*.12*size;
  const sz=z+Math.sin(angle)*.36*size+Math.cos(angle)*.12*size;
  posePart(unitShield,i,sx,y,sz,.24*size,.27*size,.075*size,angle);
  posePart(unitShieldRim,i,sx,y,sz,size,size,size,angle);
  posePart(unitBoss,i,sx+Math.sin(angle)*.065*size,y,sz+Math.cos(angle)*.065*size,
    .085*size,.085*size,.055*size,angle);
}
for(let i=0;i<unitCount;i++){
  const side=i<12?0:1,j=i%12;
  units.push({side,j,phase:rand()*6.28,hp:3,dead:false,deathT:0,stagger:0,kbx:0,kbz:0,x:0,z:0,_bt:0});
  const maratha=side===0;
  const c=new THREE.Color(maratha?0xd78a32:0x668ca0);
  unitDhoti.setColorAt(i,new THREE.Color(maratha?0xe8d8b8:0xd2c9b8));
  unitBody.setColorAt(i,c);unitSash.setColorAt(i,new THREE.Color(maratha?0xa13f2b:0xc2a15f));
  unitPheta.setColorAt(i,c);unitPhetaTop.setColorAt(i,c);unitPhetaTail.setColorAt(i,c);
  unitArm.setColorAt(i*2,c);unitArm.setColorAt(i*2+1,c);
  unitShield.setColorAt(i,new THREE.Color(maratha?0x785337:0x4a5c6b));
  unitBoss.setColorAt(i,new THREE.Color(maratha?0xe5b85c:0xc9b48a));
  unitPennant.setColorAt(i,new THREE.Color(maratha?0xd98a30:0x9aa8b4));
}
for(const p of unitParts)if(p.instanceColor)p.instanceColor.needsUpdate=true;
function poseSoldier(i,x,y,z,angle,size,bob,legTilt,armTilt){
  posePart(unitDhoti,i,x,(.55+bob)*size,z,size,size,size,angle);
  posePart(unitBody,i,x,(.95+bob)*size,z,size,size,size,angle);
  posePart(unitSash,i,x-Math.sin(angle)*.17*size,(1.02+bob)*size,z-Math.cos(angle)*.17*size,
    size,size,size,angle);
  posePart(unitHead,i,x,(1.43+bob)*size,z,size,size,size);
  posePart(unitPheta,i,x,(1.57+bob)*size,z,size,size,size,Math.PI/2);
  posePart(unitPhetaTop,i,x,(1.65+bob)*size,z,size,size,size);
  posePart(unitPhetaTail,i,x-Math.sin(angle)*.17*size,(1.45+bob)*size,z-Math.cos(angle)*.17*size,
    size,size,size,angle);
  posePart(unitBelt,i,x,(.78+bob)*size,z,size,size,size,angle);
  poseShield(i,x,(1.03+bob)*size,z,angle,size);
  // Bhala spear held in the right hand, leaning slightly forward.
  const sx=x+Math.cos(angle)*.34*size,sz=z-Math.sin(angle)*.34*size;
  posePart(unitSpear,i,sx,(1.05+bob)*size,sz,size,size,size,angle,.1);
  posePart(unitSpearTip,i,sx+Math.sin(angle)*.1*size,(1.9+bob)*size,sz+Math.cos(angle)*.1*size,
    size,size,size,angle,.1);
  posePart(unitPennant,i,sx+Math.sin(angle)*.09*size,(1.72+bob)*size,sz+Math.cos(angle)*.09*size,
    size,size,size,angle,.1);
  for(let k=0;k<2;k++){
    const off=(k?-.13:.13)*size;
    const lx=x+Math.cos(angle)*off,lz=z-Math.sin(angle)*off;
    posePart(unitLeg,i*2+k,lx,(.34+bob)*size,lz,size,size,size,angle,legTilt+k*Math.PI*.2);
    posePart(unitFoot,i*2+k,lx+Math.sin(angle)*.05*size,.07*size,lz+Math.cos(angle)*.05*size,
      size,size,size,angle);
    posePart(unitArm,i*2+k,x+Math.cos(angle)*(k?-.28:.28)*size,(1+bob)*size,
      z-Math.sin(angle)*(k?-.28:.28)*size,size,size,size,angle,armTilt*(k?1:-1));
  }
}
function resetBattleUnits(){
  const hp=chapter===2?4:3;
  units.forEach(u=>{u.hp=hp;u.dead=false;u.deathT=0;u.stagger=0;u.kbx=0;u.kbz=0;u._bt=0});
}
function animateUnits(elapsed,active){
  unitParts.forEach(p=>p.visible=active);
  if(!active)return;
  const t=elapsed*9/BATTLE_DURATION;
  units.forEach((u,i)=>{
    const advance=THREE.MathUtils.smoothstep(t,0,4);
    const meet=THREE.MathUtils.smoothstep(t,2.5,5);
    const withdraw=THREE.MathUtils.smoothstep(t,6,9);
    const size=u.side?1-withdraw*.99:1;
    const spread=THREE.MathUtils.smoothstep(t,2,5);
    let x=u.side
      ?(u.j%4-1.5)*1.6+Math.sin(t*2+u.phase)*.35
      :(u.j%3-1)*(.65+spread*1.15)+(Math.floor(u.j/3)-1.5)*spread*.7;
    let z=u.side
      ?-18+(u.j%3-1)*.8+meet*2.5-withdraw*10
      :-7.1-advance*8.1+(u.j%3-1)*(.35+spread*.5);
    if(chapter===0){
      z=u.side
        ?-4.4+(u.j%3-1)*.6+meet*1.1-withdraw*5
        :2.5-advance*5.5+(u.j%3-1)*(.35+spread*.35);
    }
    x+=battleSites[chapter][0];
    z+=battleSites[chapter][1]-(chapter===0?-1:-15.5);
    // Hero-inflicted knockback decays; wounded/dead units react and fall
    x+=(u.kbx||0);z+=(u.kbz||0);u.kbx=(u.kbx||0)*.86;u.kbz=(u.kbz||0)*.86;
    u.x=x;u.z=z;
    const dtB=Math.max(0,elapsed-(u._bt??elapsed));u._bt=elapsed;
    if(u.stagger>0)u.stagger-=dtB;
    if(u.dead)u.deathT+=dtB;
    const deadSize=u.dead?Math.max(.001,1-u.deathT*2.2):1;
    const bob=Math.abs(Math.sin(elapsed*7+u.phase))*.045;
    let angle=u.side?Math.PI*withdraw:Math.PI;
    let armAmp=.85;
    if(u.side&&!u.dead){
      if(Math.hypot(player.x-x,player.z-z)<4.5)angle=Math.atan2(player.x-x,player.z-z);
      if(u.stagger>0){angle+=Math.sin(elapsed*16+u.phase)*.18;armAmp=1.5}
    }
    poseSoldier(i,x,0,z,angle,size*deadSize,bob,Math.sin(elapsed*7+u.phase)*.45*(u.stagger>0?1.5:1),Math.sin(elapsed*8+u.phase)*armAmp);
  });
  unitParts.forEach(p=>p.instanceMatrix.needsUpdate=true);
}
function animateMarch(progress,t){
  unitParts.forEach(p=>p.visible=true);
  const curve=phase==='travel'?transferCurve:marchCurve;
  units.forEach((u,i)=>{
    const delay=u.j*.009;
    const p=Math.max(0,Math.min(1,(progress-delay)/(1-delay)));
    const pos=curve.getPointAt(p),dir=curve.getTangentAt(p);
    const angle=Math.atan2(dir.x,dir.z),side=(u.j%3-1)*.65;
    const x=pos.x+Math.cos(angle)*side,z=pos.z-Math.sin(angle)*side;
    const size=u.side ? .001 : 1,bob=Math.abs(Math.sin(t*5.8+u.phase))*.035;
    poseSoldier(i,x,terrainY(x,z),z,angle,size,bob,Math.sin(t*5.8+u.phase)*.4,Math.sin(t*5.8+u.phase)*.3);
  });
  unitParts.forEach(p=>p.instanceMatrix.needsUpdate=true);
}
const dust=new THREE.InstancedMesh(
  new THREE.IcosahedronGeometry(1,0),
  new THREE.MeshStandardMaterial({color:0xc6ac82,transparent:true,opacity:.24,depthWrite:false,flatShading:true}),
  44
);
dust.visible=false;scene.add(dust);
dust.frustumCulled=false;
const dustSeeds=Array.from({length:44},()=>({x:(rand()-.5)*13,z:-15.5+(rand()-.5)*5,p:rand(),s:.2+rand()*.45}));
function animateDust(t,active){
  dust.visible=active;if(!active)return;
  dust.position.x=battleSites[chapter][0];
  dust.position.z=battleSites[chapter][1]+15.5;
  dustSeeds.forEach((v,i)=>{
    const p=(t*.3+v.p)%1;
    unitDummy.position.set(v.x+p*.8,.1+p*1.15,v.z);
    unitDummy.rotation.set(0,p*2,0);
    const s=Math.sin(p*Math.PI)*v.s;
    unitDummy.scale.set(s*1.5,s*.6,s);unitDummy.updateMatrix();dust.setMatrixAt(i,unitDummy.matrix);
  });
  dust.instanceMatrix.needsUpdate=true;
}

const chapters=[
  {name:'Torna',subtitle:'Chapter 1 · 1646 · The first promise',enemy:'Adilshahi',scenes:[
    {x:-10,z:14,label:'Baji Pasalkar',speaker:'Baji Pasalkar',title:'A promise to the village',text:'The Maval hills are ready to support Swarajya, but Adilshahi scouts have been seen near the hamlet. Sound the alarm drum at camp and drive off the raiders before they reach the homes.'},
    {x:0,z:-4,label:'Fort entrance',speaker:'Shivaji Maharaj',title:'The first threshold',text:'Torna became a foundation of Swarajya. Its people and stores are now our responsibility. Let the Mavalas see the work through.'}]},
  {name:'Rajgad',subtitle:'Chapter 2 · 1647 · A home for Swarajya',enemy:'Adilshahi',scenes:[
    {x:-10,z:14,label:'Master builder',speaker:'Master builder',title:'A hill called Murumbdev',text:'Shivaji Maharaj plans a capital here. Riders are probing the villages around Murumbdev — protect them first, then raise the first foundation stones with the builders at camp.'},
    {x:0,z:-25,label:'Council courtyard',speaker:'Jijabai',title:'A capital takes shape',text:'Rajgad is becoming a seat of government. Appoint trusted stewards and let the villages bring their petitions.'}]},
  {name:'Sinhagad',subtitle:'Chapter 3 · 1670 · The return to Kondana',enemy:'Mughal',scenes:[
    {x:-10,z:14,label:'Tanaji Malusare',speaker:'Tanaji Malusare',title:'Return to Kondana',text:'Kondana passed to the Mughals under the 1665 Treaty of Purandar. Mughal patrols are threatening the villages. Defend the hamlet, then scout the pass unseen before the ascent.'},
    {x:0,z:-4,label:'Fort entrance',speaker:'Shivaji Maharaj',title:'The cost of victory',text:'The Marathas regained Kondana in 1670. Tanaji Malusare lost his life in the battle. Remember him and the Mavalas who served with him.'}]}
];
let chapter=0,step=0,open=false,finished=false,phase='talk',harvested=[],totalScore=0,pendingScore=0,battleTime=0,dialogKind='';
const BATTLE_DURATION=24;
const MARCH_DURATION=10.5,TRAVEL_DURATION=15;
let mavalaPower=60,lastRally=-4;
let activityTime=0,marchCurve=null,transferCurve=null,coins=0,accessories=0,shopOpen=false;
const trainingStart=new THREE.Vector3();
const bought=new Set();
const shopItems=[
  {name:'Water skins',cost:8,desc:'Travel supplies'},
  {name:'Cloth packs',cost:10,desc:'Personal equipment'},
  {name:'Woven banners',cost:12,desc:'Camp decoration'}
];
function openShop(){
  shopOpen=true;open=true;keys.clear();el('shop').hidden=false;renderShop();el('shopDone').focus();
}
function renderShop(){
  el('wallet').textContent=coins+' coins · Each purchase adds 2 Mavala power.';
  el('items').replaceChildren();
  shopItems.forEach((item,i)=>{
    const b=document.createElement('button');
    b.textContent=item.name+' · '+item.cost+' coins'+(bought.has(i)?' · Purchased':'');
    b.title=item.desc;b.disabled=bought.has(i)||coins<item.cost;
    b.onclick=()=>{
      if(bought.has(i)||coins<item.cost)return;
      coins-=item.cost;bought.add(i);accessories++;
      mavalaPower=Math.min(100,mavalaPower+2);sound.event('harvest');updatePower();renderShop();
    };
    el('items').append(b);
  });
  el('shopDone').disabled=bought.size===0;
}
function closeShop(){
  if(!shopOpen||!bought.size)return;
  shopOpen=false;open=false;el('shop').hidden=true;phase='rest';ui();
}
function beginMarch(){
  const w=worlds[chapter];
  marchCurve=new THREE.CatmullRomCurve3([
    player.clone(),...w.route.map(([x,z])=>V(x,0,z)),V(sites[chapter].arrival[0],0,sites[chapter].arrival[1])
  ]);
  activityTime=0;phase='march';keys.clear();sound.event('chapter');ui();
}
function advanceChapter(){
  if(chapter<2){
    const next=chapter+1,[ox,oz]=origins[chapter],[nx,nz]=origins[next];
    const dx=nx-ox,dz=nz-oz,w=worlds[chapter];
    const dest=worlds[next],camp=[dest.camp[0]+dx,dest.camp[1]+dz];
    const mid=chapter===0?[-62-ox,48-oz]:[40-ox,12-oz];
    const mid2=chapter===0?[]:[[84-ox,-35-oz]];
    transferCurve=new THREE.CatmullRomCurve3([
      player.clone(),...w.route.slice().reverse().map(([x,z])=>V(x,0,z)),
      V(w.camp[0],0,w.camp[1]),V(mid[0],0,mid[1]),...mid2.map(([x,z])=>V(x,0,z)),
      V(camp[0],0,camp[1]),V(dest.spawn[0]+dx,0,dest.spawn[1]+dz)
    ]);
    phase='travel';activityTime=0;keys.clear();sound.event('chapter');ui();return;
  }
  showCampaignComplete();
}
function arriveChapter(){
  const [ox,oz]=origins[chapter],[nx,nz]=origins[chapter+1];
  camera.position.x+=ox-nx;camera.position.z+=oz-nz;
  chapter++;step=0;phase='talk';harvested=[];pendingScore=0;battleTime=0;victoryUntil=0;flagChangeStart=0;
  lastRally=-4;activityTime=0;bought.clear();resetFields();
  completedActivities.clear();raidState=null;el('raidPanel').hidden=true;raidActors.forEach(a=>a.root.visible=false);raidSmoke.visible=false;raidBeacon.visible=false;
  closeHub();el('shop').hidden=true;
  player.set(worlds[chapter].spawn[0],0,worlds[chapter].spawn[1]);
  buildFort(chapter);intro=8;heading=0;chapterCard(chapter);ui();
}
function showCampaignComplete(){
    finished=true;
    show({speaker:'Campaign complete',title:'The first three forts',text:'Your final Swarajya score is '+totalScore+' points. The Mavalas have trained, gathered supplies and completed the journey.'});
    el('next').textContent='Play again';
  ui();
}
function updatePower(){
  el('power').textContent=mavalaPower+' / 100';
  el('powerBar').style.width=mavalaPower+'%';
  const cooldown=Math.max(0,Math.ceil(4-(battleTime-lastRally)));
  el('rally').disabled=phase!=='battle'||cooldown>0||mavalaPower>=100;
  el('rally').textContent=mavalaPower>=100?'Power full':cooldown?'Rally · '+cooldown+'s':'Rally · R';
}
function rally(){
  if(phase!=='battle'||battleTime-lastRally<4||mavalaPower>=100)return;
  mavalaPower=Math.min(100,mavalaPower+6);lastRally=battleTime;
  sound.event('chapter');updatePower();
}
let victoryUntil=0,flagChangeStart=0;
function showWarCry(text){
  const cry=el('warCry');
  el('warCryText').textContent=text;
  cry.classList.remove('play');void cry.offsetWidth;cry.classList.add('play');
}
function secureFort(){
  securedForts.add(chapter);
  flagChangeStart=performance.now();
  const card=el('chapterCard');
  el('cardNumber').textContent=chapter===2?'FORT RECLAIMED':'FORT SECURED';
  el('cardTitle').textContent=chapters[chapter].name;
  el('cardSubtitle').textContent='Maratha victory';
  card.classList.remove('play');void card.offsetWidth;card.classList.add('play');
  showWarCry('Jai Bhavani');sound.event('victoryCry');
  victoryUntil=performance.now()+3600;
}

// Village raid: raiders advance on a hamlet while the player sounds the alarm
// dhol or drives them off directly. Success and failure change score & power.
let raidState=null;
function startRaid(){
  const [vx,vz]=villageTargets[chapter],[cx,cz]=worlds[chapter].camp;
  const len=Math.hypot(vx-cx,vz-cz)||1,dx=(vx-cx)/len,dz=(vz-cz)/len;
  const count=[3,4,5][chapter],duration=[22,24,26][chapter],raiders=[];
  for(let i=0;i<count;i++){
    const off=(i%3-1)*1.7,sx=vx+dx*(12.5+i*1.3)-dz*off,sz=vz+dz*(12.5+i*1.3)+dx*off;
    raiders.push({sx,sz,tx:vx-dz*off,tz:vz+dx*off,x:sx,z:sz,cleared:false,
      hp:[2,3,4][chapter],stagger:0,kbx:0,kbz:0});
  }
  raidState={time:0,duration,raiders,count,cleared:0,alarmed:false,alarmTime:0,
    beats:0,lastBeat:-9,village:[vx,vz],dir:[dx,dz]};
  raidActors.forEach(a=>a.root.visible=false);
  // Make the attack unmissable: smoke over the rooftops, a red beacon, and a banner.
  raidSmokeSprites.forEach((s,i)=>{
    const a=i*1.9,sx=vx+Math.cos(a)*(1.5+(i%2)*2.2),sz=vz+Math.sin(a)*(1.5+(i%2)*2.2);
    s.position.set(sx,terrainY(sx,sz)+2.6,sz);
  });
  raidSmoke.visible=true;
  raidBeacon.position.set(vx,terrainY(vx,vz)+3.6,vz);
  raidBeacon.visible=true;
  el('raidHint').textContent='Beat the alarm drum twice at camp, or fight raiders face-to-face (E / J / click).';
  el('raidPanel').hidden=false;
  showWarCry('Village under attack!');
  sound.event('raid');sound.event('alarm');
}
function updateRaid(dt,t){
  if(phase!=='raid'||!raidState)return;
  const r=raidState;r.time+=dt;
  // Defenders clash with the raiders for a sustained fight (10s+) after the
  // alarm before the raiders break and flee.
  const retreating=r.alarmed&&r.time>r.alarmTime+10;
  if(r.alarmed&&!retreating){
    r.clashTick=(r.clashTick||0)+dt;
    if(r.clashTick>.9){
      r.clashTick=0;
      const engaged=r.raiders.find(x=>!x.cleared&&campers.some(c=>Math.hypot(c.root.position.x-x.x,c.root.position.z-x.z)<3.2));
      if(engaged)spawnClash(engaged.x,engaged.z);
    }
  }
  if(r.alarmed&&r.time>r.alarmTime+2.6&&!r.clashStarted){
    r.clashStarted=true;
    const first=r.raiders.find(x=>!x.cleared);
    if(first)spawnClash(first.x,first.z);
    sound.event('dhol');
  }
  for(const b of clashBursts){
    if(!b.userData.active)continue;
    b.userData.age+=dt;
    const p=b.userData.age/.55;
    if(p>=1){b.userData.active=false;b.visible=false;continue}
    const s=1.2+p*3.4;b.scale.set(s,s*.75,1);b.material.opacity=(1-p)*.75;
  }
  let impact=false;
  r.raiders.forEach((raider,i)=>{
    const actor=raidActors[i];
    if(raider.cleared){actor.root.visible=false;return}
    const dur=r.duration*(.94+i*.05);
    if(retreating){
      const flee=Math.min(1,(r.time-r.alarmTime-10)/1.8);
      raider.x=raider.tx+r.dir[0]*flee*16;
      raider.z=raider.tz+r.dir[1]*flee*16;
      actor.root.rotation.y=Math.atan2(r.dir[0],r.dir[1]);
    }else if(raider.stagger>0){
      // Reeling from a hero hit: hold position, face the hero, wobble
      raider.stagger-=dt;
      actor.root.rotation.y=Math.atan2(player.x-raider.x,player.z-raider.z);
      actor.root.rotation.z=Math.sin(t*13+i*2)*.28;
    }else{
      const p=Math.min(1,r.time/dur);
      raider.x=THREE.MathUtils.lerp(raider.sx,raider.tx,p);
      raider.z=THREE.MathUtils.lerp(raider.sz,raider.tz,p);
      actor.root.rotation.y=Math.atan2(raider.tx-raider.sx,raider.tz-raider.sz);
      if(p>=1)impact=true;
    }
    // Knockback from hero strikes decays quickly
    raider.x+=(raider.kbx||0);raider.z+=(raider.kbz||0);
    raider.kbx=(raider.kbx||0)*.82;raider.kbz=(raider.kbz||0)*.82;
    const y=terrainY(raider.x,raider.z)-0.08;
    actor.root.position.set(raider.x,y,raider.z);
    actor.root.visible=true;
    // Stagger when a defender is on top of this raider
    const pressed=r.alarmed&&campers.some(c=>Math.hypot(c.root.position.x-raider.x,c.root.position.z-raider.z)<2.6);
    actor.root.rotation.z=pressed?Math.sin(t*11+i*2)*.17:0;
    const stride=t*7+i;
    actor.legs.forEach((leg,j)=>leg.rotation.x=Math.sin(stride+j*Math.PI)*.38);
  });
  if(retreating&&r.time>r.alarmTime+11.8){
    endRaid(true,'The alarm rallied the Mavalas in time and the raiders fled back to the hills.');return;
  }
  if(impact){
    endRaid(false,'The raiders reached the hamlet before help arrived. Stores were lost and the villagers were shaken.');return;
  }
  raidBeacon.rotation.y=t*2.2;
  raidBeacon.position.y=terrainY(r.village[0],r.village[1])+3.6+Math.sin(t*2.5)*.22;
  raidSmokeSprites.forEach(s=>{
    const p=s.userData.phase;
    s.material.opacity=.55+.12*Math.sin(t*1.3+p);
    s.scale.set(4.4+Math.sin(t*.7+p)*.9,7.2+Math.sin(t*.9+p*2)*1.1,1);
  });
  el('raidClock').textContent=Math.max(0,Math.ceil(r.duration-r.time))+'s to impact';
  el('raidBar').style.width=((1-Math.min(1,r.time/r.duration))*100)+'%';
  el('raidCount').textContent=r.alarmed
    ?'Mavalas fighting at the village · strike raiders with E / J ('+r.cleared+' / '+r.count+' driven off)'
    :'Raiders '+r.count+' · '+(r.beats?'Beat the alarm drum again':'Beat the alarm drum twice at camp (E)');
}
function raiseAlarmBeat(){
  if(phase!=='raid'||!raidState||raidState.alarmed)return;
  const r=raidState;
  sound.event('dhol');
  if(r.beats===0||r.time-r.lastBeat>1.5){
    r.beats=1;r.lastBeat=r.time;
    el('raidHint').textContent='One beat struck — beat the dhol again!';
  }else{
    r.alarmed=true;r.alarmTime=r.time;
    sound.event('alarm');showWarCry('Har Har Mahadev');
    el('raidHint').textContent='The Mavalas are coming! Join the fight at the village — strike raiders with E / J / click.';
  }
}
let heroAttackUntil=0,heroStrikeCd=0;
// Hero melee strike: face the raider, lunge, clang, knockback + stagger.
// Raiders survive a few hits before being driven off for good.
function heroFight(i){
  if(performance.now()<heroStrikeCd)return;
  const r=raidState?.raiders[i];
  if(!r||r.cleared)return;
  heroStrikeCd=performance.now()+380;
  heroAttackUntil=heroStrikeCd;
  heading=Math.atan2(r.x-player.x,r.z-player.z);
  r.hp--;
  const dx=r.x-player.x,dz=r.z-player.z,L=Math.hypot(dx,dz)||1;
  r.kbx=(dx/L)*1.1;r.kbz=(dz/L)*1.1;
  r.stagger=Math.max(r.stagger||0,.45);
  spawnClash((player.x+r.x)/2,(player.z+r.z)/2);
  sound.event('clash');
  if(r.hp<=0)driveOffRaider(i);
}
function nearestEnemyUnit(maxDist=3.2){
  if(phase!=='battle')return null;
  let best=null,dist=maxDist;
  units.forEach((u,i)=>{
    if(!u.side||u.dead)return;
    const d=Math.hypot(player.x-u.x,player.z-u.z);
    if(d<dist){dist=d;best={unit:u,index:i,x:u.x,z:u.z,label:'Fight enemy',enemy:true}}
  });
  return best;
}
function battleFight(u){
  if(performance.now()<heroStrikeCd)return;
  heroStrikeCd=performance.now()+380;
  heroAttackUntil=heroStrikeCd;
  heading=Math.atan2(u.x-player.x,u.z-player.z);
  u.hp--;
  const dx=u.x-player.x,dz=u.z-player.z,L=Math.hypot(dx,dz)||1;
  u.kbx=(dx/L)*1.3;u.kbz=(dz/L)*1.3;
  u.stagger=Math.max(u.stagger||0,.5);
  spawnClash((player.x+u.x)/2,(player.z+u.z)/2);
  sound.event('clash');
  pendingScore+=2;mavalaPower=Math.min(100,mavalaPower+1);
  if(u.hp<=0&&!u.dead){
    u.dead=true;u.deathT=0;
    pendingScore+=10;mavalaPower=Math.min(100,mavalaPower+4);
    sound.event('dhol');
  }
  updatePower();ui();
}
function tryHeroAttack(){
  if(open)return;
  if(phase==='raid'){
    const t=nearestRaider(3.4);
    if(t){heroFight(t.raider);ui()}
  }else if(phase==='battle'){
    const t=nearestEnemyUnit(3.4);
    if(t)battleFight(t.unit);
  }
}
function driveOffRaider(i){
  if(phase!=='raid'||!raidState)return;
  const r=raidState.raiders[i];
  if(!r||r.cleared)return;
  r.cleared=true;raidState.cleared++;
  raidActors[i].root.visible=false;
  spawnClash(r.x,r.z);
  pendingScore+=10;mavalaPower=Math.min(100,mavalaPower+2);
  sound.event('dhol');sound.event('complete');
  if(raidState.cleared===raidState.count)
    endRaid(true,'You drove off every raider before they could reach the huts.');
}
function endRaid(success,text){
  if(phase!=='raid')return;
  raidActors.forEach(a=>a.root.visible=false);
  raidSmoke.visible=false;raidBeacon.visible=false;
  clashBursts.forEach(b=>{b.userData.active=false;b.visible=false});
  el('raidPanel').hidden=true;
  phase='raidEnd';
  if(success){
    pendingScore+=25;mavalaPower=Math.min(100,mavalaPower+6);
    if(raidState?.alarmed)showWarCry('Har Har Mahadev');
    sound.event('complete');
  }else{
    pendingScore-=20;mavalaPower=Math.max(20,mavalaPower-4);
    sound.event('raid');
  }
  dialogKind='raidResult';
  show({speaker:'Village headman',title:success?'The village is safe':'A village was struck',
    text:text+' '+(chapters[chapter].enemy==='Mughal'?'Mughal':'Adilshahi')+' riders were sighted near the hamlet.'});
  ui();
}

// Camp activity hub: each chapter has its own required task (first entry);
// the other two activities are optional bonus drills that rotate per chapter.
const activityDefs={
  dhol:{name:'War drum rally',desc:'Strike the dhol on the beat to muster the warband'},
  archery:{name:'Archery practice',desc:'Hit the bullseye · aiming drill'},
  routes:{name:'Read the patrols',desc:'Choose the safe route · planning drill'},
  build:{name:'Raise the foundation',desc:'Hammer each foundation stone into place'},
  scout:{name:'Scout the pass',desc:'Slip past the patrol when its back is turned'}
};
const chapterActivities=[
  ['dhol','archery','routes'],
  ['build','dhol','routes'],
  ['scout','archery','dhol']
];
const requiredActivity=ch=>chapterActivities[ch][0];
const chapterActivityList=ch=>chapterActivities[ch].map(id=>({id,...activityDefs[id]}));
const routeNames=['Ridge trail','River bed','Forest shortcut'];
const routePatrols=[[0,2,1],[2,0,1],[1,2,0]];
const completedActivities=new Set();
let hubOpen=false,hubGame=null;
function updateHubSummary(){
  const list=chapterActivityList(chapter),req=requiredActivity(chapter);
  const reqDone=completedActivities.has(req);
  el('hubStatus').textContent=reqDone
    ?'Required task complete · '+completedActivities.size+' / '+list.length+' activities done'+
      (completedActivities.size===list.length?' · All activities mastered!':'')
    :'Required task: '+activityDefs[req].name+' · '+completedActivities.size+' / '+list.length+' activities done';
  const depart=el('hubDepart');
  depart.disabled=!reqDone;
  depart.textContent=completedActivities.size===list.length
    ?'Begin the walk · bonus →':'Begin the walk →';
}
function openHub(){
  hubOpen=true;open=true;keys.clear();
  el('hub').hidden=false;renderHubMenu();
}
function closeHub(){
  hubOpen=false;open=false;hubGame=null;
  el('hub').hidden=true;el('hubGame').hidden=true;el('hubMenu').hidden=false;
  el('hubStrike').hidden=false;el('hubStrike').disabled=false;
}
function renderHubMenu(){
  hubGame=null;
  el('hubMenu').hidden=false;el('hubGame').hidden=true;
  el('hubEyebrow').textContent='CAMP ACTIVITY HUB · '+chapters[chapter].name.toUpperCase();
  el('hubTitle').textContent='Prepare the Mavalas';
  el('hubIntro').textContent=[
    'Torna needs its warband mustered. Beat the dhol rally to call the Mavalas together before the march.',
    'Rajgad rises stone by stone. Raise the first foundation stones with the builders before the march.',
    'Kondana hides behind Mughal patrols. Scout the pass unseen before leading the climb.'
  ][chapter];
  el('hubChoices').replaceChildren();
  const req=requiredActivity(chapter);
  chapterActivityList(chapter).forEach(a=>{
    const b=document.createElement('button');
    const done=completedActivities.has(a.id);
    const tag=done?' · Completed':a.id===req?' · Required task':' · Optional bonus';
    b.innerHTML='<strong>'+a.name+tag+'</strong><small>'+a.desc+'</small>';
    b.disabled=done;b.onclick=()=>startHubGame(a.id);
    el('hubChoices').append(b);
  });
  updateHubSummary();
}
function startHubGame(id){
  el('hubMenu').hidden=true;el('hubGame').hidden=false;
  el('hubBack').textContent='Back to camp';
  el('hubStrike').hidden=false;el('hubStrike').disabled=false;
  const stage=el('hubStage');stage.replaceChildren();
  if(id==='dhol'){
    const start=performance.now();
    hubGame={id,action:'timing',start,beats:[0,1,2,3,4].map(i=>({t:start+1500+i*820,judged:null})),
      score:0,hits:0,done:false};
    el('hubGameTitle').textContent='War drum · dhol';
    el('hubStrike').textContent='Strike · E';
    el('hubGameHelp').textContent='Press E or Space as the golden cursor crosses a beat ring.';
    const track=document.createElement('div');track.id='beatTrack';
    const zone=document.createElement('div');zone.id='beatZone';
    const cursor=document.createElement('div');cursor.id='beatCursor';
    stage.append(track,zone,cursor);
    hubGame.beats.forEach(b=>{
      const dot=document.createElement('div');dot.className='beatNote';
      dot.style.left=(((b.t-start+600)/5600)*100)+'%';
      b.el=dot;stage.append(dot);
    });
  }else if(id==='archery'){
    hubGame={id,action:'timing',start:performance.now(),shots:0,score:0,hits:0,done:false};
    el('hubGameTitle').textContent='Archery practice';
    el('hubStrike').textContent='Release · E';
    el('hubGameHelp').textContent='Press E or Space when the sight reaches the bullseye.';
    const target=document.createElement('div');target.id='archeryTarget';
    target.innerHTML='<i></i><i></i>';
    const aim=document.createElement('div');aim.id='aimDot';
    stage.append(target,aim);
  }else if(id==='build'){
    hubGame={id,action:'timing',stones:0,score:0,hits:0,done:false};
    foundationMeshes.forEach(s=>s.visible=false);
    el('hubGameTitle').textContent='Raise the foundation';
    el('hubStrike').textContent='Hammer · E';
    el('hubGameHelp').textContent='Press E to hammer each foundation stone into place (0 / 8).';
    const grid=document.createElement('div');grid.id='foundationGrid';
    for(let i=0;i<8;i++){const d=document.createElement('div');d.className='stoneDot';grid.append(d)}
    stage.append(grid);
  }else if(id==='scout'){
    hubGame={id,action:'timing',crossings:0,score:0,hits:0,done:false};
    el('hubGameTitle').textContent='Scout the pass';
    el('hubStrike').textContent='Slip past · E';
    el('hubGameHelp').textContent='Press E when the patrol\'s back is turned (its dot reaches the edge) to slip past — 3 crossings to reach the fort.';
    const track=document.createElement('div');track.className='hubTrack';
    const patrol=document.createElement('div');patrol.id='patrolDot';
    const scout=document.createElement('div');scout.id='scoutMark';scout.title='You';
    const goal=document.createElement('div');goal.id='scoutGoal';goal.title='Fort';
    stage.append(track,patrol,scout,goal);
  }else{
    hubGame={id,action:'choice',done:false};
    el('hubGameTitle').textContent='Scout the pass';
    el('hubStrike').hidden=true;
    el('hubGameHelp').textContent='Compare the patrol reports and choose the route with the fewest enemy patrols.';
    const wrap=document.createElement('div');wrap.id='routeChoices';
    routeNames.forEach((name,i)=>{
      const b=document.createElement('button');
      b.innerHTML='<strong>'+name+'</strong><small>Enemy patrols spotted: '+routePatrols[chapter][i]+
        (routePatrols[chapter][i]===0?' · covered approach':'')+'</small>';
      b.onclick=()=>hubChoice(i);
      wrap.append(b);
    });
    stage.append(wrap);
  }
  el('hubGameScore').textContent='0 pts';
}
function updateHubGame(now){
  if(!hubOpen||!hubGame||hubGame.action!=='timing'||hubGame.done)return;
  if(hubGame.id==='dhol'){
    const g=hubGame,p=Math.max(0,Math.min(1,(now-g.start+600)/5600));
    el('beatCursor').style.left=(p*100)+'%';
    g.beats.forEach(b=>{
      if(b.judged)b.el.className='beatNote '+b.judged;
      else b.el.style.transform='translateX(-50%) scale('+(Math.abs(now-b.t)<260?1.35:1)+')';
    });
    if(now>g.beats.at(-1).t+430)finishHubGame();
  }else if(hubGame.id==='archery'){
    const aim=Math.sin((now/1000)*2.3);
    el('aimDot').style.top=((1-aim)*42+8)+'%';
    hubGame.aim=aim;
    if(hubGame.shots>=3&&now>hubGame.lastShot+420)finishHubGame();
  }else if(hubGame.id==='scout'){
    const phase=Math.sin((now/1000)*1.4);
    el('patrolDot').style.left=(50+42*phase)+'%';
    el('patrolDot').classList.toggle('turned',Math.abs(phase)>.72);
  }
}
function hubStrike(){
  if(!hubOpen||!hubGame||hubGame.action!=='timing'||hubGame.done)return;
  const now=performance.now();
  if(hubGame.id==='dhol'){
    const g=hubGame;
    let best=null,d=Infinity;
    for(const b of g.beats){
      if(b.judged)continue;
      const diff=Math.abs(now-b.t);
      if(diff<d){d=diff;best=b}
    }
    sound.event('dhol');
    if(!best||d>420){
      el('hubGameHelp').textContent='Off beat — wait for the golden cursor to cross a ring.';
      return;
    }
    const perfect=d<110,pts=perfect?12:7;
    best.judged='hit';g.score+=pts;g.hits++;
    el('hubGameHelp').textContent=(perfect?'Perfect beat!':'Close beat!')+' +'+pts+' pts ('+g.hits+' / 5)';
    sound.event('complete');
  }else if(hubGame.id==='build'){
    const g=hubGame;
    g.stones++;g.hits=g.stones;g.score+=3;
    if(foundationMeshes[g.stones-1])foundationMeshes[g.stones-1].visible=true;
    const dots=el('foundationGrid')?.children;
    if(dots&&dots[g.stones-1])dots[g.stones-1].classList.add('set');
    sound.event('hammer');
    el('hubGameHelp').textContent='Stone '+g.stones+' laid ('+g.stones+' / 8). The foundation rises.';
    if(g.stones>=8)finishHubGame();
  }else if(hubGame.id==='scout'){
    const g=hubGame,phase=Math.sin((now/1000)*1.4);
    if(Math.abs(phase)>.72){
      g.crossings++;g.hits=g.crossings;g.score+=12;
      sound.event('slip');
      el('hubGameHelp').textContent='Past the patrol, unseen! ('+g.crossings+' / 3 crossings)';
      if(g.crossings>=3)finishHubGame();
    }else{
      g.crossings=Math.max(0,g.crossings-1);g.hits=g.crossings;
      sound.event('spotted');
      el('hubGameHelp').textContent='Spotted! Wait until the patrol reaches the edge (back turned), then slip past.';
    }
  }else{
    const g=hubGame,aim=Math.sin((now/1000)*2.3),dist=Math.abs(aim);
    const pts=dist<.13?15:dist<.32?10:dist<.58?5:0;
    const mark=document.createElement('div');mark.className='arrowMark';
    mark.style.top=((1-aim)*42+8)+'%';
    el('hubStage').append(mark);
    sound.event('bow');
    g.shots++;g.lastShot=now;g.score+=pts;
    if(pts){g.hits++;sound.event('complete')}
    el('hubGameHelp').textContent=(pts===15?'Bullseye!':pts?'Hit!':'Missed the target.')+
      (pts?' +'+pts+' pts':'')+' ('+g.shots+' / 3 arrows)';
  }
  el('hubGameScore').textContent=hubGame.score+' pts';
  el('hubStrike').disabled=true;
  setTimeout(()=>{if(hubOpen&&hubGame&&!hubGame.done)el('hubStrike').disabled=false},180);
}
function finishHubGame(){
  if(!hubGame||hubGame.done)return;
  hubGame.done=true;
  const g=hubGame,need={dhol:3,archery:2,build:8,scout:3}[g.id]??2;
  const bonus=g.hits>=need?10:0,total=g.score+bonus;
  pendingScore+=total;
  if(bonus)mavalaPower=Math.min(100,mavalaPower+3);
  completedActivities.add(g.id);
  el('hubStrike').disabled=true;el('hubStrike').hidden=true;
  el('hubGameHelp').textContent=activityDefs[g.id].name+
    ' complete · '+total+' pts'+(bonus?' including +10 drill bonus':'')+'. Choose another activity or set out.';
  el('hubGameScore').textContent='+'+total+' pts';
  sound.event(bonus?'complete':'dialog');
  updateHubSummary();ui();
}
function hubChoice(i){
  if(!hubGame||hubGame.done)return;
  hubGame.done=true;
  const correct=i===chapter;
  [...el('routeChoices').children].forEach((b,j)=>{
    b.disabled=true;
    if(j===chapter)b.classList.add('good');
    else if(j===i)b.classList.add('bad');
  });
  pendingScore+=correct?20:5;
  if(correct)mavalaPower=Math.min(100,mavalaPower+4);
  completedActivities.add('routes');
  el('hubGameScore').textContent=correct?'+20 pts':'+5 pts';
  el('hubGameHelp').textContent=correct
    ?routeNames[i]+' is clear of patrols. The Mavalas can move unseen. (+20 pts, +4 power)'
    :'A patrol holds '+routeNames[i]+'. Choose '+routeNames[chapter]+' instead. (+5 pts)';
  sound.event(correct?'complete':'dialog');
  updateHubSummary();ui();
}
const fields=createFieldTimers(plots.length);
let lastRegrowthSecond=-1;
function resetFields(){fields.reset();lastRegrowthSecond=-1}
function fieldRipe(i,now=Date.now()){return fields.ripe(i,now)}
function nearbyField(){
  if(!['hub','ready','finish'].includes(phase)||open||finished)return null;
  let best=null,dist=3.5;
  plots.forEach((p,i)=>{
    const d=Math.hypot(player.x-p.x,player.z-p.z);
    if(fieldRipe(i)&&d<dist){best={...p,index:i,label:'Harvest field '+(i+1),field:true};dist=d}
  });
  return best;
}
function nearestRaider(maxDist=3.2){
  if(!raidState)return null;
  let best=null,dist=maxDist;
  raidState.raiders.forEach((r,i)=>{
    if(r.cleared)return;
    const d=Math.hypot(player.x-r.x,player.z-r.z);
    if(d<dist){dist=d;best={x:r.x,z:r.z,label:'Fight raider',raider:i}}
  });
  return best;
}
function interactionTarget(){
  if(phase==='battle'&&!open){
    const best=nearestEnemyUnit();
    if(best)return best;
  }
  if(phase==='raid'&&raidState&&!open){
    const best=nearestRaider();
    if(best)return best;
  }
  const s=current();
  if(s&&Math.hypot(player.x-s.x,player.z-s.z)<3.5)return s;
  return nearbyField();
}
function updateRegrowth(now){
  const second=Math.floor(now/1000);
  if(second===lastRegrowthSecond)return;
  lastRegrowthSecond=second;
  const {ready,next}=fields.status(now);
  const remaining=next===null?0:Math.max(0,Math.ceil((next-now)/1000));
  const timer=next!==null?' · Next '+Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0'):'';
  el('regrowth').textContent='Optional fields '+ready+' / '+plots.length+timer;
}
const player=V(0,0,23), keys=new Set(), camTarget=V(0,0,0), desired=V(0,0,0);
let intro=0,walk=0,heading=0,moving=false;
function current(){
  if(phase==='talk'){
    const [x,z]=worlds[chapter].camp;
    return {...chapters[chapter].scenes[0],x,z};
  }
  if(phase==='raid'||phase==='raidEnd'){
    const [x,z]=alarmPosts[chapter];
    return {x,z,label:'Sound the alarm drum',alarm:true};
  }
  if(phase==='hub'||phase==='ready'){
    const [x,z]=campPoint(chapter,-3,1);
    return {x,z,label:'Camp activity hub',hub:true};
  }
  const site=sites[chapter];
  if(phase==='finish')return {...chapters[chapter].scenes[1],
    ...(chapter?{x:site.rest[0],z:site.rest[1]+3}:{})};
  if(phase==='training')return {x:site.training[0],z:site.training[1],label:'Training house'};
  if(phase==='shop')return {x:site.shop[0],z:site.shop[1],label:'Supply shop'};
  if(phase==='rest')return {x:site.rest[0],z:site.rest[1],label:'Fort quarters'};
  if(phase==='depart')return {x:site.gate[0],z:site.gate[1]+5.5,label:'Fort gate'};
  return null;
}
function near(){return !!interactionTarget()}
function ui(){
  const c=chapters[chapter],s=current();
  el('title').textContent=c.name;el('subtitle').textContent=c.subtitle;
  const objectives={talk:'Speak with '+c.scenes[0].label+'.',
    raid:'Village under attack! Sound the alarm drum or drive off the raiders.',
    raidEnd:'Speak with the village headman.',
    hub:'Complete the required task at the camp activity hub: '+activityDefs[requiredActivity(chapter)].name+'.',
    ready:'Open the camp activity hub at the council table.',
    march:'The Mavalas are walking toward '+c.name+'.',
    battle:compactUI.matches?'Fight the enemy line! Tap Interact to strike · tap Rally to rally.':'Fight the enemy line! Strike with E / J / click · Rally with R.',
    finish:'Visit '+c.scenes[1].label+' to hear the outcome.',
    training:'Visit the training house.',trainingActive:'Mavalas are training.',
    shop:'Visit the fort supply shop.',rest:'Visit the fort quarters to rest.',restActive:'The Mavalas are resting.',
    depart:'Return to the gate to depart.',travel:'Travel to the next camp.'};
  el('objective').textContent=finished?'Campaign complete.':objectives[phase];
  el('progress').textContent='Fort '+(chapter+1)+' / 3 · Task '+(completedActivities.has(requiredActivity(chapter))?'ready':'pending');
  el('score').textContent=totalScore;
  el('pending').textContent=pendingScore?(pendingScore>0?'+':'')+pendingScore+' pending':'';
  el('encounter').hidden=phase!=='battle';
  el('enemyName').textContent=c.enemy;
  updatePower();
}
function show(s){
  open=true;keys.clear();el('speaker').textContent=s.speaker;el('lineTitle').textContent=s.title;
  el('line').textContent=s.text;el('dialog').hidden=false;el('next').focus();sound.event('dialog');
}
function interact(){
  if(viewingFort)setFortView(false);
  if(open)return;
  const s=interactionTarget();
  if(!s)return;
  if(s.enemy){battleFight(s.unit);return}
  if(s.raider!==undefined){heroFight(s.raider);ui();return}
  if(s.alarm){raiseAlarmBeat();return}
  if(s.field){
    if(!fields.harvest(s.index))return;
    lastRegrowthSecond=-1;
    harvestEffect(s.x,s.z);sound.event('harvest');
    const firstHarvest=!harvested.includes(s.index);
    if(firstHarvest)harvested.push(s.index);
    mavalaPower=Math.min(100,mavalaPower+(firstHarvest?5:2));
    if(phase==='finish')totalScore+=10;else pendingScore+=10;
    ui();return;
  }
  if(phase==='hub'||phase==='ready'){openHub();return}
  if(phase==='training'){
    trainingStart.copy(player);
    el('chapterCard').classList.remove('play');victoryUntil=0;
    phase='trainingActive';activityTime=0;keys.clear();sound.event('chapter');ui();return
  }
  if(phase==='shop'){openShop();return}
  if(phase==='rest'){phase='restActive';activityTime=0;keys.clear();ui();return}
  if(phase==='depart'){advanceChapter();return}
  if(phase==='talk'||phase==='finish'){dialogKind=phase;show(s)}
}
function next(){
  if(!open)return;
  open=false;el('dialog').hidden=true;
  if(finished){restart();return}
  if(dialogKind==='council'){el('next').textContent='Continue →';beginMarch()}
  else if(dialogKind==='talk'){startRaid();phase='raid';step=1}
  else if(dialogKind==='raidResult'){phase='hub'}
  else if(dialogKind==='finish'){phase='training'}
  ui();
}
function restart(){
  if(viewingFort)setFortView(false);
  chapter=0;step=0;open=false;finished=false;intro=0;heading=0;keys.clear();
  phase='talk';harvested=[];totalScore=0;pendingScore=0;battleTime=0;victoryUntil=0;flagChangeStart=0;dialogKind='';securedForts.clear();resetFields();
  completedActivities.clear();raidState=null;el('raidPanel').hidden=true;raidActors.forEach(a=>a.root.visible=false);raidSmoke.visible=false;raidBeacon.visible=false;
  mavalaPower=60;lastRally=-4;activityTime=0;coins=0;accessories=0;bought.clear();shopOpen=false;
  closeHub();el('shop').hidden=true;
  player.set(worlds[0].spawn[0],0,worlds[0].spawn[1]);el('dialog').hidden=true;el('next').textContent='Continue →';
  buildFort(0);ui();chapterCard(0);
}
const keyMap={ArrowUp:'w',ArrowDown:'s',ArrowLeft:'a',ArrowRight:'d'};
addEventListener('keydown',e=>{
  const k=keyMap[e.key]||e.key.toLowerCase();
  if(settingsOpen){
    if(k==='escape'){e.preventDefault();setSettings(false);return}
    if(k==='tab'){
      const buttons=[...el('settings').querySelectorAll('button:not(:disabled)')].filter(b=>b.getClientRects().length);
      const i=buttons.indexOf(document.activeElement);
      if(e.shiftKey&&i<=0){e.preventDefault();buttons.at(-1).focus()}
      else if(!e.shiftKey&&i===buttons.length-1){e.preventDefault();buttons[0].focus()}
      return;
    }
    if(![' ','enter'].includes(k))e.preventDefault();
    return;
  }
  if(e.target instanceof HTMLButtonElement&&[' ','enter'].includes(k))return;
  if(el('mapPanel').classList.contains('expanded')){
    if(k==='escape'){el('mapExpand').click();return}
    if(e.target===el('mapExpand')&&[' ','enter'].includes(k))return;
    if(['w','a','s','d','e',' ','enter'].includes(k)){e.preventDefault();return}
  }
  if(['w','a','s','d','e',' ','enter'].includes(k))e.preventDefault();
  if(shopOpen){if(!e.repeat&&['e',' ','enter'].includes(k)&&bought.size)closeShop();return}
  if(hubOpen){
    if(!e.repeat&&k==='escape'){if(hubGame)renderHubMenu();return}
    if(!e.repeat&&['e',' ','enter'].includes(k)&&hubGame?.action==='timing'){hubStrike();return}
    return;
  }
  if(open){if(!e.repeat&&['e',' ','enter'].includes(k))next();return}
  if(k==='r'&&!e.repeat){rally();return}
  if(k==='j'&&!e.repeat){tryHeroAttack();return}
  if(['w','a','s','d'].includes(k)){if(viewingFort)setFortView(false);victoryUntil=0;keys.add(k);intro=8}
  if(!e.repeat&&['e',' '].includes(k)){if(viewingFort)setFortView(false);intro=8;interact()}
});
addEventListener('keyup',e=>keys.delete(keyMap[e.key]||e.key.toLowerCase()));
addEventListener('blur',()=>keys.clear());
el('next').onclick=next;el('interact').onclick=interact;
el('rally').onclick=rally;
renderer.domElement.addEventListener('pointerdown',()=>{if((phase==='raid'||phase==='battle')&&!open)tryHeroAttack()});
el('shopDone').onclick=closeShop;
el('hubBack').onclick=renderHubMenu;
el('hubStrike').onclick=hubStrike;
el('hubDepart').onclick=()=>{
  if(!completedActivities.has(requiredActivity(chapter)))return;
  const bonus=completedActivities.size===chapterActivityList(chapter).length;
  if(bonus){pendingScore+=15;mavalaPower=Math.min(100,mavalaPower+4)}
  closeHub();beginMarch();
};
document.querySelectorAll('[data-key]').forEach(b=>{
  b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);if(viewingFort)setFortView(false);victoryUntil=0;intro=8;keys.add(b.dataset.key)});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(type,()=>keys.delete(b.dataset.key));
});
function blocked(x,z){
  return walls.some(w=>{
    if(w.ellipse)return ((x-w.cx)/w.rx)**2+((z-w.cz)/w.rz)**2<1;
    if(w.cx!==undefined)return Math.hypot(x-w.cx,z-w.cz)<w.r+.3;
    if(w.ax!==undefined){
      const dx=w.bx-w.ax,dz=w.bz-w.az;
      const t=Math.max(0,Math.min(1,((x-w.ax)*dx+(z-w.az)*dz)/(dx*dx+dz*dz)));
      return Math.hypot(x-w.ax-t*dx,z-w.az-t*dz)<w.r+.38;
    }
    return x>w.x-.38&&x<w.x+w.w+.38&&z>w.z-.38&&z<w.z+w.d+.38;
  });
}
function resize(){
  renderer.setSize(innerWidth,innerHeight,false);
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
}
addEventListener('resize',resize);resize();
const offset=V(10.5,8.5,15),look=V(0,1,0);
let lastHoof=0;
let lastMapUpdate=0;
// Dynamic resolution scaling: hold a frame-rate target by trading pixel
// density, stepping back up when the device has headroom.
const maxPR=Math.min(devicePixelRatio||1,1.25);
let dynPR=maxPR,drsAcc=0,drsFrames=0,drsClock=0;
function updateResolution(elapsed,t){
  if(elapsed<=0||elapsed>1)return;
  drsAcc+=elapsed;drsFrames++;
  if(t-drsClock<2||!drsFrames)return;
  const avg=drsAcc/drsFrames;drdrsReset();
  let next=dynPR;
  if(avg>.021&&dynPR>.6)next=Math.max(.6,+(dynPR-.12).toFixed(2));
  else if(avg<.0125&&dynPR<maxPR)next=Math.min(maxPR,+(dynPR+.06).toFixed(2));
  if(next!==dynPR){dynPR=next;renderer.setPixelRatio(dynPR);resize()}
  function drdrsReset(){drsAcc=0;drsFrames=0;drsClock=t}
}
function animate(){
  requestAnimationFrame(animate);
  const elapsed=clock.getDelta(),dt=Math.min(elapsed,.05),t=clock.elapsedTime;
  updateResolution(elapsed,t);
  if(settingsOpen){
    sound.tick(false,phase,chapter);
    renderer.render(scene,camera);return;
  }
  wind.value=t;intro+=elapsed;
  waterTex.offset.set((t*.015)%1,(t*.01)%1);
  updateRaid(Math.min(elapsed,.25),t);
  updateHubGame(performance.now());
  if(['march','travel','trainingActive','restActive'].includes(phase)){
    activityTime+=Math.min(elapsed,.25);
    const duration=phase==='travel'?TRAVEL_DURATION:phase==='march'?MARCH_DURATION:phase==='trainingActive'?8:5;
    el('objective').textContent=(phase==='travel'?'Traveling to the next camp':
      phase==='march'?'Walking to '+chapters[chapter].name:
      phase==='trainingActive'?'Training':'Resting')+' · '+Math.max(0,Math.ceil(duration-activityTime))+'s';
    if(phase==='travel'){
      const p=Math.min(1,activityTime/duration);
      player.copy(transferCurve.getPointAt(p));
      const dir=transferCurve.getTangentAt(p);heading=Math.atan2(dir.x,dir.z);
      if(p===1)arriveChapter();
    }else if(phase==='march'){
      const p=Math.min(1,activityTime/duration);
      player.copy(marchCurve.getPointAt(p));
      const dir=marchCurve.getTangentAt(p);heading=Math.atan2(dir.x,dir.z);
      if(p===1){phase='battle';battleTime=0;resetBattleUnits();lastRally=-4;sound.event('battle');sound.event('battleCry');showWarCry('Har Har Mahadev');ui()}
    }else if(activityTime>=duration){
      if(phase==='trainingActive'){mavalaPower=Math.min(100,mavalaPower+10);phase='shop';sound.event('complete')}
      else{mavalaPower=Math.min(100,mavalaPower+5);phase='depart';sound.event('chapter')}
      ui();
    }
  }
  if(phase==='battle'){
    battleTime+=Math.min(elapsed,.25);
    const progress=Math.min(1,battleTime/BATTLE_DURATION);
    el('battleClock').textContent=Math.ceil(BATTLE_DURATION-battleTime)+'s left';
    el('marathaBar').style.width=Math.max(0,mavalaPower-progress*18)+'%';
    el('enemyBar').style.width=(Math.pow(1-progress,mavalaPower/75)*100)+'%';
    updatePower();
    if(progress===1){
      pendingScore+=100;
      totalScore+=pendingScore;pendingScore=0;coins+=30;
      phase='finish';step=1;sound.event('complete');secureFort();ui();
    }
  }
  if(phase==='march'||phase==='travel')animateMarch(Math.min(1,activityTime/(phase==='travel'?TRAVEL_DURATION:MARCH_DURATION)),t);
  else animateUnits(battleTime,phase==='battle');
  animateEncounterRiders(t,phase==='battle');
  if(phase==='trainingActive'){
    const [x,z]=sites[chapter].pavilion;
    player.copy(trainingStart).lerp(V(x+.9,.36,z+1.1),THREE.MathUtils.smoothstep(activityTime,0,1.1));
    player.lerp(V(x+1.7,0,z+3.5),THREE.MathUtils.smoothstep(activityTime,6.8,8));
    heading=Math.PI;
  }
  animateDust(battleTime,phase==='battle');
  animateCourtyard(t);
  animateVillageLife(t);
  for(const r of [...riders,...roamers])r.root.visible=phase!=='battle';
  if(phase!=='battle'&&t-lastHoof>1.1&&riders.some(r=>r.root.position.distanceTo(player)<14)){
    sound.event('hoof');lastHoof=t;
  }
  const now=Date.now();
  updateRegrowth(now);
  cropGroups.forEach((g,i)=>{
    g.scale.y=fields.growth(i,now);
  });
  for(let i=ripples.length-1;i>=0;i--){
    const r=ripples[i],p=(performance.now()-r.start)/1100;
    if(p>=1){
      scene.remove(r.group);r.group.children[0].geometry.dispose();r.material.dispose();ripples.splice(i,1);
    }else{
      r.group.scale.set(1+p*4,1,1+p*4);r.material.opacity=(1-p)*.9;
    }
  }
  const sx=(keys.has('d')?1:0)-(keys.has('a')?1:0);
  const sy=(keys.has('s')?1:0)-(keys.has('w')?1:0);
  const norm=Math.hypot(sx,sy)||1;
  const dx=(sx*.8+sy*.6)/norm,dz=(-sx*.6+sy*.8)/norm;
  moving=!open&&!['march','travel','trainingActive','restActive'].includes(phase)&&(sx!==0||sy!==0);
  sound.tick(moving||phase==='march'||phase==='travel',phase,chapter);
  if(moving){
    const x=THREE.MathUtils.clamp(player.x+dx*dt*6,MAP.minX,MAP.maxX);
    const z=THREE.MathUtils.clamp(player.z+dz*dt*6,MAP.minZ,MAP.maxZ);
    if(!blocked(x,player.z))player.x=x;
    if(!blocked(player.x,z))player.z=z;
    const target=Math.atan2(dx,dz);
    heading+=Math.atan2(Math.sin(target-heading),Math.cos(target-heading))*Math.min(dt*12,1);
    walk+=dt*11;
  }
  hero.root.position.copy(player);
  if(phase!=='trainingActive')hero.root.position.y=terrainY(player.x,player.z);
  hero.root.rotation.y=heading;
  const walking=moving||phase==='travel'||phase==='march';
  const stride=walking&&!moving?t*7.6:walk;
  hero.body.position.y=walking?Math.abs(Math.sin(stride))*.035:Math.sin(t*2)*.012;
  if(!hero.customModel){
    hero.legs.forEach((leg,i)=>leg.rotation.x=walking?Math.sin(stride+i*Math.PI)*.42:0);
    hero.arms.forEach((arm,i)=>arm.rotation.x=walking?Math.sin(stride+i*Math.PI)*.3:0);
  }
  if(performance.now()<heroAttackUntil){
    // Strike: right arm chops overhead while the body lunges toward the target
    const p=1-(heroAttackUntil-performance.now())/380,swing=Math.sin(p*Math.PI);
    if(!hero.customModel&&hero.arms[1])hero.arms[1].rotation.x=-.4-swing*1.9;
    hero.root.position.x+=Math.sin(heading)*swing*.35;
    hero.root.position.z+=Math.cos(heading)*swing*.35;
  }
  for(const m of mavalaMixers)m.update(dt);
  if(phase==='trainingActive'&&!hero.customModel){
    hero.arms.forEach((arm,i)=>arm.rotation.x=Math.sin(t*2+i*Math.PI)*.7);
    hero.legs.forEach((leg,i)=>leg.rotation.x=Math.sin(t*2+i*Math.PI)*.16);
  }
  if(!hero.customModel)hero.cape.rotation.z=Math.sin(t*3)*.025;
  sun.position.set(player.x-35,60,player.z+24);
  sun.target.position.set(player.x,0,player.z);
  const s=current();
  npc.root.visible=!!s&&phase==='talk';
  if(npc.root.visible){npc.root.position.set(s.x,0,s.z);npc.root.rotation.y=.5}
  ring.visible=!!s;beacon.visible=!!s;
  if(s){
    ring.position.set(s.x,.075,s.z);
    beacon.position.set(s.x,2.8+Math.sin(t*2.5)*.18,s.z);
    gem.rotation.y=t*1.5;
  }
  if(flagChangeStart){
    const p=reducedMotion?1:Math.min(1,(performance.now()-flagChangeStart)/2400);
    for(const f of flags){
      if(p>=.5&&!f.mesh.userData.maratha){
        marathaFlag(f.mesh);
        f.base=f.mesh.geometry.attributes.position.array.slice();
      }
      const lowered=p<.5?THREE.MathUtils.smoothstep(p,0,.5):1-THREE.MathUtils.smoothstep(p,.5,1);
      f.mesh.position.y=f.height-3.2*lowered;
    }
    if(p===1)flagChangeStart=0;
  }
  for(const f of [...flags,...remoteFlags]){
    const a=f.mesh.geometry.attributes.position;
    for(let i=0;i<a.count;i++){
      const x=f.base[i*3],y=f.base[i*3+1];
      a.setZ(i,Math.sin(x*3-t*3+y*2)*.18*(x+1.3)/2.6);
    }
    a.needsUpdate=true;
  }
  clouds.position.x=Math.sin(t*.035)*5;
  for(const v of mist)v.m.position.x=v.x+Math.sin(t*.045+v.x)*3;
  motes.position.x=Math.sin(t*.4)*.8;motes.position.y=Math.sin(t*.7)*.15;
  for(const f of flyers){
    const a=t*1.2+f.phase;
    f.root.position.set(f.x+Math.sin(a*.7)*1.2,1.3+Math.sin(a*1.7)*.25,f.z+Math.cos(a*.7)*1.1);
    f.root.rotation.y=a*.7;
    f.left.rotation.z=Math.sin(t*18+f.phase)*.8;
    f.right.rotation.z=-Math.sin(t*18+f.phase)*.8;
  }
  sky.position.copy(camera.position);
  const blend=reducedMotion?1:THREE.MathUtils.smoothstep(intro,0,5);
  desired.copy(player).add(offset);
  const camp=worlds[chapter].camp;
  const sweep=V(camp[0]+24-intro*2,26+intro*.3,camp[1]+29-intro*.3);
  desired.lerp(sweep,1-blend);
  camTarget.copy(player).add(look);
  camTarget.lerp(V(camp[0]*.65,1,camp[1]*.65-5),1-blend);
  if((phase==='march'||phase==='travel')&&!viewingFort){
    desired.copy(player).add(V(10,8,13));camTarget.copy(player).add(V(0,1,-2));
  }
  if(phase==='trainingActive'&&!viewingFort){
    const [x,z]=sites[chapter].pavilion;
    // Stay below the pavilion roof so the practice remains visible.
    camTarget.set(x,1.3,z+1);
    desired.set(x+1.35,2.25,z+7.5);
  }
  if(phase==='restActive'&&!viewingFort){
    const [x,z]=sites[chapter].rest;
    desired.set(x+12,10,z+10);camTarget.set(x,1,z);
  }
  if(phase==='battle'&&!viewingFort){
    const a=battleTime*.06;
    const [bx,bz]=battleSites[chapter];
    if(chapter===0){
      desired.set(bx+5*Math.cos(a*.5),18,bz+22+2*Math.sin(a*.5));
      camTarget.set(bx,3,bz-3);
    }else{
      desired.set(bx+11*Math.cos(a),19,bz+24+5*Math.sin(a));
      camTarget.set(bx,3,bz-3);
    }
  }
  if(phase==='finish'&&performance.now()<victoryUntil&&!viewingFort&&!reducedMotion){
    const [x,z]=sites[chapter].gate;
    desired.set(x+12,14,z+17);camTarget.set(x,5,z);
  }
  if(viewingFort){
    const a=.52+(reducedMotion?0:Math.sin((performance.now()/1000-viewStart)*.09)*.34);
    desired.set(Math.sin(a)*56,32,Math.cos(a)*56-24);
    camTarget.set(0,1,-24);
  }
  const nearby=interactionTarget();
  const playerCamera=!viewingFort&&!['march','travel','battle','trainingActive','restActive'].includes(phase)&&
    !(phase==='finish'&&performance.now()<victoryUntil&&!reducedMotion&&!open);
  document.body.classList.toggle('interacting',open);
  document.body.classList.toggle('training-session',phase==='trainingActive'&&!viewingFort);
  document.body.classList.toggle('encounter-session',phase==='battle'&&!viewingFort);
  let cameraAnchor=null;
  if(playerCamera){
    cameraAnchor=player.clone().add(V(0,1.4,0));
    if(nearby&&!nearby.field){
      const focus=V(nearby.x,1.4,nearby.z);
      cameraAnchor.lerp(focus,.45);
      camTarget.copy(cameraAnchor);
      desired.copy(cameraAnchor).add(open?V(4,3,6):V(8,7,11));
    }else if(open){
      camTarget.copy(cameraAnchor);
      desired.copy(cameraAnchor).add(V(4,3,6));
    }
    const safe=chooseCamera(cameraAnchor,desired,cameraSolids);
    desired.set(safe.x,safe.y,safe.z);
  }
  const trainingView=!viewingFort&&(phase==='trainingActive'||
    (phase==='training'&&nearby?.label==='Training house'));
  if(trainingView){
    const [x,z]=sites[chapter].pavilion;
    if(phase==='training'){
      camTarget.set(x*.65+player.x*.35,1.3,z*.65+player.z*.35);
      desired.set(x+1.35,2.25,z+7.5);
    }
    cameraAnchor=camTarget.clone();
    const safe=chooseCamera(cameraAnchor,desired,cameraSolids);
    desired.set(safe.x,safe.y,safe.z);
  }
  camera.position.lerp(desired,1-Math.exp(-Math.min(elapsed,1)*3.4));
  if(cameraAnchor){
    const safe=clipCamera(cameraAnchor,camera.position,cameraSolids);
    camera.position.set(safe.x,safe.y,safe.z);
  }
  camera.lookAt(camTarget);
  // Keep the lower follow camera above the terrain on slopes
  const minCamY=terrainY(camera.position.x,camera.position.z)+1.4;
  if(camera.position.y<minCamY)camera.position.y=minCamY;
  camera.updateMatrixWorld();
  const [tx,tz]=sites[chapter].pavilion;
  const label=V(tx,5,tz).project(camera),labelEl=el('trainingLabel');
  const showLabel=!open&&label.z<1&&Math.abs(label.x)<.95&&Math.abs(label.y)<.9&&
    (viewingFort||player.distanceTo(V(tx,0,tz))<15);
  labelEl.hidden=!showLabel;
  if(showLabel){labelEl.style.left=(label.x*.5+.5)*innerWidth+'px';labelEl.style.top=(-label.y*.5+.5)*innerHeight+'px'}
  const target=interactionTarget();
  if(t-lastMapUpdate>.2){
    const [ox,oz]=origins[chapter];
    const globalPoint=([x,z],i)=>[x+origins[i][0],z+origins[i][1]];
    const mapForts=worlds.map((w,i)=>({
      name:chapters[i].name,secured:securedForts.has(i),
      outline:fortCache[i].outline.map(p=>globalPoint(p,i)),
      camp:globalPoint(w.camp,i),route:w.route.map(p=>globalPoint(p,i)),
      arrival:globalPoint(w.arrival,i),fields:w.fields.map(p=>globalPoint(p,i)),
      gate:globalPoint(sites[i].gate,i),
      labelPosition:globalPoint([sites[i].gate[0],sites[i].gate[1]-12],i)
    }));
    const objective=current();
    drawAreaMap(el('mapCanvas'),geographicBounds,mapForts,[player.x+ox,player.z+oz],
      objective?[objective.x+ox,objective.z+oz]:null);
    const objDistEl=el('objDist');
    if(objective&&objDistEl){
      const dd=Math.hypot(player.x-objective.x,player.z-objective.z);
      objDistEl.textContent='◆ '+Math.round(dd)+' m';
      objDistEl.hidden=false;
    }else if(objDistEl)objDistEl.hidden=true;
    lastMapUpdate=t;
  }
  const actKey=compactUI.matches?'Tap Interact':'E';
  el('prompt').textContent=target&&target.field?actKey+' · Optional harvest +10':target?actKey+' · '+(target.label||target.title||'Interact'):actKey+' · Interact';
  el('prompt').hidden=!(target&&!open);
  renderer.render(scene,camera);
}
player.set(worlds[0].spawn[0],0,worlds[0].spawn[1]);
cacheForts();buildFort(0);ui();chapterCard(0);
camera.position.copy(player).add(V(15,15,21));
requestAnimationFrame(animate);
