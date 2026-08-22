import { clamp, lerp } from '../utils/math';
import { LandmarkSmoother } from '../utils/smoothing';
import type { Landmark, Prediction, VisionFrame } from '../core/types';

const POSE_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24],
  [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [0, 11], [0, 12],
];

export class CanvasOverlay {
  private readonly context: CanvasRenderingContext2D;
  private readonly poseSmoother = new LandmarkSmoother();
  private readonly leftHandSmoother = new LandmarkSmoother();
  private readonly rightHandSmoother = new LandmarkSmoother();
  private frame: VisionFrame | null = null;
  private prediction: Prediction | null = null;
  private progress = 0;
  private capturePulse = 0;
  private reducedMotion = false;
  private mirror = true;
  private animationHandle = 0;
  private currentConfidence = 0;
  private currentProgress = 0;

  public constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D no disponible.');
    this.context = context;
  }

  public start(): void {
    this.resize();
    const loop = (): void => {
      this.draw();
      this.animationHandle = requestAnimationFrame(loop);
    };
    loop();
  }

  public stop(): void {
    if (this.animationHandle) cancelAnimationFrame(this.animationHandle);
    this.animationHandle = 0;
  }

  public setFrame(frame: VisionFrame): void {
    this.frame = frame;
    this.poseSmoother.update(frame.poseLandmarks, this.reducedMotion ? 1 : 0.22);
    this.leftHandSmoother.update(frame.leftHandLandmarks, this.reducedMotion ? 1 : 0.3);
    this.rightHandSmoother.update(frame.rightHandLandmarks, this.reducedMotion ? 1 : 0.3);
    this.currentConfidence = lerp(this.currentConfidence, (frame.poseConfidence + frame.handConfidence) * 0.5, 0.16);
  }

  public setPrediction(prediction: Prediction | null): void {
    this.prediction = prediction;
  }

  public setWindowProgress(progress: number): void {
    this.progress = clamp(progress, 0, 1);
  }

  public triggerCapturePulse(): void {
    this.capturePulse = 1;
  }

  public setReducedMotion(reducedMotion: boolean): void {
    this.reducedMotion = reducedMotion;
  }

  public setMirror(mirror: boolean): void {
    this.mirror = mirror;
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.floor(rect.width * dpr));
    const height = Math.max(1, Math.floor(rect.height * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  private draw(): void {
    this.resize();
    const width = this.canvas.clientWidth || 1;
    const height = this.canvas.clientHeight || 1;
    const dpr = this.canvas.width / width;
    this.context.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.context.clearRect(0, 0, width, height);
    this.drawGrid(width, height);
    if (this.frame) {
      this.drawSkeleton(this.poseSmoother.update(this.frame.poseLandmarks, this.reducedMotion ? 1 : 0.1), width, height, '#7cf7c7');
      this.drawHands(this.leftHandSmoother.update(this.frame.leftHandLandmarks, this.reducedMotion ? 1 : 0.1), width, height, '#8ea7ff');
      this.drawHands(this.rightHandSmoother.update(this.frame.rightHandLandmarks, this.reducedMotion ? 1 : 0.1), width, height, '#ffcb72');
    }
    this.drawTimeline(width, height);
    this.drawStatus(width, height);
    if (!this.reducedMotion && this.capturePulse > 0.01) {
      this.drawPulse(width, height);
      this.capturePulse *= 0.9;
    }
  }

  private drawGrid(width: number, height: number): void {
    const ctx = this.context;
    ctx.save();
    ctx.strokeStyle = 'rgba(125, 161, 194, 0.10)';
    ctx.lineWidth = 1;
    for (let index = 1; index < 8; index += 1) {
      const x = (width / 8) * index;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let index = 1; index < 6; index += 1) {
      const y = (height / 6) * index;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSkeleton(landmarks: readonly Landmark[], width: number, height: number, color: string): void {
    const ctx = this.context;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    for (const [from, to] of POSE_CONNECTIONS) {
      const start = landmarks[from];
      const end = landmarks[to];
      if (!start || !end || Math.min(start.visibility, end.visibility) < 0.1) continue;
      ctx.beginPath();
      ctx.moveTo(this.x(start.x, width), start.y * height);
      ctx.lineTo(this.x(end.x, width), end.y * height);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#e5fff5';
    for (const index of [0, 11, 12, 15, 16, 23, 24, 27, 28]) {
      const point = landmarks[index];
      if (!point || point.visibility < 0.1) continue;
      ctx.beginPath();
      ctx.arc(this.x(point.x, width), point.y * height, index === 0 ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawHands(landmarks: readonly Landmark[], width: number, height: number, color: string): void {
    if (landmarks.length === 0) return;
    const ctx = this.context;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const point of landmarks) {
      if (point.visibility < 0.1) continue;
      ctx.moveTo(this.x(point.x, width), point.y * height);
      ctx.arc(this.x(point.x, width), point.y * height, 2, 0, Math.PI * 2);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawTimeline(width: number, height: number): void {
    const ctx = this.context;
    const x = 28;
    const y = height - 32;
    const lineWidth = Math.max(100, width - 56);
    this.currentProgress = lerp(this.currentProgress, this.progress, this.reducedMotion ? 1 : 0.14);
    ctx.save();
    ctx.strokeStyle = 'rgba(227, 239, 255, 0.20)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + lineWidth, y);
    ctx.stroke();
    ctx.strokeStyle = '#7cf7c7';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + lineWidth * this.currentProgress, y);
    ctx.stroke();
    ctx.fillStyle = '#e8f4ff';
    ctx.beginPath();
    ctx.arc(x + lineWidth * this.currentProgress, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = 'rgba(227, 239, 255, 0.58)';
    ctx.fillText('VENTANA TEMPORAL', x, y - 12);
    ctx.restore();
  }

  private drawStatus(width: number, height: number): void {
    if (!this.prediction) return;
    const ctx = this.context;
    const color = this.prediction.status === 'recognized' ? '#7cf7c7' : '#ffcb72';
    ctx.save();
    ctx.font = '600 12px Inter, ui-sans-serif, sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(this.prediction.label.toUpperCase(), 28, height - 58);
    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = 'rgba(227, 239, 255, 0.64)';
    ctx.fillText(`${Math.round(this.prediction.confidence * 100)}% · ${this.prediction.status}`, width - 170, height - 58);
    ctx.restore();
  }

  private drawPulse(width: number, height: number): void {
    const ctx = this.context;
    const radius = (1 - this.capturePulse) * Math.min(width, height) * 0.35;
    ctx.save();
    ctx.strokeStyle = `rgba(124, 247, 199, ${this.capturePulse * 0.55})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private x(value: number, width: number): number {
    return (this.mirror ? 1 - value : value) * width;
  }
}
