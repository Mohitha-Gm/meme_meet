import type { MeetingAdapter, MeetingStatus } from '../types';

/**
 * PRIVACY & ARCHITECTURE NOTE:
 * GoogleMeetAdapter operates strictly as a local DOM controller on the user's
 * private browser instance. It does not access, modify, or intercept WebRTC tracks
 * or the outgoing camera stream. Other meeting participants cannot see this overlay.
 */
export class GoogleMeetAdapter implements MeetingAdapter {
  private overlayElement: HTMLElement | null = null;
  private observer: MutationObserver | null = null;

  isMeetingPage(url: string): boolean {
    return /^https:\/\/meet\.google\.com\/[a-z0-9_\-]+/i.test(url);
  }

  findVideoContainer(): HTMLElement | null {
    // Attempt to locate Meet's primary video participant stage or layout container.
    // Falls back gracefully to document.body if layout hasn't stabilized yet.
    const mainStage =
      document.querySelector('div[role="main"]') ||
      document.querySelector('div[data-allocation-index]') ||
      document.body;

    return mainStage as HTMLElement | null;
  }

  mountOverlay(container: HTMLElement): void {
    this.overlayElement = container;
  }

  unmountOverlay(): void {
    if (this.overlayElement && this.overlayElement.parentNode) {
      this.overlayElement.parentNode.removeChild(this.overlayElement);
    }
    this.overlayElement = null;
  }

  observeMeetingState(callback: (status: MeetingStatus) => void): () => void {
    const checkState = () => {
      const href = window.location.href;
      // Google Meet meeting codes are typically abc-defg-hij
      const isInMeeting = /https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}/i.test(href);
      callback({
        isInMeeting,
        meetingUrl: href,
      });
    };

    // Initial check
    checkState();

    // Watch for SPA URL changes and DOM mutators on Google Meet
    this.observer = new MutationObserver(() => {
      checkState();
    });

    this.observer.observe(document.body || document.documentElement, {
      childList: true,
      subtree: false,
    });

    return () => {
      if (this.observer) {
        this.observer.disconnect();
        this.observer = null;
      }
    };
  }
}
