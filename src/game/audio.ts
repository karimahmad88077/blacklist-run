export class EngineAudio {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  muted: boolean;

  constructor(muted: boolean) {
    this.muted = muted;
  }

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
      return;
    }
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    let ctx: AudioContext;
    try {
      ctx = new Ctx();
    } catch {
      return;
    }
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.value = 48;
    filter.type = "lowpass";
    filter.frequency.value = 420;
    gain.gain.value = this.muted ? 0 : 0.028;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    this.ctx = ctx;
    this.osc = osc;
    this.filter = filter;
    this.gain = gain;
  }

  update(speed: number, throttle: number, boost: boolean): void {
    if (!this.osc || !this.gain || !this.filter || !this.ctx || this.ctx.state === "closed") return;
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
    const spd = Math.abs(speed);
    this.osc.frequency.value = 42 + spd * 1.55 + (boost ? 28 : 0);
    this.filter.frequency.value = 280 + spd * 8 + throttle * 180;
    const vol = this.muted ? 0 : 0.02 + Math.min(0.045, spd / 1600) + throttle * 0.02 + (boost ? 0.02 : 0);
    this.gain.gain.value = vol;
  }

  blip(freq = 740): void {
    if (!this.ctx || this.ctx.state === "closed" || this.muted) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.value = freq;
    gain.gain.value = 0.05;
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.12);
    osc.stop(this.ctx.currentTime + 0.13);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.gain && muted) this.gain.gain.value = 0;
  }

  dispose(): void {
    try {
      this.osc?.stop();
    } catch {
      /* already stopped */
    }
    void this.ctx?.close();
    this.ctx = null;
  }
}
