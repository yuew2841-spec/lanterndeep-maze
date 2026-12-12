// All sound is synthesised with WebAudio: no files, no network. A low
// drowned drone and slow water drips sit under soft footsteps; shards chime,
// the gate swells open, a Warden's touch stings. Audio starts on the first
// user gesture, as browsers require, and M mutes everything.

export function createLanternAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let dripTimer = 2.5;
  let stepSide = 1;

  function ensureStarted() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
    startAmbience();
  }

  function tone({ freq, freqEnd, type = 'sine', dur = 0.3, gain = 0.2, delay = 0 }) {
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst({ dur = 0.2, gain = 0.15, freq = 800, q = 0.8, delay = 0, sweepTo }) {
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, t0);
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(master);
    src.start(t0);
  }

  function startAmbience() {
    // Two detuned low oscillators through a slow breathing filter: the sound
    // of a large wet stone room that does not care about you.
    const g = ctx.createGain();
    g.gain.value = 0.045;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 90;
    lfo.connect(lfoGain).connect(filter.frequency);
    for (const f of [55, 55.7, 110.4]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      osc.connect(filter);
      osc.start();
    }
    filter.connect(g).connect(master);
    lfo.start();
  }

  return {
    ensureStarted,
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.55;
      return muted;
    },
    // Called every frame while playing; schedules the occasional drip.
    tickAmbience(dt) {
      if (!ctx || muted) return;
      dripTimer -= dt;
      if (dripTimer <= 0) {
        dripTimer = 2.2 + Math.random() * 5;
        const f = 900 + Math.random() * 700;
        tone({ freq: f, freqEnd: f * 0.45, dur: 0.16, gain: 0.05 });
        tone({ freq: f * 1.5, freqEnd: f * 0.7, dur: 0.1, gain: 0.018, delay: 0.09 });
      }
    },
    footstep(sprinting) {
      stepSide = -stepSide;
      noiseBurst({ dur: 0.07, gain: sprinting ? 0.05 : 0.032, freq: 320 + stepSide * 40, q: 1.2 });
    },
    chalkMark() { noiseBurst({ dur: 0.14, gain: 0.06, freq: 2400, q: 2.5, sweepTo: 1400 }); },
    compassPulse() {
      tone({ freq: 1320, freqEnd: 1760, dur: 0.5, gain: 0.05 });
      tone({ freq: 660, dur: 0.7, gain: 0.035, delay: 0.05 });
    },
    shardChime(count) {
      const base = 880 * Math.pow(1.122, count);
      tone({ freq: base, dur: 0.7, gain: 0.12 });
      tone({ freq: base * 1.5, dur: 0.9, gain: 0.07, delay: 0.07 });
      tone({ freq: base * 2, dur: 1.1, gain: 0.045, delay: 0.14 });
    },
    brazierWhoosh() {
      noiseBurst({ dur: 0.7, gain: 0.14, freq: 300, q: 0.6, sweepTo: 1500 });
      tone({ freq: 196, freqEnd: 294, type: 'triangle', dur: 0.6, gain: 0.06 });
    },
    gateSealed() {
      tone({ freq: 98, type: 'triangle', dur: 0.45, gain: 0.14 });
      tone({ freq: 104, type: 'triangle', dur: 0.45, gain: 0.1, delay: 0.02 });
    },
    gateOpenSwell() {
      for (const [f, d] of [[220, 0], [330, 0.12], [440, 0.24], [660, 0.4], [880, 0.6]]) {
        tone({ freq: f, dur: 1.6, gain: 0.07, delay: d });
      }
      noiseBurst({ dur: 1.2, gain: 0.05, freq: 500, q: 0.5, sweepTo: 3200 });
    },
    wardenSting() {
      tone({ freq: 740, freqEnd: 180, type: 'sawtooth', dur: 0.4, gain: 0.09 });
      tone({ freq: 1108, freqEnd: 260, type: 'square', dur: 0.32, gain: 0.035 });
      noiseBurst({ dur: 0.3, gain: 0.08, freq: 900, q: 1, sweepTo: 200 });
    },
    lanternDying() {
      tone({ freq: 440, freqEnd: 55, type: 'triangle', dur: 1.8, gain: 0.12 });
      noiseBurst({ dur: 1.4, gain: 0.06, freq: 1200, q: 0.7, sweepTo: 120 });
    },
    uiClick() { tone({ freq: 620, dur: 0.08, gain: 0.05, type: 'triangle' }); },
    depthFanfare() {
      for (const [f, d] of [[392, 0], [523, 0.14], [659, 0.28], [784, 0.44]]) {
        tone({ freq: f, type: 'triangle', dur: 0.9, gain: 0.09, delay: d });
      }
    },
  };
}
