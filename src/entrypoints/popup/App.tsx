import React, { useEffect, useState } from 'react';
import type { CameraErrorCode, CameraMetrics, DetectionStatus } from '../../platform/types';
import {
  isCameraMetricsMessage,
  isFromExtensionPage,
  isStatusUpdateMessage,
  MESSAGE_TYPES,
  type SetEnabledMessage,
  type StatusResponse,
  type TriggerMemeMessage,
} from '../../utils/messages';
import './style.css';

export const App: React.FC = () => {
  const [isMeetActive, setIsMeetActive] = useState<boolean>(false);
  const [meetTabId, setMeetTabId] = useState<number | null>(null);
  const [enabled, setEnabled] = useState<boolean>(false);
  const [status, setStatus] = useState<DetectionStatus>('Off');
  const [errorCode, setErrorCode] = useState<CameraErrorCode | undefined>();
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [metrics, setMetrics] = useState<CameraMetrics | null>(null);
  const [hasPermission, setHasPermission] = useState<boolean>(false);
  const [playSound, setPlaySound] = useState<boolean>(false);
  const [testFeedback, setTestFeedback] = useState<string | null>(null);

  const fetchStatus = () => {
    // 1. Check if active tab is Google Meet
    if (chrome?.tabs?.query) {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const currentTab = tabs[0];
        if (currentTab?.url && currentTab.url.startsWith('https://meet.google.com/')) {
          setIsMeetActive(true);
          setMeetTabId(currentTab.id ?? null);
        } else {
          setIsMeetActive(false);
          setMeetTabId(null);
        }
      });
    }

    // 2. Check camera permission flag and saved sound preference
    chrome.storage.local.get(['cameraPermissionGranted', 'memeMeetPlaySound'], (res) => {
      setHasPermission(Boolean(res.cameraPermissionGranted));
      setPlaySound(Boolean(res.memeMeetPlaySound));
    });

    // 3. Query background status
    if (chrome?.runtime?.sendMessage) {
      chrome.runtime.sendMessage(
        { type: MESSAGE_TYPES.GET_STATUS },
        (response: StatusResponse) => {
          if (!chrome.runtime.lastError && response) {
            setEnabled(response.enabled);
            setStatus(response.status);
            setErrorMessage(response.error);
            setErrorCode(response.errorCode);
            if (response.metrics) {
              setMetrics(response.metrics);
            }
          }
        },
      );
    }
  };

  useEffect(() => {
    fetchStatus();

    // 4. Poll live metrics every 1 second while popup is open if detection is Active
    const interval = setInterval(() => {
      chrome.storage.session.get(['cameraMetrics', 'visionStatus', 'visionError'], (res) => {
        if (res.cameraMetrics) {
          setMetrics(res.cameraMetrics as CameraMetrics);
        }
        if (res.visionStatus) {
          setStatus(res.visionStatus);
        }
        if (res.visionError !== undefined) {
          setErrorMessage(res.visionError);
        }
      });
    }, 1000);

    // 5. Message listener
    const messageListener = (msg: unknown, sender: chrome.runtime.MessageSender) => {
      if (!isFromExtensionPage(sender)) return;
      if (isStatusUpdateMessage(msg)) {
        setStatus(msg.status);
        setEnabled(msg.enabled);
        setErrorMessage(msg.error);
        setErrorCode(msg.errorCode);
        if (msg.metrics) setMetrics(msg.metrics);
      }
      if (isCameraMetricsMessage(msg)) {
        setMetrics(msg.metrics);
      }
    };

    chrome?.runtime?.onMessage?.addListener(messageListener);
    return () => {
      clearInterval(interval);
      chrome?.runtime?.onMessage?.removeListener(messageListener);
    };
  }, []);

  const handleToggle = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextEnabled = e.target.checked;
    setEnabled(nextEnabled);

    if (nextEnabled && !hasPermission) {
      // Permission not yet granted; open the dedicated onboarding tab
      openPermissionPage();
      setStatus('Starting');
      return;
    }

    setStatus(nextEnabled ? 'Starting' : 'Off');
    setErrorMessage(undefined);
    setErrorCode(undefined);

    const message: SetEnabledMessage = {
      type: MESSAGE_TYPES.SET_ENABLED,
      enabled: nextEnabled,
    };

    chrome.runtime.sendMessage(message, (res) => {
      if (res?.error) {
        setErrorMessage(res.error);
        setStatus('Error');
      }
    });
  };

  const openPermissionPage = () => {
    chrome.tabs.create({
      url: chrome.runtime.getURL('/permission.html'),
      active: true,
    });
  };

  const handlePlaySoundToggle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextSound = e.target.checked;
    setPlaySound(nextSound);
    chrome.storage.local.set({ memeMeetPlaySound: nextSound });
  };

  const handleTestMeme = async () => {
    if (!isMeetActive || meetTabId === null) {
      setTestFeedback('Open Google Meet in the active tab to test');
      setTimeout(() => setTestFeedback(null), 3000);
      return;
    }

    setTestFeedback('Triggering center meme...');

    const message: TriggerMemeMessage = {
      type: MESSAGE_TYPES.TRIGGER_MEME,
      source: 'popup_test_button',
      playSound,
    };

    try {
      chrome.tabs.sendMessage(meetTabId, message, (response) => {
        if (chrome.runtime.lastError) {
          setTestFeedback('Failed to reach Meet tab. Reload Meet tab.');
        } else if (response?.success) {
          setTestFeedback('Playing in center of Google Meet!');
        } else {
          setTestFeedback('Trigger received');
        }
        setTimeout(() => setTestFeedback(null), 3000);
      });
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setTestFeedback(`Error: ${errMsg}`);
      setTimeout(() => setTestFeedback(null), 3000);
    }
  };

  const handleOpenMeet = () => {
    if (chrome?.tabs?.create) {
      chrome.tabs.create({ url: 'https://meet.google.com' });
    } else {
      window.open('https://meet.google.com', '_blank');
    }
  };

  return (
    <div className="popup-container">
      <header className="header">
        <div className="brand">
          <span className="brand-icon">👋</span>
          <span className="brand-title">MemeMeet</span>
        </div>
        {isMeetActive ? (
          <span className="badge badge-meet-on" title="Google Meet active tab detected">
            <span className="dot"></span> Meet Detected
          </span>
        ) : (
          <button
            type="button"
            className="badge badge-meet-off"
            onClick={handleOpenMeet}
            title="Click to open Google Meet in a new tab"
          >
            Open Meet ↗
          </button>
        )}
      </header>

      {/* Main Detection Card */}
      <div className="card">
        <div className="row">
          <div>
            <div className="row-label">Gesture Detection</div>
            <div className="row-desc">
              {hasPermission ? 'Camera ready for local wave detection' : 'Requires one-time camera permission'}
            </div>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={enabled}
              onChange={handleToggle}
              aria-label="Toggle gesture detection"
            />
            <span className="slider"></span>
          </label>
        </div>

        <div className="row">
          <div className="row-label">Detection Status</div>
          <span className={`status-pill status-${status}`}>
            <span className="dot"></span> {status}
          </span>
        </div>

        {!hasPermission && (
          <button
            type="button"
            className="btn-permission-setup"
            onClick={openPermissionPage}
          >
            📷 Setup Camera Access
          </button>
        )}
      </div>

      {/* Error Details Card (if error present) */}
      {status === 'Error' && errorMessage && (
        <div className="error-card">
          <div className="error-header">
            ⚠️ <strong>Camera Host Error</strong>
          </div>
          <div className="error-body">{errorMessage}</div>
          {errorCode === 'PERMISSION_DENIED' && (
            <div className="error-hint">
              Tip: Open <code>chrome://settings/content/camera</code> in Chrome to unblock.
            </div>
          )}
          {errorCode === 'CAMERA_BUSY' && (
            <div className="error-hint">
              Tip: Windows physical webcams can lock exclusively. Check if other tabs or apps hold the camera lock.
            </div>
          )}
        </div>
      )}

      {/* Measurement Spike Metrics Card (Live FPS & Diagnostics) */}
      {status === 'Active' && metrics && (
        <div className="card metrics-card">
          <div className="metrics-title">
            📊 <strong>Camera &amp; Hand Tracking</strong>
          </div>
          <div className="metrics-grid">
            <div className="metric-item">
              <span className="metric-label">Delivered FPS</span>
              <span className={`metric-value ${metrics.fps >= 24 ? 'fps-good' : 'fps-warn'}`}>
                {metrics.fps} FPS
              </span>
            </div>
            <div className="metric-item">
              <span className="metric-label">Resolution</span>
              <span className="metric-value">{metrics.width}×{metrics.height}</span>
            </div>
            <div className="metric-item">
              <span className="metric-label">Hands Detected</span>
              <span className={`metric-value ${metrics.handsDetected > 0 ? 'fps-good' : ''}`}>
                {metrics.handsDetected > 0 ? `✋ ${metrics.handsDetected}` : 'None'}
              </span>
            </div>
            <div className="metric-item">
              <span className="metric-label">Inference</span>
              <span className={`metric-value ${metrics.inferenceMs <= 33 ? 'fps-good' : 'fps-warn'}`}>
                {metrics.inferenceMs} ms {metrics.delegate ? `(${metrics.delegate})` : ''}
              </span>
            </div>
            <div className="metric-item">
              <span className="metric-label">Frame Throttling</span>
              <span className={`metric-value ${metrics.isThrottled ? 'fps-warn' : 'fps-good'}`}>
                {metrics.isThrottled ? '⚠️ Throttled' : '✅ Steady'}
              </span>
            </div>
          </div>
          <div className="metric-device">
            Device: {metrics.trackLabel}
          </div>
        </div>
      )}

      {/* Meme Playback & Settings Card */}
      <div className="card">
        <div className="row">
          <div>
            <div className="row-label">Play Sound</div>
            <div className="row-desc">Default is muted (unmute requires gesture)</div>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={playSound}
              onChange={handlePlaySoundToggle}
              aria-label="Toggle meme sound"
            />
            <span className="slider"></span>
          </label>
        </div>

        <button
          type="button"
          className={`btn-test-meme ${!isMeetActive ? 'btn-disabled' : ''}`}
          onClick={handleTestMeme}
          disabled={!isMeetActive}
          title={
            isMeetActive
              ? 'Trigger center Telugu Hi meme overlay on active Google Meet tab'
              : 'Active tab must be Google Meet to test'
          }
        >
          👋 Test Hi Meme (Center)
        </button>

        {testFeedback && (
          <div className={`feedback-notice ${!isMeetActive ? 'feedback-warn' : ''}`}>
            {testFeedback}
          </div>
        )}
      </div>

      <footer className="footer">
        Stage 4 • MediaPipe Hand Landmarker (local) • Video Only
      </footer>
    </div>
  );
};
