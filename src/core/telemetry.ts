import { clamp, lerp } from '../utils/math';
import type { TelemetrySnapshot } from './types';

export class RuntimeTelemetry {
  private framesProcessed = 0;
  private framesDropped = 0;
  private confidence = 0;
  private inferenceLatency = 0;
  private lastSecondAt = performance.now();
  private framesInSecond = 0;
  private fps = 0;

  public markProcessed(confidence: number): void {
    this.framesProcessed += 1;
    this.framesInSecond += 1;
    this.confidence = lerp(this.confidence, clamp(confidence, 0, 1), 0.12);
    this.updateFps();
  }

  public markDropped(): void {
    this.framesDropped += 1;
    this.updateFps();
  }

  public markInference(latencyMs: number): void {
    this.inferenceLatency = lerp(this.inferenceLatency, Math.max(0, latencyMs), 0.15);
  }

  public snapshot(trackingQuality: TelemetrySnapshot['trackingQuality'] = 'good'): TelemetrySnapshot {
    this.updateFps();
    return {
      fps: this.fps,
      inferenceLatencyMs: this.inferenceLatency,
      averageConfidence: this.confidence,
      framesProcessed: this.framesProcessed,
      framesDropped: this.framesDropped,
      trackingQuality,
    };
  }

  public reset(): void {
    this.framesProcessed = 0;
    this.framesDropped = 0;
    this.confidence = 0;
    this.inferenceLatency = 0;
    this.lastSecondAt = performance.now();
    this.framesInSecond = 0;
    this.fps = 0;
  }

  private updateFps(): void {
    const now = performance.now();
    const elapsed = now - this.lastSecondAt;
    if (elapsed >= 400) {
      this.fps = (this.framesInSecond / elapsed) * 1000;
      this.framesInSecond = 0;
      this.lastSecondAt = now;
    }
  }
}
