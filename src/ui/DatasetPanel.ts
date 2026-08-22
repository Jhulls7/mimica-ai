import { ACTION_LABELS, SUPPORTED_ACTIONS } from '../core/config';
import type { RecordedExample } from '../core/types';
import type { RecorderSnapshot } from '../data/Recorder';
import { escapeHtml, formatDuration, percent } from './html';

export interface DatasetPanelCallbacks {
  onRecord: (label: string) => void;
  onFinish: () => void;
  onPause: () => void;
  onResume: () => void;
  onCommitReview: () => void;
  onDiscardReview: () => void;
  onCancel: () => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onLoadDemo: () => void;
  onClear: () => void;
}

export class DatasetPanel {
  private snapshot: RecorderSnapshot = {
    state: 'idle',
    label: '',
    remainingCountdownMs: 0,
    elapsedMs: 0,
    frameCount: 0,
  };

  public constructor(
    private readonly root: HTMLElement,
    private readonly callbacks: DatasetPanelCallbacks,
  ) {}

  public render(examples: readonly RecordedExample[]): void {
    const labels = [...new Set(examples.map((example) => example.label))];
    this.root.innerHTML = `
      <div class="panel-heading">
        <div>
          <span class="eyebrow">01 / DATASET</span>
          <h2>Recolectar ejemplos</h2>
        </div>
        <span class="count-badge">${examples.length} muestras</span>
      </div>
      <p class="panel-copy">Graba secuencias propias o carga el fixture reproducible. La grabación queda en revisión antes de guardarse.</p>
      <div class="label-editor">
        <label for="dataset-label">Etiqueta de acción</label>
        <div class="label-row">
          <input id="dataset-label" list="action-suggestions" maxlength="40" placeholder="Ej. saludar" />
          <datalist id="action-suggestions">${SUPPORTED_ACTIONS.map((action) => `<option value="${escapeHtml(ACTION_LABELS[action])}"></option>`).join('')}</datalist>
          <button class="primary record-button" type="button">Grabar ejemplo</button>
        </div>
        <div class="action-chips">${SUPPORTED_ACTIONS.map((action) => `<button class="chip" type="button" data-label="${escapeHtml(ACTION_LABELS[action])}">${escapeHtml(ACTION_LABELS[action])}</button>`).join('')}</div>
      </div>
      <div class="recorder-card" aria-live="polite">
        <div class="recorder-status"><span class="status-dot"></span><span class="recorder-copy">Listo para capturar</span></div>
        <div class="recorder-progress"><span></span></div>
        <div class="recorder-actions"><button class="quiet pause-button" type="button" hidden>Pausar</button><button class="quiet cancel-button" type="button">Cancelar</button></div>
      </div>
      <div class="review-banner" hidden></div>
      <div class="dataset-toolbar">
        <span class="muted-label">${labels.length} etiquetas · split reproducible</span>
        <div class="toolbar-actions">
          <button class="quiet load-demo-button" type="button">Cargar demo</button>
          <button class="quiet export-button" type="button">Exportar JSON</button>
          <label class="quiet import-button">Importar <input class="import-input" type="file" accept="application/json,.json" hidden /></label>
          <button class="icon-button clear-button" type="button" title="Borrar dataset">⌫</button>
        </div>
      </div>
      <div class="example-list">${this.renderExamples(examples)}</div>
    `;
    this.bindEvents();
    this.updateRecorder(this.snapshot);
  }

  public updateRecorder(snapshot: RecorderSnapshot): void {
    this.snapshot = snapshot;
    const recordButton = this.root.querySelector<HTMLButtonElement>('.record-button');
    const pauseButton = this.root.querySelector<HTMLButtonElement>('.pause-button');
    const cancelButton = this.root.querySelector<HTMLButtonElement>('.cancel-button');
    const copy = this.root.querySelector<HTMLElement>('.recorder-copy');
    const progress = this.root.querySelector<HTMLElement>('.recorder-progress span');
    const review = this.root.querySelector<HTMLElement>('.review-banner');
    if (!recordButton || !pauseButton || !cancelButton || !copy || !progress || !review) return;

    const isBusy = ['countdown', 'recording', 'paused'].includes(snapshot.state);
    recordButton.textContent = snapshot.state === 'countdown' ? 'Preparando…' : isBusy ? 'Finalizar captura' : 'Grabar ejemplo';
    recordButton.disabled = snapshot.state === 'countdown';
    pauseButton.hidden = !['recording', 'paused'].includes(snapshot.state);
    pauseButton.textContent = snapshot.state === 'paused' ? 'Continuar' : 'Pausar';
    cancelButton.hidden = snapshot.state === 'idle';
    const countdown = Math.ceil(snapshot.remainingCountdownMs / 1000);
    copy.textContent = snapshot.state === 'countdown'
      ? `Colócate en cuadro · empieza en ${countdown}`
      : snapshot.state === 'recording'
        ? `Capturando ${snapshot.label} · ${snapshot.frameCount} frames`
        : snapshot.state === 'paused'
          ? `Pausa · ${snapshot.frameCount} frames listos`
          : snapshot.state === 'reviewing'
            ? 'Revisa la captura antes de guardarla'
            : 'Listo para capturar';
    progress.style.width = `${Math.min(100, (snapshot.elapsedMs / 10000) * 100)}%`;
    review.hidden = snapshot.state !== 'reviewing';
    if (snapshot.state === 'reviewing') {
      review.innerHTML = `<span><strong>Captura lista.</strong> ${snapshot.frameCount} frames · ${formatDuration(snapshot.elapsedMs)}</span><div><button class="primary commit-review" type="button">Guardar</button><button class="quiet discard-review" type="button">Descartar</button></div>`;
      review.querySelector<HTMLButtonElement>('.commit-review')?.addEventListener('click', this.callbacks.onCommitReview);
      review.querySelector<HTMLButtonElement>('.discard-review')?.addEventListener('click', this.callbacks.onDiscardReview);
    }
  }

  private renderExamples(examples: readonly RecordedExample[]): string {
    if (examples.length === 0) return '<div class="empty-state">Aún no hay ejemplos. Empieza con una etiqueta o carga el demo.</div>';
    return examples.map((example) => `
      <article class="example-row">
        <div class="example-signal"><span class="signal-bar"></span><span class="signal-bar"></span><span class="signal-bar"></span></div>
        <div class="example-main"><strong>${escapeHtml(example.label)}</strong><span>${example.frames.length} frames · ${formatDuration(example.durationMs)} · ${example.source === 'replay' ? 'fixture' : 'cámara'}</span></div>
        <div class="example-quality"><span>${percent(example.quality)}</span><small>calidad</small></div>
        <div class="example-actions"><button class="icon-button" type="button" data-duplicate="${escapeHtml(example.id)}" title="Duplicar (máximo 2)">＋</button><button class="icon-button danger" type="button" data-delete="${escapeHtml(example.id)}" title="Eliminar">×</button></div>
      </article>
    `).join('');
  }

  private bindEvents(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-label]').forEach((button) => {
      button.addEventListener('click', () => {
        const input = this.root.querySelector<HTMLInputElement>('#dataset-label');
        if (input) input.value = button.dataset.label ?? '';
      });
    });
    this.root.querySelector<HTMLButtonElement>('.record-button')?.addEventListener('click', () => {
      if (['recording', 'paused'].includes(this.snapshot.state)) this.callbacks.onFinish();
      else this.callbacks.onRecord(this.root.querySelector<HTMLInputElement>('#dataset-label')?.value ?? '');
    });
    this.root.querySelector<HTMLButtonElement>('.pause-button')?.addEventListener('click', () => {
      if (this.snapshot.state === 'paused') this.callbacks.onResume();
      else this.callbacks.onPause();
    });
    this.root.querySelector<HTMLButtonElement>('.cancel-button')?.addEventListener('click', () => this.callbacks.onCancel());
    this.root.querySelector<HTMLButtonElement>('.export-button')?.addEventListener('click', this.callbacks.onExport);
    this.root.querySelector<HTMLButtonElement>('.load-demo-button')?.addEventListener('click', this.callbacks.onLoadDemo);
    this.root.querySelector<HTMLButtonElement>('.clear-button')?.addEventListener('click', this.callbacks.onClear);
    this.root.querySelector<HTMLInputElement>('.import-input')?.addEventListener('change', (event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (file) this.callbacks.onImport(file);
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-delete]').forEach((button) => {
      button.addEventListener('click', () => this.callbacks.onDelete(button.dataset.delete ?? ''));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-duplicate]').forEach((button) => {
      button.addEventListener('click', () => this.callbacks.onDuplicate(button.dataset.duplicate ?? ''));
    });
  }
}
