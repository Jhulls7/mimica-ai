import { FeatureExtractor } from '../data/FeatureExtractor';
import { splitDataset } from '../data/Splitter';
import type { MetricsReport, Prediction, RecordedExample, TrainingReport } from '../core/types';
import { BaselineClassifier } from './BaselineClassifier';
import { evaluatePredictions } from './metrics';
import { MLPClassifier, type MLPTrainingReport } from './MLPClassifier';

export interface TrainingResult {
  classifier: BaselineClassifier;
  report: TrainingReport;
}

export interface MLPTrainingResult {
  classifier: MLPClassifier;
  report: MLPTrainingReport;
}

function evaluate(
  examples: readonly RecordedExample[],
  classifier: BaselineClassifier,
  labels: readonly string[],
): MetricsReport {
  const predictions: Array<{ example: RecordedExample; prediction: Prediction }> = examples.map((example) => ({
    example,
    prediction: classifier.predict(example.frames),
  }));
  return evaluatePredictions(examples, predictions, labels);
}

export class Trainer {
  public constructor(
    private readonly extractor: FeatureExtractor,
    private readonly windowSize: number,
    private readonly confidenceThreshold: number,
  ) {}

  public train(examples: readonly RecordedExample[], seed = 'mimica-ai-v1'): TrainingResult {
    const split = splitDataset(examples, seed);
    const labels = [...new Set(examples.map((example) => example.label))].sort((a, b) => a.localeCompare(b));
    const classifier = new BaselineClassifier(this.extractor, {
      confidenceThreshold: this.confidenceThreshold,
      windowSize: this.windowSize,
    });
    classifier.train(split.train);
    const validation = evaluate(split.validation, classifier, labels);
    const test = evaluate(split.test, classifier, labels);
    const report: TrainingReport = {
      modelType: 'centroid-knn',
      trainedAt: new Date().toISOString(),
      seed,
      labels,
      sampleCounts: {
        total: examples.length,
        train: split.train.length,
        validation: split.validation.length,
        test: split.test.length,
      },
      metrics: { validation, test },
    };
    return { classifier, report };
  }

  public trainMLP(examples: readonly RecordedExample[], seed = 'mimica-ai-mlp-v1'): MLPTrainingResult {
    const classifier = new MLPClassifier(this.extractor, {
      windowSize: this.windowSize,
      confidenceThreshold: this.confidenceThreshold,
    });
    const report = classifier.train(examples, seed);
    return { classifier, report };
  }
}
