import { describe, expect, it } from 'vitest';
import { createDemoExamples, createDemoLandmarkFrames } from '../src/data/fixtures';
import { FeatureExtractor } from '../src/data/FeatureExtractor';
import { splitDataset } from '../src/data/Splitter';
import { BaselineClassifier } from '../src/ml/BaselineClassifier';
import { MLPClassifier } from '../src/ml/MLPClassifier';
import { TemporalClassifier } from '../src/ml/TemporalClassifier';
import { Trainer } from '../src/ml/Trainer';

describe('temporal baseline classifier', () => {
  const extractor = new FeatureExtractor();

  it('trains on train only and produces real evaluation metrics', () => {
    const examples = createDemoExamples(extractor, 4);
    const result = new Trainer(extractor, 24, 0.58).train(examples, 'metrics-test');
    expect(result.report.sampleCounts.train).toBeGreaterThan(0);
    expect(result.report.sampleCounts.validation + result.report.sampleCounts.test).toBeGreaterThan(0);
    expect(result.report.metrics.test.labels.at(-1)).toBe('unknown');
    expect(result.classifier.isReady).toBe(true);
  });

  it('uses a temporal window and hysteresis for live inference', () => {
    const examples = createDemoExamples(extractor, 4);
    const split = splitDataset(examples, 'live-test');
    const classifier = new BaselineClassifier(extractor, { confidenceThreshold: 0.58, windowSize: 24 });
    classifier.train(split.train);
    const temporal = new TemporalClassifier(classifier, 24);
    const frames = createDemoLandmarkFrames('wave', 32).map((frame) => extractor.extractFrame(frame));
    let prediction = temporal.ingest(frames[0]);
    expect(prediction.status).toBe('warming-up');
    for (const frame of frames.slice(1)) prediction = temporal.ingest(frame);
    expect(prediction.label).toBe('Saludar');
    expect(prediction.status).toBe('recognized');
  });

  it('can train the optional small MLP on the same temporal features', () => {
    const examples = createDemoExamples(extractor, 2).slice(0, 10);
    const mlp = new MLPClassifier(extractor, { windowSize: 24, hiddenSize: 12, epochs: 18, confidenceThreshold: 0.3 });
    const report = mlp.train(examples, 'mlp-test');
    const frames = createDemoLandmarkFrames('wave', 30).map((frame) => extractor.extractFrame(frame));
    const prediction = mlp.predict(frames);
    expect(report.modelType).toBe('mlp');
    expect(report.finalLoss).toBeGreaterThan(0);
    expect(mlp.isReady).toBe(true);
    expect(prediction.topK.length).toBeGreaterThan(0);
  });
});
