import { defineBackground } from 'wxt/sandbox';
import {
  isDismissMemeMessage,
  isFromExtensionPage,
  isGetStatusMessage,
  isSetEnabledMessage,
  isTriggerMemeMessage,
  isValidExtensionSender,
  MESSAGE_TYPES,
  type StatusResponse,
} from '../utils/messages';
import type { CameraErrorCode, CameraMetrics, DetectionStatus } from '../platform/types';
import { ChromeVisionHost } from '../platform/chrome/visionHost';
import { ChromeCameraPermissionFlow } from '../platform/chrome/cameraPermissionFlow';

/**
 * RESTART-SAFE MV3 SERVICE WORKER
 * Ephemeral background service worker that mirrors VisionHost state into
 * chrome.storage.session and manages the offscreen vision host lifecycle.
 * No video processing happens here.
 */

const MEET_URL_PATTERN = 'https://meet.google.com/*';
const SESSION_KEYS = ['visionStatus', 'visionError', 'visionErrorCode', 'cameraMetrics'] as const;

export default defineBackground(() => {
  const visionHost = new ChromeVisionHost();
  const permissionFlow = new ChromeCameraPermissionFlow();

  let currentStatus: DetectionStatus = 'Off';
  let currentError: string | undefined;
  let currentErrorCode: CameraErrorCode | undefined;
  let currentMetrics: CameraMetrics | undefined;

  // Restore state from chrome.storage.session on service worker wake
  chrome.storage.session.get([...SESSION_KEYS], (res) => {
    if (res.visionStatus) {
      currentStatus = res.visionStatus;
      currentError = res.visionError;
      currentErrorCode = res.visionErrorCode;
      currentMetrics = res.cameraMetrics;
    }
  });

  // VisionHost is the single source of truth for detection status.
  visionHost.onStatusChange((status, error, errorCode) => {
    currentStatus = status;
    currentError = error;
    currentErrorCode = errorCode;

    if (status === 'Off') {
      currentMetrics = undefined;
      chrome.storage.session.remove([...SESSION_KEYS]).catch(() => {});
    } else {
      chrome.storage.session
        .set({ visionStatus: status, visionError: error, visionErrorCode: errorCode })
        .catch(() => {});
    }

    broadcastToMeetTabs({
      type: MESSAGE_TYPES.STATUS_UPDATE,
      status,
      enabled: status === 'Active' || status === 'Starting',
      error,
      errorCode,
    });
  });

  visionHost.onMetricsUpdate((metrics) => {
    currentMetrics = metrics;
    chrome.storage.session.set({ cameraMetrics: metrics }).catch(() => {});
  });

  function broadcastToMeetTabs(message: unknown) {
    chrome.tabs.query({ url: MEET_URL_PATTERN }, (tabs) => {
      tabs.forEach((tab) => {
        if (tab.id) {
          chrome.tabs.sendMessage(tab.id, message).catch(() => {});
        }
      });
    });
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!isValidExtensionSender(sender)) {
      return false;
    }

    if (isGetStatusMessage(message)) {
      chrome.storage.local.get(['memeMeetEnabled'], (res) => {
        const response: StatusResponse = {
          status: currentStatus,
          enabled: Boolean(res.memeMeetEnabled),
          error: currentError,
          errorCode: currentErrorCode,
          metrics: currentMetrics,
        };
        sendResponse(response);
      });
      return true; // async
    }

    // Enabling/disabling the camera is only allowed from extension pages (popup),
    // never from content scripts running inside meet.google.com.
    if (isSetEnabledMessage(message) && isFromExtensionPage(sender)) {
      const nextEnabled = message.enabled;
      chrome.storage.local.set({ memeMeetEnabled: nextEnabled });

      if (nextEnabled) {
        permissionFlow.hasCameraPermission().then(async (granted) => {
          if (!granted) {
            await permissionFlow.requestCameraPermission();
            sendResponse({ success: false, error: 'Camera permission required. Opening setup page.' });
            return;
          }
          try {
            await visionHost.start();
            sendResponse({ success: true });
          } catch (err) {
            sendResponse({ success: false, error: err instanceof Error ? err.message : String(err) });
          }
        });
      } else {
        visionHost.stop().finally(() => sendResponse({ success: true }));
      }
      return true; // async
    }

    // Forward meme triggers (e.g. future keyboard shortcuts) to the active Meet tab
    if (isTriggerMemeMessage(message) || isDismissMemeMessage(message)) {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const activeTab = tabs[0];
        if (activeTab?.id && activeTab.url?.startsWith('https://meet.google.com/')) {
          chrome.tabs.sendMessage(activeTab.id, message, (resp) => {
            sendResponse(resp ?? { success: true });
          });
        } else {
          sendResponse({ success: false, error: 'Active tab is not Google Meet' });
        }
      });
      return true;
    }

    return false;
  });

  // Stop the camera when the user closes the last Meet tab
  chrome.tabs.onRemoved.addListener(() => {
    if (currentStatus === 'Off') return;
    chrome.tabs.query({ url: MEET_URL_PATTERN }, (tabs) => {
      if (tabs.length === 0) {
        chrome.storage.local.set({ memeMeetEnabled: false });
        visionHost.stop().catch(() => {});
      }
    });
  });
});
