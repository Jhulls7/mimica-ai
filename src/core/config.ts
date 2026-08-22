import type { AppConfig } from './types';

export const SUPPORTED_ACTIONS = ['wave', 'jump', 'hands-up', 'circle', 'clap'] as const;

export type SupportedAction = (typeof SUPPORTED_ACTIONS)[number];

export const ACTION_LABELS: Record<SupportedAction, string> = {
  wave: 'Saludar',
  jump: 'Saltar',
  'hands-up': 'Manos arriba',
  circle: 'Círculo',
  clap: 'Aplaudir',
};

export const DEFAULT_CONFIG: AppConfig = {
  minConfidence: 0.55,
  smoothing: 0.38,
  mirror: true,
  resolution: '720p',
  volume: 0.35,
  soundEnabled: true,
  reducedMotion: false,
  inferenceFps: 30,
  windowSize: 24,
  confidenceThreshold: 0.58,
};

export const MODEL_CONFIG = {
  local: {
    wasmBasePath: '/models/wasm',
    poseModelPath: '/models/pose_landmarker_lite.task',
    handModelPath: '/models/hand_landmarker.task',
  },
  remote: {
    wasmBasePath: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm',
    poseModelPath:
      'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
    handModelPath:
      'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  },
} as const;

export const STORAGE_KEYS = {
  config: 'mimica-ai.config.v1',
  dataset: 'mimica-ai.dataset.v1',
  model: 'mimica-ai.model.v1',
} as const;

export const APP_VERSION = '0.1.0';
