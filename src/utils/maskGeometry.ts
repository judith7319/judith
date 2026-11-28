import type { CameraAspect, CameraConfig, ExportFormat, MaskShape } from '../types/studio';

export function getAspectNumeric(aspect: CameraAspect, maskShape: MaskShape): number {
  if (maskShape !== 'rounded-rect') {
    return 1;
  }
  switch (aspect) {
    case '16:9':
      return 16 / 9;
    case '4:3':
      return 4 / 3;
    default:
      return 1;
  }
}

interface Point {
  x: number;
  y: number;
}

function getPolygonPresetParams(config: CameraConfig): {
  sides: number;
  rotationDeg: number;
  isStar: boolean;
  innerRatio: number;
} {
  switch (config.maskShape) {
    case 'triangle':
      return { sides: 3, rotationDeg: -90 + config.polygonRotation, isStar: false, innerRatio: 0.5 };
    case 'diamond':
      return { sides: 4, rotationDeg: config.polygonRotation, isStar: false, innerRatio: 0.5 };
    case 'pentagon':
      return { sides: 5, rotationDeg: -90 + config.polygonRotation, isStar: false, innerRatio: 0.5 };
    case 'hexagon':
      return { sides: 6, rotationDeg: -90 + config.polygonRotation, isStar: false, innerRatio: 0.5 };
    case 'octagon':
      return { sides: 8, rotationDeg: 22.5 + config.polygonRotation, isStar: false, innerRatio: 0.5 };
    case 'star':
      return {
        sides: 5,
        rotationDeg: -90 + config.polygonRotation,
        isStar: true,
        innerRatio: 0.45,
      };
    case 'custom-polygon':
    default:
      return {
        sides: Math.max(3, Math.min(12, config.polygonSides)),
        rotationDeg: -90 + config.polygonRotation,
        isStar: config.polygonStar,
        innerRatio: Math.max(0.2, Math.min(0.85, config.polygonInnerRatio)),
      };
  }
}

export function buildPolygonPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  config: CameraConfig
): Point[] {
  const { sides, rotationDeg, isStar, innerRatio } = getPolygonPresetParams(config);
  const totalVertices = isStar ? sides * 2 : sides;
  const startRad = (rotationDeg * Math.PI) / 180;
  const points: Point[] = [];

  for (let i = 0; i < totalVertices; i++) {
    const angle = startRad + (i * Math.PI * 2) / totalVertices;
    const scale = isStar && i % 2 === 1 ? innerRatio : 1;
    points.push({
      x: cx + Math.cos(angle) * rx * scale,
      y: cy + Math.sin(angle) * ry * scale,
    });
  }
  return points;
}

export function traceMaskPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  config: CameraConfig
): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = w / 2;
  const ry = h / 2;

  ctx.beginPath();

  if (config.maskShape === 'circle') {
    const r = Math.min(rx, ry);
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }

  if (config.maskShape === 'rounded-rect') {
    const maxR = Math.min(w, h) / 2;
    const radius = (Math.max(0, Math.min(50, config.cornerRadius)) / 50) * maxR;
    ctx.roundRect(x, y, w, h, radius);
    ctx.closePath();
    return;
  }

  const pts = buildPolygonPoints(cx, cy, rx, ry, config);
  const roundness = Math.max(0, Math.min(30, config.polygonCornerRoundness)) / 100;

  if (roundness <= 0.005 || pts.length < 3) {
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.closePath();
    return;
  }

  // Smooth polygon corners using quadratic curves between inset edge endpoints
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;

    const p1x = curr.x + v1x * roundness;
    const p1y = curr.y + v1y * roundness;
    const p2x = curr.x + v2x * roundness;
    const p2y = curr.y + v2y * roundness;

    if (i === 0) {
      ctx.moveTo(p1x, p1y);
    } else {
      ctx.lineTo(p1x, p1y);
    }
    ctx.quadraticCurveTo(curr.x, curr.y, p2x, p2y);
  }
  ctx.closePath();
}

export function getMaskSvgPath(
  shape: MaskShape,
  options?: Partial<CameraConfig>,
  size = 36
): string {
  const pad = 4;
  const inner = size - pad * 2;
  const cx = size / 2;
  const cy = size / 2;
  const r = inner / 2;

  if (shape === 'circle') {
    return `M ${cx} ${cy - r} A ${r} ${r} 0 1 0 ${cx} ${cy + r} A ${r} ${r} 0 1 0 ${cx} ${cy - r} Z`;
  }

  if (shape === 'rounded-rect') {
    const cr = ((options?.cornerRadius ?? 22) / 50) * (inner / 2);
    const x0 = pad;
    const y0 = pad;
    const x1 = pad + inner;
    const y1 = pad + inner;
    if (cr <= 0.5) {
      return `M ${x0} ${y0} H ${x1} V ${y1} H ${x0} Z`;
    }
    return [
      `M ${x0 + cr} ${y0}`,
      `H ${x1 - cr}`,
      `Q ${x1} ${y0} ${x1} ${y0 + cr}`,
      `V ${y1 - cr}`,
      `Q ${x1} ${y1} ${x1 - cr} ${y1}`,
      `H ${x0 + cr}`,
      `Q ${x0} ${y1} ${x0} ${y1 - cr}`,
      `V ${y0 + cr}`,
      `Q ${x0} ${y0} ${x0 + cr} ${y0}`,
      'Z',
    ].join(' ');
  }

  const fakeConfig: CameraConfig = {
    enabled: true,
    deviceId: '',
    x: 0,
    y: 0,
    widthRatio: 0.25,
    aspect: '1:1',
    maskShape: shape,
    cornerRadius: 20,
    polygonSides: options?.polygonSides ?? 6,
    polygonRotation: options?.polygonRotation ?? 0,
    polygonStar: options?.polygonStar ?? shape === 'star',
    polygonInnerRatio: options?.polygonInnerRatio ?? 0.45,
    polygonCornerRoundness: options?.polygonCornerRoundness ?? 0,
    opacity: 1,
    borderWidth: 2,
    borderColor: '#ffffff',
    mirrored: true,
    shadow: true,
  };

  const pts = buildPolygonPoints(cx, cy, r, r, fakeConfig);
  return pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ') + ' Z';
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export interface ExportFormatInfo {
  id: ExportFormat;
  label: string;
  codec: string;
  description: string;
}

export const EXPORT_FORMATS: ExportFormatInfo[] = [
  {
    id: 'mp4',
    label: 'MP4',
    codec: 'H.264 / AAC',
    description: 'Máxima compatibilidad para web, redes y editores',
  },
  {
    id: 'webm',
    label: 'WebM',
    codec: 'VP9 / Opus',
    description: 'Ligero y óptimo para navegadores modernos',
  },
  {
    id: 'mov',
    label: 'MOV',
    codec: 'QuickTime H.264',
    description: 'Estándar de producción para macOS y Final Cut',
  },
  {
    id: 'mkv',
    label: 'MKV',
    codec: 'Matroska H.264',
    description: 'Contenedor versátil ideal para archivo y edición',
  },
  {
    id: 'avi',
    label: 'AVI',
    codec: 'Xvid / MP3',
    description: 'Compatibilidad clásica en sistemas Windows',
  },
  {
    id: 'gif',
    label: 'GIF',
    codec: 'Paleta 2 pasos',
    description: 'Clip animado sin audio para documentación y chat',
  },
];
