import type { VisionFrame } from '../core/types';

export type ReplayFrameHandler = (frame: VisionFrame) => void;

export class ReplaySource {
  private timer = 0;
  private running = false;
  private index = 0;
  private frames: VisionFrame[] = [];

  public start(frames: readonly VisionFrame[], handler: ReplayFrameHandler, fps = 30): void {
    this.stop();
    if (frames.length === 0) throw new Error('El replay no tiene frames.');
    this.frames = [...frames];
    this.index = 0;
    this.running = true;
    const interval = 1000 / Math.max(1, fps);
    this.timer = window.setInterval(() => {
      if (!this.running) return;
      handler(this.frames[this.index]);
      this.index = (this.index + 1) % this.frames.length;
    }, interval);
  }

  public stop(): void {
    this.running = false;
    if (this.timer) window.clearInterval(this.timer);
    this.timer = 0;
    this.frames = [];
    this.index = 0;
  }

  public get active(): boolean {
    return this.running;
  }
}
