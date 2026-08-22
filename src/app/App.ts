import { ACTION_LABELS, DEFAULT_CONFIG, SUPPORTED_ACTIONS, type SupportedAction } from '../core/config';
import { AppStateMachine } from '../core/stateMachine';
import { loadConfig, downloadJson, readJsonFile, saveConfig, saveModel, clearModel, serializeDataset } from '../core/storage';
import type { AppConfig, AppState, Prediction, ProductStatus, TelemetrySnapshot, TrainingReport, VisionFrame } from '../core/types';
import { DatasetStore } from '../data/DatasetStore';
import { FeatureExtractor } from '../data/FeatureExtractor';
import { Recorder } from '../data/Recorder';
import { createDemoExamples, createDemoLandmarkFrames } from '../data/fixtures';
import { BaselineClassifier } from '../ml/BaselineClassifier';
import { TemporalClassifier } from '../ml/TemporalClassifier';
import { Trainer } from '../ml/Trainer';
import { FeedbackAudio } from '../audio/FeedbackAudio';
import { CanvasOverlay } from '../rendering/CanvasOverlay';
import { InferencePipeline } from '../vision/InferencePipeline';
import { DatasetPanel } from '../ui/DatasetPanel';
import { DiagnosticsPanel } from '../ui/DiagnosticsPanel';
import { MetricsPanel } from '../ui/MetricsPanel';
import { percent } from '../ui/html';

const STATE_LABELS: Record<AppState, string> = {
  loading: 'Cargando',
  cameraPermission: 'Permiso de cámara',
  calibration: 'Calibración',
  ready: 'Listo',
  active: 'Reconociendo',
  paused: 'Pausado',
  degradedTracking: 'Tracking degradado',
  results: 'Resultados',
  error: 'Error',
};

const PRODUCT_LABELS: Record<ProductStatus, string> = {
  collecting: 'collecting',
  reviewing: 'reviewing',
  training: 'training',
  ready: 'ready',
  recognizing: 'recognizing',
  unknown: 'unknown',
  'low-confidence': 'low-confidence',
  error: 'error',
};

export class App {
  private readonly config: AppConfig = loadConfig();
  private readonly stateMachine = new AppStateMachine('loading');
  private readonly datasetStore = new DatasetStore();
  private readonly extractor = new FeatureExtractor();
  private readonly recorder = new Recorder();
  private readonly audio = new FeedbackAudio();
  private readonly video: HTMLVideoElement;
  private readonly overlay: CanvasOverlay;
  private readonly pipeline: InferencePipeline;
  private readonly datasetPanel: DatasetPanel;
  private readonly metricsPanel: MetricsPanel;
  private readonly diagnosticsPanel: DiagnosticsPanel;
  private classifier: BaselineClassifier | null = null;
  private temporalClassifier: TemporalClassifier | null = null;
  private report: TrainingReport | null = null;
  private prediction: Prediction | null = null;
  private lastRenderedPredictionAt = 0;
  private lastAnnouncedLabel = 'unknown';
  private calibrationFrames = 0;
  private goodTrackingFrames = 0;
  private badTrackingFrames = 0;
  private recorderTickTimer = 0;
  private toastTimer = 0;
  private sourceMode: 'camera' | 'replay' = 'replay';
  private productStatus: ProductStatus = 'ready';
  private previousRecorderState = 'idle';

  public constructor(private readonly root: HTMLElement) {
    this.root.innerHTML = this.renderShell();
    this.video = this.query<HTMLVideoElement>('#camera-video');
    this.overlay = new CanvasOverlay(this.query<HTMLCanvasElement>('#vision-canvas'));
    this.diagnosticsPanel = new DiagnosticsPanel(this.query<HTMLElement>('#diagnostics-panel'));
    this.metricsPanel = new MetricsPanel(this.query<HTMLElement>('#metrics-panel'));
    this.datasetPanel = new DatasetPanel(this.query<HTMLElement>('#dataset-panel'), this.datasetCallbacks());
    this.pipeline = new InferencePipeline({
      video: this.video,
      onFrame: (frame) => this.handleFrame(frame),
      onTelemetry: (snapshot) => this.handleTelemetry(snapshot),
      onError: (message) => this.handleError(message),
    });
    this.bindEvents();
    this.configureFromSettings();
    this.overlay.start();
    this.recorder.subscribe((snapshot) => this.handleRecorderSnapshot(snapshot.state));
    this.recorderTickTimer = window.setInterval(() => {
      this.recorder.tick();
      this.datasetPanel.updateRecorder(this.recorder.snapshot);
    }, 100);
    this.loadInitialDataset();
  }

  public dispose(): void {
    this.pipeline.dispose();
    this.overlay.stop();
    if (this.recorderTickTimer) window.clearInterval(this.recorderTickTimer);
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
  }

  private loadInitialDataset(): void {
    let examples = this.datasetStore.getAll();
    if (examples.length === 0) {
      examples = createDemoExamples(this.extractor);
      this.datasetStore.replace(examples);
      this.showToast('Fixture demo local cargado: puedes reemplazarlo con tus propias capturas.');
    }
    this.datasetPanel.render(examples);
    this.trainModel();
    this.transition('ready');
    this.updateStateUI();
  }

  private bindEvents(): void {
    this.query<HTMLButtonElement>('#start-replay').addEventListener('click', () => {
      void this.audio.unlock();
      this.startReplay();
    });
    this.query<HTMLButtonElement>('#start-camera').addEventListener('click', () => {
      void this.startCamera();
    });
    this.query<HTMLButtonElement>('#error-retry').addEventListener('click', () => {
      this.startReplay();
    });
    this.query<HTMLButtonElement>('#stop-session').addEventListener('click', () => this.stopSession());
    this.query<HTMLButtonElement>('#pause-session').addEventListener('click', () => this.togglePause());
    this.query<HTMLButtonElement>('#diagnostics-toggle').addEventListener('click', () => this.diagnosticsPanel.toggle());
    this.query<HTMLButtonElement>('#reset-settings').addEventListener('click', () => this.resetSettings());
    this.query<HTMLInputElement>('#confidence-setting').addEventListener('input', (event) => {
      this.config.minConfidence = Number((event.target as HTMLInputElement).value);
      this.persistAndApplySettings();
    });
    this.query<HTMLInputElement>('#smoothing-setting').addEventListener('input', (event) => {
      this.config.smoothing = Number((event.target as HTMLInputElement).value);
      this.persistAndApplySettings();
    });
    this.query<HTMLInputElement>('#volume-setting').addEventListener('input', (event) => {
      this.config.volume = Number((event.target as HTMLInputElement).value);
      this.persistAndApplySettings();
    });
    this.query<HTMLInputElement>('#mirror-setting').addEventListener('change', (event) => {
      this.config.mirror = (event.target as HTMLInputElement).checked;
      this.persistAndApplySettings();
    });
    this.query<HTMLInputElement>('#sound-setting').addEventListener('change', (event) => {
      this.config.soundEnabled = (event.target as HTMLInputElement).checked;
      this.persistAndApplySettings();
    });
    this.query<HTMLInputElement>('#motion-setting').addEventListener('change', (event) => {
      this.config.reducedMotion = (event.target as HTMLInputElement).checked;
      this.persistAndApplySettings();
    });
    this.query<HTMLSelectElement>('#resolution-setting').addEventListener('change', (event) => {
      this.config.resolution = (event.target as HTMLSelectElement).value as AppConfig['resolution'];
      this.persistAndApplySettings();
    });
    window.addEventListener('resize', () => this.overlay.resize());
  }

  private configureFromSettings(): void {
    this.audio.configure(this.config.soundEnabled, this.config.volume);
    this.overlay.setMirror(this.config.mirror);
    this.overlay.setReducedMotion(this.config.reducedMotion);
    this.updateSettingsUI();
  }

  private persistAndApplySettings(): void {
    saveConfig(this.config);
    this.configureFromSettings();
    if (this.report) this.trainModel();
  }

  private resetSettings(): void {
    Object.assign(this.config, DEFAULT_CONFIG);
    saveConfig(this.config);
    this.configureFromSettings();
    this.showToast('Configuración restaurada.');
  }

  private updateSettingsUI(): void {
    this.query<HTMLInputElement>('#confidence-setting').value = String(this.config.minConfidence);
    this.query<HTMLInputElement>('#smoothing-setting').value = String(this.config.smoothing);
    this.query<HTMLInputElement>('#volume-setting').value = String(this.config.volume);
    this.query<HTMLInputElement>('#mirror-setting').checked = this.config.mirror;
    this.query<HTMLInputElement>('#sound-setting').checked = this.config.soundEnabled;
    this.query<HTMLInputElement>('#motion-setting').checked = this.config.reducedMotion;
    this.query<HTMLSelectElement>('#resolution-setting').value = this.config.resolution;
    this.query<HTMLElement>('#confidence-value').textContent = percent(this.config.minConfidence);
    this.query<HTMLElement>('#smoothing-value').textContent = percent(this.config.smoothing);
    this.query<HTMLElement>('#volume-value').textContent = percent(this.config.volume);
  }

  private startReplay(): void {
    if (this.stateMachine.state === 'error' || this.stateMachine.state === 'cameraPermission' || this.stateMachine.state === 'paused') {
      this.transition('ready');
    }
    const action = this.query<HTMLSelectElement>('#replay-action').value as SupportedAction;
    const frames = createDemoLandmarkFrames(action, 90, 0.2);
    this.pipeline.startReplay(frames, 30);
    this.sourceMode = 'replay';
    this.video.hidden = true;
    this.query<HTMLElement>('.vision-stage').classList.add('is-replay');
    this.temporalClassifier?.reset();
    this.calibrationFrames = 0;
    this.transition('active');
    this.setProductStatus('recognizing');
    this.showToast(`Replay activo: ${ACTION_LABELS[action]}.`);
    this.updateStateUI();
  }

  private async startCamera(): Promise<void> {
    if (this.stateMachine.state !== 'ready') {
      this.pipeline.stop();
      this.transition('ready');
    }
    this.sourceMode = 'camera';
    this.video.hidden = false;
    this.query<HTMLElement>('.vision-stage').classList.remove('is-replay');
    this.transition('cameraPermission');
    this.setProductStatus('ready');
    this.query<HTMLElement>('#calibration-notice').hidden = false;
    this.query<HTMLElement>('#calibration-notice').textContent = 'Solicitando permiso y cargando visión local…';
    this.updateStateUI();
    try {
      await this.pipeline.startCamera(this.config.resolution, this.config.inferenceFps);
      this.calibrationFrames = 0;
      this.goodTrackingFrames = 0;
      this.badTrackingFrames = 0;
      this.temporalClassifier?.reset();
      this.transition('calibration');
      this.query<HTMLElement>('#calibration-notice').hidden = false;
      this.query<HTMLElement>('#calibration-notice').textContent = 'Calibrando: mantén torso y manos visibles dentro del marco.';
      this.updateStateUI();
    } catch (error) {
      this.pipeline.stop();
      this.handleError(error instanceof Error ? error.message : 'No se pudo iniciar la cámara.');
      this.transition('error');
      this.query<HTMLElement>('#calibration-notice').hidden = false;
      this.query<HTMLElement>('#calibration-notice').textContent = 'No se pudo iniciar la cámara. Revisa permisos o usa el modo replay.';
      this.updateStateUI();
    }
  }

  private stopSession(): void {
    this.pipeline.stop();
    this.temporalClassifier?.reset();
    this.prediction = null;
    this.overlay.setPrediction(null);
    this.video.hidden = true;
    this.sourceMode = 'replay';
    this.query<HTMLElement>('.vision-stage').classList.add('is-replay');
    this.query<HTMLElement>('#calibration-notice').hidden = true;
    this.transition('ready');
    this.setProductStatus('ready');
    this.updateStateUI();
  }

  private togglePause(): void {
    if (this.stateMachine.state === 'active' || this.stateMachine.state === 'degradedTracking') {
      this.pipeline.setPaused(true);
      this.transition('paused');
      this.setProductStatus('ready');
    } else if (this.stateMachine.state === 'paused') {
      this.pipeline.setPaused(false);
      this.transition('active');
      this.setProductStatus('recognizing');
    }
    this.updateStateUI();
  }

  private handleFrame(frame: VisionFrame): void {
    this.overlay.setFrame(frame);
    const feature = this.extractor.extractFrame(frame);
    if (this.recorder.state === 'recording') this.recorder.pushFrame(feature);
    this.overlay.setWindowProgress(this.temporalClassifier ? this.temporalClassifier.frameCount / this.config.windowSize : 0);

    if (this.stateMachine.state === 'calibration') {
      if (frame.poseConfidence >= this.config.minConfidence) this.calibrationFrames += 1;
      else this.calibrationFrames = Math.max(0, this.calibrationFrames - 1);
      if (this.calibrationFrames >= 30) {
        this.transition('active');
        this.setProductStatus('recognizing');
        this.query<HTMLElement>('#calibration-notice').hidden = true;
        this.showToast('Calibración completada.');
      }
    }

    const confidence = (frame.poseConfidence + frame.handConfidence) * 0.5;
    if (confidence < this.config.minConfidence) {
      this.badTrackingFrames += 1;
      this.goodTrackingFrames = 0;
      if (this.badTrackingFrames >= 8 && this.stateMachine.state === 'active') {
        this.transition('degradedTracking');
        this.setProductStatus('low-confidence');
      }
    } else {
      this.goodTrackingFrames += 1;
      this.badTrackingFrames = 0;
      if (this.goodTrackingFrames >= 4 && this.stateMachine.state === 'degradedTracking') {
        this.transition('active');
        this.setProductStatus('recognizing');
      }
    }

    if (this.temporalClassifier && (this.stateMachine.state === 'active' || this.stateMachine.state === 'degradedTracking')) {
      const prediction = this.temporalClassifier.ingest(feature);
      this.prediction = prediction;
      this.overlay.setPrediction(prediction);
      this.handlePrediction(prediction);
    }
    const now = performance.now();
    if (now - this.lastRenderedPredictionAt > 100) {
      this.lastRenderedPredictionAt = now;
      this.updatePredictionUI();
    }
  }

  private handlePrediction(prediction: Prediction): void {
    if (prediction.status === 'recognized' && prediction.label !== this.lastAnnouncedLabel) {
      this.lastAnnouncedLabel = prediction.label;
      void this.audio.recognition();
      this.addHistory(prediction);
    } else if (prediction.status === 'low-confidence' && this.lastAnnouncedLabel !== 'unknown') {
      this.lastAnnouncedLabel = 'unknown';
      void this.audio.unknown();
      this.addHistory(prediction);
    }
    this.setProductStatus(prediction.status === 'recognized' ? 'recognizing' : prediction.status === 'low-confidence' ? 'low-confidence' : 'unknown');
  }

  private addHistory(prediction: Prediction): void {
    const history = this.query<HTMLElement>('#prediction-history');
    const entry = document.createElement('div');
    entry.className = `history-entry ${prediction.status === 'recognized' ? 'is-positive' : 'is-unknown'}`;
    entry.innerHTML = `<span>${prediction.label}</span><b>${percent(prediction.confidence)}</b>`;
    history.prepend(entry);
    while (history.children.length > 5) history.lastElementChild?.remove();
  }

  private handleTelemetry(snapshot: TelemetrySnapshot): void {
    this.diagnosticsPanel.render(snapshot);
    this.query<HTMLElement>('#fps-value').textContent = `${snapshot.fps.toFixed(0)} FPS`;
    this.query<HTMLElement>('#latency-value').textContent = `${snapshot.inferenceLatencyMs.toFixed(0)} ms`;
    this.query<HTMLElement>('#tracking-value').textContent = snapshot.trackingQuality;
  }

  private handleError(message: string): void {
    this.query<HTMLElement>('#error-message').textContent = message;
    this.query<HTMLElement>('#error-banner').hidden = false;
    if (this.stateMachine.state !== 'error') {
      if (this.stateMachine.canTransition('error')) this.transition('error');
    }
    this.setProductStatus('error');
    this.updateStateUI();
  }

  private handleRecorderSnapshot(state: string): void {
    this.datasetPanel.updateRecorder(this.recorder.snapshot);
    if (state === this.previousRecorderState) return;
    this.previousRecorderState = state;
    if (state === 'recording') {
      void this.audio.recordingStart();
      this.setProductStatus('collecting');
    } else if (state === 'reviewing') {
      void this.audio.captureComplete();
      this.setProductStatus('reviewing');
      this.overlay.triggerCapturePulse();
    } else if (state === 'idle' && this.productStatus === 'collecting') {
      this.setProductStatus('ready');
    }
  }

  private trainModel(): void {
    const examples = this.datasetStore.getAll();
    if (examples.length === 0) {
      this.classifier = null;
      this.temporalClassifier = null;
      this.report = null;
      clearModel();
      this.metricsPanel.render(null);
      return;
    }
    this.setProductStatus('training');
    const trainer = new Trainer(this.extractor, this.config.windowSize, this.config.confidenceThreshold);
    const result = trainer.train(examples);
    this.classifier = result.classifier;
    this.temporalClassifier = new TemporalClassifier(this.classifier, this.config.windowSize);
    this.report = result.report;
    saveModel(this.classifier.toJSON());
    this.metricsPanel.render(this.report);
    this.setProductStatus('ready');
  }

  private setProductStatus(status: ProductStatus): void {
    this.productStatus = status;
    const element = this.query<HTMLElement>('#product-status');
    element.textContent = PRODUCT_LABELS[status];
    element.dataset.status = status;
  }

  private updatePredictionUI(): void {
    const prediction = this.prediction;
    const label = this.query<HTMLElement>('#prediction-label');
    const confidence = this.query<HTMLElement>('#prediction-confidence');
    const fill = this.query<HTMLElement>('#confidence-fill');
    const labelLarge = this.query<HTMLElement>('#prediction-label-large');
    const confidenceBig = this.query<HTMLElement>('#confidence-big');
    const ring = this.query<HTMLElement>('.confidence-ring');
    label.textContent = prediction?.label ?? 'unknown';
    label.dataset.status = prediction?.status ?? 'unknown';
    labelLarge.textContent = prediction?.label ?? 'unknown';
    confidence.textContent = prediction ? percent(prediction.confidence) : '—';
    confidenceBig.textContent = prediction ? percent(prediction.confidence) : '—';
    const confidenceValue = prediction?.confidence ?? 0;
    ring.style.background = `conic-gradient(var(--mint) 0 ${confidenceValue * 100}%, rgba(124, 247, 199, 0.12) ${confidenceValue * 100}% 100%)`;
    fill.style.width = `${(prediction?.confidence ?? 0) * 100}%`;
    const support = this.query<HTMLElement>('#supported-actions');
    support.textContent = this.report?.labels.join(' · ') ?? 'sin dataset';
  }

  private updateStateUI(): void {
    const state = this.stateMachine.state;
    const statePill = this.query<HTMLElement>('#app-state');
    statePill.textContent = STATE_LABELS[state];
    statePill.dataset.state = state;
    this.query<HTMLElement>('#stage-state').textContent = STATE_LABELS[state];
    this.query<HTMLElement>('#source-state').textContent = this.sourceMode === 'camera' ? 'CÁMARA LOCAL' : 'REPLAY / MOCK';
    const pause = this.query<HTMLButtonElement>('#pause-session');
    pause.textContent = state === 'paused' ? 'Continuar' : 'Pausar';
    pause.disabled = !['active', 'paused', 'degradedTracking'].includes(state);
    this.query<HTMLButtonElement>('#stop-session').disabled = !['active', 'paused', 'degradedTracking', 'calibration', 'cameraPermission', 'error'].includes(state);
    this.query<HTMLElement>('#camera-permission-copy').hidden = state !== 'cameraPermission';
    this.query<HTMLElement>('#calibration-notice').hidden = !['calibration', 'cameraPermission'].includes(state);
    this.query<HTMLElement>('#error-banner').hidden = state !== 'error';
    this.query<HTMLElement>('#stage-shell').dataset.state = state;
  }

  private datasetCallbacks() {
    return {
      onRecord: (label: string) => {
        try {
          void this.audio.unlock();
          this.recorder.start(label, performance.now(), 3000, this.sourceMode);
        } catch (error) {
          this.showToast(error instanceof Error ? error.message : String(error));
        }
      },
      onFinish: () => {
        const example = this.recorder.finish();
        if (!example) this.showToast('La captura fue demasiado corta: conserva al menos 8 frames.');
      },
      onPause: () => this.recorder.pause(),
      onResume: () => this.recorder.resume(),
      onCommitReview: () => {
        const example = this.recorder.commitReview();
        if (!example) return;
        this.datasetStore.add(example);
        this.datasetPanel.render(this.datasetStore.getAll());
        this.trainModel();
        this.showToast('Ejemplo guardado y modelo actualizado.');
      },
      onDiscardReview: () => {
        this.recorder.cancel();
        this.showToast('Captura descartada.');
      },
      onCancel: () => {
        this.recorder.cancel();
        this.showToast('Grabación cancelada.');
      },
      onDelete: (id: string) => {
        if (!window.confirm('¿Eliminar este ejemplo?')) return;
        this.datasetStore.remove(id);
        this.datasetPanel.render(this.datasetStore.getAll());
        this.trainModel();
      },
      onDuplicate: (id: string) => {
        const duplicate = this.datasetStore.duplicate(id);
        if (!duplicate) {
          this.showToast('Límite alcanzado: máximo 2 duplicados controlados por muestra.');
          return;
        }
        this.datasetPanel.render(this.datasetStore.getAll());
        this.trainModel();
        this.showToast('Duplicado controlado añadido.');
      },
      onExport: () => downloadJson('mimica-ai-dataset.json', serializeDataset(this.datasetStore.getAll())),
      onImport: (file: File) => {
        void readJsonFile(file).then((value) => {
          const count = this.datasetStore.import(value);
          this.datasetPanel.render(this.datasetStore.getAll());
          this.trainModel();
          this.showToast(`${count} ejemplos importados.`);
        }).catch((error: unknown) => this.showToast(error instanceof Error ? error.message : String(error)));
      },
      onLoadDemo: () => {
        this.datasetStore.replace(createDemoExamples(this.extractor));
        this.datasetPanel.render(this.datasetStore.getAll());
        this.trainModel();
        this.showToast('Dataset demo restaurado.');
      },
      onClear: () => {
        if (!window.confirm('¿Borrar todos los ejemplos locales?')) return;
        this.datasetStore.clear();
        this.datasetPanel.render([]);
        this.trainModel();
        this.showToast('Dataset local vacío.');
      },
    };
  }

  private transition(state: AppState): void {
    if (this.stateMachine.state === state) return;
    if (this.stateMachine.canTransition(state)) this.stateMachine.transition(state);
  }

  private showToast(message: string): void {
    const toast = this.query<HTMLElement>('#toast');
    toast.textContent = message;
    toast.classList.add('is-visible');
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3600);
  }

  private query<T extends Element>(selector: string): T {
    const element = this.root.querySelector<T>(selector);
    if (!element) throw new Error(`Elemento UI no encontrado: ${selector}`);
    return element;
  }

  private renderShell(): string {
    return `
      <div class="app-shell">
        <header class="topbar">
          <div class="brand-lockup"><div class="brand-mark"><span></span><span></span><span></span></div><div><strong>MÍMICA <em>AI</em></strong><small>LABORATORIO DE MOVIMIENTO</small></div></div>
          <div class="topbar-center"><span class="eyebrow">PROJECT 21</span><span class="topbar-title">Clasificador temporal local</span></div>
          <div class="topbar-actions"><span id="app-state" class="state-pill" data-state="loading">Cargando</span><button id="diagnostics-toggle" class="quiet" type="button">Diagnóstico</button></div>
        </header>
        <main class="workspace">
          <section class="stage-column">
            <div class="stage-header"><div><span class="eyebrow">LIVE INFERENCE / 30 FPS</span><h1>Reconoce una acción, <span>no una intención.</span></h1></div><div class="stage-meta"><span id="source-state" class="source-pill">REPLAY / MOCK</span><span id="stage-state">Listo</span></div></div>
            <div id="stage-shell" class="vision-stage" data-state="loading">
              <video id="camera-video" class="camera-video" playsinline muted hidden></video>
              <canvas id="vision-canvas" class="vision-canvas" aria-label="Visualización de landmarks y ventana temporal"></canvas>
              <div class="stage-corner stage-corner-tl"><span class="corner-line"></span><span>POSE + HAND</span></div><div class="stage-corner stage-corner-tr"><span id="tracking-value">lost</span><span class="tracking-led"></span></div>
              <div id="camera-permission-copy" class="stage-message" hidden><span class="message-icon">◌</span><strong>Permiso de cámara</strong><p>La cámara se procesa localmente. No se envían frames a un servidor.</p></div>
              <div id="calibration-notice" class="calibration-notice" hidden>Calibrando: mantén torso y manos visibles dentro del marco.</div>
              <div class="stage-footer"><div class="telemetry-inline"><span id="fps-value">0 FPS</span><span id="latency-value">0 ms</span></div><div class="prediction-inline"><span class="inline-label">PREDICCIÓN</span><strong id="prediction-label" data-status="unknown">unknown</strong><span id="prediction-confidence">—</span></div></div>
            </div>
            <div id="error-banner" class="error-banner" hidden><strong>La sesión necesita atención</strong><span id="error-message">—</span><button id="error-retry" class="quiet" type="button">Usar replay</button></div>
            <div class="session-controls"><button id="start-replay" class="primary" type="button">▶ Iniciar replay</button><button id="start-camera" class="secondary" type="button">◎ Usar cámara</button><label class="replay-select-label">acción demo<select id="replay-action">${SUPPORTED_ACTIONS.map((action) => `<option value="${action}">${ACTION_LABELS[action]}</option>`).join('')}</select></label><button id="pause-session" class="quiet" type="button" disabled>Pausar</button><button id="stop-session" class="quiet" type="button" disabled>Detener</button></div>
            <section id="diagnostics-panel" class="diagnostics-panel" hidden></section>
            <section class="recognition-card"><div class="recognition-heading"><div><span class="eyebrow">03 / DECISIÓN</span><h2>Estado de la inferencia</h2></div><span id="product-status" class="status-code" data-status="ready">ready</span></div><div class="confidence-layout"><div class="confidence-ring"><div><strong id="confidence-big">—</strong><span>confidence</span></div></div><div class="confidence-details"><div class="confidence-row"><span>Etiqueta estable</span><strong id="prediction-label-large">unknown</strong></div><div class="confidence-bar"><span id="confidence-fill"></span></div><div class="confidence-row"><span>Acciones soportadas</span><small id="supported-actions">—</small></div><p class="limit-copy">La abstención <b>unknown</b> es intencional: una señal ruidosa no se presenta como certeza.</p></div></div><div id="prediction-history" class="prediction-history"><div class="history-empty">El historial aparecerá al iniciar una sesión.</div></div></section>
            <section class="privacy-card"><span class="privacy-icon">⌁</span><div><strong>Privacidad por diseño</strong><p>Los frames, landmarks y ejemplos permanecen en este navegador. El modo cámara necesita permiso; los modelos pueden descargarse una vez desde la configuración documentada.</p></div><a href="/README.md" target="_blank" rel="noreferrer">ver guía →</a></section>
          </section>
          <aside class="right-rail"><section id="dataset-panel" class="panel dataset-panel"></section><section id="metrics-panel" class="panel metrics-panel"></section><section class="panel settings-panel"><div class="panel-heading"><div><span class="eyebrow">04 / CONTROL</span><h2>Configuración</h2></div></div><div class="settings-list"><label class="range-setting"><span>Confianza mínima <b id="confidence-value">55%</b></span><input id="confidence-setting" type="range" min="0.35" max="0.9" step="0.01" /></label><label class="range-setting"><span>Smoothing <b id="smoothing-value">38%</b></span><input id="smoothing-setting" type="range" min="0.08" max="1" step="0.01" /></label><label class="range-setting"><span>Volumen <b id="volume-value">35%</b></span><input id="volume-setting" type="range" min="0" max="1" step="0.01" /></label><label class="select-setting"><span>Resolución</span><select id="resolution-setting"><option value="720p">1280 × 720</option><option value="480p">854 × 480</option></select></label><label class="switch-setting"><span>Espejo horizontal</span><input id="mirror-setting" type="checkbox" /><i></i></label><label class="switch-setting"><span>Feedback sonoro</span><input id="sound-setting" type="checkbox" /><i></i></label><label class="switch-setting"><span>Movimiento reducido</span><input id="motion-setting" type="checkbox" /><i></i></label></div><button id="reset-settings" class="quiet full-width" type="button">Restaurar configuración</button></section></aside>
        </main>
        <div id="toast" class="toast" role="status" aria-live="polite"></div>
      </div>
    `;
  }
}
