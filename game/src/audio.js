// Synthesised sound: no audio files, everything is built with WebAudio.
// An engine hum that follows the player's speed, countdown beeps, a
// nitro whoosh and a pickup chime. Silent until the first user gesture.
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.skidGain = null;
    this.skidSrc = null;
  }

  /** Create the context on the first gesture; safe to call any time. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 60;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);
      this.engineOsc.start();
      // Looping filtered noise for tyre skids, silent until a drift.
      const len = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      this.skidSrc = this.ctx.createBufferSource();
      this.skidSrc.buffer = buffer;
      this.skidSrc.loop = true;
      const band = this.ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 800;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      this.skidSrc.connect(band);
      band.connect(this.skidGain);
      this.skidGain.connect(this.ctx.destination);
      this.skidSrc.start();
    } catch (err) {
      this.ctx = null;
    }
  }

  /** Engine pitch and volume follow the player's speed (0..1). */
  setEngine(speedRatio, boosting) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(55 + speedRatio * 165 + (boosting ? 40 : 0), t, 0.05);
    this.engineGain.gain.setTargetAtTime(this.muted ? 0 : 0.018 + speedRatio * 0.035, t, 0.08);
  }

  /** Skid noise while drifting; 0 when the tyres grip again. */
  setSkid(amount) {
    if (!this.ctx || this.muted) return;
    this.skidGain.gain.setTargetAtTime(amount * 0.05, this.ctx.currentTime, 0.06);
  }

  /** One short beep: `freq` Hz for `dur` seconds, at `when` offset. */
  beep(freq, dur, when = 0, volume = 0.12) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** The three-two-one-GO countdown: low beeps, then a high GO. */
  countdown() {
    this.beep(440, 0.16, 0);
    this.beep(440, 0.16, 0.7);
    this.beep(440, 0.16, 1.4);
    this.beep(880, 0.5, 2.1, 0.16);
  }

  /** Two-note chime when a nitro pad is hit. */
  pickup() {
    this.beep(660, 0.1, 0);
    this.beep(990, 0.16, 0.08, 0.1);
  }

  /** Rising whoosh while nitro burns. */
  boost() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.5);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.08, t + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.6);
  }

  /** Short fanfare for the finish line. */
  finish() {
    this.beep(523, 0.14, 0);
    this.beep(659, 0.14, 0.14);
    this.beep(784, 0.3, 0.28, 0.14);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) {
      const t = this.ctx.currentTime;
      if (this.engineGain) this.engineGain.gain.setTargetAtTime(0, t, 0.02);
      if (this.skidGain) this.skidGain.gain.setTargetAtTime(0, t, 0.02);
    }
    return this.muted;
  }
}
