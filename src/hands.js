import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export async function loadHands() {
  const files = await FilesetResolver.forVisionTasks(new URL('wasm', location.href).href);
  const make = (delegate) => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: 'VIDEO',
    numHands: 2,
  });
  // GPU is much faster; some iOS / older GPUs refuse it, so fall back to CPU.
  try { return await make('GPU'); } catch { return make('CPU'); }
}
