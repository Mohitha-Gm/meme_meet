import { FilesetResolver, HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';

/**
 * Thin wrapper around MediaPipe Hand Landmarker (Tasks Vision, VIDEO mode).
 *
 * PRIVACY: frames are processed in memory only. Nothing here stores, uploads
 * or logs frames or landmarks. The WASM runtime and model are bundled with the
 * extension and loaded from chrome-extension:// URLs (no remote code).
 *
 * Runs only in the offscreen document — never in the service worker.
 */

export interface HandFrame {
  /** 21 normalized landmarks per detected hand (x/y in [0,1] of the frame). */
  hands: NormalizedLandmark[][];
  /** "Left" / "Right" per hand (subject's hand; mirrored input inverts it). */
  handedness: string[];
  /** Monotonic timestamp (ms) passed to detectForVideo. */
  timestampMs: number;
}

export type Delegate = 'GPU' | 'CPU';

export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private lastTimestamp = -1;
  delegate: Delegate | null = null;

  /**
   * @param wasmBaseUrl folder containing vision_wasm_internal.{js,wasm}
   * @param modelUrl    URL of hand_landmarker.task
   */
  async init(wasmBaseUrl: string, modelUrl: string): Promise<void> {
    if (this.landmarker) return;
    const fileset = await FilesetResolver.forVisionTasks(wasmBaseUrl);

    const create = (delegate: Delegate) =>
      HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: modelUrl, delegate },
        runningMode: 'VIDEO',
        numHands: 1, // a wave needs one hand; halves inference cost
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });

    // Prefer GPU (WebGL); fall back to CPU if unavailable in this context.
    try {
      this.landmarker = await create('GPU');
      this.delegate = 'GPU';
    } catch (gpuErr) {
      console.warn('[MemeMeet HandTracker] GPU delegate unavailable, using CPU:', gpuErr);
      this.landmarker = await create('CPU');
      this.delegate = 'CPU';
    }
  }

  get ready(): boolean {
    return this.landmarker !== null;
  }

  /** Synchronous inference on the current video frame. */
  detect(video: HTMLVideoElement, nowMs: number): HandFrame | null {
    if (!this.landmarker || video.readyState < 2) return null;
    // detectForVideo requires strictly increasing timestamps.
    const ts = nowMs > this.lastTimestamp ? nowMs : this.lastTimestamp + 1;
    this.lastTimestamp = ts;

    const result = this.landmarker.detectForVideo(video, ts);
    return {
      hands: result.landmarks,
      handedness: result.handedness.map((h) => h[0]?.categoryName ?? 'Unknown'),
      timestampMs: ts,
    };
  }

  close(): void {
    try {
      this.landmarker?.close();
    } catch {
      // already closed
    }
    this.landmarker = null;
    this.delegate = null;
    this.lastTimestamp = -1;
  }
}
