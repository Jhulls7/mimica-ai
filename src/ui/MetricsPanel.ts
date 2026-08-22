import type { TrainingReport } from '../core/types';
import { escapeHtml, percent } from './html';

export class MetricsPanel {
  public constructor(private readonly root: HTMLElement) {}

  public render(report: TrainingReport | null): void {
    if (!report) {
      this.root.innerHTML = `<div class="panel-heading"><div><span class="eyebrow">02 / MÉTRICAS</span><h2>Evaluación del modelo</h2></div></div><div class="empty-state">Carga ejemplos para entrenar el baseline temporal.</div>`;
      return;
    }
    const metrics = report.metrics.test.total > 0 ? report.metrics.test : report.metrics.validation;
    this.root.innerHTML = `
      <div class="panel-heading"><div><span class="eyebrow">02 / MÉTRICAS</span><h2>Evaluación del modelo</h2></div><span class="model-badge">${escapeHtml(report.modelType)}</span></div>
      <p class="panel-copy">Métricas calculadas sobre datos fuera de entrenamiento. El split usa la semilla <code>${escapeHtml(report.seed)}</code>.</p>
      <div class="metric-grid"><div class="metric-card"><strong>${percent(metrics.accuracy)}</strong><span>accuracy</span></div><div class="metric-card"><strong>${percent(metrics.macroF1)}</strong><span>macro F1</span></div><div class="metric-card"><strong>${metrics.total}</strong><span>evaluados</span></div></div>
      <div class="split-line"><span>train <b>${report.sampleCounts.train}</b></span><span>validation <b>${report.sampleCounts.validation}</b></span><span>test <b>${report.sampleCounts.test}</b></span></div>
      <div class="metrics-table-wrap"><table class="metrics-table"><thead><tr><th>Clase</th><th>Prec.</th><th>Recall</th><th>F1</th><th>N</th></tr></thead><tbody>${metrics.perClass.map((metric) => `<tr><td>${escapeHtml(metric.label)}</td><td>${percent(metric.precision)}</td><td>${percent(metric.recall)}</td><td>${percent(metric.f1)}</td><td>${metric.support}</td></tr>`).join('')}</tbody></table></div>
      <div class="confusion-block"><div class="subheading"><span>Matriz de confusión</span><small>fila real · columna predicha</small></div>${this.renderConfusion(metrics)}</div>
      <div class="problematic-block"><div class="subheading"><span>Ejemplos problemáticos</span><small>${metrics.problematicExamples.length} detectados</small></div>${metrics.problematicExamples.length === 0 ? '<p class="muted-copy">Sin errores en el conjunto evaluado.</p>' : metrics.problematicExamples.slice(0, 4).map((example) => `<div class="problem-row"><span>${escapeHtml(example.expected)} → ${escapeHtml(example.predicted)}</span><b>${percent(example.confidence)}</b></div>`).join('')}</div>
    `;
  }

  private renderConfusion(metrics: TrainingReport['metrics']['test']): string {
    const size = metrics.labels.length;
    return `<div class="confusion-table-wrap"><table class="confusion-table"><thead><tr><th>real ↓ / pred. →</th>${metrics.labels.map((label) => `<th title="${escapeHtml(label)}">${escapeHtml(label.slice(0, 8))}</th>`).join('')}</tr></thead><tbody>${metrics.confusionMatrix.map((row, rowIndex) => `<tr><th title="${escapeHtml(metrics.labels[rowIndex])}">${escapeHtml(metrics.labels[rowIndex].slice(0, 8))}</th>${row.map((value, columnIndex) => `<td class="${rowIndex === columnIndex ? 'diagonal' : ''}">${value}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="confusion-note">${size} clases incl. abstención <strong>unknown</strong></div>`;
  }
}
