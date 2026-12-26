import type { WalkieClip } from '@shared/types';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private unlocked = false;
  private playingClip = false;
  private queue: WalkieClip[] = [];
  private recentBuffer: WalkieClip[] = [];

  unlock(): void {
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) {
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (!this.unlocked) {
        // Silent 1-frame buffer unlock for iOS Safari
        const buf = this.ctx.createBuffer(1, 1, 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.ctx.destination);
        src.start(0);
        this.unlocked = true;
      }
    } catch {
      // Ignore audio errors on restricted devices
    }
  }

  vibrate(pattern: number | number[]): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // iOS Safari lacks navigator.vibrate — safe no-op
    }
  }

  playTone(freq: number, duration = 0.09, type: OscillatorType = 'sine', gainVal = 0.09): void {
    if (!this.ctx) return;
    try {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      gain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(gainVal, this.ctx.currentTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + duration + 0.02);
    } catch {
      // Ignore
    }
  }

  playSquelchStart(): void {
    this.unlock();
    this.playTone(980, 0.055, 'triangle', 0.11);
    setTimeout(() => this.playTone(1320, 0.06, 'triangle', 0.08), 55);
    this.vibrate(25);
  }

  playSquelchEnd(): void {
    this.playTone(720, 0.065, 'triangle', 0.09);
    setTimeout(() => this.playTone(510, 0.08, 'sine', 0.06), 60);
  }

  playHeartbeat(intensity: 'far' | 'mid' | 'close'): void {
    if (!this.ctx) return;
    const gain = intensity === 'close' ? 0.16 : intensity === 'mid' ? 0.11 : 0.06;
    const freq = intensity === 'close' ? 115 : intensity === 'mid' ? 92 : 76;
    this.playTone(freq, 0.11, 'sine', gain);
    setTimeout(() => this.playTone(freq * 0.85, 0.13, 'sine', gain * 0.7), 160);
    if (intensity === 'close') this.vibrate([120, 80, 120]);
    else if (intensity === 'mid') this.vibrate([80, 60, 80]);
  }

  playStormAlert(): void {
    this.playTone(440, 0.16, 'sawtooth', 0.07);
    setTimeout(() => this.playTone(349, 0.22, 'sawtooth', 0.07), 180);
    this.vibrate([200, 100, 200]);
  }

  playCaptureFanfare(): void {
    this.playTone(523, 0.12, 'triangle', 0.11);
    setTimeout(() => this.playTone(659, 0.12, 'triangle', 0.11), 110);
    setTimeout(() => this.playTone(784, 0.22, 'triangle', 0.12), 220);
    this.vibrate([80, 40, 160]);
  }

  rememberClip(clip: WalkieClip): void {
    this.recentBuffer = [clip, ...this.recentBuffer.filter((c) => c.id !== clip.id)].slice(0, 3);
  }

  getLastThree(): WalkieClip[] {
    return this.recentBuffer;
  }

  enqueueClip(clip: WalkieClip, stealthMuted: boolean, onSilentToast?: (clip: WalkieClip) => void): void {
    this.rememberClip(clip);
    if (stealthMuted) {
      this.vibrate([45, 45, 45]);
      onSilentToast?.(clip);
      return;
    }
    this.queue.push(clip);
    void this.drainQueue();
  }

  async playClipNow(clip: WalkieClip): Promise<void> {
    this.unlock();
    return new Promise((resolve) => {
      try {
        const audio = new Audio(clip.audioDataUrl);
        audio.onended = () => {
          this.playSquelchEnd();
          resolve();
        };
        audio.onerror = () => resolve();
        this.playTone(1040, 0.05, 'triangle', 0.08);
        audio.play().catch(() => resolve());
      } catch {
        resolve();
      }
    });
  }

  private async drainQueue(): Promise<void> {
    if (this.playingClip || this.queue.length === 0) return;
    this.playingClip = true;
    while (this.queue.length > 0) {
      const next = this.queue.shift()!;
      await this.playClipNow(next);
    }
    this.playingClip = false;
  }
}

export const audioEngine = new AudioEngine();
