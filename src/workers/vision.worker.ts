import {
  FilesetResolver,
  HandLandmarker,
  PoseLandmarker,
  type HandLandmarkerResult,
  type PoseLandmarkerResult,
} from '@mediapipe/tasks-vision';
import type { Landmark } from '../core/types';
import type { WorkerRequest, WorkerResponse, WorkerVisionFrame } from '../vision/workerProtocol';

let poseLandmarker: PoseLandmarker | null = null;
let handLandmarker: HandLandmarker | null = null;
let lastVideoTimestamp = -1;

interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
}

const workerScope = self as unknown as WorkerScope;

function mapLandmarks(landmarks: readonly { x: number; y: number; z: number; visibility?: number; presence?: number }[]): Landmark[] {
  return landmarks.map((point) => ({
    x: point.x,
    y: point.y,
    z: point.z,
    visibility: point.visibility ?? point.presence ?? 1,
    presence: point.presence,
  }));
}

function confidence(landmarks: readonly Landmark[]): number {
  if (landmarks.length === 0) return 0;
  let total = 0;
  for (const point of landmarks) total += point.visibility;
  return total / landmarks.length;
}

async function createLandmarkers(wasmBasePath: string, poseModelPath: string, handModelPath: string): Promise<'gpu' | 'cpu'> {
  const vision = await FilesetResolver.forVisionTasks(wasmBasePath);
  try {
    poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: poseModelPath, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    handLandmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: handModelPath, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.45,
      minHandPresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    });
    return 'gpu';
  } catch (gpuError) {
    poseLandmarker?.close();
    handLandmarker?.close();
    poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: poseModelPath, delegate: 'CPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    handLandmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: handModelPath, delegate: 'CPU' },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.45,
      minHandPresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    });
    void gpuError;
    return 'cpu';
  }
}

function firstHand(result: HandLandmarkerResult, handedness: 'Left' | 'Right'): Landmark[] {
  const handIndex = result.handedness.findIndex((entry) => entry[0]?.categoryName === handedness);
  return handIndex >= 0 ? mapLandmarks(result.landmarks[handIndex] ?? []) : [];
}

function detect(bitmap: ImageBitmap, timestamp: number): WorkerVisionFrame {
  if (!poseLandmarker || !handLandmarker) throw new Error('Los landmarkers aún no están listos.');
  const safeTimestamp = Math.max(timestamp, lastVideoTimestamp + 0.01);
  const poseResult: PoseLandmarkerResult = poseLandmarker.detectForVideo(bitmap, safeTimestamp);
  const handResult: HandLandmarkerResult = handLandmarker.detectForVideo(bitmap, safeTimestamp);
  lastVideoTimestamp = safeTimestamp;
  const poseLandmarks = mapLandmarks(poseResult.landmarks[0] ?? []);
  const leftHandLandmarks = firstHand(handResult, 'Left');
  const rightHandLandmarks = firstHand(handResult, 'Right');
  return {
    timestamp,
    width: bitmap.width,
    height: bitmap.height,
    poseLandmarks,
    leftHandLandmarks,
    rightHandLandmarks,
    poseConfidence: confidence(poseLandmarks),
    handConfidence: (confidence(leftHandLandmarks) + confidence(rightHandLandmarks)) / 2,
  };
}

workerScope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    if (request.type === 'init') {
      const backend = await createLandmarkers(request.wasmBasePath, request.poseModelPath, request.handModelPath);
      workerScope.postMessage({ type: 'ready', backend } satisfies WorkerResponse);
    } else if (request.type === 'frame') {
      const startedAt = performance.now();
      const frame = detect(request.bitmap, request.timestamp);
      request.bitmap.close();
      workerScope.postMessage({ type: 'result', frame, latencyMs: performance.now() - startedAt } satisfies WorkerResponse);
    } else if (request.type === 'dispose') {
      poseLandmarker?.close();
      handLandmarker?.close();
      poseLandmarker = null;
      handLandmarker = null;
      lastVideoTimestamp = -1;
    }
  } catch (error) {
    if (request.type === 'frame') request.bitmap.close();
    workerScope.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
      recoverable: request.type === 'frame',
    } satisfies WorkerResponse);
  }
};
