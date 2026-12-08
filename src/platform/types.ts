export type DetectionStatus = 'Off' | 'Starting' | 'Active' | 'Error';

export type CameraErrorCode =
  | 'PERMISSION_DENIED'
  | 'NO_CAMERA'
  | 'CAMERA_BUSY'
  | 'DEVICE_REMOVED'
  | 'OFFSCREEN_FAILED'
  | 'MODEL_FAILED'
  | 'UNKNOWN';

export interface CameraMetrics {
  fps: number;
  width: number;
  height: number;
  trackLabel: string;
  frameCount: number;
  isThrottled: boolean;
  lastFrameTimestamp: number;
  /** Hands found in the most recent processed frame. */
  handsDetected: number;
  /** Average Hand Landmarker inference time over the last second (ms). */
  inferenceMs: number;
  /** MediaPipe delegate in use, or null if the model is not loaded. */
  delegate: 'GPU' | 'CPU' | null;
}

export interface MeetingStatus {
  isInMeeting: boolean;
  meetingUrl?: string;
}

/**
 * Interface for interacting with the Google Meet page.
 * Implementations handle page detection and overlay mounting.
 */
export interface MeetingAdapter {
  isMeetingPage(url: string): boolean;
  findVideoContainer(): HTMLElement | null;
  mountOverlay(container: HTMLElement): void;
  unmountOverlay(): void;
  observeMeetingState(callback: (status: MeetingStatus) => void): () => void;
}

/**
 * Interface for the vision host running hand detection.
 * Implementations manage the offscreen document and ML/camera loop.
 */
export interface VisionHost {
  start(): Promise<void>;
  stop(): Promise<void>;
  getStatus(): Promise<DetectionStatus>;
  getMetrics(): Promise<CameraMetrics | null>;
  onStatusChange(
    callback: (status: DetectionStatus, error?: string, errorCode?: CameraErrorCode) => void,
  ): () => void;
  onWaveTriggered(callback: () => void): () => void;
  onMetricsUpdate(callback: (metrics: CameraMetrics) => void): () => void;
}

/**
 * Interface for the camera permission acquisition flow.
 * Camera permission must be requested via a visible extension page
 * opened in a standard tab before offscreen document can access it.
 */
export interface CameraPermissionFlow {
  hasCameraPermission(): Promise<boolean>;
  requestCameraPermission(): Promise<boolean>;
}
