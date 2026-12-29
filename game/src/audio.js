// All sound is synthesised with WebAudio: granite rumble, the crack of a
// takeout, brooms hissing on pebbled ice, and a small warm chord when an end
// is scored. No audio files, nothing fetched — the game is silent until the
// first user gesture, as browsers require.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.slideGain = null;
    this.slideFilter = null;
    this.sweepGain = null;
  }

  /** Create/resume the context. Call from any user gesture. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
      this.buildLoops();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  noiseBuffer(seconds = 2) {
    const rate = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, rate * seconds, rate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      // Slightly brown noise: ice and granite, not television static.
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 3.2;
    }
    return buffer;
  }

  buildLoops() {
    const ctx = this.ctx;
    const buffer = this.noiseBuffer(3);

    // Stone rumble: looped noise through a low-pass whose brightness and
    // level follow the running stone's speed.
    const slideSrc = ctx.createBufferSource();
    slideSrc.buffer = buffer;
    slideSrc.loop = true;
    this.slideFilter = ctx.createBiquadFilter();
    this.slideFilter.type = 'lowpass';
    this.slideFilter.frequency.value = 320;
    this.slideGain = ctx.createGain();
    this.slideGain.gain.value = 0;
    slideSrc.connect(this.slideFilter).connect(this.slideGain).connect(this.master);
    slideSrc.start();

    // Broom hiss: band-passed noise, gated by sweeping intensity.
    const sweepSrc = ctx.createBufferSource();
    sweepSrc.buffer = buffer;
    sweepSrc.loop = true;
    sweepSrc.playbackRate.value = 1.7;
    const sweepFilter = ctx.createBiquadFilter();
    sweepFilter.type = 'bandpass';
    sweepFilter.frequency.value = 2600;
    sweepFilter.Q.value = 0.7;
    this.sweepGain = ctx.createGain();
    this.sweepGain.gain.value = 0;
    sweepSrc.connect(sweepFilter).connect(this.sweepGain).connect(this.master);
    sweepSrc.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.9;
  }

  /** speed in m/s of the fastest running stone; sweep 0..1. */
  updateLoops(speed, sweep) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const slideLevel = Math.min(0.34, speed * 0.055);
    this.slideGain.gain.setTargetAtTime(slideLevel, t, 0.08);
    this.slideFilter.frequency.setTargetAtTime(240 + speed * 130, t, 0.08);
    this.sweepGain.gain.setTargetAtTime(sweep * 0.16, t, 0.05);
  }

  blip(freq, dur, type = 'sine', gain = 0.12, when = 0, glideTo = null) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, start + dur);
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(gain, start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g).connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  noiseBurst(dur, freq, gain, type = 'bandpass') {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.4);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = 1.1;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  /** Granite on granite. impact is closing speed in m/s. */
  clack(impact) {
    const strength = Math.min(1, impact / 3.2);
    if (strength < 0.04) return;
    this.noiseBurst(0.09, 1900 + strength * 1400, 0.1 + strength * 0.4);
    this.blip(720 + strength * 500, 0.11, 'triangle', 0.05 + strength * 0.13);
    this.blip(2150 + strength * 900, 0.05, 'sine', 0.03 + strength * 0.07);
  }

  release() {
    this.noiseBurst(0.35, 700, 0.1, 'lowpass');
    this.blip(180, 0.25, 'sine', 0.05, 0, 90);
  }

  uiClick() {
    this.blip(660, 0.07, 'triangle', 0.07);
  }

  turnClick() {
    this.blip(440, 0.06, 'triangle', 0.06);
    this.blip(880, 0.08, 'triangle', 0.05, 0.05);
  }

  hogged() {
    this.blip(220, 0.3, 'sawtooth', 0.05, 0, 140);
  }

  /** A small major chord, brighter for a bigger end. */
  scoreChime(points, forPlayer) {
    const base = forPlayer ? 523.25 : 392;
    const notes = [1, 1.25, 1.5, 2, 2.5];
    const count = Math.min(notes.length, 2 + points);
    for (let i = 0; i < count; i++) {
      this.blip(base * notes[i], 0.55, 'triangle', 0.09, i * 0.11);
    }
  }

  fanfare(won) {
    const seq = won ? [523, 659, 784, 1047, 784, 1047] : [392, 370, 349, 311];
    seq.forEach((f, i) => this.blip(f, 0.5, 'triangle', 0.1, i * 0.16));
  }

  /** The skip's call, as a two-note shout substitute. */
  sweepCall() {
    this.blip(988, 0.12, 'square', 0.035);
    this.blip(1319, 0.16, 'square', 0.035, 0.1);
  }
}
