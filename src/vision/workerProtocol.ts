import type { Landmark } from '../core/types';

export interface WorkerVisionFrame {
  timestamp: number;
  width: number;
  height: number;
  poseLandmarks: Landmark[];
  leftHandLandmarks: Landmark[];
  rightHandLandmarks: Landmark[];
  poseConfidence: number;
  handConfidence: number;
}

export type WorkerRequest =
  | {
      type: 'init';
      wasmBasePath: string;
      poseModelPath: string;
      handModelPath: string;
    }
  | { type: 'frame'; timestamp: number; bitmap: ImageBitmap }
  | { type: 'dispose' };

export type WorkerResponse =
  | { type: 'ready'; backend: 'gpu' | 'cpu' }
  | { type: 'result'; frame: WorkerVisionFrame; latencyMs: number }
  | { type: 'error'; message: string; recoverable: boolean };
