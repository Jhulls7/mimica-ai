import { clamp, distance } from '../utils/math';
import { FeatureExtractor } from '../data/FeatureExtractor';
import type {
  ClassPrototype,
  ClassScore,
  FeatureFrame,
  Prediction,
  RecordedExample,
  SerializedModel,
} from '../core/types';

export interface BaselineClassifierOptions {
  confidenceThreshold: number;
  windowSize: number;
}

interface RankedPrototype extends ClassPrototype {
  distance: number;
}

export class BaselineClassifier {
  private prototypes: ClassPrototype[] = [];
  private featureDimension = 0;
  private trainedAt = '';

  public constructor(
    private readonly extractor: FeatureExtractor,
    private readonly options: BaselineClassifierOptions,
  ) {}

  public get labels(): string[] {
    return this.prototypes.map((prototype) => prototype.label);
  }

  public get isReady(): boolean {
    return this.prototypes.length > 0;
  }

  public train(examples: readonly RecordedExample[]): void {
    const vectorsByLabel = new Map<string, number[][]>();
    for (const example of examples) {
      const vector = this.extractor.extractWindowVector(example.frames, this.options.windowSize);
      const vectors = vectorsByLabel.get(example.label) ?? [];
      vectors.push(vector);
      vectorsByLabel.set(example.label, vectors);
      this.featureDimension = vector.length;
    }

    this.prototypes = [];
    for (const [label, vectors] of vectorsByLabel) {
      const centroid = new Array<number>(this.featureDimension).fill(0);
      for (const vector of vectors) {
        for (let index = 0; index < centroid.length; index += 1) centroid[index] += vector[index] ?? 0;
      }
      for (let index = 0; index < centroid.length; index += 1) centroid[index] /= Math.max(1, vectors.length);
      this.prototypes.push({ label, centroid, count: vectors.length });
    }
    this.prototypes.sort((a, b) => a.label.localeCompare(b.label));
    this.trainedAt = new Date().toISOString();
  }

  public predict(frames: readonly FeatureFrame[], timestamp = performance.now()): Prediction {
    if (!this.isReady) {
      return {
        label: 'unknown',
        confidence: 0,
        status: 'unknown',
        abstained: true,
        topK: [],
        timestamp,
      };
    }

    const vector = this.extractor.extractWindowVector(frames, this.options.windowSize);
    const ranked: RankedPrototype[] = this.prototypes
      .map((prototype) => ({ ...prototype, distance: distance(vector, prototype.centroid) }))
      .sort((a, b) => a.distance - b.distance);
    const best = ranked[0];
    const second = ranked[1];
    const nearestScore = 1 / (1 + best.distance);
    const secondScore = second ? 1 / (1 + second.distance) : 0;
    const margin = second ? clamp((nearestScore - secondScore) / Math.max(0.08, nearestScore), 0, 1) : 1;
    const confidence = clamp(nearestScore * 0.72 + margin * 0.28, 0, 0.995);
    const topK: ClassScore[] = ranked.slice(0, 3).map((entry) => ({
      label: entry.label,
      score: clamp(1 / (1 + entry.distance), 0, 1),
    }));
    const abstained = confidence < this.options.confidenceThreshold || best.distance > 0.48;

    return {
      label: abstained ? 'unknown' : best.label,
      confidence,
      status: abstained ? 'low-confidence' : 'recognized',
      abstained,
      topK,
      timestamp,
    };
  }

  public toJSON(): SerializedModel {
    return {
      modelType: 'centroid-knn',
      labels: this.labels,
      featureDimension: this.featureDimension,
      prototypes: this.prototypes.map((prototype) => ({
        ...prototype,
        centroid: [...prototype.centroid],
      })),
      confidenceThreshold: this.options.confidenceThreshold,
      trainedAt: this.trainedAt,
    };
  }

  public restore(model: SerializedModel): void {
    if (model.modelType !== 'centroid-knn' || !Array.isArray(model.prototypes)) {
      throw new Error('Modelo incompatible.');
    }
    this.featureDimension = model.featureDimension;
    this.prototypes = model.prototypes.map((prototype) => ({
      label: prototype.label,
      count: prototype.count,
      centroid: [...prototype.centroid],
    }));
    this.trainedAt = model.trainedAt;
  }
}
