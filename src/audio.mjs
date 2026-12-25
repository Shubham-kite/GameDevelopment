// Original, locally synthesized ambience and interaction sounds.
export class Soundscape {
  constructor(){this.ctx=null;this.enabled=false;this.lastStep=0;this.nextBird=0;this.nextNote=0;this.nextDrum=0}
  async toggle(){
    if(this.enabled){this.enabled=false;this.master.gain.setTargetAtTime(0,this.ctx.currentTime,.15);return false}
    const AudioContext=window.AudioContext||window.webkitAudioContext;
    if(!AudioContext)throw new Error('Web Audio is unavailable');
    if(!this.ctx){
      this.ctx=new AudioContext();
      const c=this.ctx;
      this.master=c.createGain();this.master.gain.value=0;this.master.connect(c.destination);
      this.bus=c.createGain();this.bus.gain.value=.55;this.bus.connect(this.master);
      this.reverb=c.createConvolver();
      const impulse=c.createBuffer(2,c.sampleRate*1.6,c.sampleRate);
      for(let ch=0;ch<2;ch++){
        const a=impulse.getChannelData(ch);
        for(let i=0;i<a.length;i++)a[i]=(Math.random()*2-1)*Math.pow(1-i/a.length,3);
      }
      this.reverb.buffer=impulse;
      const wet=c.createGain();wet.gain.value=.19;this.reverb.connect(wet);wet.connect(this.master);
      this.noise=c.createBuffer(1,c.sampleRate*3,c.sampleRate);
      const noise=this.noise.getChannelData(0);let last=0;
      for(let i=0;i<noise.length;i++){last=(last+.025*(Math.random()*2-1))/1.025;noise[i]=last*3.4}
      const wind=c.createBufferSource();wind.buffer=this.noise;wind.loop=true;
      const filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=850;
      this.windGain=c.createGain();this.windGain.gain.value=.35;
      wind.connect(filter);filter.connect(this.windGain);this.windGain.connect(this.bus);wind.start();
      const lfo=c.createOscillator(),depth=c.createGain();
      lfo.frequency.value=.17;depth.gain.value=.1;lfo.connect(depth);depth.connect(this.windGain.gain);lfo.start();
    }
    await this.ctx.resume();this.enabled=true;
    this.master.gain.setTargetAtTime(.8,this.ctx.currentTime,.2);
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
  event(name){
    if(name==='harvest'){this.rustle(.16);[392,523.25,659.25].forEach((n,i)=>this.tone(n,n,.65,.085,'sine',0,i*.09))}
    if(name==='dialog')this.tone(293.66,293.66,.35,.055,'sine');
    if(name==='chapter'){[261.63,392,523.25].forEach((n,i)=>this.tone(n,n,1.5,.08,'sine',0,i*.18))}
    if(name==='battle')this.tone(95,48,.5,.16,'sine');
    if(name==='complete'){this.tone(392,392,1.3,.09);this.tone(523.25,523.25,1.4,.08,'sine',.2,.2)}
    if(name==='hoof'){this.tone(125,65,.12,.045);this.tone(105,55,.13,.035,'sine',0,.15)}
  }
  tick(moving,phase){
    if(!this.enabled)return;
    const t=this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(phase==='battle'?.24:.36,t,1);
    const stepInterval=(phase==='march'||phase==='travel') ? .54 : .43;
    if(moving&&t-this.lastStep>stepInterval){this.rustle(.065);this.lastStep=t}
    if(t>this.nextBird){
      const p=Math.random()*1.6-.8;
      this.tone(1500,2200,.13,.045,'sine',p);
      this.tone(2050,1650,.16,.035,'sine',p,.17);
      this.nextBird=t+3+Math.random()*6;
    }
    if(phase!=='battle'&&t>this.nextNote){
      const notes=[196,220,261.63,293.66,329.63,392];
      const n=notes[Math.floor(Math.random()*notes.length)];
      this.tone(n,n,2.8,.032,'sine',Math.random()*.8-.4);
      this.nextNote=t+2.5+Math.random()*3;
    }
    if(phase==='battle'&&t>this.nextDrum){
      this.tone(88,42,.32,.12,'sine',-.2);this.nextDrum=t+.55;
    }
  }
}
