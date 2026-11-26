// Sky Courier — sound, synthesised live with WebAudio. No audio files.
// One job: engine drone, wind, and the chimes and thuds that mark events.

export function createAudio() {
  const audio = {
    ctx: null,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    engineFilter: null,
    windSource: null,
    windGain: null,
    windFilter: null,
    muted: false,
    enabled: false,

    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      this.ctx = ctx;

      // Engine: two detuned saws through a low-pass, pitch follows throttle.
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 420;
      this.engineOsc = ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 58;
      this.engineOsc2 = ctx.createOscillator();
      this.engineOsc2.type = 'sawtooth';
      this.engineOsc2.frequency.value = 58 * 1.5;
      this.engineOsc.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(ctx.destination);
      this.engineOsc.start();
      this.engineOsc2.start();

      // Wind: looped noise through a band-pass, loudness follows airspeed.
      const len = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.windSource = ctx.createBufferSource();
      this.windSource.buffer = buffer;
      this.windSource.loop = true;
      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 700;
      this.windFilter.Q.value = 0.6;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0;
      this.windSource.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(ctx.destination);
      this.windSource.start();
      this.enabled = true;
    },

    // Call every frame while flying.
    update(throttle, speed, engineOn) {
      if (!this.ctx || !this.enabled) return;
      const t = this.ctx.currentTime;
      const rpm = engineOn ? 0.35 + throttle * 0.65 : 0;
      this.engineOsc.frequency.setTargetAtTime(52 + rpm * 62, t, 0.08);
      this.engineOsc2.frequency.setTargetAtTime(78 + rpm * 92, t, 0.08);
      this.engineFilter.frequency.setTargetAtTime(320 + rpm * 900, t, 0.1);
      this.engineGain.gain.setTargetAtTime(this.muted ? 0 : 0.05 + rpm * 0.075, t, 0.1);
      this.windFilter.frequency.setTargetAtTime(500 + speed * 9, t, 0.1);
      this.windGain.gain.setTargetAtTime(this.muted ? 0 : Math.min(0.16, speed * 0.0016), t, 0.15);
    },

    blip(freq, dur, type = 'sine', gain = 0.16) {
      if (!this.ctx || !this.enabled || this.muted) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + dur);
    },

    ringChime(perfect) {
      this.blip(660, 0.22);
      setTimeout(() => this.blip(880, 0.3), 90);
      if (perfect) setTimeout(() => this.blip(1320, 0.35), 180);
    },

    touchdown() {
      this.blip(70, 0.25, 'sine', 0.3);
      this.blip(48, 0.3, 'triangle', 0.25);
    },

    crash() {
      if (!this.ctx || !this.enabled) return;
      const t = this.ctx.currentTime;
      const len = this.ctx.sampleRate * 0.7;
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      const g = this.ctx.createGain();
      g.gain.value = 0.5;
      src.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      src.start(t);
      this.blip(55, 0.6, 'sine', 0.35);
    },

    click() {
      this.blip(1200, 0.06, 'square', 0.06);
    },

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    },
  };
  return audio;
}
