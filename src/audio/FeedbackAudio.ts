export class FeedbackAudio {
  private context: AudioContext | null = null;
  private enabled = true;
  private volume = 0.35;

  public configure(enabled: boolean, volume: number): void {
    this.enabled = enabled;
    this.volume = Math.min(1, Math.max(0, volume));
  }

  public async unlock(): Promise<void> {
    if (!this.enabled) return;
    this.context ??= new AudioContext();
    if (this.context.state === 'suspended') await this.context.resume();
  }

  public async recordingStart(): Promise<void> {
    await this.tone(440, 0.08, 0.6);
    window.setTimeout(() => void this.tone(660, 0.12, 0.5), 85);
  }

  public async captureComplete(): Promise<void> {
    await this.tone(740, 0.12, 0.5);
    window.setTimeout(() => void this.tone(988, 0.16, 0.45), 100);
  }

  public async recognition(): Promise<void> {
    await this.tone(620, 0.1, 0.35);
  }

  public async unknown(): Promise<void> {
    await this.tone(180, 0.12, 0.25);
  }

  private async tone(frequency: number, duration: number, gain: number): Promise<void> {
    if (!this.enabled || this.volume <= 0) return;
    await this.unlock();
    if (!this.context) return;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    envelope.gain.setValueAtTime(0.0001, this.context.currentTime);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain * this.volume), this.context.currentTime + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, this.context.currentTime + duration);
    oscillator.connect(envelope);
    envelope.connect(this.context.destination);
    oscillator.start();
    oscillator.stop(this.context.currentTime + duration + 0.02);
  }
}
