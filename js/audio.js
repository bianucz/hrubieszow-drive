/* Hrubieszów Drive — tiny WebAudio synth: engine, tyres, chimes. No audio files. */
(() => {
  'use strict';
  const HD = (window.HD = window.HD || {});
  const { clamp } = HD.util;

  class GameSound {
    constructor() {
      this.ctx = null;
      this.ready = false;
      this.muted = false;
      this.paused = false;
      try {
        this.muted = localStorage.getItem(HD.C.MUTE_KEY) === '1';
      } catch (_) { /* storage may be blocked */ }
    }

    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC());
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(ctx.destination);

      // Engine: two oscillators through a soft low-pass.
      this.osc1 = ctx.createOscillator();
      this.osc1.type = 'sawtooth';
      this.osc2 = ctx.createOscillator();
      this.osc2.type = 'triangle';
      this.engFilter = ctx.createBiquadFilter();
      this.engFilter.type = 'lowpass';
      this.engFilter.frequency.value = 340;
      this.engGain = ctx.createGain();
      this.engGain.gain.value = 0;
      this.osc1.connect(this.engFilter);
      this.osc2.connect(this.engFilter);
      this.engFilter.connect(this.engGain);
      this.engGain.connect(this.master);
      this.osc1.start();
      this.osc2.start();

      // Shared white-noise buffer.
      const len = ctx.sampleRate;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;

      // Tyre squeal / skid: band-passed noise.
      this.skidSrc = ctx.createBufferSource();
      this.skidSrc.buffer = buf;
      this.skidSrc.loop = true;
      this.skidFilter = ctx.createBiquadFilter();
      this.skidFilter.type = 'bandpass';
      this.skidFilter.frequency.value = 1400;
      this.skidFilter.Q.value = 0.9;
      this.skidGain = ctx.createGain();
      this.skidGain.gain.value = 0;
      this.skidSrc.connect(this.skidFilter);
      this.skidFilter.connect(this.skidGain);
      this.skidGain.connect(this.master);
      this.skidSrc.start();

      // Wind / road rumble: low-passed noise.
      this.windSrc = ctx.createBufferSource();
      this.windSrc.buffer = buf;
      this.windSrc.loop = true;
      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = 'lowpass';
      this.windFilter.frequency.value = 420;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0;
      this.windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.master);
      this.windSrc.start();

      // Police siren: quiet alternating two-tone while a pursuit is active.
      this.sirenOsc = ctx.createOscillator();
      this.sirenOsc.type = 'triangle';
      this.sirenOsc.frequency.value = 700;
      this.sirenFilter = ctx.createBiquadFilter();
      this.sirenFilter.type = 'bandpass';
      this.sirenFilter.frequency.value = 760;
      this.sirenFilter.Q.value = 1.4;
      this.sirenGain = ctx.createGain();
      this.sirenGain.gain.value = 0;
      this.sirenOsc.connect(this.sirenFilter);
      this.sirenFilter.connect(this.sirenGain);
      this.sirenGain.connect(this.master);
      this.sirenOsc.start();

      this.ready = true;
    }

    setMuted(muted) {
      this.muted = muted;
      try { localStorage.setItem(HD.C.MUTE_KEY, muted ? '1' : '0'); } catch (_) { /* ignore */ }
      if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.03);
    }

    silence() {
      if (!this.ready) return;
      const t = this.ctx.currentTime;
      this.engGain.gain.setTargetAtTime(0, t, 0.05);
      this.skidGain.gain.setTargetAtTime(0, t, 0.05);
      this.windGain.gain.setTargetAtTime(0, t, 0.08);
      this.sirenGain.gain.setTargetAtTime(0, t, 0.05);
    }

    update(state) {
      if (!this.ready || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const rpm = clamp(state.speedKmh / 125, 0, 1);
      const throttle = state.throttle ? 1 : 0;
      const wobble = state.offroad ? Math.sin(t * 27) * 3 : 0;
      const f = 46 + rpm * 108 + throttle * 10 + wobble;
      this.osc1.frequency.setTargetAtTime(f, t, 0.045);
      this.osc2.frequency.setTargetAtTime(f * 2.01, t, 0.045);
      this.engFilter.frequency.setTargetAtTime(230 + rpm * 900 + throttle * 180, t, 0.06);
      this.engGain.gain.setTargetAtTime(0.04 + throttle * 0.028 + rpm * 0.032, t, 0.06);
      const skid = state.drifting ? 0.15 : state.braking && state.speedKmh > 35 ? 0.045 : 0;
      this.skidGain.gain.setTargetAtTime(skid, t, 0.06);
      this.skidFilter.frequency.setTargetAtTime(1050 + (state.offroad ? 280 : 0), t, 0.1);
      this.windGain.gain.setTargetAtTime(clamp(rpm * rpm * 0.075 + (state.offroad ? 0.03 : 0), 0, 0.1), t, 0.1);
      this.windFilter.frequency.setTargetAtTime(330 + rpm * 620, t, 0.1);
      if (state.siren) {
        const f = Math.sin(t * 8.5) > 0 ? 840 : 620;
        this.sirenOsc.frequency.setTargetAtTime(f, t, 0.07);
        this.sirenGain.gain.setTargetAtTime(0.018, t, 0.12);
      } else {
        this.sirenGain.gain.setTargetAtTime(0, t, 0.12);
      }
    }

    tone(freq, dur, type = 'sine', vol = 0.12, delay = 0, slideTo = null) {
      if (!this.ready) return;
      const t = this.ctx.currentTime + delay;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + dur + 0.04);
    }

    noiseBurst(dur, vol, freq, q = 1, type = 'bandpass') {
      if (!this.ready) return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.master);
      src.start(t, Math.random() * 0.5, dur + 0.03);
    }

    click() { this.ensure(); this.tone(520, 0.05, 'triangle', 0.04); }
    bark() {
      this.ensure();
      this.noiseBurst(0.07, 0.11, 640, 2.2, 'bandpass');
      this.tone(330, 0.075, 'square', 0.07, 0, 205);
      this.tone(300, 0.07, 'square', 0.055, 0.11, 185);
    }
    yip() { this.ensure(); this.tone(560, 0.075, 'triangle', 0.06, 0, 780); }
    start() { [440, 554, 660].forEach((f, i) => this.tone(f, 0.13, 'triangle', 0.075, i * 0.07)); }
    pickup() { this.tone(660, 0.1, 'triangle', 0.12, 0); this.tone(990, 0.17, 'triangle', 0.11, 0.085); }
    deliver() { [660, 830, 990, 1320].forEach((f, i) => this.tone(f, 0.17, 'triangle', 0.105, i * 0.075)); }
    crash() { this.noiseBurst(0.2, 0.22, 240, 0.7, 'lowpass'); this.tone(96, 0.16, 'sine', 0.14, 0, 48); }
    beep(high = false) { this.tone(high ? 980 : 680, 0.085, 'square', 0.04); }
    gameover() { [420, 350, 280, 210].forEach((f, i) => this.tone(f, 0.3, 'sawtooth', 0.05, i * 0.15)); }
    caught() { [520, 660, 880, 1180].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.105, i * 0.08)); }
  }

  HD.sound = new GameSound();
})();
