export type VideoFrameHandler = (video: HTMLVideoElement, timestamp: number) => void;

export class CameraController {
  private stream: MediaStream | null = null;
  private running = false;
  private paused = false;
  private animationHandle = 0;
  private videoFrameHandle: number | null = null;
  private videoFrameHandler: VideoFrameHandler | null = null;
  private onEnded: (() => void) | null = null;

  public constructor(private readonly video: HTMLVideoElement) {
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
  }

  public async start(handler: VideoFrameHandler, onEnded: () => void, resolution: '720p' | '480p'): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Este navegador no ofrece acceso a getUserMedia.');
    }
    this.stop();
    const height = resolution === '720p' ? 720 : 480;
    const request = navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: resolution === '720p' ? 1280 : 854 },
        height: { ideal: height },
      },
    });
    let timeoutHandle = 0;
    const timeout = new Promise<MediaStream>((_, reject) => {
      timeoutHandle = window.setTimeout(() => reject(new Error('La solicitud de permiso de cámara expiró.')), 12000);
    });
    try {
      this.stream = await Promise.race([request, timeout]);
    } catch (error) {
      void request.then((lateStream) => lateStream.getTracks().forEach((track) => track.stop())).catch(() => undefined);
      throw error;
    } finally {
      if (timeoutHandle) window.clearTimeout(timeoutHandle);
    }
    this.videoFrameHandler = handler;
    this.onEnded = onEnded;
    this.video.srcObject = this.stream;
    const track = this.stream.getVideoTracks()[0];
    track?.addEventListener('ended', onEnded);
    await this.waitForMetadata();
    await this.video.play();
    this.running = true;
    this.paused = false;
    this.scheduleNextFrame();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public stop(): void {
    this.running = false;
    this.paused = false;
    if (this.animationHandle) cancelAnimationFrame(this.animationHandle);
    this.animationHandle = 0;
    if (this.videoFrameHandle !== null && this.video.cancelVideoFrameCallback) {
      this.video.cancelVideoFrameCallback(this.videoFrameHandle);
    }
    this.videoFrameHandle = null;
    const track = this.stream?.getVideoTracks()[0];
    if (track && this.onEnded) track.removeEventListener('ended', this.onEnded);
    this.stream?.getTracks().forEach((mediaTrack) => mediaTrack.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.videoFrameHandler = null;
    this.onEnded = null;
  }

  public get active(): boolean {
    return this.running;
  }

  private scheduleNextFrame(): void {
    if (!this.running) return;
    if (this.video.requestVideoFrameCallback) {
      this.videoFrameHandle = this.video.requestVideoFrameCallback((now) => {
        if (!this.paused) this.videoFrameHandler?.(this.video, now);
        this.scheduleNextFrame();
      });
    } else {
      this.animationHandle = requestAnimationFrame((now) => {
        if (!this.paused) this.videoFrameHandler?.(this.video, now);
        this.scheduleNextFrame();
      });
    }
  }

  private async waitForMetadata(): Promise<void> {
    if (this.video.readyState >= HTMLMediaElement.HAVE_METADATA) return;
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('La cámara no entregó metadata a tiempo.')), 10000);
      this.video.addEventListener('loadedmetadata', () => {
        window.clearTimeout(timeout);
        resolve();
      }, { once: true });
    });
  }
}
