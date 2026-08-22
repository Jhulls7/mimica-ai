import type { TelemetrySnapshot } from '../core/types';

export class DiagnosticsPanel {
  private visible = false;

  public constructor(private readonly root: HTMLElement) {}

  public toggle(): void {
    this.visible = !this.visible;
    this.root.hidden = !this.visible;
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.hidden = !visible;
  }

  public render(snapshot: TelemetrySnapshot): void {
    this.root.innerHTML = `<div class="diagnostic-heading"><span>DIAGNÓSTICO LOCAL</span><span class="diag-live">● live</span></div><div class="diag-grid"><span>FPS <b>${snapshot.fps.toFixed(1)}</b></span><span>latencia <b>${snapshot.inferenceLatencyMs.toFixed(0)} ms</b></span><span>confianza <b>${Math.round(snapshot.averageConfidence * 100)}%</b></span><span>procesados <b>${snapshot.framesProcessed}</b></span><span>descartados <b>${snapshot.framesDropped}</b></span><span>tracking <b>${snapshot.trackingQuality}</b></span></div>`;
  }
}
