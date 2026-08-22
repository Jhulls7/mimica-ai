import { MajorityVote } from '../utils/smoothing';
import type { FeatureFrame, Prediction } from '../core/types';
import { BaselineClassifier } from './BaselineClassifier';

export class TemporalClassifier {
  private readonly frames: FeatureFrame[] = [];
  private readonly vote = new MajorityVote<string>(5);
  private stableLabel = 'unknown';
  private stableConfidence = 0;
  private unknownStreak = 0;
  private candidateStreak = 0;
  private lastCandidate = 'unknown';

  public constructor(
    private readonly classifier: BaselineClassifier,
    private readonly windowSize: number,
    private readonly minimumFrames = Math.min(12, windowSize),
  ) {}

  public ingest(frame: FeatureFrame): Prediction {
    this.frames.push(frame);
    if (this.frames.length > this.windowSize) this.frames.shift();
    if (this.frames.length < this.minimumFrames) {
      return {
        label: 'unknown',
        confidence: this.frames.length / Math.max(1, this.minimumFrames),
        status: 'warming-up',
        abstained: true,
        topK: [],
        timestamp: frame.timestamp,
      };
    }

    const raw = this.classifier.predict(this.frames, frame.timestamp);
    if (raw.abstained || raw.status !== 'recognized') {
      this.unknownStreak += 1;
      if (this.unknownStreak >= 3) {
        this.stableLabel = 'unknown';
        this.stableConfidence = raw.confidence;
      }
      return {
        ...raw,
        label: this.stableLabel,
        status: this.stableLabel === 'unknown' ? 'low-confidence' : raw.status,
        confidence: this.stableLabel === 'unknown' ? raw.confidence : this.stableConfidence,
      };
    }

    this.unknownStreak = 0;
    const votedLabel = this.vote.push(raw.label);
    if (votedLabel === this.lastCandidate) {
      this.candidateStreak += 1;
    } else {
      this.lastCandidate = votedLabel;
      this.candidateStreak = 1;
    }

    const maySwitch = this.stableLabel === 'unknown' || this.candidateStreak >= 2 || raw.confidence > this.stableConfidence + 0.12;
    if (maySwitch) {
      this.stableLabel = votedLabel;
      this.stableConfidence = raw.confidence;
    }

    return {
      ...raw,
      label: this.stableLabel,
      confidence: this.stableConfidence,
    };
  }

  public reset(): void {
    this.frames.length = 0;
    this.vote.clear();
    this.stableLabel = 'unknown';
    this.stableConfidence = 0;
    this.unknownStreak = 0;
    this.candidateStreak = 0;
    this.lastCandidate = 'unknown';
  }

  public get frameCount(): number {
    return this.frames.length;
  }
}
