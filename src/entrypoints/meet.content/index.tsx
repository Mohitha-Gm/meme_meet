import { defineContentScript } from 'wxt/sandbox';
import { createShadowRootUi } from 'wxt/client';
import { browser } from 'wxt/browser';
import type { Runtime } from 'webextension-polyfill';
import ReactDOM from 'react-dom/client';
import React, { useEffect, useState } from 'react';
import { DEFAULT_OVERLAY_PLACEMENT, MemeRenderer, type OverlayPlacement } from './MemeRenderer';
import {
  isDismissMemeMessage,
  isExtensionMessage,
  isStatusUpdateMessage,
  isTriggerMemeMessage,
  isValidExtensionSender,
  MESSAGE_TYPES,
  type StatusResponse,
} from '../../utils/messages';
import './style.css';

/**
 * PRIVACY & ARCHITECTURE NOTE:
 * This content script is injected exclusively into https://meet.google.com/*.
 * The MemeRenderer overlay executes entirely within an isolated Shadow DOM on
 * the user's local webpage view. It does not inspect, tap, or broadcast webcam
 * video tracks. Remote meeting participants cannot see or hear this overlay.
 */

const ContentRoot: React.FC<{
  onRegisterTrigger: (fn: (playSound: boolean, placement?: OverlayPlacement) => void) => void;
  onRegisterDismiss: (fn: () => void) => void;
  onRegisterStatusUpdate: (fn: (active: boolean) => void) => void;
}> = ({ onRegisterTrigger, onRegisterDismiss, onRegisterStatusUpdate }) => {
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackKey, setPlaybackKey] = useState<number>(0);
  const [playSound, setPlaySound] = useState<boolean>(false);
  const [placement, setPlacement] = useState<OverlayPlacement>(DEFAULT_OVERLAY_PLACEMENT);
  const [isDetectionActive, setIsDetectionActive] = useState<boolean>(false);

  useEffect(() => {
    // Initial status check
    browser.runtime.sendMessage({ type: MESSAGE_TYPES.GET_STATUS }).then((res: unknown) => {
      const statusRes = res as StatusResponse | undefined;
      if (statusRes && statusRes.status === 'Active') {
        setIsDetectionActive(true);
      }
    }).catch(() => {});

    onRegisterTrigger((sound, place) => {
      setPlaySound(sound);
      if (place) setPlacement(place);
      setPlaybackKey(Date.now());
      setIsPlaying(true);
    });

    onRegisterDismiss(() => {
      setIsPlaying(false);
    });

    onRegisterStatusUpdate((active) => {
      setIsDetectionActive(active);
    });
  }, [onRegisterTrigger, onRegisterDismiss, onRegisterStatusUpdate]);

  return (
    <>
      {/* "MemeMeet Active" status indicator displayed while detection is ON */}
      {isDetectionActive && (
        <div className="meme-meet-active-indicator" role="status" aria-label="MemeMeet gesture detection active">
          <span className="meme-meet-indicator-dot"></span>
          <span>MemeMeet Active</span>
        </div>
      )}

      {/* Local Meme Overlay */}
      {isPlaying && (
        <MemeRenderer
          key={playbackKey}
          playSound={playSound}
          placement={placement}
          onEnded={() => setIsPlaying(false)}
          onError={(err) => {
            console.warn('[MemeMeet] Overlay error:', err);
            setTimeout(() => setIsPlaying(false), 2500);
          }}
          onDismiss={() => setIsPlaying(false)}
        />
      )}
    </>
  );
};

export default defineContentScript({
  matches: ['https://meet.google.com/*'],
  cssInjectionMode: 'ui',

  async main(ctx) {
    let triggerFn: ((playSound: boolean, placement?: OverlayPlacement) => void) | null = null;
    let dismissFn: (() => void) | null = null;
    let statusUpdateFn: ((active: boolean) => void) | null = null;

    // Create isolated Shadow DOM wrapper for the overlay
    const ui = await createShadowRootUi(ctx, {
      name: 'meme-meet-shadow-root',
      position: 'overlay',
      anchor: 'body',
      append: 'last',

      onMount: (container) => {
        const appContainer = document.createElement('div');
        appContainer.id = 'meme-meet-host';
        container.append(appContainer);
        const reactRoot = ReactDOM.createRoot(appContainer);

        reactRoot.render(
          <React.StrictMode>
            <ContentRoot
              onRegisterTrigger={(fn) => {
                triggerFn = fn;
              }}
              onRegisterDismiss={(fn) => {
                dismissFn = fn;
              }}
              onRegisterStatusUpdate={(fn) => {
                statusUpdateFn = fn;
              }}
            />
          </React.StrictMode>,
        );

        return { reactRoot, appContainer };
      },

      onRemove: (mounted) => {
        mounted?.reactRoot?.unmount();
        triggerFn = null;
        dismissFn = null;
        statusUpdateFn = null;
      },
    });

    // Mount Shadow DOM container into Google Meet page
    ui.mount();

    // Extension message receiver (async style for webextension-polyfill / WXT browser)
    browser.runtime.onMessage.addListener(
      async (message: unknown, sender: Runtime.MessageSender) => {
        if (!isValidExtensionSender(sender)) {
          return { success: false, error: 'Unauthorized message sender' };
        }

        if (!isExtensionMessage(message)) {
          return;
        }

        if (isTriggerMemeMessage(message)) {
          let sound = message.playSound;
          if (typeof sound !== 'boolean') {
            const res = await browser.storage.local.get(['memeMeetPlaySound']);
            sound = Boolean(res.memeMeetPlaySound);
          }
          triggerFn?.(sound, DEFAULT_OVERLAY_PLACEMENT);
          return { success: true, triggered: true };
        }

        if (isDismissMemeMessage(message)) {
          dismissFn?.();
          return { success: true, dismissed: true };
        }

        if (isStatusUpdateMessage(message)) {
          statusUpdateFn?.(message.status === 'Active');
          return;
        }
      },
    );
  },
});
