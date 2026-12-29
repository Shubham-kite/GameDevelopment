import {StoryMusic} from './music.mjs';
// Original, locally synthesized ambience and interaction sounds.
// Warm mastering, stereo reverb and crossfaded nature beds.
const TAU=Math.PI*2;
function makeReverb(c,seconds=2.6){
  const len=Math.floor(c.sampleRate*seconds),buf=c.createBuffer(2,len,c.sampleRate);
  const pre=Math.floor(c.sampleRate*.018);
  for(let ch=0;ch<2;ch++){
    const a=buf.getChannelData(ch),early=[.021,.037,.053,.071,.094,.123];
    for(const [i,dt] of early.entries()){
      const idx=Math.floor(dt*c.sampleRate)+ch*47;
      if(idx<len)a[idx]+=(i%2?-.62:.68)/(1+i*.35);
    }
    let lp=0;
    for(let i=pre;i<len;i++){
      const t=(i-pre)/(len-pre),white=Math.random()*2-1;
      const cut=Math.exp(-t*3.2);
      lp+=(.06+.6*cut)*(white-lp);
      a[i]=lp*Math.pow(1-t,2.7)*.58;
    }
  }
  return buf;
}
function makePink(c,seconds,stereo=false){
  const len=Math.floor(c.sampleRate*seconds);
  const buf=c.createBuffer(stereo?2:1,len,c.sampleRate);
  for(let ch=0;ch<(stereo?2:1);ch++){
    const a=buf.getChannelData(ch);
    let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0;
    for(let i=0;i<len;i++){
      const w=Math.random()*2-1;
      b0=.99886*b0+w*.0555179;b1=.99332*b1+w*.0750759;
      b2=.96900*b2+w*.1538520;b3=.86650*b3+w*.3104856;
      b4=.55000*b4+w*.5329522;b5=-.7616*b5-w*.0168980;
      const pink=(b0+b1+b2+b3+b4+b5+b6+w*.5362)*.11;b6=w*.115926;
      const t=i/len,swell=.78+.16*Math.sin(TAU*t*(ch?2:1)+ch*1.3)
        +.08*Math.sin(TAU*t*(ch?3:2)+.6);
      a[i]=pink*swell;
    }
  }
  return buf;
}
function makeBird(c){
  const dur=.31,len=Math.floor(c.sampleRate*dur),buf=c.createBuffer(1,len,c.sampleRate);
  const a=buf.getChannelData(0),TAU=Math.PI*2;
  let ph=0;
  for(let i=0;i<len;i++){
    const t=i/c.sampleRate,e=Math.sin(Math.PI*Math.min(1,t/dur))**1.6;
    const f=1750+620*Math.sin(TAU*7.5*t)+280*Math.sin(TAU*15*t);
    ph+=TAU*f/c.sampleRate;
    a[i]=Math.sin(ph)*e*.32+Math.sin(ph*2)*e*.06;
  }
  return buf;
}

export class Soundscape {
  constructor(){
    this.ctx=null;this.enabled=false;this.lastStep=0;this.nextBird=0;
    this.lastPhase='hills';this.hiddenTimer=null;this.suspendTimer=null;
    document.addEventListener('visibilitychange',()=>{
      if(!this.enabled)return;
      clearTimeout(this.suspendTimer);
      if(document.hidden){
        this.master.gain.setTargetAtTime(.0001,this.ctx.currentTime,.2);
        clearInterval(this.hiddenTimer);this.hiddenTimer=null;
        this.suspendTimer=setTimeout(()=>{
          if(this.enabled&&document.hidden)this.ctx?.suspend();
        },400);
      }else{
        this.ctx.resume().then(()=>{
          if(!this.enabled)return;
          this.music?.tick(this.lastPhase,this.chapter||0);
          this.master.gain.setTargetAtTime(.88,this.ctx.currentTime,.35);
        }).catch(()=>{});
      }
    });
  }
  async toggle(){
    if(this.enabled){
      this.enabled=false;this.music?.stop();
      clearInterval(this.hiddenTimer);this.hiddenTimer=null;
      clearTimeout(this.suspendTimer);
      this.master.gain.setTargetAtTime(0,this.ctx.currentTime,.18);
      this.suspendTimer=setTimeout(()=>{if(!this.enabled)this.ctx?.suspend()},300);
      return false
    }
    const AudioContext=window.AudioContext||window.webkitAudioContext;
    if(!AudioContext)throw new Error('Web Audio is unavailable');
    if(!this.ctx){
      this.ctx=new AudioContext();
      const c=this.ctx;
      this.master=c.createGain();this.master.gain.value=0;this.master.connect(c.destination);

      // Shared warm mastering chain for music, ambience and effects.
      this.mix=c.createGain();this.mix.gain.value=1;
      const warmth=c.createBiquadFilter();warmth.type='lowshelf';
      warmth.frequency.value=180;warmth.gain.value=2.8;
      const air=c.createBiquadFilter();air.type='highshelf';
      air.frequency.value=5800;air.gain.value=1.4;
      const soft=c.createWaveShaper(),curve=new Float32Array(1024);
      for(let i=0;i<1024;i++){
        const x=i/511.5-1;curve[i]=Math.tanh(x*1.5)/Math.tanh(1.5);
      }
      soft.curve=curve;soft.oversample='2x';
      this.mix.connect(warmth);warmth.connect(air);air.connect(soft);soft.connect(this.master);

      this.reverb=c.createConvolver();this.reverb.buffer=makeReverb(c);
      const reverbLP=c.createBiquadFilter();reverbLP.type='lowpass';
      reverbLP.frequency.value=5200;
      const wet=c.createGain();wet.gain.value=.26;
      this.reverb.connect(reverbLP);reverbLP.connect(wet);wet.connect(this.mix);

      this.bus=c.createGain();this.bus.gain.value=.62;this.bus.connect(this.mix);
      this.noise=makePink(c,3);
      this.birdBuf=makeBird(c);

      // Seamless forest breeze bed with slow, decorrelated swells.
      const bed=makePink(c,8,true),wind=c.createBufferSource();
      wind.buffer=bed;wind.loop=true;
      const wf=c.createBiquadFilter();wf.type='lowpass';wf.frequency.value=1100;
      const wh=c.createBiquadFilter();wh.type='highpass';wh.frequency.value=110;
      this.windGain=c.createGain();this.windGain.gain.value=.24;
      wind.connect(wh);wh.connect(wf);wf.connect(this.windGain);
      this.windGain.connect(this.bus);this.windGain.connect(this.reverb);wind.start();

      // Distant low valley rumble that rises softly during battle.
      const rumble=c.createBufferSource();rumble.buffer=bed;rumble.loop=true;
      const rf=c.createBiquadFilter();rf.type='lowpass';rf.frequency.value=190;
      this.rumbleGain=c.createGain();this.rumbleGain.gain.value=.0001;
      rumble.connect(rf);rf.connect(this.rumbleGain);this.rumbleGain.connect(this.bus);
      rumble.start();

      this.music=new StoryMusic(c,this.mix,this.reverb,this.noise);
    }
    await this.ctx.resume();this.enabled=true;
    this.master.gain.setTargetAtTime(.88,this.ctx.currentTime,.35);
    return true;
  }
  tone(freq,end,duration,volume,type='sine',pan=0,delay=0){
    if(!this.enabled)return;
    const c=this.ctx,t=c.currentTime+delay,o=c.createOscillator(),g=c.createGain();
    o.type=type;o.frequency.setValueAtTime(freq,t);o.frequency.exponentialRampToValueAtTime(Math.max(20,end),t+duration);
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(volume,t+Math.min(.035,duration*.2));
    g.gain.exponentialRampToValueAtTime(.0001,t+duration);
    const p=c.createStereoPanner();p.pan.value=pan;o.connect(g);g.connect(p);p.connect(this.bus);p.connect(this.reverb);
    o.start(t);o.stop(t+duration+.02);
    o.onended=()=>{o.disconnect();g.disconnect();p.disconnect()};
  }
  rustle(volume=.08){
    if(!this.enabled)return;
    const c=this.ctx,t=c.currentTime,s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();
    s.buffer=this.noise;f.type='bandpass';f.frequency.value=650;f.Q.value=.7;
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(volume,t+.018);g.gain.exponentialRampToValueAtTime(.0001,t+.16);
    s.connect(f);f.connect(g);g.connect(this.bus);s.start(t,Math.random()*2);s.stop(t+.17);
    s.onended=()=>{s.disconnect();f.disconnect();g.disconnect()};
  }
  bird(){
    if(!this.enabled)return;
    const c=this.ctx,t=c.currentTime,s=c.createBufferSource(),g=c.createGain(),p=c.createStereoPanner();
    s.buffer=this.birdBuf;s.playbackRate.value=.85+Math.random()*.45;
    p.pan.value=Math.random()*1.6-.8;
    g.gain.value=.06+Math.random()*.04;
    s.connect(g);g.connect(p);p.connect(this.bus);p.connect(this.reverb);
    s.start(t);s.stop(t+.32);
    s.onended=()=>{s.disconnect();g.disconnect();p.disconnect()};
  }
  event(name){
    if(!this.enabled)return;
    if(name==='harvest'){this.rustle(.16);[440,587.33,739.99].forEach((n,i)=>this.tone(n,n,.65,.055,'sine',0,i*.09))}
    if(name==='dialog')this.tone(329.63,329.63,.35,.038,'sine');
    if(name==='chapter'){[293.66,440,587.33].forEach((n,i)=>this.tone(n,n,1.5,.055,'sine',0,i*.18))}
    if(name==='battle'){
      this.tone(95,48,.5,.16,'sine');
      this.music?.tasha({gain:this.bus,mode:'encounter'},this.ctx.currentTime+.02,.55,4);
    }
    if(name==='battleCry')this.music?.cry('harHarMahadev',this.chapter??0);
    if(name==='victoryCry')this.music?.cry('jaiBhavani',this.chapter??0);
    if(name==='complete'){this.tone(440,440,1.3,.06);this.tone(587.33,587.33,1.4,.05,'sine',.2,.2)}
    if(name==='hoof'){this.rustle(.035);this.tone(120,65,.12,.04)}
    if(name==='dhol'){
      const layer={gain:this.bus,mode:'encounter'},t=this.ctx.currentTime;
      this.music?.dhol(layer,t,'ge',1.15);
      this.music?.dhol(layer,t+.01,'na',.7);
    }
    if(name==='bow'){this.tone(620,190,.16,.07,'triangle');this.rustle(.05)}
    if(name==='alarm'){
      const layer={gain:this.bus,mode:'encounter'},t=this.ctx.currentTime;
      this.tone(392,392,1.2,.09,'sine');this.tone(587.33,587.33,1.4,.07,'sine',.15,.1);
      this.music?.tasha(layer,t,.8,2);
    }
    if(name==='raid'){
      this.tone(105,58,.55,.13,'sine');
      this.music?.dhol({gain:this.bus,mode:'encounter'},this.ctx.currentTime,'ge',1.2);
    }
    if(name==='hammer'){
      this.tone(210,95,.11,.13,'square');
      this.rustle(.1);
      this.tone(1180,900,.05,.04,'triangle');
    }
    if(name==='spotted'){this.tone(520,210,.3,.09,'sawtooth')}
    if(name==='clash'){this.tone(920,320,.09,.11,'square');this.tone(2380,1900,.06,.06,'sine',.15);this.rustle(.07)}
    if(name==='slip'){this.rustle(.12);this.tone(440,660,.22,.05,'sine')}
  }
  tick(moving,phase,chapter=0){
    this.chapter=chapter;this.lastPhase=phase;
    if(!this.enabled)return;
    const t=this.ctx.currentTime,peaceful=phase!=='battle';
    this.music.tick(phase,chapter);
    // Smooth ambience crossfade, like a positional nature bed.
    this.windGain.gain.setTargetAtTime(peaceful?.26:.12,t,1.2);
    this.rumbleGain.gain.setTargetAtTime(peaceful?.0001:.16,t,1.2);
    const stepInterval=(phase==='march'||phase==='travel')?.54:.43;
    if(moving&&t-this.lastStep>stepInterval){this.rustle(.06);this.lastStep=t}
    if(peaceful&&t>this.nextBird){
      this.bird();
      if(Math.random()<.45)this.bird();
      this.nextBird=t+2.5+Math.random()*6;
    }else if(!peaceful&&t>this.nextBird)this.nextBird=t+3;
  }
}
