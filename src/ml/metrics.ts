import type { MetricsReport, Prediction, RecordedExample } from '../core/types';

export function evaluatePredictions(
  examples: readonly RecordedExample[],
  predictions: readonly { example: RecordedExample; prediction: Prediction }[],
  labels: readonly string[],
): MetricsReport {
  const matrixLabels = [...labels, 'unknown'];
  const confusionMatrix = matrixLabels.map(() => new Array<number>(matrixLabels.length).fill(0));
  const problematicExamples: MetricsReport['problematicExamples'] = [];
  let correct = 0;

  for (const item of predictions) {
    const expectedIndex = matrixLabels.indexOf(item.example.label);
    const predictedIndex = matrixLabels.indexOf(item.prediction.label);
    if (expectedIndex < 0 || predictedIndex < 0) continue;
    confusionMatrix[expectedIndex][predictedIndex] += 1;
    if (item.example.label === item.prediction.label) {
      correct += 1;
    } else {
      problematicExamples.push({
        id: item.example.id,
        expected: item.example.label,
        predicted: item.prediction.label,
        confidence: item.prediction.confidence,
      });
    }
  }

  const perClass = matrixLabels.map((label, index) => {
    const row = confusionMatrix[index];
    const support = row.reduce((sum, value) => sum + value, 0);
    let columnTotal = 0;
    for (const matrixRow of confusionMatrix) columnTotal += matrixRow[index];
    const truePositive = confusionMatrix[index][index];
    const precision = columnTotal > 0 ? truePositive / columnTotal : 0;
    const recall = support > 0 ? truePositive / support : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    return { label, precision, recall, f1, support };
  });
  const total = examples.length;
  const macroF1 = perClass.reduce((sum, metric) => sum + metric.f1, 0) / Math.max(1, perClass.length);
  return {
    labels: matrixLabels,
    accuracy: total > 0 ? correct / total : 0,
    macroF1,
    total,
    correct,
    confusionMatrix,
    perClass,
    problematicExamples,
  };
}
