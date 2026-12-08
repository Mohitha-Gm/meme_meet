import React, { useState } from 'react';
import ReactDOM from 'react-dom/client';

const PermissionPage: React.FC = () => {
  const [status, setStatus] = useState<'idle' | 'requesting' | 'granted' | 'denied' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const requestPermission = async () => {
    setStatus('requesting');
    setErrorMessage(null);

    try {
      // Opt-in request: video only, NEVER microphone.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });

      // Immediately stop all tracks: never keep camera open during onboarding
      stream.getTracks().forEach((track) => track.stop());

      // Persist granted status
      await chrome.storage.local.set({ cameraPermissionGranted: true });

      setStatus('granted');

      // Auto close after brief confirmation
      setTimeout(() => {
        window.close();
      }, 1800);
    } catch (err: unknown) {
      console.warn('[MemeMeet] Camera permission request error:', err);
      const domError = err as DOMException;

      if (domError.name === 'NotAllowedError' || domError.name === 'PermissionDeniedError') {
        setStatus('denied');
        await chrome.storage.local.set({ cameraPermissionGranted: false });
        setErrorMessage(
          'Camera access was denied. To enable it: open chrome://settings/content/camera in a new tab and allow MemeMeet.',
        );
      } else if (domError.name === 'NotFoundError' || domError.name === 'DevicesNotFoundError') {
        setStatus('error');
        setErrorMessage('No camera device was detected on your computer.');
      } else if (domError.name === 'NotReadableError' || domError.name === 'TrackStartError') {
        setStatus('error');
        setErrorMessage(
          'Your webcam is currently in exclusive use by another program or tab. Close other camera apps and retry.',
        );
      } else {
        setStatus('error');
        setErrorMessage(domError.message || 'An unexpected error occurred while requesting camera access.');
      }
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <div style={styles.icon}>👋</div>
        <h1 style={styles.title}>MemeMeet Camera Access</h1>
        <p style={styles.subtitle}>
          One-time permission setup for local wave detection
        </p>

        <div style={styles.infoBox}>
          <div style={styles.infoItem}>
            🔒 <strong>Strictly Local:</strong> Frames are never recorded, uploaded, or transmitted anywhere.
          </div>
          <div style={styles.infoItem}>
            🔇 <strong>Video Only:</strong> Microphone is never accessed or requested.
          </div>
          <div style={styles.infoItem}>
            ⚡ <strong>Opt-in:</strong> Camera runs only when you toggle detection on.
          </div>
        </div>

        {status === 'idle' && (
          <button style={styles.primaryBtn} onClick={requestPermission}>
            Grant Camera Access
          </button>
        )}

        {status === 'requesting' && (
          <div style={styles.statusBox}>
            <p>Please click <strong>Allow</strong> on the Chrome permission prompt above...</p>
          </div>
        )}

        {status === 'granted' && (
          <div style={{ ...styles.statusBox, ...styles.successBox }}>
            <h3>✅ Camera Access Granted!</h3>
            <p>You can return to Google Meet. This tab will close automatically.</p>
          </div>
        )}

        {status === 'denied' && (
          <div style={{ ...styles.statusBox, ...styles.errorBox }}>
            <h3>⚠️ Permission Denied</h3>
            <p style={styles.errorText}>{errorMessage}</p>
            <button style={styles.secondaryBtn} onClick={requestPermission}>
              Retry Permission Request
            </button>
          </div>
        )}

        {status === 'error' && (
          <div style={{ ...styles.statusBox, ...styles.errorBox }}>
            <h3>⚠️ Device Error</h3>
            <p style={styles.errorText}>{errorMessage}</p>
            <button style={styles.secondaryBtn} onClick={requestPermission}>
              Retry
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  container: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0f172a',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    color: '#f8fafc',
    padding: '20px',
  },
  card: {
    backgroundColor: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '16px',
    padding: '36px',
    maxWidth: '480px',
    width: '100%',
    textAlign: 'center',
    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
  },
  icon: {
    fontSize: '44px',
    marginBottom: '12px',
  },
  title: {
    fontSize: '24px',
    fontWeight: '700',
    marginBottom: '8px',
    color: '#f8fafc',
  },
  subtitle: {
    fontSize: '14px',
    color: '#94a3b8',
    marginBottom: '24px',
  },
  infoBox: {
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    border: '1px solid #334155',
    borderRadius: '10px',
    padding: '16px',
    textAlign: 'left',
    marginBottom: '24px',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    fontSize: '13px',
    lineHeight: '1.4',
  },
  infoItem: {
    color: '#cbd5e1',
  },
  primaryBtn: {
    backgroundColor: '#38bdf8',
    color: '#0f172a',
    border: 'none',
    borderRadius: '8px',
    padding: '12px 24px',
    fontSize: '15px',
    fontWeight: '600',
    cursor: 'pointer',
    width: '100%',
    transition: 'background-color 0.15s ease',
  },
  secondaryBtn: {
    backgroundColor: '#334155',
    color: '#f8fafc',
    border: '1px solid #475569',
    borderRadius: '8px',
    padding: '10px 18px',
    fontSize: '13px',
    fontWeight: '600',
    cursor: 'pointer',
    marginTop: '12px',
  },
  statusBox: {
    padding: '16px',
    borderRadius: '8px',
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    border: '1px solid rgba(56, 189, 248, 0.3)',
    color: '#38bdf8',
  },
  successBox: {
    backgroundColor: 'rgba(34, 197, 94, 0.15)',
    border: '1px solid rgba(34, 197, 94, 0.4)',
    color: '#22c55e',
  },
  errorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    border: '1px solid rgba(239, 68, 68, 0.4)',
    color: '#ef4444',
  },
  errorText: {
    fontSize: '13px',
    margin: '8px 0 0',
    color: '#fca5a5',
  },
};

const root = document.getElementById('root');
if (root) {
  ReactDOM.createRoot(root).render(<PermissionPage />);
}

