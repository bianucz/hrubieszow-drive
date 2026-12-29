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
      this.musicStarted = false;
      this.musicTimer = null;
      this._music = null;
      this.trackIndex = 0;
      try {
        const savedTrack = localStorage.getItem(HD.C.MUSIC_KEY);
        if (savedTrack === 'off') this.trackIndex = -1;
        else if (savedTrack !== null && Number.isFinite(Number(savedTrack))) this.trackIndex = Math.max(-1, Math.min(3, Number(savedTrack)));
      } catch (_) { /* ignore */ }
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
      this.startMusic();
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
    passTone() { this.ensure(); this.tone(784, 0.07, 'sine', 0.028, 0, 880); this.tone(1175, 0.09, 'sine', 0.02, 0.055); }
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

    // ── Background music: original cozy loops (MapleStory-inspired feel) ────
    startMusic() {
      if (this.musicStarted || !this.ready || !this.ctx) return;
      this.musicStarted = true;
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.trackIndex >= 0 ? 0.9 : 0;
      this.musicGain.connect(this.master);
      if (this.trackIndex >= 0) {
        const score = (this.score = this._buildScore(this.trackIndex));
        const now = this.ctx.currentTime;
        this._music = { score, loopTime: now + 0.25, ei: 0 };
      }
      this.musicTimer = setInterval(() => this._scheduleMusic(), 70);
      this._scheduleMusic();
    }

    setTrack(i) {
      i = Math.max(-1, Math.min(3, Math.round(Number(i) || 0)));
      this.trackIndex = i;
      try { localStorage.setItem(HD.C.MUSIC_KEY, i < 0 ? 'off' : String(i)); } catch (_) { /* ignore */ }
      if (!this.ready || !this.ctx || !this.musicStarted) return i;
      const t = this.ctx.currentTime;
      if (i < 0) {
        this.musicGain.gain.setTargetAtTime(0, t, 0.07);
        this._music = null;
      } else {
        this.musicGain.gain.setTargetAtTime(0.9, t, 0.07);
        const score = (this.score = this._buildScore(i));
        this._music = { score, loopTime: t + 0.15, ei: 0 };
        this._scheduleMusic();
      }
      return i;
    }

    nextTrack() {
      const order = [0, 1, 2, 3, -1];
      const idx = order.indexOf(this.trackIndex);
      return this.setTrack(order[(idx + 1) % order.length]);
    }

    _buildScore(track) {
      if (track === 1) return this._buildDuskScore();
      if (track === 2) return this._buildPixelScore();
      if (track === 3) return this._buildNocturneScore();
      return this._buildTownScore();
    }

    // Solo piano nocturne in F major — an original piece inspired by Chopin's
    // ornamented melody + broken-chord left hand (Chopin's own works are public domain).
    _buildNocturneScore() {
      const BPM = 80;
      const events = [];
      const chords = [
        { bass: 41, tones: [53, 57, 60, 65] }, // F
        { bass: 38, tones: [50, 53, 57, 62] }, // Dm
        { bass: 46, tones: [58, 62, 65, 70] }, // Bb
        { bass: 48, tones: [55, 60, 64, 67] }, // C
        { bass: 41, tones: [53, 57, 60, 65] }, // F
        { bass: 45, tones: [52, 57, 60, 64] }, // Am
        { bass: 43, tones: [50, 55, 58, 62] }, // Gm
        { bass: 48, tones: [52, 55, 58, 64] }, // C7
      ];
      const add = (midi, beat, dur, vel) => events.push({ inst: 'piano', midi, beat, dur, vel });
      for (let bar = 0; bar < 8; bar++) {
        const b0 = bar * 4;
        const ch = chords[bar];
        const notes = [ch.bass, ch.tones[0], ch.tones[1], ch.tones[2], ch.tones[3], ch.tones[2], ch.tones[1], ch.tones[2]];
        for (let k = 0; k < 8; k++) add(notes[k], b0 + k * 0.5, 0.62, k === 0 ? 0.52 : (k % 2 === 0 ? 0.4 : 0.32));
      }
      const rh = (beat, midi, dur, vel = 0.78) => add(midi, beat, dur + 0.15, vel);
      // Right-hand melody — long lyrical notes with dotted rhythm and small runs.
      rh(0, 69, 0.5); rh(0.5, 72, 0.5); rh(1, 77, 1.35); rh(2.5, 76, 0.5); rh(3, 74, 0.5); rh(3.5, 72, 0.5);
      rh(4, 74, 0.9); rh(5, 69, 0.5); rh(5.5, 72, 0.5); rh(6, 74, 1.3); rh(7.5, 76, 0.5);
      rh(8, 77, 0.9); rh(9, 74, 0.5); rh(9.5, 77, 0.5); rh(10, 82, 1.35); rh(11.5, 81, 0.5);
      rh(12, 79, 0.9); rh(13, 76, 0.5); rh(13.5, 79, 0.5); rh(14, 72, 0.9); rh(15, 76, 0.45); rh(15.5, 79, 0.45);
      rh(16, 81, 0.9); rh(17, 77, 0.5); rh(17.5, 72, 0.5); rh(18, 77, 1.35); rh(19.5, 76, 0.5);
      rh(20, 76, 0.9); rh(21, 72, 0.5); rh(21.5, 76, 0.5); rh(22, 81, 1.35); rh(23.5, 79, 0.5);
      rh(24, 79, 0.9); rh(25, 74, 0.5); rh(25.5, 79, 0.5); rh(26, 82, 1.35); rh(27.5, 81, 0.5);
      rh(28, 79, 0.45); rh(28.5, 76, 0.45); rh(29, 72, 0.45); rh(29.5, 76, 0.45); rh(30, 72, 0.9); rh(31, 67, 0.9);
      // Delicate turn ornaments near phrase ends.
      for (const [b, root] of [[3.5, 74], [7.5, 76], [11.5, 81], [15.5, 79], [19.5, 76], [23.5, 79], [27.5, 81]]) {
        add(root + 2, b - 0.25, 0.22, 0.45);
        add(root + 1, b - 0.125, 0.22, 0.4);
      }
      events.sort((a, b) => a.beat - b.beat || a.midi - b.midi);
      return { bpm: BPM, beats: 32, events };
    }

    _buildDuskScore() {
      const BPM = 92;
      const chords = [
        [57, 60, 64], [53, 57, 60], [60, 64, 67], [59, 62, 67],
        [57, 60, 64], [57, 62, 65], [53, 57, 60], [52, 55, 59],
      ];
      const bass = [45, 41, 48, 43, 45, 38, 41, 40];
      const events = [];
      const add = (inst, beat, midi, dur, vel) => events.push({ inst, beat, midi, dur, vel });
      for (let bar = 0; bar < 8; bar++) {
        const b0 = bar * 4, ch = chords[bar];
        for (const n of ch) add('pad', b0, n, 4.0, 0.95);
        add('bass', b0, bass[bar], 2.8, 0.95);
        add('bass', b0 + 2.5, bass[bar], 1.4, 0.55);
        const tones = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[0] + 24];
        const pat = [0, 2, 1, 3, 2, 0, 2, 1];
        for (let k = 0; k < 8; k++) add('pluck', b0 + k * 0.5, tones[pat[k]], 0.42, k === 0 ? 0.6 : 0.36);
        add('kick', b0, 0, 0.12, 0.35);
        add('shaker', b0 + 1, 0, 0.05, 0.3);
        add('shaker', b0 + 3, 0, 0.05, 0.25);
      }
      const lead = (beat, midi, dur, vel = 0.8) => add('lead', beat, midi, dur, vel);
      lead(0, 76, 1); lead(1, 74, 0.5); lead(1.5, 72, 0.5); lead(2, 69, 1.5); lead(3.5, 71, 0.5);
      lead(4, 72, 1); lead(5, 69, 1); lead(6, 65, 1.5); lead(7.5, 67, 0.5);
      lead(8, 76, 1); lead(9, 79, 1); lead(10, 76, 1.5); lead(11.5, 74, 0.5);
      lead(12, 74, 1); lead(13, 71, 1); lead(14, 67, 1.5); lead(15.5, 69, 0.5);
      lead(16, 72, 1); lead(17, 76, 0.5); lead(17.5, 74, 0.5); lead(18, 72, 1); lead(19, 69, 1);
      lead(20, 77, 1); lead(21, 76, 1); lead(22, 74, 1.5); lead(23.5, 72, 0.5);
      lead(24, 69, 1); lead(25, 72, 1); lead(26, 77, 1.5); lead(27.5, 76, 0.5);
      lead(28, 76, 1.5); lead(29.5, 74, 0.5); lead(30, 71, 1); lead(31, 67, 0.5); lead(31.5, 71, 0.5);
      events.sort((a, b) => a.beat - b.beat || a.inst.localeCompare(b.inst));
      return { bpm: BPM, beats: 32, events };
    }

    _buildPixelScore() {
      const BPM = 132;
      const chords = [
        [55, 59, 62], [62, 66, 69], [52, 55, 59], [60, 64, 67],
        [55, 59, 62], [62, 66, 69], [57, 60, 64], [62, 66, 69],
      ];
      const bass = [43, 50, 40, 48, 43, 50, 45, 50];
      const events = [];
      const add = (inst, beat, midi, dur, vel) => events.push({ inst, beat, midi, dur, vel });
      for (let bar = 0; bar < 8; bar++) {
        const b0 = bar * 4, ch = chords[bar];
        for (const n of ch) add('pad', b0, n, 4.0, 0.55);
        add('bass', b0, bass[bar], 1.2, 1.0);
        add('bass', b0 + 1.5, bass[bar], 0.5, 0.6);
        add('bass', b0 + 2, bass[bar], 1.2, 0.85);
        add('bass', b0 + 3.5, bass[bar] + 12, 0.45, 0.5);
        const tones = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[0] + 24];
        const pat = [0, 1, 2, 3, 2, 1, 2, 3];
        for (let k = 0; k < 8; k++) add('pluck', b0 + k * 0.5, tones[pat[k]], 0.22, 0.55);
        for (let k = 0; k < 16; k++) add('shaker', b0 + k * 0.25, 0, 0.04, k % 4 === 2 ? 0.42 : 0.22);
        add('kick', b0, 0, 0.12, 0.6);
        add('kick', b0 + 2, 0, 0.12, 0.55);
      }
      const lead = (beat, midi, dur, vel = 0.78) => add('pixel', beat, midi, dur, vel);
      lead(0, 79, 0.5); lead(0.5, 83, 0.5); lead(1, 86, 0.5); lead(1.5, 83, 0.5); lead(2, 79, 0.5); lead(2.5, 81, 0.5); lead(3, 83, 1);
      lead(4, 81, 0.5); lead(4.5, 78, 0.5); lead(5, 81, 0.5); lead(5.5, 74, 0.5); lead(6, 78, 0.5); lead(6.5, 81, 0.5); lead(7, 86, 1);
      lead(8, 76, 0.5); lead(8.5, 79, 0.5); lead(9, 83, 0.5); lead(9.5, 79, 0.5); lead(10, 76, 0.5); lead(10.5, 78, 0.5); lead(11, 79, 1);
      lead(12, 76, 0.5); lead(12.5, 79, 0.5); lead(13, 84, 0.5); lead(13.5, 79, 0.5); lead(14, 76, 0.5); lead(14.5, 74, 0.5); lead(15, 72, 1);
      lead(16, 74, 0.5); lead(16.5, 79, 0.5); lead(17, 83, 0.5); lead(17.5, 79, 0.5); lead(18, 86, 0.5); lead(18.5, 83, 0.5); lead(19, 79, 1);
      lead(20, 78, 0.5); lead(20.5, 81, 0.5); lead(21, 86, 0.5); lead(21.5, 81, 0.5); lead(22, 78, 0.5); lead(22.5, 76, 0.5); lead(23, 74, 1);
      lead(24, 76, 0.5); lead(24.5, 81, 0.5); lead(25, 84, 0.5); lead(25.5, 81, 0.5); lead(26, 76, 0.5); lead(26.5, 79, 0.5); lead(27, 81, 1);
      lead(28, 81, 0.5); lead(28.5, 78, 0.5); lead(29, 74, 0.5); lead(29.5, 78, 0.5); lead(30, 81, 0.5); lead(30.5, 83, 0.5); lead(31, 86, 1);
      events.sort((a, b) => a.beat - b.beat || a.inst.localeCompare(b.inst));
      return { bpm: BPM, beats: 32, events };
    }

    _buildTownScore() {
      const BPM = 112;
      const BEATS = 64; // 16 bars of 4/4
      const chords = [
        [62, 66, 69], [61, 64, 69], [59, 62, 66], [59, 62, 67], // D  A/C#  Bm  G
        [57, 62, 66], [59, 62, 67], [59, 64, 67], [57, 61, 64], // D/F#  G  Em  A
        [59, 62, 66], [59, 62, 67], [62, 66, 69], [57, 61, 64], // Bm  G  D  A
        [59, 62, 66], [59, 62, 67], [59, 64, 67], [57, 61, 64], // Bm  G  Em  A
      ];
      const bass = [50, 49, 47, 43, 42, 43, 40, 45, 47, 43, 50, 45, 47, 43, 40, 45];
      const events = [];
      const add = (inst, beat, midi, dur, vel) => events.push({ inst, beat, midi, dur, vel });
      const arpA = [0, 1, 2, 3, 2, 1, 2, 1];
      const arpB = [0, 1, 2, 3, 2, 3, 2, 1];
      for (let bar = 0; bar < 16; bar++) {
        const b0 = bar * 4;
        const ch = chords[bar];
        // warm pad chord
        for (const n of ch) add('pad', b0, n, 4.0, 0.72);
        // bass
        add('bass', b0, bass[bar], 1.7, 1.0);
        add('bass', b0 + 2, bass[bar], 1.3, 0.72);
        if (bar % 2 === 1) add('bass', b0 + 3.5, bass[bar] + 7, 0.45, 0.45);
        // eighth-note pluck arpeggio
        const tones = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[0] + 24];
        const pat = bar < 8 ? arpA : arpB;
        for (let k = 0; k < 8; k++) add('pluck', b0 + k * 0.5, tones[pat[k]], 0.30, k % 2 === 0 ? 0.85 : 0.58);
        // gentle percussion
        add('kick', b0, 0, 0.12, 0.55);
        add('kick', b0 + 2.5, 0, 0.12, 0.32);
        for (let k = 0; k < 8; k++) add('shaker', b0 + k * 0.5 + 0.25, 0, 0.05, k % 2 === 0 ? 0.42 : 0.26);
      }
      const lead = (beat, midi, dur, vel = 0.82) => add('lead', beat, midi, dur, vel);
      // A section (bars 1-8)
      lead(0, 69, 0.5); lead(0.5, 71, 0.5); lead(1, 74, 0.9); lead(2, 78, 0.5); lead(2.5, 76, 0.5); lead(3, 74, 0.9);
      lead(4, 76, 0.9); lead(5, 73, 0.5); lead(5.5, 69, 0.9); lead(6.5, 71, 0.5); lead(7, 73, 0.9);
      lead(8, 74, 0.9); lead(9, 78, 0.5); lead(9.5, 81, 0.9); lead(10.5, 79, 0.5); lead(11, 78, 0.9);
      lead(12, 76, 0.9); lead(13, 74, 0.5); lead(13.5, 71, 0.9); lead(14.5, 74, 0.5); lead(15, 71, 0.9);
      lead(16, 78, 0.5); lead(16.5, 81, 0.5); lead(17, 86, 0.9); lead(18, 85, 0.5); lead(18.5, 81, 0.9);
      lead(20, 83, 0.5); lead(20.5, 79, 0.5); lead(21, 83, 0.5); lead(21.5, 81, 0.9); lead(22.5, 79, 0.5); lead(23, 76, 0.9);
      lead(24, 79, 0.9); lead(25, 76, 0.5); lead(25.5, 79, 0.5); lead(26, 78, 0.9); lead(27, 76, 0.5); lead(27.5, 74, 0.5);
      lead(28, 76, 0.9); lead(29, 73, 0.9); lead(30, 69, 1.5); lead(31.5, 76, 0.5);
      // B section (bars 9-16)
      lead(32, 78, 0.9); lead(33, 74, 0.5); lead(33.5, 78, 0.5); lead(34, 83, 1.3); lead(35.5, 81, 0.5);
      lead(36, 79, 0.9); lead(37, 83, 0.5); lead(37.5, 86, 0.9); lead(38.5, 83, 0.5); lead(39, 79, 0.9);
      lead(40, 81, 0.9); lead(41, 78, 0.5); lead(41.5, 81, 0.5); lead(42, 74, 0.9); lead(43, 78, 0.9);
      lead(44, 76, 1.3); lead(45.5, 73, 0.5); lead(46, 76, 0.9); lead(47, 69, 0.5); lead(47.5, 73, 0.5);
      lead(48, 74, 0.9); lead(49, 71, 0.5); lead(49.5, 74, 0.5); lead(50, 78, 0.9); lead(51, 74, 0.5); lead(51.5, 71, 0.5);
      lead(52, 83, 0.9); lead(53, 79, 0.5); lead(53.5, 74, 0.9); lead(54.5, 71, 0.5); lead(55, 74, 0.9);
      lead(56, 76, 0.9); lead(57, 79, 0.5); lead(57.5, 83, 0.9); lead(58.5, 81, 0.5); lead(59, 79, 0.5); lead(59.5, 76, 0.5);
      lead(60, 73, 0.9); lead(61, 76, 0.5); lead(61.5, 81, 1.3); lead(63, 79, 0.5); lead(63.5, 76, 0.5);
      events.sort((a, b) => a.beat - b.beat || a.inst.localeCompare(b.inst));
      return { bpm: BPM, beats: BEATS, events };
    }

    _scheduleMusic() {
      if (!this.ready || !this._music || !this.ctx) return;
      const ctx = this.ctx, m = this._music, score = m.score;
      const now = ctx.currentTime;
      const beatDur = 60 / score.bpm;
      if (m.loopTime + score.beats * beatDur < now - 0.5) {
        m.loopTime = now + 0.08; m.ei = 0;
      }
      let guard = 0;
      while (guard++ < 96) {
        if (m.ei >= score.events.length) {
          m.ei = 0;
          m.loopTime += score.beats * beatDur;
        }
        const ev = score.events[m.ei];
        const when = m.loopTime + ev.beat * beatDur;
        if (when > now + 0.28) break;
        if (when > now - 0.08) this._playMusicEvent(ev, when, beatDur);
        m.ei++;
      }
    }

    _mOsc(type, freq, when, dur, vol, opts = {}) {
      const ctx = this.ctx;
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq, when);
      if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, when + dur);
      if (opts.detune) o.detune.setValueAtTime(opts.detune, when);
      let node = o;
      if (opts.filter) {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = opts.filter;
        o.connect(f); node = f;
      }
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      if (opts.attack !== undefined || opts.release !== undefined) {
        const atk = opts.attack ?? 0.02;
        g.gain.linearRampToValueAtTime(vol, when + atk);
        g.gain.setValueAtTime(vol, when + Math.max(atk, dur - (opts.release ?? 0.1)));
        g.gain.linearRampToValueAtTime(0.0001, when + dur);
      } else {
        g.gain.exponentialRampToValueAtTime(vol, when + (opts.attack2 || 0.012));
        if (opts.sustain) {
          g.gain.setTargetAtTime(vol * opts.sustain, when + 0.012, opts.decay || 0.16);
          g.gain.setTargetAtTime(0.0001, when + Math.max(0.04, dur - 0.1), 0.04);
        } else {
          g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
        }
      }
      node.connect(g); g.connect(this.musicGain);
      o.start(when); o.stop(when + dur + 0.06);
    }

    _mNoise(type, freq, when, dur, vol) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.Q.value = 1.1;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(vol, when + Math.min(0.03, dur * 0.4));
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      src.connect(f); f.connect(g); g.connect(this.musicGain);
      src.start(when, Math.random() * 0.4, dur + 0.04);
    }

    _mPiano(freq, when, dur, vol, bright = 1) {
      const ctx = this.ctx;
      const total = Math.max(0.35, dur + 0.4);
      const partials = [[1, 1], [2, 0.42], [3, 0.19], [4, 0.085], [5, 0.035]];
      for (let i = 0; i < partials.length; i++) {
        const [mult, amp] = partials[i];
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(freq * mult * (1 + i * 0.0007), when);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(vol * amp * bright, when + 0.006);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol * amp * 0.3), when + 0.12 + i * 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, when + total);
        o.connect(g); g.connect(this.musicGain);
        o.start(when); o.stop(when + total + 0.05);
      }
      // soft felt-hammer click
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 1500;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.11, when);
      ng.gain.exponentialRampToValueAtTime(0.0001, when + 0.045);
      src.connect(f); f.connect(ng); ng.connect(this.musicGain);
      src.start(when, Math.random() * 0.3, 0.07);
    }

    _playMusicEvent(ev, when, beatDur) {
      const freq = 440 * Math.pow(2, (ev.midi - 69) / 12);
      const dur = Math.max(0.08, ev.dur * beatDur);
      if (ev.inst === 'piano') {
        this._mPiano(freq, when, dur, 0.07 * ev.vel, ev.vel > 0.65 ? 1.15 : 0.82);
      } else if (ev.inst === 'lead') {
        this._mOsc('triangle', freq, when, dur, 0.048 * ev.vel, { sustain: 0.72, decay: 0.26 });
        this._mOsc('sine', freq * 2, when, dur * 0.9, 0.012 * ev.vel, { sustain: 0.5, decay: 0.2 });
      } else if (ev.inst === 'pixel') {
        this._mOsc('square', freq, when, dur * 0.92, 0.032 * ev.vel, { sustain: 0.55, decay: 0.14, filter: 3200 });
        this._mOsc('triangle', freq, when, dur * 0.92, 0.022 * ev.vel, { sustain: 0.6, decay: 0.14 });
      } else if (ev.inst === 'pluck') {
        this._mOsc('triangle', freq, when, Math.min(0.5, dur + 0.18), 0.04 * ev.vel, {});
        this._mOsc('sine', freq * 2.01, when, 0.22, 0.014 * ev.vel, {});
      } else if (ev.inst === 'pad') {
        this._mOsc('sawtooth', freq, when, dur + 0.25, 0.012 * ev.vel, { filter: 820, attack: 0.55, release: 0.55, detune: -5 });
        this._mOsc('triangle', freq, when, dur + 0.25, 0.016 * ev.vel, { attack: 0.5, release: 0.55, detune: 6 });
      } else if (ev.inst === 'bass') {
        this._mOsc('triangle', freq, when, dur, 0.075 * ev.vel, { filter: 420, sustain: 0.62, decay: 0.24 });
        this._mOsc('sine', freq, when, dur, 0.06 * ev.vel, { sustain: 0.55, decay: 0.3 });
      } else if (ev.inst === 'shaker') {
        this._mNoise('highpass', 6200, when, 0.055, 0.022 * ev.vel);
      } else if (ev.inst === 'kick') {
        this._mOsc('sine', 105, when, 0.16, 0.12 * ev.vel, { to: 46 });
      }
    }

    // ── Realistic ambient environment sounds ────────────────────────────────
    ambientBark(vol = 0.5, pitch = 1) {
      this.ensure();
      if (!this.ready) return;
      const v = clamp(vol, 0.03, 0.7);
      this.noiseBurst(0.07, 0.16 * v, 640 * pitch, 2.2, 'bandpass');
      this.tone(330 * pitch, 0.075, 'square', 0.11 * v, 0, 205 * pitch);
      this.tone(300 * pitch, 0.07, 'square', 0.09 * v, 0.11, 185 * pitch);
    }

    passingCar(vol = 0.42) {
      this.ensure();
      if (!this.ready || !this.ctx) return;
      const ctx = this.ctx, t = ctx.currentTime, v = clamp(vol, 0.05, 0.8);
      // engine: low sawtooth doppler sweep
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      const f0 = 58 + Math.random() * 22;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.linearRampToValueAtTime(f0 * 1.55, t + 1.35);
      o.frequency.linearRampToValueAtTime(f0 * 0.82, t + 3.0);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.setValueAtTime(320, t); f.frequency.linearRampToValueAtTime(780, t + 1.3); f.frequency.linearRampToValueAtTime(260, t + 3.0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.075 * v, t + 1.25);
      g.gain.linearRampToValueAtTime(0.0001, t + 3.1);
      o.connect(f); f.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 3.2);
      // tyre whoosh
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf; src.loop = true;
      const nf = ctx.createBiquadFilter();
      nf.type = 'bandpass'; nf.frequency.setValueAtTime(300, t); nf.frequency.linearRampToValueAtTime(620, t + 1.3); nf.frequency.linearRampToValueAtTime(260, t + 3.0); nf.Q.value = 0.7;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.055 * v, t + 1.2);
      ng.gain.linearRampToValueAtTime(0.0001, t + 3.1);
      src.connect(nf); nf.connect(ng); ng.connect(this.master);
      src.start(t, Math.random() * 0.4, 3.2);
    }

    horn(vol = 0.3) {
      this.ensure();
      if (!this.ready) return;
      const v = clamp(vol, 0.05, 0.7) * 0.08;
      this.tone(392, 0.32, 'square', v, 0, 388);
      this.tone(494, 0.32, 'square', v * 0.8, 0, 488);
      this.tone(392, 0.6, 'square', v, 0.46, 388);
      this.tone(494, 0.6, 'square', v * 0.8, 0.46, 488);
    }

    chatter(vol = 0.4) {
      this.ensure();
      if (!this.ready || !this.ctx) return;
      const ctx = this.ctx, t0 = ctx.currentTime, v = clamp(vol, 0.05, 0.8);
      const n = 5 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) {
        const when = t0 + i * 0.16 + Math.random() * 0.06;
        const base = 150 + Math.random() * 170;
        const dur = 0.09 + Math.random() * 0.07;
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(base, when);
        o.frequency.linearRampToValueAtTime(base * (0.82 + Math.random() * 0.3), when + dur);
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass'; f.frequency.value = 520 + Math.random() * 760; f.Q.value = 3.5;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(0.028 * v, when + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
        o.connect(f); f.connect(g); g.connect(this.master);
        o.start(when); o.stop(when + dur + 0.04);
      }
    }
  }

  HD.sound = new GameSound();
})();
