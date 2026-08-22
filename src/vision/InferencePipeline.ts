import { MODEL_CONFIG } from '../core/config';
import { RuntimeTelemetry } from '../core/telemetry';
import type { TelemetrySnapshot, VisionFrame } from '../core/types';
import { CameraController } from './CameraController';
import { ReplaySource } from './ReplaySource';
import type { WorkerRequest, WorkerResponse, WorkerVisionFrame } from './workerProtocol';

export interface InferencePipelineOptions {
  video: HTMLVideoElement;
  onFrame: (frame: VisionFrame) => void;
  onTelemetry: (snapshot: TelemetrySnapshot) => void;
  onError: (message: string) => void;
}

export class InferencePipeline {
  private readonly camera: CameraController;
  private readonly replay = new ReplaySource();
  private readonly telemetry = new RuntimeTelemetry();
  private worker: Worker | null = null;
  private workerReady = false;
  private pendingFrame = false;
  private lastFrameSentAt = 0;
  private paused = false;
  private running = false;
  private source: 'camera' | 'replay' = 'replay';
  private telemetryTimer = 0;

  public constructor(private readonly options: InferencePipelineOptions) {
    this.camera = new CameraController(options.video);
  }

  public async startCamera(resolution: '720p' | '480p', inferenceFps: number): Promise<void> {
    this.stop();
    this.source = 'camera';
    this.running = true;
    this.paused = false;
    this.telemetry.reset();
    this.startTelemetryTimer();
    await this.camera.start(
      (video, timestamp) => this.handleVideoFrame(video, timestamp, inferenceFps),
      () => this.options.onError('La cámara se desconectó. Puedes volver a intentarlo o usar replay.'),
      resolution,
    );
    try {
      await this.initializeWorker();
    } catch (error) {
      this.options.onError(`No se pudo cargar el modelo de visión: ${error instanceof Error ? error.message : String(error)}`);
      throw error;
    }
  }

  public startReplay(frames: readonly VisionFrame[], fps = 30): void {
    this.stop();
    this.source = 'replay';
    this.running = true;
    this.paused = false;
    this.telemetry.reset();
    this.startTelemetryTimer();
    this.replay.start(frames, (frame) => {
      if (this.paused) return;
      this.telemetry.markProcessed((frame.poseConfidence + frame.handConfidence) * 0.5);
      this.options.onFrame(frame);
    }, fps);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.camera.setPaused(paused);
  }

  public stop(): void {
    this.running = false;
    this.paused = false;
    this.camera.stop();
    this.replay.stop();
    this.pendingFrame = false;
    this.workerReady = false;
    this.worker?.postMessage({ type: 'dispose' } satisfies WorkerRequest);
    this.worker?.terminate();
    this.worker = null;
    if (this.telemetryTimer) window.clearInterval(this.telemetryTimer);
    this.telemetryTimer = 0;
  }

  public dispose(): void {
    this.stop();
  }

  public get sourceMode(): 'camera' | 'replay' {
    return this.source;
  }

  private async initializeWorker(): Promise<void> {
    const configurations = [MODEL_CONFIG.local, MODEL_CONFIG.remote];
    let lastError: unknown = new Error('Sin configuración de modelo.');
    for (const configuration of configurations) {
      try {
        await this.initializeWorkerWith(configuration);
        return;
      } catch (error) {
        lastError = error;
        this.worker?.terminate();
        this.worker = null;
      }
    }
    throw lastError;
  }

  private initializeWorkerWith(configuration: { wasmBasePath: string; poseModelPath: string; handModelPath: string }): Promise<void> {
    this.worker = new Worker(new URL('../workers/vision.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => this.handleWorkerMessage(event.data);
    this.worker.onerror = (event) => this.options.onError(`Worker de visión: ${event.message}`);
    return new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Tiempo de espera agotado al cargar MediaPipe.')), 20000);
      const worker = this.worker;
      const previousHandler = worker?.onmessage;
      if (!worker) {
        window.clearTimeout(timeout);
        reject(new Error('No se pudo crear el Worker de visión.'));
        return;
      }
      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        previousHandler?.call(worker, event);
        if (event.data.type === 'ready') {
          window.clearTimeout(timeout);
          this.workerReady = true;
          resolve();
        } else if (event.data.type === 'error') {
          window.clearTimeout(timeout);
          reject(new Error(event.data.message));
        }
      };
      const request: WorkerRequest = {
        type: 'init',
        wasmBasePath: configuration.wasmBasePath,
        poseModelPath: configuration.poseModelPath,
        handModelPath: configuration.handModelPath,
      };
      worker.postMessage(request);
    });
  }

  private async handleVideoFrame(video: HTMLVideoElement, timestamp: number, inferenceFps: number): Promise<void> {
    if (!this.running || this.paused || !this.workerReady || this.pendingFrame) {
      this.telemetry.markDropped();
      return;
    }
    const interval = 1000 / Math.max(1, inferenceFps);
    if (timestamp - this.lastFrameSentAt < interval) {
      this.telemetry.markDropped();
      return;
    }
    if (typeof createImageBitmap !== 'function') {
      this.options.onError('Este navegador no soporta createImageBitmap para inferencia en Worker.');
      return;
    }
    this.lastFrameSentAt = timestamp;
    this.pendingFrame = true;
    try {
      const bitmap = await createImageBitmap(video);
      this.worker?.postMessage({ type: 'frame', timestamp, bitmap } satisfies WorkerRequest, [bitmap]);
    } catch (error) {
      this.pendingFrame = false;
      this.options.onError(`No se pudo capturar un frame: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private handleWorkerMessage(response: WorkerResponse): void {
    if (response.type === 'ready') return;
    if (response.type === 'error') {
      this.pendingFrame = false;
      if (!response.recoverable) this.options.onError(response.message);
      return;
    }
    this.pendingFrame = false;
    const frame = this.fromWorkerFrame(response.frame);
    this.telemetry.markProcessed((frame.poseConfidence + frame.handConfidence) * 0.5);
    this.telemetry.markInference(response.latencyMs);
    this.options.onFrame(frame);
  }

  private fromWorkerFrame(frame: WorkerVisionFrame): VisionFrame {
    return { ...frame, source: 'camera' };
  }

  private startTelemetryTimer(): void {
    this.telemetryTimer = window.setInterval(() => {
      const quality = this.telemetry.snapshot().averageConfidence < 0.35 ? 'lost' : this.telemetry.snapshot().averageConfidence < 0.55 ? 'degraded' : 'good';
      this.options.onTelemetry(this.telemetry.snapshot(quality));
    }, 500);
  }
}
