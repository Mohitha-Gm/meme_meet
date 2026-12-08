import type { CameraPermissionFlow } from '../types';

export class ChromeCameraPermissionFlow implements CameraPermissionFlow {
  async hasCameraPermission(): Promise<boolean> {
    try {
      // 1. Check navigator.permissions API if available in extension context
      if (navigator.permissions && navigator.permissions.query) {
        const queryStatus = await navigator.permissions.query({
          name: 'camera' as PermissionName,
        });
        if (queryStatus.state === 'granted') {
          return true;
        }
        if (queryStatus.state === 'denied') {
          return false;
        }
      }
    } catch {
      // Fallback to storage check below
    }

    // 2. Check extension persisted flag
    const stored = await chrome.storage.local.get(['cameraPermissionGranted']);
    return Boolean(stored.cameraPermissionGranted);
  }

  async requestCameraPermission(): Promise<boolean> {
    const alreadyGranted = await this.hasCameraPermission();
    if (alreadyGranted) {
      return true;
    }

    // Offscreen documents and popups cannot reliably show Chrome's camera prompt.
    // Open the dedicated visible unlisted permission page in a standard tab.
    const permissionUrl = chrome.runtime.getURL('/permission.html');
    await chrome.tabs.create({
      url: permissionUrl,
      active: true,
    });

    return false;
  }
}
