import type { ImpactSurfaceType } from './impacts';
import type { FirearmId } from './types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private noiseBuffer: AudioBuffer | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private driftSource: AudioBufferSourceNode | null = null;
  private driftGain: GainNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenLfo: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private lastCasingBounceMs = 0;
  private lastSurfaceImpactMs = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) {
      if (this.engineGain) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
      if (this.driftGain) {
        this.driftGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      }
      if (this.sirenGain) {
        this.sirenGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        this.ctx = new Ctx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.noiseBuffer) {
      const sr = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sr * 1.2, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  public playFootstep(sprint = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = sprint ? 420 : 320;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(sprint ? 0.09 : 0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t, Math.random() * 0.4, 0.08);
  }

  public playJump(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(260, t + 0.11);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  public playClimb(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    // Hand slap + vault heave
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, t);
    osc.frequency.exponentialRampToValueAtTime(75, t + 0.16);
    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.16, t);
    g1.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g1).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.19);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 600;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.12, t + 0.05);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    src.connect(filter).connect(g2).connect(ctx.destination);
    src.start(t + 0.05, 0.1, 0.18);
  }

  public playMeleeSwing(heavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(heavy ? 380 : 620, t);
    filter.frequency.exponentialRampToValueAtTime(heavy ? 160 : 280, t + 0.16);
    filter.Q.value = 2.2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(heavy ? 0.19 : 0.13, t + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t, 0.2, 0.19);
  }

  public playImpact(material: 'wood' | 'metal' | 'soft' = 'wood'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = material === 'metal' ? 'square' : 'triangle';
    const base = material === 'metal' ? 480 : material === 'wood' ? 190 : 120;
    const pitch = base * (0.92 + Math.random() * 0.16);
    osc.frequency.setValueAtTime(pitch, t);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.38, t + (material === 'metal' ? 0.22 : 0.12));
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(material === 'metal' ? 0.15 : 0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (material === 'metal' ? 0.23 : 0.13));
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  public playGunshot(kind: 'pistol' | 'revolver' | 'smg' | 'shotgun' | 'rifle' = 'pistol'): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;

    const profile =
      kind === 'shotgun'
        ? { f1: 980, f2: 140, nDur: 0.34, nVol: 0.56, o1: 145, o2: 34, oDur: 0.24, oVol: 0.44 }
        : kind === 'revolver'
        ? { f1: 1420, f2: 220, nDur: 0.25, nVol: 0.48, o1: 215, o2: 45, oDur: 0.18, oVol: 0.38 }
        : kind === 'rifle'
        ? { f1: 2100, f2: 360, nDur: 0.2, nVol: 0.42, o1: 240, o2: 52, oDur: 0.13, oVol: 0.34 }
        : kind === 'smg'
        ? { f1: 1950, f2: 460, nDur: 0.12, nVol: 0.3, o1: 260, o2: 72, oDur: 0.09, oVol: 0.24 }
        : { f1: 1600, f2: 320, nDur: 0.18, nVol: 0.4, o1: 195, o2: 42, oDur: 0.12, oVol: 0.3 };

    // Sharp crack noise
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(profile.f1, t);
    filter.frequency.exponentialRampToValueAtTime(profile.f2, t + profile.nDur);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(profile.nVol, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + profile.nDur + 0.01);
    src.connect(filter).connect(nGain).connect(ctx.destination);
    src.start(t, 0, profile.nDur + 0.02);

    // Low punch
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(profile.o1 * (0.95 + Math.random() * 0.1), t);
    osc.frequency.exponentialRampToValueAtTime(profile.o2, t + profile.oDur);
    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(profile.oVol, t);
    oGain.gain.exponentialRampToValueAtTime(0.001, t + profile.oDur + 0.01);
    osc.connect(oGain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + profile.oDur + 0.02);
  }

  public playTirePop(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400, t);
    filter.frequency.exponentialRampToValueAtTime(420, t + 0.28);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t, 0.05, 0.31);
  }

  public playBodyFallImpact(intensity = 0.85): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    const clamped = Math.max(0.25, Math.min(1.2, intensity));

    // Low chest/body thud
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115 * (0.9 + Math.random() * 0.2), t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.16);
    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(0.32 * clamped, t);
    oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(oGain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.19);

    // Cloth/gravel scrape
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(750, t);
    filter.frequency.exponentialRampToValueAtTime(180, t + 0.14);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.18 * clamped, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    src.connect(filter).connect(nGain).connect(ctx.destination);
    src.start(t, 0.04, 0.16);
  }

  public playShellCasingBounce(isShotgunHull = false, intensity = 0.7): void {
    const nowMs = performance.now();
    if (nowMs - this.lastCasingBounceMs < 26) return;
    this.lastCasingBounceMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const clampedInt = Math.max(0.18, Math.min(1, intensity));
    const jitter = 0.88 + Math.random() * 0.24;

    if (isShotgunHull) {
      // Hollow plastic hull tap + subtle brass rim ring
      const bodyOsc = ctx.createOscillator();
      bodyOsc.type = 'triangle';
      bodyOsc.frequency.setValueAtTime(460 * jitter, t);
      bodyOsc.frequency.exponentialRampToValueAtTime(190 * jitter, t + 0.045);
      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(0.065 * clampedInt, t);
      bodyGain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      bodyOsc.connect(bodyGain).connect(ctx.destination);
      bodyOsc.start(t);
      bodyOsc.stop(t + 0.055);

      const brassOsc = ctx.createOscillator();
      brassOsc.type = 'sine';
      brassOsc.frequency.setValueAtTime(2950 * jitter, t);
      const brassGain = ctx.createGain();
      brassGain.gain.setValueAtTime(0.032 * clampedInt, t);
      brassGain.gain.exponentialRampToValueAtTime(0.001, t + 0.038);
      brassOsc.connect(brassGain).connect(ctx.destination);
      brassOsc.start(t);
      brassOsc.stop(t + 0.042);
      return;
    }

    // Metallic brass casing: dual bright resonant partials + crisp micro-tick
    const f1 = (3750 + Math.random() * 650) * jitter;
    const f2 = (6500 + Math.random() * 900) * jitter;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(f1, t);
    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.048 * clampedInt, t);
    g1.gain.exponentialRampToValueAtTime(0.0008, t + 0.058);
    osc1.connect(g1).connect(ctx.destination);
    osc1.start(t);
    osc1.stop(t + 0.064);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(f2, t);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.028 * clampedInt, t);
    g2.gain.exponentialRampToValueAtTime(0.0008, t + 0.036);
    osc2.connect(g2).connect(ctx.destination);
    osc2.start(t);
    osc2.stop(t + 0.04);
  }

  public playBulletSurfaceImpact(surface: ImpactSurfaceType): void {
    const nowMs = performance.now();
    if (nowMs - this.lastSurfaceImpactMs < 18) return;
    this.lastSurfaceImpactMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    const pitch = 0.9 + Math.random() * 0.2;

    if (surface === 'metal' || surface === 'car_metal') {
      // Metallic ricochet zing + sharp ping
      const ping = ctx.createOscillator();
      ping.type = 'triangle';
      const baseF = (1850 + Math.random() * 750) * pitch;
      ping.frequency.setValueAtTime(baseF, t);
      ping.frequency.exponentialRampToValueAtTime(baseF * 0.56, t + 0.14);
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(0.085, t);
      pg.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      ping.connect(pg).connect(ctx.destination);
      ping.start(t);
      ping.stop(t + 0.16);

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2800 * pitch;
      bp.Q.value = 1.8;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.11, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      src.connect(bp).connect(ng).connect(ctx.destination);
      src.start(t, Math.random() * 0.3, 0.07);
      return;
    }

    if (surface === 'wood' || surface === 'cardboard') {
      const knock = ctx.createOscillator();
      knock.type = 'triangle';
      knock.frequency.setValueAtTime(195 * pitch, t);
      knock.frequency.exponentialRampToValueAtTime(75, t + 0.07);
      const kg = ctx.createGain();
      kg.gain.setValueAtTime(0.11, t);
      kg.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      knock.connect(kg).connect(ctx.destination);
      knock.start(t);
      knock.stop(t + 0.08);

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = (surface === 'wood' ? 980 : 720) * pitch;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.11, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      src.connect(bp).connect(ng).connect(ctx.destination);
      src.start(t, Math.random() * 0.3, 0.07);
      return;
    }

    if (surface === 'rubber' || surface === 'soft') {
      const thud = ctx.createOscillator();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(135 * pitch, t);
      thud.frequency.exponentialRampToValueAtTime(52, t + 0.07);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.09, t);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      thud.connect(tg).connect(ctx.destination);
      thud.start(t);
      thud.stop(t + 0.08);
      return;
    }

    // Concrete / asphalt crisp chip + dust burst
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1850 * pitch, t);
    bp.frequency.exponentialRampToValueAtTime(620, t + 0.075);
    bp.Q.value = 1.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.12, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    src.connect(bp).connect(ng).connect(ctx.destination);
    src.start(t, Math.random() * 0.4, 0.09);

    const low = ctx.createOscillator();
    low.type = 'triangle';
    low.frequency.setValueAtTime(220 * pitch, t);
    low.frequency.exponentialRampToValueAtTime(75, t + 0.05);
    const lg = ctx.createGain();
    lg.gain.setValueAtTime(0.075, t);
    lg.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    low.connect(lg).connect(ctx.destination);
    low.start(t);
    low.stop(t + 0.06);
  }

  public playReload(weapon: FirearmId = 'pistol'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const events =
      weapon === 'revolver'
        ? [
            { offset: 0.08, f1: 720, f2: 420, dur: 0.055, vol: 0.1, type: 'square' as OscillatorType },
            { offset: 0.24, f1: 3100, f2: 2400, dur: 0.04, vol: 0.045, type: 'sine' as OscillatorType },
            { offset: 0.3, f1: 3450, f2: 2700, dur: 0.04, vol: 0.045, type: 'sine' as OscillatorType },
            { offset: 0.72, f1: 420, f2: 240, dur: 0.08, vol: 0.13, type: 'triangle' as OscillatorType },
            { offset: 1.04, f1: 980, f2: 520, dur: 0.06, vol: 0.14, type: 'square' as OscillatorType },
          ]
        : weapon === 'shotgun'
        ? [
            { offset: 0.28, f1: 520, f2: 340, dur: 0.05, vol: 0.11, type: 'triangle' as OscillatorType },
            { offset: 0.56, f1: 540, f2: 350, dur: 0.05, vol: 0.11, type: 'triangle' as OscillatorType },
            { offset: 0.84, f1: 560, f2: 360, dur: 0.05, vol: 0.11, type: 'triangle' as OscillatorType },
            { offset: 1.12, f1: 680, f2: 320, dur: 0.075, vol: 0.14, type: 'square' as OscillatorType },
            { offset: 1.24, f1: 860, f2: 410, dur: 0.075, vol: 0.14, type: 'square' as OscillatorType },
          ]
        : weapon === 'smg'
        ? [
            { offset: 0.1, f1: 920, f2: 440, dur: 0.05, vol: 0.1, type: 'square' as OscillatorType },
            { offset: 0.62, f1: 480, f2: 740, dur: 0.06, vol: 0.095, type: 'triangle' as OscillatorType },
            { offset: 0.76, f1: 240, f2: 120, dur: 0.07, vol: 0.14, type: 'triangle' as OscillatorType },
            { offset: 0.96, f1: 1250, f2: 680, dur: 0.05, vol: 0.11, type: 'square' as OscillatorType },
            { offset: 1.08, f1: 1550, f2: 560, dur: 0.055, vol: 0.12, type: 'square' as OscillatorType },
          ]
        : weapon === 'rifle'
        ? [
            { offset: 0.1, f1: 780, f2: 360, dur: 0.06, vol: 0.11, type: 'square' as OscillatorType },
            { offset: 0.68, f1: 380, f2: 620, dur: 0.065, vol: 0.11, type: 'triangle' as OscillatorType },
            { offset: 0.8, f1: 210, f2: 98, dur: 0.08, vol: 0.15, type: 'triangle' as OscillatorType },
            { offset: 1.0, f1: 1120, f2: 520, dur: 0.06, vol: 0.12, type: 'square' as OscillatorType },
            { offset: 1.14, f1: 1380, f2: 460, dur: 0.065, vol: 0.13, type: 'square' as OscillatorType },
          ]
        : [
            { offset: 0.08, f1: 980, f2: 420, dur: 0.055, vol: 0.1, type: 'square' as OscillatorType },
            { offset: 0.56, f1: 520, f2: 780, dur: 0.065, vol: 0.085, type: 'triangle' as OscillatorType },
            { offset: 0.66, f1: 240, f2: 110, dur: 0.07, vol: 0.14, type: 'triangle' as OscillatorType },
            { offset: 0.84, f1: 1150, f2: 650, dur: 0.05, vol: 0.1, type: 'square' as OscillatorType },
            { offset: 0.94, f1: 1450, f2: 520, dur: 0.06, vol: 0.12, type: 'square' as OscillatorType },
          ];

    events.forEach((ev) => {
      const osc = ctx.createOscillator();
      osc.type = ev.type;
      osc.frequency.setValueAtTime(ev.f1, t + ev.offset);
      osc.frequency.exponentialRampToValueAtTime(ev.f2, t + ev.offset + ev.dur);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(ev.vol, t + ev.offset);
      gain.gain.exponentialRampToValueAtTime(0.001, t + ev.offset + ev.dur + 0.01);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + ev.offset);
      osc.stop(t + ev.offset + ev.dur + 0.015);
    });
  }

  public playCarLand(intensity = 1): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    const vol = Math.min(0.45, 0.16 * intensity);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.22);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.25);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(vol * 0.7, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    src.connect(filter).connect(nGain).connect(ctx.destination);
    src.start(t, 0.1, 0.2);
  }

  public playExplosion(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(850, t);
    filter.frequency.exponentialRampToValueAtTime(95, t + 0.75);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.55, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    src.connect(filter).connect(nGain).connect(ctx.destination);
    src.start(t, 0, 0.85);

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(95, t);
    sub.frequency.exponentialRampToValueAtTime(28, t + 0.55);
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.45, t);
    sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
    sub.connect(sGain).connect(ctx.destination);
    sub.start(t);
    sub.stop(t + 0.6);
  }

  public playCarDoor(entering: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(entering ? 150 : 120, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.14);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  public playHorn(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    [340, 428].forEach((freq) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1400;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.07, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.19);
    });
  }

  public updateCarEngine(active: boolean, speedAbs: number): void {
    if (this.muted || !active) {
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
      }
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.engineOsc || !this.engineGain) {
      this.engineOsc = ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filter).connect(this.engineGain).connect(ctx.destination);
      this.engineOsc.start();
    }
    const rpmFreq = 44 + Math.min(115, speedAbs * 4.5);
    this.engineOsc.frequency.setTargetAtTime(rpmFreq, ctx.currentTime, 0.06);
    this.engineGain.gain.setTargetAtTime(0.055 + Math.min(0.05, speedAbs * 0.002), ctx.currentTime, 0.08);
  }

  public updateCarDrift(active: boolean, intensity: number): void {
    if (this.muted || !active || intensity < 0.05) {
      if (this.driftGain && this.ctx) {
        this.driftGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    if (!this.driftSource || !this.driftGain || !this.driftFilter) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1150;
      filter.Q.value = 6.5;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start();
      this.driftSource = src;
      this.driftFilter = filter;
      this.driftGain = gain;
    }
    const clamped = Math.min(1, intensity);
    this.driftFilter.frequency.setTargetAtTime(980 + clamped * 460, ctx.currentTime, 0.06);
    this.driftGain.gain.setTargetAtTime(0.025 + clamped * 0.075, ctx.currentTime, 0.05);
  }

  // Police siren: wailing sawtooth swept by a slow LFO, fades with distance
  public updateSiren(active: boolean, distance: number): void {
    if (this.muted || !active) {
      if (this.sirenGain && this.ctx) {
        this.sirenGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.sirenOsc || !this.sirenGain) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 860;
      const lfo = ctx.createOscillator();
      lfo.type = 'triangle';
      lfo.frequency.value = 0.55;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain).connect(osc.frequency);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1600;
      this.sirenGain = ctx.createGain();
      this.sirenGain.gain.value = 0;
      osc.connect(filter).connect(this.sirenGain).connect(ctx.destination);
      osc.start();
      lfo.start();
      this.sirenOsc = osc;
      this.sirenLfo = lfo;
    }
    const vol = Math.max(0, Math.min(0.11, 0.13 * (1 - distance / 90)));
    this.sirenGain.gain.setTargetAtTime(vol, ctx.currentTime, 0.12);
  }

  public dispose(): void {
    try {
      this.engineOsc?.stop();
      this.driftSource?.stop();
      this.sirenOsc?.stop();
      this.sirenLfo?.stop();
      this.ctx?.close();
    } catch {
      // ignore cleanup errors
    }
  }
}
