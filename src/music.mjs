// Original, generative score. The pitch set follows Bhupali — a Hindustani
// pentatonic raga (Sa Re Ga Pa Dha) — with a recurring Swarajya theme,
// a tanpura-like drone and dholak percussion that changes with the campaign phase.
const SCALE=[0,2,4,7,9];

// Chapter tonal centres: Torna, Rajgad, Sinhagad — rising as the campaign grows.
const CHAPTER_ROOTS=[60,62,64];

// The Swarajya theme: a short, repeating motive in scale degrees relative to root.
const THEME=[
  [0,0,3],[2,1,2],[4,2,3],[2,1,1],[0,2,2],[4,1,2],[2,0,3],[0,3,4]
];

const PHRASES={
  hills:[
    [[0,0,3],[3,1,2],[5,2,3],[9,3,3]],
    [[0,4,4],[5,3,2],[8,2,3],[11,1,1]],
    [[0,2,3],[3,3,2],[6,4,3],[10,3,2]],
    [[0,2,3],[4,1,2],[7,0,5]]
  ],
  journey:[
    [[0,0,3],[4,2,2],[7,3,3],[12,2,3]],
    [[0,3,3],[4,4,4],[9,3,2],[12,2,3]],
    [[0,1,2],[3,2,2],[6,3,3],[10,4,3],[14,3,2]],
    [[0,2,3],[4,1,3],[8,0,6]]
  ],
  encounter:[
    [[0,0,2],[3,0,2],[6,3,3],[10,2,2],[14,0,2]],
    [[0,3,3],[4,4,2],[7,3,2],[10,2,3],[14,1,2]],
    [[0,0,3],[4,2,2],[7,3,2],[10,4,3],[14,3,2]],
    [[0,2,3],[4,1,2],[8,0,6]]
  ],
  victory:[
    [[0,0,2],[2,2,2],[4,3,3],[8,4,3],[12,3,3]],
    [[0,4,4],[5,3,2],[8,2,3],[12,3,3]],
    [[0,4,3],[4,3,2],[7,2,3],[11,1,3],[14,2,2]],
    [[0,1,3],[4,2,3],[8,0,7]]
  ]
};

const MODES={
  hills:{steps:12,step:60/76/3,drums:[0,6,9],high:[3,5,8,11]},
  journey:{steps:16,step:60/96/4,drums:[0,6,8,14],high:[2,4,7,10,12,15]},
  encounter:{steps:16,step:60/112/4,drums:[0,3,6,8,11,14],high:[1,2,5,7,9,10,13,15]},
  victory:{steps:16,step:60/92/4,drums:[0,6,8,12],high:[2,4,7,10,14]}
};
function midi(root,degree){
  const octave=Math.floor(degree/5);
  return root+SCALE[((degree%5)+5)%5]+12*octave;
}
const hz=n=>440*Math.pow(2,(n-69)/12);
export function scoreMode(phase){
  if(phase==='battle')return 'encounter';
  if(phase==='march'||phase==='travel')return 'journey';
  if(phase==='finish')return 'victory';
  return 'hills';
}
export class StoryMusic{
  constructor(ctx,destination,reverb,noise){
    this.ctx=ctx;this.noise=noise;this.reverb=reverb;this.layer=null;
    this.output=ctx.createGain();this.output.gain.value=.62;
    const limiter=ctx.createDynamicsCompressor();
    limiter.threshold.value=-19;limiter.knee.value=18;limiter.ratio.value=3;
    this.output.connect(limiter);limiter.connect(destination);
  }
  stop(){
    if(!this.layer)return;
    const t=this.ctx.currentTime,old=this.layer;
    old.gain.gain.cancelScheduledValues(t);
    old.gain.gain.setTargetAtTime(.0001,t,.24);
    setTimeout(()=>old.gain.disconnect(),2600);
    this.layer=null;
  }
  select(mode,chapter){
    const key=mode+chapter;
    if(this.layer?.key===key)return;
    this.stop();
    const c=this.ctx,t=c.currentTime,gain=c.createGain();
    gain.gain.setValueAtTime(.0001,t);
    gain.gain.setTargetAtTime(1,t,.3);
    gain.connect(this.output);gain.connect(this.reverb);
    this.layer={key,gain,mode,root:CHAPTER_ROOTS[chapter]??62,bar:0,next:t+.06};
  }
  // A soft, breathy flute with a short pitch approach and gentle vibrato.
  flute(layer,n,t,d,volume){
    const c=this.ctx,f=hz(n),g=c.createGain(),filter=c.createBiquadFilter();
    filter.type='lowpass';filter.frequency.value=2200;
    g.gain.setValueAtTime(.0001,t);
    g.gain.exponentialRampToValueAtTime(volume,t+.065);
    g.gain.setValueAtTime(volume*.8,t+Math.max(.07,d-.09));
    g.gain.exponentialRampToValueAtTime(.0001,t+d+.07);
    filter.connect(g);g.connect(layer.gain);
    const osc=c.createOscillator(),vib=c.createOscillator(),depth=c.createGain();
    osc.type='sine';osc.frequency.setValueAtTime(f*.985,t);
    osc.frequency.exponentialRampToValueAtTime(f,t+.07);
    vib.frequency.value=5.1;depth.gain.value=f*.005;
    vib.connect(depth);depth.connect(osc.frequency);osc.connect(filter);
    const harmonic=c.createOscillator(),h=c.createGain();
    harmonic.type='sine';harmonic.frequency.value=f*2;h.gain.value=.12;
    harmonic.connect(h);h.connect(filter);
    osc.start(t);vib.start(t);harmonic.start(t);
    for(const o of [osc,vib,harmonic])o.stop(t+d+.09);
    osc.onended=()=>{for(const node of [osc,vib,depth,harmonic,h,filter,g])node.disconnect()};
  }
  // Decaying partials suggest a plucked tanpura / string instrument.
  pluck(layer,n,t,volume=.075,decay=.9){
    const c=this.ctx,f=hz(n),g=c.createGain();
    g.gain.setValueAtTime(.0001,t);
    g.gain.exponentialRampToValueAtTime(volume,t+.009);
    g.gain.exponentialRampToValueAtTime(.0001,t+decay);
    g.connect(layer.gain);
    const oscs=[];
    for(const [partial,level] of [[1,1],[2,.38],[3,.19],[4,.08]]){
      const o=c.createOscillator(),h=c.createGain();
      o.type='sine';o.frequency.value=f*partial;h.gain.value=level;
      o.connect(h);h.connect(g);o.start(t);o.stop(t+decay+.02);oscs.push([o,h]);
    }
    oscs[0][0].onended=()=>{for(const [o,h] of oscs){o.disconnect();h.disconnect()}g.disconnect()};
  }
  // Tanpura-like drone: root, fifth and octave sustain through the bar.
  drone(layer,root,t,decay){
    this.pluck(layer,root-12,t,.04,decay);
    this.pluck(layer,root-7,t+.02,.032,decay*.85);
    this.pluck(layer,root,t+.04,.025,decay*.7);
  }
  // The Swarajya theme, a short recurring motive in the upper register.
  theme(layer,root,t){
    const m=MODES[layer.mode],step=m.step;
    for(const [at,degree,length] of THEME){
      const time=t+at*step,duration=Math.max(.2,length*step*.9);
      this.flute(layer,midi(root,degree)+12,time,duration,.045);
    }
  }
  // Dholak: 'na' is the low bass stroke, 'tin' the higher treble snap.
  dholak(layer,t,type,level=1){
    const c=this.ctx,g=c.createGain();g.connect(layer.gain);
    if(type==='na'){
      const d=.3;
      g.gain.setValueAtTime(.0001,t);
      g.gain.exponentialRampToValueAtTime(.14*level,t+.01);
      g.gain.exponentialRampToValueAtTime(.0001,t+d);
      const o=c.createOscillator();o.type='sine';
      o.frequency.setValueAtTime(90,t);
      o.frequency.exponentialRampToValueAtTime(55,t+d);
      o.connect(g);o.start(t);o.stop(t+d+.01);
      o.onended=()=>{o.disconnect();g.disconnect()};
    }else{
      const d=.11;
      g.gain.setValueAtTime(.0001,t);
      g.gain.exponentialRampToValueAtTime(.09*level,t+.008);
      g.gain.exponentialRampToValueAtTime(.0001,t+d);
      const o=c.createOscillator();o.type='sine';
      o.frequency.setValueAtTime(340,t);
      o.frequency.exponentialRampToValueAtTime(270,t+d);
      o.connect(g);o.start(t);o.stop(t+d+.01);
      const noise=c.createBufferSource(),filter=c.createBiquadFilter(),ng=c.createGain();
      noise.buffer=this.noise;filter.type='bandpass';filter.frequency.value=3200;filter.Q.value=1;
      ng.gain.value=.45*level;
      noise.connect(filter);filter.connect(ng);ng.connect(g);
      noise.start(t,.3,.08);noise.onended=()=>{noise.disconnect();filter.disconnect();ng.disconnect()};
      o.onended=()=>{o.disconnect();g.disconnect()};
    }
  }
  schedule(layer){
    const {mode,root}=layer,m=MODES[mode],barTime=m.steps*m.step;
    const t=layer.next,phrase=PHRASES[mode][layer.bar%4];
    // Tanpura drone sustains through each bar.
    this.drone(layer,root,t,Math.min(3,barTime*.95));
    // The Swarajya theme returns once every four bars.
    if(layer.bar%4===0)this.theme(layer,root,t);
    for(const [at,degree,length] of phrase){
      const time=t+at*m.step,duration=Math.max(.15,length*m.step*.88);
      this.flute(layer,midi(root,degree)+12,time,duration,mode==='encounter'?.075:.09);
    }
    for(let at=0;at<m.steps;at+=3){
      if(mode!=='hills'||at%6===0)
        this.pluck(layer,midi(root,[0,3,1,3][(at/3+layer.bar)%4]),t+at*m.step,.045,.65);
    }
    for(const at of m.drums)this.dholak(layer,t+at*m.step,'na',mode==='hills'?.35:.75);
    for(const at of m.high)this.dholak(layer,t+at*m.step,'tin',mode==='hills'?.25:.6);
    layer.next+=barTime;layer.bar++;
  }
  tick(phase,chapter){
    this.select(scoreMode(phase),chapter);
    const layer=this.layer,now=this.ctx.currentTime;
    if(layer.next<now-.1)layer.next=now+.06;
    while(layer.next<now+.3)this.schedule(layer);
  }
}
