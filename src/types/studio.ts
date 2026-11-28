export type CaptureMode = 'monitor' | 'window' | 'browser' | 'custom';

export type MaskShape =
  | 'circle'
  | 'rounded-rect'
  | 'triangle'
  | 'diamond'
  | 'pentagon'
  | 'hexagon'
  | 'octagon'
  | 'star'
  | 'custom-polygon';

export type CameraAspect = '1:1' | '4:3' | '16:9';

export interface CameraConfig {
  enabled: boolean;
  deviceId: string;
  /** Normalized top-left X coordinate (0..1) of the camera box relative to stage width */
  x: number;
  /** Normalized top-left Y coordinate (0..1) of the camera box relative to stage height */
  y: number;
  /** Normalized width (0.1..0.65) relative to stage width */
  widthRatio: number;
  aspect: CameraAspect;
  maskShape: MaskShape;
  /** Corner roundness percentage (0..50) for rounded-rect */
  cornerRadius: number;
  /** Polygon sides (3..12) for custom-polygon */
  polygonSides: number;
  /** Polygon rotation in degrees (0..360) */
  polygonRotation: number;
  /** Star mode for custom-polygon */
  polygonStar: boolean;
  /** Inner radius ratio (0.25..0.85) when polygonStar is active */
  polygonInnerRatio: number;
  /** Vertex corner smoothness (0..30) for polygon shapes */
  polygonCornerRoundness: number;
  /** Opacity (0.1..1) */
  opacity: number;
  /** Border width in canvas pixels (0..10) */
  borderWidth: number;
  borderColor: string;
  mirrored: boolean;
  shadow: boolean;
}

export interface CropRect {
  /** Normalized 0..1 relative to source screen video */
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CropAspectPreset = 'free' | '16:9' | '9:16' | '4:3' | '1:1';

export interface AudioSourceConfig {
  enabled: boolean;
  deviceId: string;
  volume: number; // 0..1.5
  muted: boolean;
}

export interface RecordingSettings {
  resolution: 'native' | '1080p' | '720p';
  fps: 30 | 60;
  bitrate: 'standard' | 'high' | 'studio';
  countdown: boolean;
}

export type RecordingStatus = 'idle' | 'countdown' | 'recording' | 'paused';

export type ExportFormat = 'mp4' | 'webm' | 'mov' | 'mkv' | 'avi' | 'gif';
export type ExportQuality = 'high' | 'medium' | 'compact';

export interface RecordingItem {
  id: string;
  name: string;
  createdAt: number;
  durationMs: number;
  sizeBytes: number;
  blob: Blob;
  url: string;
  mimeType: string;
  sourceExt: string;
  width: number;
  height: number;
  thumbnailUrl: string;
}

export interface ExportState {
  isExporting: boolean;
  progress: number | null;
  elapsedSec: number;
  status: string | null;
  error: string | null;
  targetFormat: ExportFormat | null;
}

export interface ExportEstimate {
  requiresConversion: boolean;
  minSec: number;
  maxSec: number;
  label: string;
}

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
}
