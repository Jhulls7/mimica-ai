export type AppState =
  | 'loading'
  | 'cameraPermission'
  | 'calibration'
  | 'ready'
  | 'active'
  | 'paused'
  | 'degradedTracking'
  | 'results'
  | 'error';

export type ProductStatus =
  | 'collecting'
  | 'reviewing'
  | 'training'
  | 'ready'
  | 'recognizing'
  | 'unknown'
  | 'low-confidence'
  | 'error';

export type SourceMode = 'camera' | 'replay';

export interface Landmark {
  x: number;
  y: number;
  z: number;
  visibility: number;
  presence?: number;
}

export interface VisionFrame {
  timestamp: number;
  width: number;
  height: number;
  poseLandmarks: Landmark[];
  leftHandLandmarks: Landmark[];
  rightHandLandmarks: Landmark[];
  poseConfidence: number;
  handConfidence: number;
  source: SourceMode;
}

export interface FeatureFrame {
  timestamp: number;
  values: number[];
  confidence: number;
  valid: boolean;
}

export interface RecordedExample {
  id: string;
  label: string;
  createdAt: string;
  durationMs: number;
  source: SourceMode;
  frames: FeatureFrame[];
  quality: number;
  derivedFrom?: string;
}

export interface ClassScore {
  label: string;
  score: number;
}

export type PredictionStatus = 'recognized' | 'unknown' | 'low-confidence' | 'warming-up';

export interface Prediction {
  label: string;
  confidence: number;
  status: PredictionStatus;
  abstained: boolean;
  topK: ClassScore[];
  timestamp: number;
}

export interface SplitDataset {
  train: RecordedExample[];
  validation: RecordedExample[];
  test: RecordedExample[];
}

export interface PerClassMetric {
  label: string;
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

export interface MetricsReport {
  labels: string[];
  accuracy: number;
  macroF1: number;
  total: number;
  correct: number;
  confusionMatrix: number[][];
  perClass: PerClassMetric[];
  problematicExamples: Array<{
    id: string;
    expected: string;
    predicted: string;
    confidence: number;
  }>;
}

export interface TrainingReport {
  modelType: 'centroid-knn';
  trainedAt: string;
  seed: string;
  labels: string[];
  sampleCounts: {
    total: number;
    train: number;
    validation: number;
    test: number;
  };
  metrics: {
    validation: MetricsReport;
    test: MetricsReport;
  };
}

export interface ClassPrototype {
  label: string;
  centroid: number[];
  count: number;
}

export interface SerializedModel {
  modelType: 'centroid-knn';
  labels: string[];
  featureDimension: number;
  prototypes: ClassPrototype[];
  confidenceThreshold: number;
  trainedAt: string;
}

export interface TelemetrySnapshot {
  fps: number;
  inferenceLatencyMs: number;
  averageConfidence: number;
  framesProcessed: number;
  framesDropped: number;
  trackingQuality: 'good' | 'degraded' | 'lost';
}

export interface AppConfig {
  minConfidence: number;
  smoothing: number;
  mirror: boolean;
  resolution: '720p' | '480p';
  volume: number;
  soundEnabled: boolean;
  reducedMotion: boolean;
  inferenceFps: number;
  windowSize: number;
  confidenceThreshold: number;
}

export interface AppEventMap {
  state: AppState;
  frame: VisionFrame;
  prediction: Prediction;
  telemetry: TelemetrySnapshot;
  error: string;
}
