import type { CameraErrorCode, CameraMetrics } from '../../platform/types';
import {
  isFromExtensionPage,
  isStartCameraMessage,
  isStopCameraMessage,
  MESSAGE_TYPES,
} from '../../utils/messages';

/** Result of a camera start attempt, returned to the caller (VisionHost). */
type StartResult = { success: true } | { success: false; code: CameraErrorCode; error: string };

/**
 * PRIVACY & RESOURCE SAFETY:
 * The offscreen document runs the camera capture loop in Manifest V3.
 * - Video only (audio is strictly disabled: audio: false).
 * - Frames are processed entirely in memory; NEVER stored, uploaded, or logged.
 * - Every MediaStreamTrack is terminated on stop, error, disconnect, and beforeunload.
 */

let activeStream: MediaStream | null = null;
let rvfcHandle: number | null = null;
let rafHandle: number | null = null;
let fpsIntervalHandle: number | null = null;

// Measurement metrics
let totalFrames = 0;
let framesInCurrentSecond = 0;
let currentFps = 0;
let lastFrameTime = performance.now();
let isThrottled = false;

const videoElement = document.getElementById('webcam-feed') as HTMLVideoElement;

function stopAllTracks() {
  if (rvfcHandle !== null && 'cancelVideoFrameCallback' in videoElement) {
    videoElement.cancelVideoFrameCallback(rvfcHandle);
    rvfcHandle = null;
  }
  if (rafHandle !== null) {
    cancelAnimationFrame(rafHandle);
    rafHandle = null;
  }
  if (fpsIntervalHandle !== null) {
    clearInterval(fpsIntervalHandle);
    fpsIntervalHandle = null;
  }

  if (activeStream) {
    activeStream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch (err) {
        console.warn('[MemeMeet Offscreen] Error stopping track:', err);
      }
    });
    activeStream = null;
  }

  if (videoElement) {
    videoElement.srcObject = null;
    videoElement.pause();
  }

  // Reset counters
  framesInCurrentSecond = 0;
  currentFps = 0;
}

// Emergency cleanup on offscreen unload
window.addEventListener('beforeunload', () => {
  stopAllTracks();
});

function broadcastMetrics() {
  if (!activeStream || !videoElement) return;

  const track = activeStream.getVideoTracks()[0];
  const trackLabel = track?.label || 'Camera (Active)';

  const metrics: CameraMetrics = {
    fps: currentFps,
    width: videoElement.videoWidth || 640,
    height: videoElement.videoHeight || 480,
    trackLabel,
    frameCount: totalFrames,
    isThrottled,
    lastFrameTimestamp: lastFrameTime,
  };

  // Offscreen documents only have chrome.runtime (no chrome.storage); the
  // service worker persists metrics to storage.session on receipt.
  chrome.runtime.sendMessage({
    type: MESSAGE_TYPES.CAMERA_METRICS,
    metrics,
  }).catch(() => {
    // Expected when no popup is open
  });
}

function startFrameLoop() {
  framesInCurrentSecond = 0;
  totalFrames = 0;
  currentFps = 0;
  lastFrameTime = performance.now();

  // 1-second interval to compute rolling FPS
  fpsIntervalHandle = window.setInterval(() => {
    currentFps = framesInCurrentSecond;
    framesInCurrentSecond = 0;
    broadcastMetrics();
    // Reset throttle alert flag after reporting
    isThrottled = false;
  }, 1000);

  const onFrame = (now: DOMHighResTimeStamp) => {
    const delta = now - lastFrameTime;
    lastFrameTime = now;

    // Detect throttling if frame interval exceeds 200ms (~5 FPS or less)
    if (delta > 200 && totalFrames > 10) {
      isThrottled = true;
    }

    framesInCurrentSecond++;
    totalFrames++;

    // In Stage 4, hand landmark processing runs here

    // Schedule next frame
    if (activeStream) {
      if ('requestVideoFrameCallback' in videoElement) {
        rvfcHandle = videoElement.requestVideoFrameCallback(onFrame);
      } else {
        rafHandle = requestAnimationFrame(onFrame);
      }
    }
  };

  if ('requestVideoFrameCallback' in videoElement) {
    rvfcHandle = videoElement.requestVideoFrameCallback(onFrame);
  } else {
    rafHandle = requestAnimationFrame(onFrame);
  }
}

async function startCamera(): Promise<StartResult> {
  stopAllTracks();

  try {
    // Request video-only stream (audio: false is mandatory per project rules)
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30 },
      },
      audio: false,
    });

    activeStream = stream;
    videoElement.srcObject = stream;
    await videoElement.play();

    // Listen for hardware removal / track ended
    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.addEventListener('ended', () => {
        console.warn('[MemeMeet Offscreen] Camera track ended / device removed');
        stopAllTracks();
        sendCameraError('DEVICE_REMOVED', 'Webcam was disconnected or stopped by the OS');
      });
    }

    startFrameLoop();
    return { success: true };
  } catch (err: unknown) {
    stopAllTracks();
    const domError = err as DOMException;
    console.error('[MemeMeet Offscreen] getUserMedia failed:', domError);

    let code: CameraErrorCode = 'UNKNOWN';
    let message = domError.message || 'Failed to start camera';

    if (domError.name === 'NotAllowedError' || domError.name === 'PermissionDeniedError') {
      code = 'PERMISSION_DENIED';
      message = 'Camera permission is required. Open chrome://settings/content/camera to allow.';
    } else if (domError.name === 'NotFoundError' || domError.name === 'DevicesNotFoundError') {
      code = 'NO_CAMERA';
      message = 'No webcam was detected on this computer.';
    } else if (domError.name === 'NotReadableError' || domError.name === 'TrackStartError') {
      code = 'CAMERA_BUSY';
      message = 'Camera is in use by another application or Google Meet exclusive lock.';
    }

    return { success: false, code, error: message };
  }
}

/** Used for asynchronous failures after start (e.g. device unplugged). */
function sendCameraError(code: CameraErrorCode, message: string) {
  chrome.runtime.sendMessage({
    type: MESSAGE_TYPES.STATUS_UPDATE,
    status: 'Error',
    enabled: false,
    error: message,
    errorCode: code,
  }).catch(() => {});
}

// Runtime messaging listener
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Camera control is only accepted from this extension's own pages
  // (service worker), never from content scripts.
  if (!isFromExtensionPage(sender)) {
    return false;
  }

  if (isStartCameraMessage(message)) {
    startCamera().then(sendResponse);
    return true; // async
  }

  if (isStopCameraMessage(message)) {
    stopAllTracks();
    sendResponse({ success: true });
    return false;
  }

  return false;
});
