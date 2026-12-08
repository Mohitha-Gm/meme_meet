import type { CameraErrorCode, CameraMetrics, DetectionStatus } from '../platform/types';

export const MESSAGE_TYPES = {
  GET_STATUS: 'MEMEMEET_GET_STATUS',
  SET_ENABLED: 'MEMEMEET_SET_ENABLED',
  STATUS_UPDATE: 'MEMEMEET_STATUS_UPDATE',
  TRIGGER_MEME: 'MEMEMEET_TRIGGER_MEME',
  DISMISS_MEME: 'MEMEMEET_DISMISS_MEME',
  START_CAMERA: 'MEMEMEET_START_CAMERA',
  STOP_CAMERA: 'MEMEMEET_STOP_CAMERA',
  CAMERA_METRICS: 'MEMEMEET_CAMERA_METRICS',
} as const;

export interface GetStatusMessage {
  type: typeof MESSAGE_TYPES.GET_STATUS;
}

export interface SetEnabledMessage {
  type: typeof MESSAGE_TYPES.SET_ENABLED;
  enabled: boolean;
}

export interface StatusUpdateMessage {
  type: typeof MESSAGE_TYPES.STATUS_UPDATE;
  status: DetectionStatus;
  enabled: boolean;
  error?: string;
  errorCode?: CameraErrorCode;
  metrics?: CameraMetrics;
}

export interface TriggerMemeMessage {
  type: typeof MESSAGE_TYPES.TRIGGER_MEME;
  source?: string;
  playSound?: boolean;
}

export interface DismissMemeMessage {
  type: typeof MESSAGE_TYPES.DISMISS_MEME;
}

export interface StartCameraMessage {
  type: typeof MESSAGE_TYPES.START_CAMERA;
}

export interface StopCameraMessage {
  type: typeof MESSAGE_TYPES.STOP_CAMERA;
}

export interface CameraMetricsMessage {
  type: typeof MESSAGE_TYPES.CAMERA_METRICS;
  metrics: CameraMetrics;
}

export type ExtensionMessage =
  | GetStatusMessage
  | SetEnabledMessage
  | StatusUpdateMessage
  | TriggerMemeMessage
  | DismissMemeMessage
  | StartCameraMessage
  | StopCameraMessage
  | CameraMetricsMessage;

export interface StatusResponse {
  status: DetectionStatus;
  enabled: boolean;
  error?: string;
  errorCode?: CameraErrorCode;
  metrics?: CameraMetrics;
}

export interface GenericResponse {
  success: boolean;
  error?: string;
}

// Runtime Type Guards

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isDetectionStatus(value: unknown): value is DetectionStatus {
  return (
    typeof value === 'string' &&
    ['Off', 'Starting', 'Active', 'Error'].includes(value)
  );
}

export function isGetStatusMessage(msg: unknown): msg is GetStatusMessage {
  return isRecord(msg) && msg.type === MESSAGE_TYPES.GET_STATUS;
}

export function isSetEnabledMessage(msg: unknown): msg is SetEnabledMessage {
  return (
    isRecord(msg) &&
    msg.type === MESSAGE_TYPES.SET_ENABLED &&
    typeof msg.enabled === 'boolean'
  );
}

export function isStatusUpdateMessage(msg: unknown): msg is StatusUpdateMessage {
  return (
    isRecord(msg) &&
    msg.type === MESSAGE_TYPES.STATUS_UPDATE &&
    isDetectionStatus(msg.status) &&
    typeof msg.enabled === 'boolean'
  );
}

export function isTriggerMemeMessage(msg: unknown): msg is TriggerMemeMessage {
  return (
    isRecord(msg) &&
    msg.type === MESSAGE_TYPES.TRIGGER_MEME &&
    (msg.source === undefined || typeof msg.source === 'string') &&
    (msg.playSound === undefined || typeof msg.playSound === 'boolean')
  );
}

export function isDismissMemeMessage(msg: unknown): msg is DismissMemeMessage {
  return isRecord(msg) && msg.type === MESSAGE_TYPES.DISMISS_MEME;
}

export function isStartCameraMessage(msg: unknown): msg is StartCameraMessage {
  return isRecord(msg) && msg.type === MESSAGE_TYPES.START_CAMERA;
}

export function isStopCameraMessage(msg: unknown): msg is StopCameraMessage {
  return isRecord(msg) && msg.type === MESSAGE_TYPES.STOP_CAMERA;
}

export function isCameraMetricsMessage(msg: unknown): msg is CameraMetricsMessage {
  return (
    isRecord(msg) &&
    msg.type === MESSAGE_TYPES.CAMERA_METRICS &&
    isRecord(msg.metrics) &&
    typeof msg.metrics.fps === 'number' &&
    typeof msg.metrics.frameCount === 'number'
  );
}

export function isExtensionMessage(msg: unknown): msg is ExtensionMessage {
  return (
    isGetStatusMessage(msg) ||
    isSetEnabledMessage(msg) ||
    isStatusUpdateMessage(msg) ||
    isTriggerMemeMessage(msg) ||
    isDismissMemeMessage(msg) ||
    isStartCameraMessage(msg) ||
    isStopCameraMessage(msg) ||
    isCameraMetricsMessage(msg)
  );
}

/**
 * Validates that an incoming message sender is this extension.
 * Rejects messages from external extensions or untrusted contexts.
 */
export function isValidExtensionSender(
  sender: { id?: string } | null | undefined,
): boolean {
  if (!sender || !sender.id) return false;
  return sender.id === chrome.runtime.id;
}

/**
 * Stricter check: sender is one of this extension's own pages (service worker,
 * popup, offscreen, permission page) — NOT a content script. Content scripts
 * share the extension id but their sender.url is the host page (meet.google.com).
 */
export function isFromExtensionPage(
  sender: { id?: string; url?: string } | null | undefined,
): boolean {
  return (
    isValidExtensionSender(sender) &&
    typeof sender?.url === 'string' &&
    sender.url.startsWith(chrome.runtime.getURL('/'))
  );
}
