// ============================================================
// SWARAJYA - MARATHA CINEMATIC AUDIO ENGINE
// Pre-rendered instrument samples, warm mastering and crossfades
// ============================================================

const SCALE = [0, 2, 4, 7, 9];                 // Bhupali (Sa Re Ga Pa Dha)
const CHAPTER_ROOTS = [60, 62, 64];

const THEME = [
  [0,0,2],[2,2,2],[4,4,3],[7,2,2],
  [9,0,3],[7,2,2],[4,4,4],[0,0,4]
];

const WAR_MOTIVE = [
  [0,4,1],[1,4,1],[2,5,2],[4,4,1],
  [5,2,1],[6,4,2],[8,5,1],[9,4,1],
  [10,2,2],[12,4,4]
];

const CHANTS = {
  harHarMahadev: [
    [0,0,'a',1],[1,0,'a',1],[2,2,'a',1.5],
    [3.5,3,'a',1],[4.5,2,'e',2.5]
  ],
  jaiBhavani: [
    [0,4,'i',2],[2,4,'a',1.5],
    [3.5,3,'a',1],[4.5,2,'i',3]
  ]
};

const VOWELS = {
  a:[730,1120,2550],
  e:[530,1840,2450],
  i:[310,2250,3000],
  u:[350,820,2250]
};

const PHRASES = {
  hills: [
    [[0,0,4],[4,1,2],[6,2,4],[10,1,2]],
    [[0,2,3],[3,3,3],[6,4,4],[12,2,4]],
    [[0,0,3],[4,2,2],[8,3,4],[12,1,4]],
    [[0,4,4],[4,3,2],[8,2,4],[12,0,4]]
  ],
  journey: [
    [[0,0,2],[2,2,2],[4,3,2],[6,4,2],[8,3,2],[10,2,2],[12,0,4]],
    [[0,2,2],[2,3,2],[4,4,4],[8,3,2],[10,2,2],[12,4,4]],
    [[0,0,2],[4,2,2],[6,3,2],[8,4,2],[10,3,2],[12,2,4]],
    [[0,4,2],[2,3,2],[4,2,2],[8,0,4],[12,2,4]]
  ],
  encounter: [
    [[0,4,1],[2,4,1],[4,5,2],[8,4,1],[10,3,1],[12,4,2]],
    [[0,5,1],[2,4,1],[4,2,2],[8,4,1],[10,5,1],[12,4,2]],
    [[0,4,1],[2,2,1],[4,4,2],[8,5,1],[10,4,1],[12,2,2]],
    [[0,4,1],[2,5,1],[4,4,2],[8,2,1],[10,0,1],[12,2,2]]
  ],
  victory: [
    [[0,0,2],[2,2,2],[4,4,2],[6,5,4],[10,4,2],[12,5,4]],
    [[0,4,2],[2,5,2],[4,7,4],[8,5,2],[10,4,2],[12,2,4]],
    [[0,5,2],[2,4,2],[4,2,2],[6,4,4],[10,5,2],[12,7,4]],
    [[0,4,2],[4,2,2],[8,0,6]]
  ]
};

// Lavani keherwa feel: two 8-beat cycles of dhol strokes per 16-step bar.
const LAVANI_GE=[0,1,4,6,8,9,12,14],LAVANI_NA=[2,3,5,7,10,11,13,15];

const MODES = {
  hills:     {steps:16,step:60/72/4,  drums:[0,8,12],          high:[4,10,14],        drone:true},
  journey:   {steps:16,step:60/100/4, drums:[0,4,8,12],        high:[2,6,10,14],      drone:true},
  encounter: {steps:16,step:60/148/4, drums:[0,2,4,6,8,10,12,14],high:[1,3,5,7,9,11,13,15],drone:false},
  victory:   {steps:16,step:60/108/4, drums:[0,4,8,10,12],     high:[2,6,14],         drone:true}
};

function midi(root,degree) {
  const octave = Math.floor(degree/5);
  return root + SCALE[((degree%5)+5)%5] + 12*octave;
}
const hz = n => 440*Math.pow(2,(n-69)/12);

export function scoreMode(phase) {
  if(phase==='battle') return 'encounter';
  if(phase==='march'||phase==='travel') return 'journey';
  if(phase==='finish') return 'victory';
  return 'hills';
}

// ------------------------------------------------------------
// Sample synthesis: each instrument is rendered once into a
// Float32 AudioBuffer, then played with playbackRate transposition.
// Additive phasors + filtered breath make warm, organic timbres
// without dozens of live oscillators per note.
// ------------------------------------------------------------
const TAU=Math.PI*2;
const clamp=(x,a,b)=>x<a?a:x>b?b:x;
const ss=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
const env=(t,dur,att,rel)=>ss(0,att,t)*(1-ss(dur-rel,dur,t));

function makeBuffer(ctx,seconds,render){
  const sr=ctx.sampleRate,len=Math.max(8,Math.round(sr*seconds));
  const buf=ctx.createBuffer(1,len,sr);
  const out=buf.getChannelData(0);
  render(out,sr,len);
  const fi=Math.min(len,Math.round(sr*.002)),fo=Math.min(len,Math.round(sr*.015));
  for(let i=0;i<fi;i++)out[i]*=i/fi;
  for(let i=0;i<fo;i++)out[len-1-i]*=i/fo;
  return buf;
}

function renderAdditive(out,sr,f0,opt){
  const {
    dur, harmonics, attack=.02, release=.14,
    vibDepth=0, vibRate=5, vibDelay=.2,
    scoopCents=0, scoopTime=.07, detune=0,
    formants=[], noise=0, noiseTone=1800,
    bloom=false, drive=0, voices=null
  }=opt;
  const len=Math.min(out.length,Math.round(sr*dur));
  const base=f0*Math.pow(2,detune/1200);
  const maxK=Math.max(...harmonics.map(h=>h[0]));
  const byK=new Array(maxK+1).fill(null);
  for(const [k,amp,decay=0] of harmonics){
    let f=base*k,shape=1;
    for(const [ff,fg,bw] of formants){
      const d=(f-ff)/bw;shape+=fg*Math.exp(-d*d);
    }
    byK[k]={amp:amp*shape,step:Math.exp(-decay/sr),cur:1,bloom:bloom&&k>=3?ss(0,.11,dur):1};
  }
  const voiceList=voices||[{detune:0,level:1,vibScale:1}];
  const phasors=voiceList.map(()=>byK.map(()=>({c:1,s:0})));
  const lpA=1-Math.exp(-TAU*Math.min(noiseTone*2.2,9000)/sr);
  const lpB=1-Math.exp(-TAU*Math.max(noiseTone*.45,140)/sr);
  let nA=0,nB=0;
  for(let i=0;i<len;i++){
    const t=i/sr,e=env(t,dur,attack,release);
    let total=0;
    for(let vi=0;vi<voiceList.length;vi++){
      const v=voiceList[vi];
      const scoop=scoopCents*Math.exp(-t/scoopTime)/1200;
      const vib=vibDepth*v.vibScale*ss(vibDelay,vibDelay+.24,t)*Math.sin(TAU*vibRate*t);
      const f=base*Math.exp((scoop+vib+v.detune)*.0006931472);
      const w=TAU*f/sr,dc=Math.cos(w),ds=Math.sin(w);
      let pC=dc,pS=ds,sum=0;
      const st=phasors[vi];
      for(let k=1;k<=maxK;k++){
        const h=byK[k];
        if(h){
          const q=st[k];
          const nc=q.c*pC-q.s*pS,ns=q.c*pS+q.s*pC;
          q.c=nc;q.s=ns;
          sum+=ns*h.amp*h.bloom*h.cur;
          h.cur*=h.step;
        }
        const nC=pC*dc-pS*ds,nS=pC*ds+pS*dc;
        pC=nC;pS=nS;
      }
      total+=sum*v.level;
    }
    total/=voiceList.reduce((a,v)=>a+v.level,0);
    if(noise>0){
      const white=Math.random()*2-1;
      nA+=lpA*(white-nA);nB+=lpB*(white-nB);
      const chiff=1+.9*(1-ss(0,Math.max(.04,attack),t));
      total+=(nA-nB)*noise*chiff;
    }
    total*=e;
    if(drive)total=Math.tanh(total*drive)/Math.tanh(drive);
    out[i]=clamp(total,-.98,.98)*.62;
  }
}

function renderPercussion(out,sr,opt){
  const {dur,modes,noiseAmp=0,noiseFreq=1200,noiseQ=1,decay=.25,
    scoop=0,scoopTime=.04,drive=1.3,click=0}=opt;
  const len=Math.min(out.length,Math.round(sr*dur));
  const w0=TAU*noiseFreq/sr,alpha=Math.sin(w0)/(2*noiseQ),a0=1+alpha;
  const b0=alpha/a0,b2=-alpha/a0,a1=-2*Math.cos(w0)/a0,a2=(1-alpha)/a0;
  let x1=0,x2=0,y1=0,y2=0;
  const state=modes.map(()=>({c:1,s:0}));
  const bend=Math.exp(-1/scoopTime/sr);
  let glide=scoop?1+scoop:1;
  for(let i=0;i<len;i++){
    const t=i/sr;
    glide=1+(glide-1)*bend;
    let sum=0;
    for(let m=0;m<modes.length;m++){
      const [freq,amp,dec]=modes[m];
      const w=TAU*freq*glide/sr;
      const dc=Math.cos(w),ds=Math.sin(w),q=state[m];
      const nc=q.c*dc-q.s*ds,ns=q.c*ds+q.s*dc;
      q.c=nc;q.s=ns;
      sum+=ns*amp*Math.exp(-t/dec);
    }
    if(noiseAmp||click){
      const white=Math.random()*2-1;
      const y=b0*white+b2*x2-a1*y1-a2*y2;
      x2=x1;x1=white;y2=y1;y1=y;
      sum+=y*noiseAmp*Math.exp(-t/Math.max(.012,decay*.4));
      if(click)sum+=white*click*Math.exp(-t/.004);
    }
    sum=Math.tanh(sum*drive)/Math.tanh(drive);
    out[i]=clamp(sum,-.98,.98)*.7;
  }
}

const ANCHORS={
  flute:[60,72,84],reed:[60,72,84],tutari:[60,72,84],pluck:[60,72,84],chant:[48,60,72]
};
function anchorFor(type,note){
  const list=ANCHORS[type]||[72];
  return list.reduce((a,b)=>Math.abs(b-note)<Math.abs(a-note)?b:a,list[0]);
}

class SampleBank{
  constructor(ctx){this.ctx=ctx;this.cache=new Map()}
  get(type,note=72,vowel='a'){
    const anchor=anchorFor(type,note);
    const key=type==='chant'?`chant:${vowel}:${anchor}`:`${type}:${anchor}`;
    let entry=this.cache.get(key);
    if(!entry){entry=this.build(type,anchor,vowel);this.cache.set(key,entry)}
    return entry;
  }
  build(type,anchor,vowel){
    const c=this.ctx,f0=hz(anchor);
    let buffer;
    if(type==='flute'){
      buffer=makeBuffer(c,1.35,(out,sr)=>renderAdditive(out,sr,f0,{
        dur:1.35,harmonics:[[1,1,.12],[2,.21,.35],[3,.075,.6],[4,.026,1],[5,.012,1.4]],
        formants:[[880,.18,520],[2400,.12,1000]],
        attack:.075,release:.2,vibDepth:7,vibRate:4.8,vibDelay:.22,
        scoopCents:-15,scoopTime:.07,noise:.055,noiseTone:2100,drive:1.05
      }));
    }else if(type==='reed'){
      buffer=makeBuffer(c,1.1,(out,sr)=>renderAdditive(out,sr,f0,{
        dur:1.1,harmonics:[[1,1,.1],[2,.52,.18],[3,.32,.3],[4,.2,.45],[5,.13,.6],
          [6,.08,.8],[7,.045,1],[8,.025,1.3]],
        formants:[[1150,.35,520],[2650,.24,900]],
        attack:.022,release:.09,vibDepth:5.5,vibRate:5.4,vibDelay:.16,
        scoopCents:-22,scoopTime:.045,noise:.03,noiseTone:2600,drive:1.3
      }));
    }else if(type==='tutari'){
      buffer=makeBuffer(c,1.0,(out,sr)=>renderAdditive(out,sr,f0,{
        dur:1.0,harmonics:[[1,.92,.12],[2,.78,.2],[3,.58,.3],[4,.38,.45],
          [5,.26,.65],[6,.16,.9],[7,.09,1.2],[8,.05,1.5]],
        formants:[[900,.28,440],[1850,.32,620],[3200,.22,1000]],
        attack:.045,release:.16,vibDepth:4,vibRate:5.5,vibDelay:.35,
        scoopCents:-70,scoopTime:.085,bloom:true,noise:.02,noiseTone:2400,drive:1.25
      }));
    }else if(type==='pluck'){
      const h=[];
      for(let k=1;k<=12;k++)h.push([k,1/Math.pow(k,.88),.5+k*.42]);
      buffer=makeBuffer(c,2.1,(out,sr)=>renderAdditive(out,sr,f0,{
        dur:2.1,harmonics:h,formants:[[f0*3,.25,f0*1.4]],
        attack:.004,release:.12,
        voices:[{detune:0,level:.65,vibScale:0},{detune:3.5,level:.35,vibScale:0}]
      }));
    }else if(type==='chant'){
      const [F1,F2,F3]=VOWELS[vowel]||VOWELS.a;
      const h=[];
      for(let k=1;k<=18;k++)h.push([k,1/Math.pow(k,1.05),.25+k*.04]);
      const formants=[[F1,.95,130],[F2,.7,210],[F3,.32,380]];
      buffer=makeBuffer(c,.95,(out,sr)=>renderAdditive(out,sr,f0,{
        dur:.95,harmonics:h,formants,attack:.035,release:.14,
        noise:.11,noiseTone:F2,drive:1.15,
        voices:[
          {detune:-7,level:.34,vibScale:.7},
          {detune:0,level:.42,vibScale:1},
          {detune:7,level:.34,vibScale:.85}
        ]
      }));
    }else if(type==='dholGe'){
      buffer=makeBuffer(c,.44,(out,sr)=>renderPercussion(out,sr,{
        dur:.44,modes:[[92,1,.12],[148,.5,.075],[206,.28,.05],[258,.14,.035]],
        scoop:.6,scoopTime:.035,noiseAmp:.45,noiseFreq:950,noiseQ:.8,decay:.3,drive:1.4
      }));
    }else if(type==='dholNa'){
      buffer=makeBuffer(c,.18,(out,sr)=>renderPercussion(out,sr,{
        dur:.18,modes:[[330,1,.045],[525,.52,.032],[840,.26,.022],[1280,.12,.016]],
        noiseAmp:.85,noiseFreq:3900,noiseQ:1.1,decay:.1,click:.08,drive:1.25
      }));
    }else if(type==='tasha'){
      buffer=makeBuffer(c,.18,(out,sr)=>renderPercussion(out,sr,{
        dur:.18,modes:[[780,1,.055],[1170,.62,.045],[1620,.4,.035],[2310,.22,.025],[3180,.12,.02]],
        noiseAmp:.8,noiseFreq:5600,noiseQ:1.4,decay:.09,click:.07,drive:1.2
      }));
    }
    return {buffer,anchor};
  }
  warm(){
    for(const [type,notes] of [['flute',[60,72,84]],['reed',[60,72,84]],['tutari',[60,72,84]],
      ['pluck',[60,72,84]],['chant',[48,60,72]]]){
      for(const n of notes)this.get(type,n,type==='chant'?'a':'a');
    }
    for(const v of ['e','i'])this.get('chant',60,v);
    for(const t of ['dholGe','dholNa','tasha'])this.get(t);
  }
}

export class StoryMusic {

  constructor(ctx,destination,reverb,noise) {
    this.ctx=ctx;
    this.noise=noise;
    this.reverb=reverb;
    this.samples=new SampleBank(ctx);
    this.samples.warm();
    this.layer=null;
    this.fading=[];

    this.output=ctx.createGain();
    this.output.gain.value=.9;

    const limiter=ctx.createDynamicsCompressor();
    limiter.threshold.value=-13;
    limiter.knee.value=18;
    limiter.ratio.value=4;
    limiter.attack.value=.008;
    limiter.release.value=.2;

    this.output.connect(limiter);
    limiter.connect(destination);
  }

  fadeOut(old,duration=1.2){
    const t=this.ctx.currentTime;
    old.gain.gain.cancelScheduledValues(t);
    old.gain.gain.setValueAtTime(Math.max(.0001,old.gain.gain.value),t);
    old.gain.gain.setTargetAtTime(.0001,t,duration/3);
    this.fading.push(old);
    clearTimeout(old.timer);
    old.timer=setTimeout(()=>{
      try{old.gain.disconnect()}catch{}
      this.fading=this.fading.filter(l=>l!==old);
    },(duration+1.5)*1000);
  }

  stop() {
    if(this.layer)this.fadeOut(this.layer,.45);
    this.layer=null;
  }

  dispose(){
    this.stop();
    for(const old of this.fading){
      clearTimeout(old.timer);
      try{old.gain.disconnect()}catch{}
    }
    this.fading=[];
    this.samples.cache.clear();
    try{this.output.disconnect()}catch{}
  }

  select(mode,chapter) {
    const key=mode+chapter;
    if(this.layer?.key===key) return;

    const c=this.ctx,t=c.currentTime;
    if(this.layer)this.fadeOut(this.layer,1.1);

    const gain=c.createGain();
    gain.gain.setValueAtTime(.0001,t);
    gain.gain.linearRampToValueAtTime(1,t+1.1);

    gain.connect(this.output);
    gain.connect(this.reverb);

    this.layer={
      key,gain,mode,
      root:CHAPTER_ROOTS[chapter]??62,
      bar:0,next:t+.06
    };
  }

  // Play one pre-rendered sample with a clean, click-free gate.
  voice(layer,type,n,t,hold,volume,pan=0,rateMul=1,vowel='a'){
    const c=this.ctx,s=this.samples.get(type,n,vowel);
    const pitchRatio=Math.pow(2,(n-s.anchor)/12);
    const rate=pitchRatio*rateMul*(1+Math.sin(n*12.9898+t*7.13)*.00125);
    const dur=s.buffer.duration/rate;
    const gate=Math.min(dur,Math.max(.04,hold));
    const src=c.createBufferSource();
    src.buffer=s.buffer;src.playbackRate.value=rate;
    const g=c.createGain();
    g.gain.setValueAtTime(volume,t);
    g.gain.setValueAtTime(volume,t+Math.max(.005,gate-.03));
    g.gain.linearRampToValueAtTime(.0001,t+gate);
    const p=c.createStereoPanner();p.pan.value=pan;
    src.connect(g);g.connect(p);p.connect(layer.gain);
    src.start(t);src.stop(t+gate+.01);
    src.onended=()=>{src.disconnect();g.disconnect();p.disconnect()};
  }

  // Bansuri-style lead with a warm breathy tone
  flute(layer,n,t,d,volume){
    this.voice(layer,'flute',n,t,d+.18,volume,-.14);
    this.voice(layer,'flute',n,t,d+.18,volume*.24,.22,1.003);
  }

  // Martial reed lead
  warLead(layer,n,t,d,volume){
    this.voice(layer,'reed',n,t,d+.06,volume,-.06);
  }

  // Tutari-style brass call
  tutari(layer,n,t,d=.42,volume=.055){
    this.voice(layer,'tutari',n,t,d+.1,volume,.12);
    this.voice(layer,'tutari',n,t+.018,d+.1,volume*.32,-.26,1.002);
  }

  // Group warrior chant, laid wide across the stereo field
  chantSyllable(layer,n,vowel,t,d,volume){
    this.voice(layer,'chant',n,t,d+.09,volume,-.28,1,vowel);
    this.voice(layer,'chant',n,t+.012,d+.09,volume*.8,.3,1.004,vowel);
  }

  chant(layer,name,root,t,step,volume=.12,finalLift=false){
    const pattern=CHANTS[name];
    if(!pattern) return;
    for(const [i,[at,degree,vowel,len]] of pattern.entries()){
      const n=midi(root,degree)-12;
      const dur=Math.max(.14,len*step*.95);
      this.chantSyllable(layer,n,vowel,t+at*step,dur,volume);
      if(finalLift&&i===pattern.length-1)
        this.chantSyllable(layer,n+12,vowel,t+at*step,dur,volume*.45);
    }
    for(const at of [0,1,2,3.5,4.5])this.dhol(layer,t+at*step,'ge',.85);
    this.dhol(layer,t+step*2,'na',.7);
    this.tasha(layer,t+step*4,.7);
  }

  // One-shot battle or victory cry
  cry(name,chapter=0){
    const c=this.ctx,t=c.currentTime+.02;
    const root=CHAPTER_ROOTS[chapter]??62;
    const gain=c.createGain();
    gain.gain.value=.9;
    gain.connect(this.output);
    gain.connect(this.reverb);
    const layer={gain,mode:name==='jaiBhavani'?'victory':'encounter'};
    this.chant(layer,name,root,t,.25,.15,true);
    this.tutari(layer,midi(root,4)+12,t+.08,.5,.08);
    this.tutari(layer,midi(root,5)+12,t+.65,.45,.07);
    this.tasha(layer,t,.9,3);
    setTimeout(()=>gain.disconnect(),4500);
  }

  // Plucked string sound
  pluck(layer,n,t,volume=.065,decay=.85){
    this.voice(layer,'pluck',n,t,decay,volume,.24);
  }

  // Tanpura-style drone
  drone(layer,root,t,decay){
    if(!MODES[layer.mode].drone)return;
    this.pluck(layer,root-12,t,.042,decay);
    this.pluck(layer,root-7,t+.02,.032,decay*.85);
    this.pluck(layer,root,t+.04,.024,decay*.7);
  }

  theme(layer,root,t){
    const step=MODES[layer.mode].step;
    for(const [at,degree,length] of THEME){
      this.flute(layer,midi(root,degree)+12,t+at*step,
        Math.max(.16,length*step*.9),.098);
    }
  }

  // Harmonium-style sustained chord tones under the melody
  harmoniumChord(layer,root,t,step,deg){
    const hold=step*3.8;
    this.voice(layer,'reed',midi(root,deg)-12,t,hold,.034,-.18);
    this.voice(layer,'reed',midi(root,deg+2)-12,t,hold,.027,.16);
    this.voice(layer,'reed',midi(root,deg)-24,t,hold,.02,0);
  }

  // Powada-style rhythmic narrated chant over the folk groove
  powada(layer,root,t,step,volume){
    const seq=[[0,0,'a'],[1,0,'a'],[2,2,'i'],[3,2,'a'],[4,4,'a'],[6,3,'e'],[8,2,'a'],[10,1,'a'],[12,0,'a']];
    for(const [at,deg,vowel] of seq)
      this.chantSyllable(layer,midi(root,deg)-12,vowel,t+at*step,step*.9,volume);
  }

  // Lavani keherwa dhol pattern (two 8-beat cycles)
  lavani(layer,t,step,level){
    for(const at of LAVANI_GE)
      this.dhol(layer,t+at*step,'ge',level*(at%8===0?1:at%8===6?.85:.62));
    for(const at of LAVANI_NA)
      this.dhol(layer,t+at*step,'na',level*(at%8===2?.7:.45));
  }

  warMotive(layer,root,t,level=1){
    const step=MODES[layer.mode].step;
    for(const [at,degree,length] of WAR_MOTIVE){
      const time=t+at*step,duration=Math.max(.075,length*step*.85);
      const n=midi(root,degree)+12;
      this.warLead(layer,n,time,duration,.075*level);
      this.warLead(layer,n-12,time,duration,.035*level);
    }
  }

  modeFilter(mode){
    if(mode==='encounter')return 3200;
    if(mode==='victory')return 2800;
    return 2100;
  }

  // Dhol bass and high percussion
  dhol(layer,t,type,level=1){
    const war=layer.mode==='encounter';
    if(type==='ge'){
      this.voice(layer,'dholGe',72,t,.3,(war?.28:.2)*level,0,
        war?1.04:.94);
    }else{
      this.voice(layer,'dholNa',72,t,.12,(war?.14:.1)*level,.18,
        war?1.05:.94);
    }
  }

  // Tasha metallic accents and rolls
  tasha(layer,t,level=1,roll=0){
    for(let i=0;i<roll+1;i++){
      this.voice(layer,'tasha',72,t+i*.045,.085,
        Math.max(.012,.08-i*.01)*level,(i%2?.25:-.25),1+(i%3)*.025);
    }
  }

  // Main music scheduler
  schedule(layer){
    const {mode,root}=layer;
    const m=MODES[mode],barTime=m.steps*m.step,t=layer.next;
    const phrase=PHRASES[mode][layer.bar%4],war=mode==='encounter';
    const intensity=war?Math.min(2,Math.floor(layer.bar/4)):0;

    this.drone(layer,root,t,Math.min(3.2,barTime*.95));

    if(mode!=='encounter'&&layer.bar%2===0)this.theme(layer,root,t);

    if(!war){
      const chord=[0,4,2,3][layer.bar%4];
      this.harmoniumChord(layer,root,t,m.step,chord);
      this.harmoniumChord(layer,root,t+m.step*8,m.step,[4,3,0,2][layer.bar%4]);
      if(mode==='journey'&&layer.bar%2===1)this.powada(layer,root,t,m.step,.078);
      if(mode==='hills'&&layer.bar%4===3)this.powada(layer,root,t,m.step,.062);
    }

    if(war){
      const chantBar=intensity>=2?layer.bar%2===1:layer.bar%4===3;
      if(chantBar){
        this.chant(layer,'harHarMahadev',root,t,m.step*1.5,
          .1+intensity*.02,intensity>=1);
      }else{
        this.warMotive(layer,root,t,1+intensity*.25);
        if(intensity>=1||layer.bar%2===0){
          this.tutari(layer,midi(root,4)+12,t,.34,.07);
          this.tutari(layer,midi(root,5)+12,t+m.step*4,.4,.065);
        }
      }
      for(let at=0;at<m.steps;at+=4){
        this.dhol(layer,t+at*m.step,'ge',
          (at%8===0?.55:.35)*(.8+intensity*.2));
      }
    }

    if(mode==='victory'){
      if(layer.bar%2===0){
        this.tutari(layer,midi(root,4)+12,t,.34,.055);
        this.tutari(layer,midi(root,5)+12,t+m.step*2,.5,.065);
      }
      if(layer.bar%4===2)
        this.chant(layer,'jaiBhavani',root,t,m.step*1.5,.115,true);
    }

    for(const [at,degree,length] of phrase){
      const time=t+at*m.step,duration=Math.max(.11,length*m.step*.82);
      const n=midi(root,degree)+12;
      if(war)this.warLead(layer,n,time,duration,.082+intensity*.014);
      else{
        const vol=mode==='victory'?.135:.12;
        this.flute(layer,n,time,duration,vol);
        // Folk murki: quick neighbouring-note grace echo on longer tones
        if(length>=3)this.flute(layer,n-2,time+duration*.55,m.step*.5,vol*.3);
      }
    }

    for(let at=0;at<m.steps;at+=4){
      const deg=[0,2,4,2][((at/4)+layer.bar)%4];
      this.pluck(layer,midi(root,deg)-(war?12:0),t+at*m.step,
        war?.065:.045,.6);
    }

    if(mode==='hills'||mode==='journey'){
      // Lavani keherwa groove carries the folk feel in peaceful/journey modes
      this.lavani(layer,t,m.step,mode==='journey'?.95:.5);
    }else{
      for(const at of m.drums){
        const accent=(at%8===0)?1:(at%4===0)?.8:.6;
        this.dhol(layer,t+at*m.step,'ge',
          (mode==='hills'?.35:(war?1.05:.85))*accent);
      }
      for(const at of m.high){
        const accent=(at%8===4)?.95:.6;
        this.dhol(layer,t+at*m.step,'na',
          (mode==='hills'?.22:(war?.9:.62))*accent);
      }
    }

    if(war){
      this.tasha(layer,t+m.step*7,.6+intensity*.15,
        intensity>=2?3:intensity>=1?1:0);
      this.tasha(layer,t+m.step*15,.55+intensity*.2,intensity>=1?2:0);
      if(intensity>=2)this.tasha(layer,t+m.step*11,.7,2);
    }else if(mode==='journey'){
      this.tasha(layer,t+m.step*15,.35);
    }

    layer.next+=barTime;
    layer.bar++;
  }

  tick(phase,chapter){
    this.select(scoreMode(phase),chapter);
    const layer=this.layer,now=this.ctx.currentTime;
    if(layer.next<now-.1)layer.next=now+.06;
    while(layer.next<now+.3)this.schedule(layer);
  }
}
