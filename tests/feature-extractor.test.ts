import { describe, expect, it } from 'vitest';
import { createDemoLandmarkFrames } from '../src/data/fixtures';
import { FeatureExtractor, FRAME_FEATURE_DIMENSION, WINDOW_FEATURE_DIMENSION } from '../src/data/FeatureExtractor';

describe('FeatureExtractor', () => {
  const extractor = new FeatureExtractor();

  it('normalizes a vision frame to a stable fixed dimension', () => {
    const frame = createDemoLandmarkFrames('wave', 1)[0];
    const feature = extractor.extractFrame(frame);
    expect(feature.values).toHaveLength(FRAME_FEATURE_DIMENSION);
    expect(feature.valid).toBe(true);
    expect(feature.confidence).toBeGreaterThan(0.7);
    expect(feature.values.every((value) => Number.isFinite(value))).toBe(true);
  });

  it('aggregates a short window with an explicit padding ratio', () => {
    const frames = createDemoLandmarkFrames('jump', 5).map((frame) => extractor.extractFrame(frame));
    const vector = extractor.extractWindowVector(frames, 24);
    expect(vector).toHaveLength(WINDOW_FEATURE_DIMENSION);
    expect(vector.at(-1)).toBeCloseTo(5 / 24);
  });
});
