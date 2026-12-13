// Midnight Relay. Original score, instruments and foley, generated locally.
// Musical positions are sixteenths. Chords are [bass, ...voicing] in MIDI notes.
const voicings = {
  D: [38, 54, 57, 61, 64], E: [40, 56, 59, 61, 66],
  F: [30, 52, 57, 61, 68], C: [37, 52, 56, 59, 64],
  B: [35, 54, 57, 61, 62], A: [33, 52, 56, 61, 66],
};
const sections = [
  // harmony, lead phrase, drum density, arpeggio
  ['DEFCDEFF', 0, 1, true],
  ['DEFCDEFF', 1, 2, false],
  ['BCDEBCDE', 2, 2, true],
  ['DFECDACE', 1, 3, true],
  ['FFBCFFDE', 0, 0, true],
  ['BCDEBCDE', 2, 2, false],
  ['DEFCDEFF', 1, 3, true],
  ['DCBEDCBE', 2, 1, true],
];

// [onset, pitch, length, optional approach interval]. Leave space for the delay.
const lines = [
  [],
  [
    [[0,78,3,-1],[4,73,1.5],[7,69,2],[10,71,1],[12,73,2.5]],
    [[2,76,3],[6,73,2],[10,71,3],[14,69,1]],
    [[0,66,2],[3,69,1.5],[6,73,2],[10,76,1],[12,78,3,-2]],
    [[0,80,3],[4,76,2],[7,73,4]],
    [[0,78,3,-1],[4,73,1.5],[7,69,2],[10,71,1],[12,73,2.5]],
    [[2,76,3],[6,73,2],[10,71,3],[14,73,1]],
    [[0,76,3],[4,78,2],[7,81,3,-2],[11,80,1],[13,76,2]],
    [[0,78,7],[10,73,1],[12,76,1]],
  ],
  [
    [[2,73,2],[5,71,1],[7,69,3],[12,66,2]],
    [[0,68,2],[3,71,2],[6,73,2],[10,76,4,1]],
    [[0,74,2],[3,73,2],[6,69,2],[10,66,4]],
    [[2,68,2],[6,71,2],[10,76,3,-1]],
    [[2,73,2],[5,71,1],[7,69,3],[12,66,2]],
    [[0,68,2],[3,71,2],[6,73,2],[10,76,2],[14,73,1]],
    [[0,69,3],[4,73,2],[7,76,3,-1],[12,78,2]],
    [[0,80,4],[6,76,4]],
  ],
];
const arp = [1,3,2,4,3,2,4,2];
const motorPitch = { comet:1, compact:1.21, van:.74, taxi:.91, turbo:1.35 };
const tau = 2 * Math.PI;
const hz = pitch => 440 * 2 ** ((pitch - 69) / 12);
const clamp = v => Math.max(0, Math.min(1, v));
const target = (param, value, time, smooth = .04) => param.setTargetAtTime(value, time, smooth);

// Synthesize short one-shots once. A seeded noise source keeps the kit identical
// on all devices while avoiding any asset downloads or audio codec dependency.
function kit(context) {
  let seed = 3319;
  const rand = () => ((seed = Math.imul(16807, seed) >>> 0) / 2147483648) - 1;
  const make = (duration, fn, loop = false) => {
    const buffer = context.createBuffer(1, Math.ceil(duration * context.sampleRate), context.sampleRate);
    const samples = buffer.getChannelData(0);
    let low = 0, high = 0;
    for (let i=0; i<samples.length; ++i) {
      const n = rand();
      low += .085 * (n - low);
      high += .67 * (n - high);
      const t = i / context.sampleRate;
      samples[i] = fn(t, n, low, n - high) * (loop ? 1 : Math.min(1, (duration - t) * 80));
    }
    return buffer;
  };
  return {
    noise: make(1.75, (_,n) => n, true),
    kick: make(.45, (t,n) => {
      const phase = tau * (48 * t + 3 * (1 - Math.exp(-48*t)));
      return Math.tanh(1.9 * Math.sin(phase) + n * Math.exp(-450*t)) * Math.exp(-10*t);
    }),
    snare: make(.34, (t,n,lo) => {
      const body = Math.sin(tau * (181*t + .86 * (1-Math.exp(-80*t))));
      const clap = t < .036 ? .7 * Math.exp(-180*(t % .012)) : 0;
      return body * Math.exp(-35*t) * .65 + (n-lo) * (.67 + clap) * Math.exp(-12*t);
    }),
    hat: make(.3, (t,n,lo,hi) => hi * Math.exp(-14*t) * 2.2),
    splash: make(1.4, (t,n,lo,hi) => (hi + .16*(n-lo)) * Math.exp(-3.2*t)),
    rise: make(.85, (t,n,lo) => (n-lo) * (.04 + t*t)),
    step: make(.14, (t,n,lo) => {
      const heel = Math.sin(tau * (111*t + .27*(1-Math.exp(-160*t))));
      return (.62*heel + 1.5*lo)*Math.exp(-51*t) + .22*n*Math.exp(-27*t);
    }),
    slam: make(.46, (t,n,lo) => {
      const hit = Math.sin(tau * (54*t + 2.8*(1-Math.exp(-32*t))));
      return .6 * hit * Math.exp(-16*t) + Math.tanh(5*lo) * Math.exp(-10*t)
        + n * Math.exp(-23*t) * (.4 + .45*Math.cos(300*t));
    }),
  };
}

function timbres(context) {
  const wave = (...amps) => context.createPeriodicWave(new Float32Array(amps.length+1),
    new Float32Array([0,...amps]));
  return {
    bass: wave(1,.62,.46,.18,.25,.22,.15,.02,.14,.08,.08,.04,.05),
    pad: wave(1,.38,.31,.22,.08,.1,.06,.07),
    glass: wave(1,.39,.12,0,.06,.11,.035,0,.04),
    lead: wave(1,.51,.48,.09,.19,.04,.15,.06,.08,.07,.05,.05),
    motor: wave(.84,.73,.2,.86,.13,.14,.26,.3,.1,.18,.12,.26,.11,.12,.05,.12),
    horn: wave(.42,.88,1,.36,.5,.18,.2,.14),
  };
}

export class Soundtrack {
  constructor() {
    this.music = this.sfx = true;
    this.paused = false;
    this.menu = true;
    this.heat = 0;
    this.gear = 0;
    this.rpm = 40;
    this.bpm = 113;
    this.step = 0;
    this.last = {};
  }

  unlock() {
    if (this.unavailable) return;
    try {
      if (!this.ctx) {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) { this.unavailable = true; return; }
        this.ctx = new Context();
        this._init();
      }
      if (!this.paused) this._start();
    } catch {
      // Gameplay still works if the WebView has disabled Web Audio.
      this.unavailable = true;
      this.ctx?.close?.()?.catch?.(() => {});
      this.ctx = null;
    }
  }

  settings(musicEnabled, sfxEnabled) {
    this.music = !!musicEnabled;
    this.sfx = !!sfxEnabled;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    target(this.song.gain, this.music ? .75 : 0, t, .025);
    target(this.fx.gain, this.sfx ? .86 : 0, t, .018);
  }

  pause() {
    this.paused = true;
    clearInterval(this.timer);
    this.timer = null;
    if (this.ctx) this.ctx.suspend().catch(() => {});
  }

  resume() {
    this.paused = false;
    if (this.ctx) this._start();
  }

  _start() {
    this.ctx.resume().catch(() => {});
    if (this.timer != null) return;
    this._sequence();
    // Keep the tempo stable while frames hitch or the renderer is resizing.
    this.timer = setInterval(() => this._sequence(), 95);
  }

  _gain(output, level) {
    const gain = this.ctx.createGain();
    gain.gain.value = level;
    gain.connect(output);
    return gain;
  }

  _init() {
    const c = this.ctx;
    this.wave = timbres(c);
    this.kit = kit(c);
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 6;
    comp.knee.value = 7;
    comp.attack.value = .003;
    comp.release.value = .16;
    // Leave headroom when a crash and a kick coincide.
    comp.connect(this._gain(c.destination, .82));
    this.song = this._gain(comp, this.music ? .75 : 0);
    this.fx = this._gain(comp, this.sfx ? .86 : 0);
    this.synth = this._gain(this.song, 1);
    this.left = this._pan(-.44);
    this.right = this._pan(.44);
    this.melody = this._gain(this.synth, 1);

    // Two dotted-eighth echoes, tucked to opposing sides.
    const damp = c.createBiquadFilter();
    damp.frequency.value = 2500;
    this.melody.connect(damp);
    const echo = c.createDelay(1);
    echo.delayTime.value = .39;
    damp.connect(echo);
    echo.connect(this._gain(this.left, .25));
    const answer = c.createDelay(1);
    answer.delayTime.value = .39;
    echo.connect(answer);
    answer.connect(this._gain(this.right, .12));

    this.engine = this._motor();
    this.road = this._hiss(730, .8);
    this.skid = this._hiss(1310, 5);
    this.tyre = this._tone('triangle', 850);
    this.siren = this._tone('sine', 900);
    this.turbo = this._hiss(2100, 1.7);
    this.next = c.currentTime + .03;
  }

  _pan(position) {
    if (!this.ctx.createStereoPanner) return this.synth;
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = position;
    pan.connect(this.synth);
    return pan;
  }

  _osc(shape) {
    const osc = this.ctx.createOscillator();
    if (this.wave[shape]) osc.setPeriodicWave(this.wave[shape]);
    else osc.type = shape;
    return osc;
  }

  // Continuous sound effects use a fixed number of sources.
  _tone(shape, hz, bus = this.fx) {
    const source = this._osc(shape);
    const volume = this._gain(bus, 0);
    source.frequency.value = hz;
    source.connect(volume);
    source.start();
    return { frequency:source.frequency, gain:volume.gain };
  }

  _motor() {
    const filter = this.ctx.createBiquadFilter();
    filter.frequency.value = 360;
    filter.Q.value = .3;
    filter.connect(this.fx);
    const motor = this._tone('motor', 40, filter);
    motor.filter = filter.frequency;
    return motor;
  }

  _hiss(hz, q) {
    const source = this.ctx.createBufferSource();
    source.buffer = this.kit.noise;
    source.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = hz;
    filter.Q.value = q;
    const volume = this._gain(this.fx, 0);
    source.connect(filter);
    filter.connect(volume);
    source.start(0, Math.random());
    return { frequency:filter.frequency, gain:volume.gain };
  }

  // Called from the render loop. Smooth automation through frame-rate changes.
  update({ speed=0, gas=0, drift=false, police=0, boost=false, driving=false, menu=false, model='comet' }={}) {
    this.heat = menu ? 0 : clamp(police / 4);
    this.menu = menu;
    if (!this.ctx || this.paused || !this.sfx) return;
    const t = this.ctx.currentTime;
    const dt = t - (this.updatedAt ?? -1);
    if (dt < .02) return;
    this.updatedAt = t;

    const drive = driving && !menu;
    if (!menu && !driving && Math.abs(speed) > .4 && t >= (this.footfall ?? 0)) {
      // Match the cadence used by makePerson for the leg swing.
      this.footfall = t + Math.PI / (5.47 + 1.65*Math.abs(speed));
      this._sample('step', this.fx, t, .156, .91 + Math.random()*.18);
    }
    const v = drive ? Math.min(52,Math.abs(speed)) : 0;
    const load = drive ? clamp(gas) : 0;
    const speedRatio = clamp(v/43);
    const thresholds = [0,10,18,26,35,44,55];
    let gear = drive ? this.gear : 0;
    while (gear < 5 && v > thresholds[gear+1]) gear++;
    while (gear > 0 && v < thresholds[gear]-2) gear--;
    if (gear > this.gear && load > .2) {
      this._sample('slam',this.fx,t,.084,1.4);
    }
    this.gear = gear;
    const start = gear ? 70 : 37;
    const ratio = clamp((v-thresholds[gear]) / (thresholds[gear+1]-thresholds[gear]));
    const rpm = start + (133-start)*ratio + load*16 + (boost ? 18 : 0) + (drift ? 11 : 0);
    this.rpm += (rpm-this.rpm) * (1-Math.exp(-dt*14));
    target(this.engine.frequency, this.rpm * (motorPitch[model] || 1) + .8*Math.sin(29*t) + .6*Math.sin(51*t), t);
    target(this.engine.filter, 400 + 810*load + 350*speedRatio, t);
    target(this.engine.gain, drive ? .077 + .065*load + .039*speedRatio : 0, t);
    target(this.road.gain, .155*speedRatio, t, .15);

    const skid = drift ? clamp((v-3)/11) : 0;
    target(this.skid.gain, .26*skid, t);
    target(this.skid.frequency, 1350+120*Math.sin(t*15), t);
    target(this.tyre.frequency, 810+120*speedRatio+90*Math.sin(23*t)+61*Math.cos(14*t), t, .016);
    target(this.tyre.gain, .026*skid, t);
    target(this.turbo.frequency, 1100+1800*speedRatio, t);
    target(this.turbo.gain, boost && drive ? .14 : 0, t);

    if (this.heat > 0) {
      this.sweep = (this.sweep || 0) + Math.min(dt,.2)*(.68 + this.heat*.53);
      target(this.siren.frequency, 844 + 268*Math.sin(tau*this.sweep), t, .018);
    }
    const distance = .25 + .75 * (.5 + .5*Math.sin(t*1.86)) ** 2;
    target(this.siren.gain, this.heat ? (.021+.019*this.heat)*distance : 0, t, .17);
  }

  _sample(key, output, t, level, rate=1) {
    const sound = this.ctx.createBufferSource();
    sound.buffer = this.kit[key];
    sound.playbackRate.value = rate;
    sound.connect(this._gain(output, level));
    sound.start(t);
  }

  // Short-lived voices. Oscillators stop at the end of their release.
  _note(out, shape, t, pitch, len, level, attack=.006, glide=0, sustain=.58) {
    const voice = this._osc(shape);
    const volume = this._gain(out, 0);
    voice.connect(volume);
    voice.frequency.setValueAtTime(hz(pitch + glide), t);
    if (glide) voice.frequency.exponentialRampToValueAtTime(hz(pitch),t+Math.min(len*.72,.085));
    volume.gain.setValueAtTime(0, t);
    volume.gain.linearRampToValueAtTime(level,t+attack);
    volume.gain.exponentialRampToValueAtTime(level*sustain,t+len);
    const end = t+len+Math.min(.14,len*.6);
    volume.gain.exponentialRampToValueAtTime(.0001,end);
    voice.start(t);
    voice.stop(end+.004);
  }

  _sequence() {
    const now = this.ctx.currentTime;
    if (this.next < now) this.next = now+.015;
    while (this.next < now+.45) {
      const step = this.step++ % 16;
      if (!(step % 4)) {
        const bpm = this.menu ? 109 : this.heat > 0 ? 123 + 6*this.heat : 115;
        this.bpm += (bpm - this.bpm) * .1;
      }
      const beat = 15 / this.bpm;
      if (this.music) this._score(this.next, beat, step, ((this.step-1) >> 4) % 64);
      this.next += beat;
    }
  }

  _score(t,q,s,bar) {
    const [changes, theme, density, pattern] = sections[bar >> 3];
    const part = bar % 8;
    const chord = voicings[changes[part]];
    const level = this.heat ? 3 : density;
    const end = part === 7;
    const gap = end && s >= 12 && !this.heat;

    if (s === 0 && part === 0) this._sample('splash', this.song, t,.13);
    if (end && s === 10) this._sample('rise', this.song,t,.1, .85/(6*q));
    if (s%4 === 0 && (level || s === 0) && !gap) {
      this._sample('kick', this.song, t, .43);
      this.synth.gain.setValueAtTime(.6, t);
      this.synth.gain.linearRampToValueAtTime(1,t+q*1.55);
    }
    if (level && s%8 === 4) this._sample('snare', this.song,t,.225);
    if (level > 1 && end && [9,11,14,15].includes(s))
      this._sample('snare', this.song, t, s===14 ? .125 : .081,1.08);
    if (s%4 === 2 && !gap) this._sample('hat',this.song,t,.135,1.04);
    else if (level > 1 && !(s%2) && !gap) this._sample('hat',this.song,t,.076,2.15);
    else if (level > 2 && s%2) this._sample('hat',this.song,t+.013,.07,2.3);

    if (s === 0) {
      for (let j=1; j<=4; j++) {
        this._note(j%2 ? this.left : this.right,'pad',t,chord[j]+(j%2 ? .044 : -.044),
          q * (end ? 12 : 15), .052, .102, 0, .66);
      }
    }
    if (s%2 === 0 && !gap) {
      const up = (s===6 || s===14) && level > 0;
      const length = level === 0 ? 1.91 : 1.56;
      this._note(this.synth,'bass',t,chord[0]+(up ? 12 : 0), q*length, up ? .175 : .24);
    } else if (level === 3 && (s===3 || s===11 || s===15) && !gap) {
      this._note(this.synth,'bass',t,chord[0]+7, q*.76,.127);
    }

    if (s%2 && (pattern || this.heat || part === 7) && !gap) {
      const pitch = chord[arp[s >> 1]] + 12;
      this._note(this.melody,'glass',t+.009, pitch, q*1.1, theme ? .043 : .077, .003,0,.13);
    }
    if (theme) for (const [on,note,len,bend] of lines[theme][part]) {
      if (s !== on) continue;
      this._note(this.melody,'lead',t,note, q*len,.093,.018,bend);
      this._note(this.right,'glass',t+.014,note+.08,q*len,.052,.022,bend);
    }
  }

  play(name, strength=1) {
    if (!this.ctx || !this.sfx || this.paused) return;
    const t = this.ctx.currentTime;
    const v = clamp(strength);
    if (!v || t - (this.last[name] ?? -1) < (name==='horn' ? .3 : .055)) return;
    this.last[name] = t;
    const sample = (key,vol,rate,offset=0) => this._sample(key,this.fx,t+offset,vol*v,rate);
    const tone = (shape,pitch,len,vol,offset=0,glide=0) =>
      this._note(this.fx,shape,t+offset,pitch,len,vol*v,.004,glide,.3);
    const chime = (notes,spacing,duration,level) => notes.forEach((note,i) => {
      tone('glass',note,duration,level,i*spacing);
      tone('sine',note+12,duration*.8,level*.17,i*spacing+.018);
    });
    switch (name) {
      case 'click': tone('glass',81,.043,.125,0,-4); break;
      case 'accept': chime([66,73,78],.064,.17,.15); break;
      case 'coin': chime([83,88],.073,.16,.14); break;
      case 'checkpoint': chime([73,76,81],.071,.22,.14); break;
      case 'repair': chime([61,66,69,73,78],.052,.2,.13); break;
      case 'win': chime([62,66,69,73,76,78,81],.092,.38,.16); break;
      case 'fail':
        [61,57,54,49].forEach((pitch,i) => tone('pad',pitch,.39,.19,.137*i,1));
        break;
      case 'alert':
        for (const delay of [0,.23]) tone('lead',76,.105,.145,delay,-7);
        break;
      case 'enter':
        sample('slam',.27,1.8);
        tone('motor',42,.54,.29,.11,-15);
        break;
      case 'exit':
        sample('snare',.12,2.3);
        sample('slam',.21,1.7,.18);
        break;
      case 'impact':
        sample('slam',.6,1.22-.45*v);
        sample('snare',.26,.7+Math.random()*.5,.035);
        break;
      case 'boost':
        sample('rise',.27,2.8);
        sample('splash',.38,.72,.3);
        tone('glass',79,.36,.084,0,-24);
        break;
      case 'horn':
        tone('horn',67,.25,.154,0,-.35);
        tone('horn',71,.25,.132,.014,-.45);
        break;
    }
  }
}
