import React, { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';

/**
 * PRIVACY & ARCHITECTURE NOTE:
 * MemeRenderer creates a strictly local DOM video overlay on the user's own screen.
 * It does NOT capture, intercept, or modify the outgoing WebRTC/camera stream.
 * Other Google Meet participants CANNOT see or hear this video.
 */

export type OverlayPlacement = 'center' | 'bottom-right';

// Default placement configuration constant
export const DEFAULT_OVERLAY_PLACEMENT: OverlayPlacement = 'center';

interface MemeRendererProps {
  playSound: boolean;
  placement?: OverlayPlacement;
  onEnded: () => void;
  onError: (errorMessage: string) => void;
  onDismiss: () => void;
}

export const MemeRenderer: React.FC<MemeRendererProps> = ({
  playSound,
  placement = DEFAULT_OVERLAY_PLACEMENT,
  onEnded,
  onError,
  onDismiss,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(!playSound);
  const videoSrc = browser.runtime.getURL('/memes/hi.mp4');

  // Keep the latest onError without re-running the playback effect when the
  // parent re-renders (e.g. detection status changes mid-playback).
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Reset playback position
    video.currentTime = 0;
    video.muted = !playSound;
    setIsMuted(!playSound);

    const attemptPlay = async () => {
      try {
        await video.play();
      } catch (err: unknown) {
        console.warn('[MemeMeet] Initial video.play() rejected:', err);

        // If unmuted playback failed (autoplay restriction), retry muted once
        if (playSound) {
          try {
            console.info('[MemeMeet] Retrying video.play() with audio muted...');
            video.muted = true;
            setIsMuted(true);
            await video.play();
            setStatusMessage('Autoplay restricted audio: playing muted');
          } catch (retryErr) {
            console.error('[MemeMeet] Muted playback retry failed:', retryErr);
            setStatusMessage('Playback prevented by browser policy');
            onErrorRef.current('Autoplay policy prevented video playback');
          }
        } else {
          setStatusMessage('Playback prevented by browser policy');
          onErrorRef.current('Autoplay policy prevented video playback');
        }
      }
    };

    attemptPlay();

    // Only pause: clearing src would break React StrictMode's dev re-mount.
    return () => {
      video.pause();
    };
  }, [playSound]);

  const handleVideoEnded = () => {
    onEnded();
  };

  const handleVideoError = () => {
    const msg = videoRef.current?.error?.message || 'Video loading error';
    setStatusMessage(msg);
    onError(msg);
  };

  return (
    <div
      className={`meme-meet-overlay-root meme-meet-placement-${placement}`}
      role="region"
      aria-label="MemeMeet Local Gesture Feedback"
    >
      <div className="meme-meet-card">
        <div className="meme-meet-header">
          <span className="meme-meet-badge">
            👋 Telugu Hi Meme {isMuted ? '(Muted)' : '(Audio ON)'}
          </span>
          <button
            type="button"
            className="meme-meet-close"
            onClick={onDismiss}
            aria-label="Dismiss meme overlay"
            title="Dismiss overlay"
          >
            ✕
          </button>
        </div>

        <div className="meme-meet-video-container">
          <video
            ref={videoRef}
            src={videoSrc}
            playsInline
            onEnded={handleVideoEnded}
            onError={handleVideoError}
            className="meme-meet-video"
          />

          {statusMessage && (
            <div className="meme-meet-status-banner">
              {statusMessage}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
