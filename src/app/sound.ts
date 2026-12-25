/**
 * Sound, made in code with the browser's own synthesiser: there are no recordings in the game yet, so every noise here
 * is a temporary stand-in (Decision 109). Nothing plays until the player has pressed something (browsers insist), and
 * the whole thing is silent when sound is off or not available.
 */
import type { SimEvent } from '../match/sim/skatingSim';

type Wave = OscillatorType;

class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private crowd: GainNode | null = null;
  private skates: GainNode | null = null;
  private on = true;
  private crowdLevel = 0;
  /** How big a crowd sounds: a handful of friends is about a quarter of a full house. */
  private house = 0.25;

  /** Called on the first key, click or tap; harmless afterwards. */
  wake(): void {
    if (!this.on) return;
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.out = this.ctx.createGain();
        this.out.gain.value = 0.5;
        // Keeps a loud moment from clipping.
        const squash = this.ctx.createDynamicsCompressor();
        this.out.connect(squash).connect(this.ctx.destination);
        const n = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
        const d = n.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        this.noise = n;
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  setOn(on: boolean): void {
    this.on = on;
    if (!on) this.leaveRink();
    if (this.out) this.out.gain.value = on ? 0.5 : 0;
  }

  private tone(freq: number, seconds: number, volume: number, wave: Wave = 'square', to = freq, delay = 0): void {
    if (!this.on || !this.ctx || !this.out) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(freq, t);
    if (to !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + seconds);
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + seconds + 0.02);
  }

  private hiss(freq: number, q: number, seconds: number, volume: number, type: BiquadFilterType = 'bandpass', delay = 0): void {
    if (!this.on || !this.ctx || !this.out || !this.noise) return;
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random());
    s.stop(t + seconds + 0.02);
  }

  private bed(freq: number, q: number): GainNode | null {
    if (!this.ctx || !this.out || !this.noise) return null;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    s.connect(f).connect(g).connect(this.out);
    s.start();
    return g;
  }

  /** Every frame of a game: the murmur of the crowd and the scrape of the player's skates. `speed` is 0 to 1. */
  rink(speed: number, pushing: boolean, dt: number): void {
    if (!this.on || !this.ctx) return;
    this.crowd ??= this.bed(620, 0.6);
    this.skates ??= this.bed(3400, 1.4);
    this.crowdLevel = Math.max(0, this.crowdLevel - dt * 0.28);
    if (this.crowd) this.crowd.gain.value += ((0.035 + this.crowdLevel * 0.4) * this.house - this.crowd.gain.value) * Math.min(1, dt * 6);
    if (this.skates) this.skates.gain.value += ((pushing ? 0.05 : 0.02) * speed * (0.55 + 0.45 * Math.sin(this.ctx.currentTime * 11)) - this.skates.gain.value) * Math.min(1, dt * 14);
  }

  /** How many are watching tonight. */
  setHouse(people: number): void {
    this.house = Math.min(1, 0.16 + Math.sqrt(Math.max(0, people) / 130) * 0.84);
  }

  leaveRink(): void {
    if (this.crowd) this.crowd.gain.value = 0;
    if (this.skates) this.skates.gain.value = 0;
    this.crowdLevel = 0;
  }

  blip(): void {
    this.tone(520, 0.06, 0.09);
  }

  confirm(): void {
    this.tone(520, 0.07, 0.1);
    this.tone(780, 0.1, 0.1, 'square', 780, 0.06);
  }

  whistle(): void {
    for (const f of [2350, 2480]) this.tone(f, 0.42, 0.06, 'square', f * 1.01);
    this.hiss(2400, 6, 0.4, 0.14);
  }

  horn(): void {
    for (const f of [147, 185, 220, 293]) this.tone(f, 1.7, 0.12, 'sawtooth', f * 0.995);
  }

  /** Four rising organ notes: ours, not anybody's fight song. */
  organ(): void {
    [262, 330, 392, 523, 392, 523].forEach((f, i) => {
      this.tone(f, i === 5 ? 0.5 : 0.16, 0.08, 'triangle', f, i * 0.15);
      this.tone(f * 2, i === 5 ? 0.5 : 0.16, 0.03, 'square', f * 2, i * 0.15);
    });
  }

  /** Somebody opens one: the crack, the hiss, and the first of it going down. */
  can(delay = 0): void {
    this.hiss(3800, 1.6, 0.05, 0.5, 'bandpass', delay);
    this.tone(1900, 0.03, 0.1, 'square', 900, delay);
    this.hiss(6200, 0.6, 0.55, 0.16, 'highpass', delay + 0.05);
  }

  event(e: SimEvent): void {
    if (!this.on || !this.ctx) return;
    if (e.type === 'shot') {
      if (e.fanned) this.hiss(900, 1, 0.12, 0.2);
      else {
        this.tone(e.kind === 'slap' ? 210 : 330, 0.08, 0.22, 'triangle', 90);
        this.hiss(e.kind === 'slap' ? 1500 : 2400, 0.9, e.kind === 'slap' ? 0.14 : 0.08, e.kind === 'slap' ? 0.6 : 0.3);
      }
    } else if (e.type === 'pass' || e.type === 'draw') this.hiss(2100, 1.4, 0.06, 0.22);
    else if (e.type === 'pickup') this.hiss(1700, 2, 0.04, 0.14);
    else if (e.type === 'poke' || e.type === 'fumble') this.hiss(2800, 2, 0.07, 0.24);
    else if (e.type === 'boards') {
      const k = Math.min(1, e.speed / 420);
      this.tone(130, 0.16, 0.3 * k, 'triangle', 60);
      this.hiss(420, 0.8, 0.16, 0.55 * k);
    } else if (e.type === 'post' || e.type === 'crossbar') {
      for (const f of [1180, 1770, 2660]) this.tone(f, 0.7, 0.11, 'sine');
      this.crowdLevel = Math.max(this.crowdLevel, 0.6);
    } else if (e.type === 'save') {
      this.tone(170, 0.1, 0.3, 'triangle', 80);
      this.hiss(700, 0.9, 0.1, 0.35);
      this.crowdLevel = Math.max(this.crowdLevel, 0.4);
    } else if (e.type === 'block') {
      // Off shin pads: a dull knock.
      const k = Math.min(1, e.speed / 420);
      this.tone(240, 0.07, 0.24 * k, 'triangle', 120);
      this.hiss(1100, 1.1, 0.07, 0.34 * k);
    } else if (e.type === 'hit') {
      this.tone(95, 0.25, 0.5, 'triangle', 40);
      this.hiss(260, 0.7, 0.25, 0.9);
      this.crowdLevel = Math.max(this.crowdLevel, 0.75);
    } else if (e.type === 'fall') {
      this.tone(140, 0.16, 0.22, 'triangle', 55);
      this.hiss(5200, 0.7, 0.3, 0.12);
    } else if (e.type === 'stop') {
      // Steel across ice: a bright scrape that drops as he slows, and the weight of the snow under it.
      const k = Math.min(1, e.speed / 170);
      this.hiss(5200, 0.8, 0.16 + 0.16 * k, 0.1 + 0.2 * k);
      this.hiss(2100, 0.7, 0.24 + 0.14 * k, 0.08 + 0.16 * k);
    } else if (e.type === 'burst') this.hiss(4600, 0.9, 0.22, 0.1);
    else if (e.type === 'whistle' && e.reason !== 'goal' && e.reason !== 'start' && e.reason !== 'period') this.whistle();
    else if (e.type === 'goal') {
      this.horn();
      this.can(2.3);
      this.crowdLevel = 1.5;
    } else if (e.type === 'period' || e.type === 'final') {
      this.horn();
      for (let i = 0; i < 3; i++) this.can(1.9 + i * 0.45);
    }
    if (e.type === 'drop') this.hiss(1500, 2, 0.05, 0.25);
  }
}

export const sound = new Sound();
