import { FeatureExtractor } from '../data/FeatureExtractor';
import { clamp, seededRandom } from '../utils/math';
import type { ClassScore, FeatureFrame, Prediction, RecordedExample } from '../core/types';

export interface MLPOptions {
  windowSize: number;
  hiddenSize?: number;
  epochs?: number;
  learningRate?: number;
  confidenceThreshold: number;
}

export interface MLPTrainingReport {
  modelType: 'mlp';
  labels: string[];
  epochs: number;
  finalLoss: number;
  trainedAt: string;
}

export interface SerializedMLPModel {
  modelType: 'mlp';
  labels: string[];
  inputSize: number;
  hiddenSize: number;
  weightsInputHidden: number[];
  biasHidden: number[];
  weightsHiddenOutput: number[];
  biasOutput: number[];
  confidenceThreshold: number;
  trainedAt: string;
}

interface ForwardPass {
  hidden: number[];
  probabilities: number[];
}

/**
 * Small, dependency-free MLP for experiments with the same feature contract
 * as the centroid baseline. It is intentionally kept separate from the
 * production default so training cost and accuracy can be compared honestly.
 */
export class MLPClassifier {
  private labels: string[] = [];
  private inputSize = 0;
  private hiddenSize: number;
  private weightsInputHidden: number[] = [];
  private biasHidden: number[] = [];
  private weightsHiddenOutput: number[] = [];
  private biasOutput: number[] = [];
  private trainedAt = '';

  public constructor(
    private readonly extractor: FeatureExtractor,
    private readonly options: MLPOptions,
  ) {
    this.hiddenSize = options.hiddenSize ?? 24;
  }

  public get isReady(): boolean {
    return this.labels.length > 0 && this.weightsInputHidden.length > 0;
  }

  public train(examples: readonly RecordedExample[], seed = 'mimica-ai-mlp-v1'): MLPTrainingReport {
    if (examples.length === 0) throw new Error('El MLP necesita ejemplos para entrenar.');
    this.labels = [...new Set(examples.map((example) => example.label))].sort((a, b) => a.localeCompare(b));
    const labelToIndex = new Map(this.labels.map((label, index) => [label, index]));
    const samples = examples.map((example) => ({
      input: this.extractor.extractWindowVector(example.frames, this.options.windowSize),
      target: labelToIndex.get(example.label) ?? 0,
    }));
    this.inputSize = samples[0].input.length;
    this.initialize(seed);
    const epochs = this.options.epochs ?? 35;
    const learningRate = this.options.learningRate ?? 0.025;
    let finalLoss = 0;

    for (let epoch = 0; epoch < epochs; epoch += 1) {
      let loss = 0;
      for (const sample of samples) {
        const pass = this.forward(sample.input);
        const outputGradient = [...pass.probabilities];
        const probability = Math.max(1e-8, outputGradient[sample.target] ?? 1e-8);
        loss -= Math.log(probability);
        outputGradient[sample.target] -= 1;
        const hiddenGradient = new Array<number>(this.hiddenSize).fill(0);
        for (let hidden = 0; hidden < this.hiddenSize; hidden += 1) {
          let gradient = 0;
          for (let output = 0; output < this.labels.length; output += 1) {
            gradient += (outputGradient[output] ?? 0) * (this.weightsHiddenOutput[output * this.hiddenSize + hidden] ?? 0);
          }
          hiddenGradient[hidden] = gradient * (1 - (pass.hidden[hidden] ?? 0) ** 2);
        }
        for (let output = 0; output < this.labels.length; output += 1) {
          const gradient = outputGradient[output] ?? 0;
          for (let hidden = 0; hidden < this.hiddenSize; hidden += 1) {
            const index = output * this.hiddenSize + hidden;
            this.weightsHiddenOutput[index] -= learningRate * gradient * (pass.hidden[hidden] ?? 0);
          }
          this.biasOutput[output] -= learningRate * gradient;
        }
        for (let hidden = 0; hidden < this.hiddenSize; hidden += 1) {
          const gradient = hiddenGradient[hidden] ?? 0;
          for (let input = 0; input < this.inputSize; input += 1) {
            const index = hidden * this.inputSize + input;
            this.weightsInputHidden[index] -= learningRate * gradient * (sample.input[input] ?? 0);
          }
          this.biasHidden[hidden] -= learningRate * gradient;
        }
      }
      finalLoss = loss / samples.length;
    }
    this.trainedAt = new Date().toISOString();
    return {
      modelType: 'mlp',
      labels: [...this.labels],
      epochs,
      finalLoss,
      trainedAt: this.trainedAt,
    };
  }

  public predict(frames: readonly FeatureFrame[], timestamp = performance.now()): Prediction {
    if (!this.isReady) {
      return { label: 'unknown', confidence: 0, status: 'unknown', abstained: true, topK: [], timestamp };
    }
    const pass = this.forward(this.extractor.extractWindowVector(frames, this.options.windowSize));
    const ranked: ClassScore[] = this.labels.map((label, index) => ({ label, score: pass.probabilities[index] ?? 0 })).sort((a, b) => b.score - a.score);
    const best = ranked[0] ?? { label: 'unknown', score: 0 };
    const second = ranked[1]?.score ?? 0;
    const margin = best.score - second;
    const abstained = best.score < this.options.confidenceThreshold || margin < 0.04;
    return {
      label: abstained ? 'unknown' : best.label,
      confidence: clamp(best.score, 0, 0.995),
      status: abstained ? 'low-confidence' : 'recognized',
      abstained,
      topK: ranked.slice(0, 3),
      timestamp,
    };
  }

  public toJSON(): SerializedMLPModel {
    return {
      modelType: 'mlp',
      labels: [...this.labels],
      inputSize: this.inputSize,
      hiddenSize: this.hiddenSize,
      weightsInputHidden: [...this.weightsInputHidden],
      biasHidden: [...this.biasHidden],
      weightsHiddenOutput: [...this.weightsHiddenOutput],
      biasOutput: [...this.biasOutput],
      confidenceThreshold: this.options.confidenceThreshold,
      trainedAt: this.trainedAt,
    };
  }

  public restore(model: SerializedMLPModel): void {
    if (model.modelType !== 'mlp') throw new Error('Modelo MLP incompatible.');
    this.labels = [...model.labels];
    this.inputSize = model.inputSize;
    this.hiddenSize = model.hiddenSize;
    this.weightsInputHidden = [...model.weightsInputHidden];
    this.biasHidden = [...model.biasHidden];
    this.weightsHiddenOutput = [...model.weightsHiddenOutput];
    this.biasOutput = [...model.biasOutput];
    this.trainedAt = model.trainedAt;
  }

  private initialize(seed: string): void {
    const random = seededRandom(seed);
    const scale = Math.sqrt(2 / Math.max(1, this.inputSize));
    this.weightsInputHidden = Array.from({ length: this.hiddenSize * this.inputSize }, () => (random() * 2 - 1) * scale);
    this.biasHidden = new Array<number>(this.hiddenSize).fill(0);
    this.weightsHiddenOutput = Array.from({ length: this.labels.length * this.hiddenSize }, () => (random() * 2 - 1) * Math.sqrt(2 / Math.max(1, this.hiddenSize)));
    this.biasOutput = new Array<number>(this.labels.length).fill(0);
  }

  private forward(input: readonly number[]): ForwardPass {
    const hidden = new Array<number>(this.hiddenSize).fill(0);
    for (let hiddenIndex = 0; hiddenIndex < this.hiddenSize; hiddenIndex += 1) {
      let sum = this.biasHidden[hiddenIndex] ?? 0;
      for (let inputIndex = 0; inputIndex < this.inputSize; inputIndex += 1) {
        sum += (this.weightsInputHidden[hiddenIndex * this.inputSize + inputIndex] ?? 0) * (input[inputIndex] ?? 0);
      }
      hidden[hiddenIndex] = Math.tanh(sum);
    }
    const logits = new Array<number>(this.labels.length).fill(0);
    for (let output = 0; output < this.labels.length; output += 1) {
      let sum = this.biasOutput[output] ?? 0;
      for (let hiddenIndex = 0; hiddenIndex < this.hiddenSize; hiddenIndex += 1) {
        sum += (this.weightsHiddenOutput[output * this.hiddenSize + hiddenIndex] ?? 0) * hidden[hiddenIndex];
      }
      logits[output] = sum;
    }
    const maximum = Math.max(...logits);
    const exponentials = logits.map((logit) => Math.exp(logit - maximum));
    const total = exponentials.reduce((sum, value) => sum + value, 0);
    return { hidden, probabilities: exponentials.map((value) => value / Math.max(1e-8, total)) };
  }
}
