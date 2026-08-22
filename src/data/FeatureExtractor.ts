import { clamp, distance, mean, standardDeviation } from '../utils/math';
import type { FeatureFrame, Landmark, VisionFrame } from '../core/types';

export const BODY_LANDMARK_INDICES = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28] as const;
export const HAND_LANDMARK_INDICES = [0, 4, 8, 12, 16, 20] as const;
export const FRAME_FEATURE_DIMENSION = BODY_LANDMARK_INDICES.length * 4 + HAND_LANDMARK_INDICES.length * 4 * 2 + 2;
export const WINDOW_FEATURE_DIMENSION = FRAME_FEATURE_DIMENSION * 4 + 1;

const FALLBACK_LANDMARK: Landmark = { x: 0.5, y: 0.5, z: 0, visibility: 0 };

function getLandmark(landmarks: readonly Landmark[], index: number): Landmark {
  return landmarks[index] ?? FALLBACK_LANDMARK;
}

function appendNormalizedPoint(
  target: number[],
  landmark: Landmark,
  centerX: number,
  centerY: number,
  scale: number,
  confidenceMultiplier = 1,
): void {
  const confidence = clamp((landmark.visibility ?? 0) * confidenceMultiplier, 0, 1);
  target.push(
    clamp((landmark.x - centerX) / scale, -4, 4),
    clamp((landmark.y - centerY) / scale, -4, 4),
    clamp(landmark.z / scale, -4, 4),
    confidence,
  );
}

export class FeatureExtractor {
  public extractFrame(frame: VisionFrame): FeatureFrame {
    const pose = frame.poseLandmarks;
    const leftShoulder = getLandmark(pose, 11);
    const rightShoulder = getLandmark(pose, 12);
    const leftHip = getLandmark(pose, 23);
    const rightHip = getLandmark(pose, 24);
    const centerX = (leftHip.x + rightHip.x) * 0.5;
    const centerY = (leftHip.y + rightHip.y) * 0.5;
    const shoulderWidth = distance([leftShoulder.x, leftShoulder.y], [rightShoulder.x, rightShoulder.y]);
    const hipWidth = distance([leftHip.x, leftHip.y], [rightHip.x, rightHip.y]);
    const torsoHeight = distance([centerX, centerY], [(leftShoulder.x + rightShoulder.x) * 0.5, (leftShoulder.y + rightShoulder.y) * 0.5]);
    const scale = Math.max(0.08, (shoulderWidth + hipWidth + torsoHeight) / 3);
    const values: number[] = [];

    for (const index of BODY_LANDMARK_INDICES) {
      appendNormalizedPoint(values, getLandmark(pose, index), centerX, centerY, scale, frame.poseConfidence);
    }
    for (const index of HAND_LANDMARK_INDICES) {
      appendNormalizedPoint(values, getLandmark(frame.leftHandLandmarks, index), centerX, centerY, scale, frame.handConfidence);
    }
    for (const index of HAND_LANDMARK_INDICES) {
      appendNormalizedPoint(values, getLandmark(frame.rightHandLandmarks, index), centerX, centerY, scale, frame.handConfidence);
    }
    values.push(clamp(frame.poseConfidence, 0, 1), clamp(frame.handConfidence, 0, 1));

    return {
      timestamp: frame.timestamp,
      values,
      confidence: clamp(frame.poseConfidence * 0.7 + frame.handConfidence * 0.3, 0, 1),
      valid: frame.poseConfidence > 0.05,
    };
  }

  public extractWindowVector(frames: readonly FeatureFrame[], windowSize: number): number[] {
    const validFrames = frames.filter((frame) => frame.valid).slice(-Math.max(1, windowSize));
    if (validFrames.length === 0) return new Array<number>(WINDOW_FEATURE_DIMENSION).fill(0);

    const dimension = validFrames[0].values.length;
    const result: number[] = new Array(dimension * 4 + 1).fill(0);
    const last = validFrames[validFrames.length - 1].values;
    const first = validFrames[0].values;

    for (let index = 0; index < dimension; index += 1) {
      const column: number[] = [];
      for (const frame of validFrames) column.push(frame.values[index] ?? 0);
      const average = mean(column);
      result[index] = average;
      result[dimension + index] = standardDeviation(column, average);
      result[dimension * 2 + index] = (last[index] ?? 0) - (first[index] ?? 0);
      result[dimension * 3 + index] = last[index] ?? 0;
    }
    result[dimension * 4] = validFrames.length / Math.max(1, windowSize);
    return result;
  }

  public quality(frames: readonly FeatureFrame[]): number {
    return mean(frames.filter((frame) => frame.valid).map((frame) => frame.confidence));
  }
}
