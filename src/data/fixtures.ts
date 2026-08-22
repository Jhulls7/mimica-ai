import { ACTION_LABELS, SUPPORTED_ACTIONS, type SupportedAction } from '../core/config';
import type { Landmark, RecordedExample, VisionFrame } from '../core/types';
import { FeatureExtractor } from './FeatureExtractor';
import { clamp, mean, seededRandom } from '../utils/math';

function landmark(x: number, y: number, z = 0, visibility = 0.97): Landmark {
  return { x, y, z, visibility, presence: visibility };
}

function createPose(): Landmark[] {
  const pose = Array.from({ length: 33 }, () => landmark(0.5, 0.5, 0, 0));
  const set = (index: number, x: number, y: number, z = 0): void => {
    pose[index] = landmark(x, y, z);
  };
  set(0, 0.5, 0.16);
  set(11, 0.4, 0.36);
  set(12, 0.6, 0.36);
  set(13, 0.34, 0.48);
  set(14, 0.66, 0.48);
  set(15, 0.29, 0.6);
  set(16, 0.71, 0.6);
  set(23, 0.43, 0.65);
  set(24, 0.57, 0.65);
  set(25, 0.42, 0.82);
  set(26, 0.58, 0.82);
  set(27, 0.4, 0.98);
  set(28, 0.6, 0.98);
  return pose;
}

function createHand(centerX: number, centerY: number): Landmark[] {
  const hand = Array.from({ length: 21 }, () => landmark(centerX, centerY, 0, 0.94));
  const fingers = [
    [0, 0],
    [-0.035, -0.045],
    [-0.01, -0.09],
    [0.01, -0.105],
    [0.03, -0.075],
  ];
  hand[0] = landmark(centerX, centerY, 0, 0.96);
  for (let finger = 0; finger < fingers.length; finger += 1) {
    const [offsetX, offsetY] = fingers[finger];
    for (let joint = 1; joint <= 4; joint += 1) {
      const index = finger * 4 + joint;
      const spread = (finger - 2) * 0.012 * joint;
      hand[index] = landmark(centerX + offsetX * (joint / 4) + spread, centerY + offsetY * (joint / 4), 0, 0.94);
    }
  }
  return hand;
}

export function createDemoLandmarkFrames(
  action: SupportedAction | 'unknown',
  length = 90,
  variation = 0,
): VisionFrame[] {
  const frames: VisionFrame[] = [];
  const random = seededRandom(`${action}:${variation}`);
  for (let index = 0; index < length; index += 1) {
    const phase = index / Math.max(1, length - 1);
    const oscillation = Math.sin(phase * Math.PI * 2);
    const jitter = (random() - 0.5) * 0.012;
    const pose = createPose();
    const leftHand = createHand(0.29, 0.6);
    const rightHand = createHand(0.71, 0.6);

    switch (action) {
      case 'wave': {
        const handX = 0.72 + Math.sin(phase * Math.PI * 6 + variation) * 0.12;
        const handY = 0.26 + Math.sin(phase * Math.PI * 2) * 0.025;
        pose[14] = landmark(0.68, 0.42);
        pose[16] = landmark(handX, handY);
        rightHand.splice(0, rightHand.length, ...createHand(handX, handY));
        break;
      }
      case 'jump': {
        const lift = Math.max(0, Math.sin(phase * Math.PI * 2)) * 0.1;
        for (const index of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
          pose[index].y -= lift;
        }
        pose[27].y += lift * 0.45;
        pose[28].y += lift * 0.45;
        break;
      }
      case 'hands-up': {
        pose[13] = landmark(0.34, 0.28);
        pose[14] = landmark(0.66, 0.28);
        pose[15] = landmark(0.34, 0.13);
        pose[16] = landmark(0.66, 0.13);
        leftHand.splice(0, leftHand.length, ...createHand(0.34, 0.13));
        rightHand.splice(0, rightHand.length, ...createHand(0.66, 0.13));
        break;
      }
      case 'circle': {
        const handX = 0.68 + Math.cos(phase * Math.PI * 2) * 0.14;
        const handY = 0.42 + Math.sin(phase * Math.PI * 2) * 0.14;
        pose[14] = landmark((0.66 + handX) / 2, (0.48 + handY) / 2);
        pose[16] = landmark(handX, handY);
        rightHand.splice(0, rightHand.length, ...createHand(handX, handY));
        break;
      }
      case 'clap': {
        const separation = 0.09 + Math.abs(Math.sin(phase * Math.PI * 4)) * 0.12;
        pose[15] = landmark(0.5 - separation, 0.42);
        pose[16] = landmark(0.5 + separation, 0.42);
        leftHand.splice(0, leftHand.length, ...createHand(0.5 - separation, 0.42));
        rightHand.splice(0, rightHand.length, ...createHand(0.5 + separation, 0.42));
        break;
      }
      default: {
        pose[15] = landmark(0.24 + phase * 0.4, 0.25 + oscillation * 0.2);
        pose[16] = landmark(0.76 - phase * 0.25, 0.55 - oscillation * 0.2);
        leftHand.splice(0, leftHand.length, ...createHand(pose[15].x, pose[15].y));
        rightHand.splice(0, rightHand.length, ...createHand(pose[16].x, pose[16].y));
        break;
      }
    }

    for (const point of pose) {
      point.x = clamp(point.x + jitter, 0.03, 0.97);
      point.y = clamp(point.y + jitter * 0.5, 0.03, 0.99);
    }
    frames.push({
      timestamp: index * 33.333,
      width: 1280,
      height: 720,
      poseLandmarks: pose,
      leftHandLandmarks: leftHand,
      rightHandLandmarks: rightHand,
      poseConfidence: 0.92 - Math.abs(jitter) * 2,
      handConfidence: 0.88 - Math.abs(jitter),
      source: 'replay',
    });
  }
  return frames;
}

export function createDemoExamples(extractor = new FeatureExtractor(), examplesPerAction = 4): RecordedExample[] {
  const examples: RecordedExample[] = [];
  for (const action of SUPPORTED_ACTIONS) {
    for (let variant = 0; variant < examplesPerAction; variant += 1) {
      const rawFrames = createDemoLandmarkFrames(action, 90, variant * 0.7);
      const frames = rawFrames.map((frame) => extractor.extractFrame(frame));
      examples.push({
        id: `demo-${action}-${variant + 1}`,
        label: ACTION_LABELS[action],
        createdAt: `2026-01-${String(variant + 1).padStart(2, '0')}T12:00:00.000Z`,
        durationMs: 3000,
        source: 'replay',
        frames,
        quality: mean(frames.map((frame) => frame.confidence)),
      });
    }
  }
  return examples;
}
