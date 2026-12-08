import type { CameraErrorCode, CameraMetrics, DetectionStatus, VisionHost } from '../types';
import {
  isCameraMetricsMessage,
  isFromExtensionPage,
  isStatusUpdateMessage,
  MESSAGE_TYPES,
} from '../../utils/messages';

type StatusListener = (status: DetectionStatus, error?: string, errorCode?: CameraErrorCode) => void;

const OFFSCREEN_PATH = '/offscreen.html';

/**
 * Chrome-specific implementation of VisionHost.
 * Uses chrome.offscreen with reasons: ['USER_MEDIA'].
 * Checks offscreen existence via chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] }).
 * Serializes concurrent offscreen creation with a mutex promise lock.
 *
 * Permission gating is the caller's responsibility (see background.ts).
 */
export class ChromeVisionHost implements VisionHost {
  private status: DetectionStatus = 'Off';
  private static creatingLock: Promise<void> | null = null;
  private statusListeners: StatusListener[] = [];
  private metricsListeners: Array<(metrics: CameraMetrics) => void> = [];

  constructor() {
    // Listen for runtime broadcasts from the offscreen document only.
    const offscreenUrl = chrome.runtime.getURL(OFFSCREEN_PATH);
    chrome.runtime.onMessage.addListener((msg, sender) => {
      if (!isFromExtensionPage(sender) || !sender.url?.startsWith(offscreenUrl)) {
        return false;
      }
      if (isStatusUpdateMessage(msg)) {
        this.setStatus(msg.status, msg.error, msg.errorCode);
      } else if (isCameraMetricsMessage(msg)) {
        this.metricsListeners.forEach((fn) => fn(msg.metrics));
      }
      return false;
    });
  }

  private async hasOffscreenDoc(): Promise<boolean> {
    try {
      const contexts = await chrome.runtime.getContexts({
        contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
      });
      return contexts.length > 0;
    } catch {
      return false;
    }
  }

  private async ensureOffscreenDoc(): Promise<void> {
    if (await this.hasOffscreenDoc()) {
      return;
    }

    if (ChromeVisionHost.creatingLock) {
      return ChromeVisionHost.creatingLock;
    }

    ChromeVisionHost.creatingLock = chrome.offscreen
      .createDocument({
        url: chrome.runtime.getURL(OFFSCREEN_PATH),
        reasons: [chrome.offscreen.Reason.USER_MEDIA],
        justification: 'Camera capture for local hand gesture detection',
      })
      .finally(() => {
        ChromeVisionHost.creatingLock = null;
      });

    return ChromeVisionHost.creatingLock;
  }

  async start(): Promise<void> {
    this.setStatus('Starting');

    try {
      await this.ensureOffscreenDoc();
      const res: unknown = await chrome.runtime.sendMessage({ type: MESSAGE_TYPES.START_CAMERA });
      const ok = typeof res === 'object' && res !== null && (res as { success?: unknown }).success === true;
      if (!ok) {
        const r = (res ?? {}) as { error?: unknown; code?: unknown };
        const error = typeof r.error === 'string' ? r.error : 'Failed to start camera';
        const code = typeof r.code === 'string' ? (r.code as CameraErrorCode) : 'UNKNOWN';
        this.setStatus('Error', error, code);
        // Do not leave an idle offscreen document around after a failed start.
        await this.closeOffscreen();
        throw new Error(error);
      }
      this.setStatus('Active');
    } catch (err: unknown) {
      if (this.status !== 'Error') {
        const msg = err instanceof Error ? err.message : String(err);
        this.setStatus('Error', msg, 'OFFSCREEN_FAILED');
        await this.closeOffscreen();
      }
      throw err;
    }
  }

  async stop(): Promise<void> {
    await this.closeOffscreen();
    this.setStatus('Off');
  }

  /** Tells offscreen to stop all camera tracks, then closes the document. */
  private async closeOffscreen(): Promise<void> {
    if (!(await this.hasOffscreenDoc())) return;
    try {
      await chrome.runtime.sendMessage({ type: MESSAGE_TYPES.STOP_CAMERA });
    } catch {
      // Offscreen might already be closing
    }
    try {
      // Closing the document also releases any remaining tracks.
      await chrome.offscreen.closeDocument();
    } catch (err) {
      console.warn('[MemeMeet VisionHost] Error closing offscreen document:', err);
    }
  }

  async getStatus(): Promise<DetectionStatus> {
    return this.status;
  }

  async getMetrics(): Promise<CameraMetrics | null> {
    const res = await chrome.storage.session.get(['cameraMetrics']);
    return (res.cameraMetrics as CameraMetrics) || null;
  }

  onStatusChange(callback: StatusListener): () => void {
    this.statusListeners.push(callback);
    return () => {
      this.statusListeners = this.statusListeners.filter((cb) => cb !== callback);
    };
  }

  onWaveTriggered(_callback: () => void): () => void {
    // MediaPipe wave trigger hooks to be added in Stage 5/6
    return () => {};
  }

  onMetricsUpdate(callback: (metrics: CameraMetrics) => void): () => void {
    this.metricsListeners.push(callback);
    return () => {
      this.metricsListeners = this.metricsListeners.filter((cb) => cb !== callback);
    };
  }

  private setStatus(status: DetectionStatus, error?: string, errorCode?: CameraErrorCode) {
    this.status = status;
    this.statusListeners.forEach((fn) => fn(status, error, errorCode));
  }
}
