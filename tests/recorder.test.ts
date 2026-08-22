import { describe, expect, it } from 'vitest';
import { Recorder } from '../src/data/Recorder';
import { createDemoLandmarkFrames } from '../src/data/fixtures';
import { FeatureExtractor } from '../src/data/FeatureExtractor';

describe('dataset recorder', () => {
  it('supports countdown, recording, review and commit', () => {
    const recorder = new Recorder();
    const extractor = new FeatureExtractor();
    const raw = createDemoLandmarkFrames('clap', 12);
    recorder.start('Aplaudir', 1000, 100, 'replay');
    expect(recorder.state).toBe('countdown');
    recorder.tick(1101);
    expect(recorder.state).toBe('recording');
    raw.forEach((frame) => recorder.pushFrame(extractor.extractFrame(frame)));
    const pending = recorder.finish(1600);
    expect(pending?.source).toBe('replay');
    expect(recorder.state).toBe('reviewing');
    expect(recorder.commitReview()?.label).toBe('Aplaudir');
    expect(recorder.state).toBe('idle');
  });
});
