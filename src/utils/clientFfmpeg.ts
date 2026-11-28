import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import type { ExportFormat, ExportQuality } from '../types/studio';

let ffmpegInstance: FFmpeg | null = null;
let loadPromise: Promise<FFmpeg> | null = null;

async function getBrowserFfmpeg(onStatus?: (msg: string) => void): Promise<FFmpeg> {
  if (ffmpegInstance && ffmpegInstance.loaded) {
    return ffmpegInstance;
  }
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = (async () => {
    onStatus?.('Cargando motor de conversión en el navegador...');
    const ffmpeg = new FFmpeg();
    const cdnBases = [
      'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm',
      'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm',
    ];

    let lastError: unknown = null;
    for (const baseURL of cdnBases) {
      try {
        await ffmpeg.load({
          coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
          wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
        });
        ffmpegInstance = ffmpeg;
        return ffmpeg;
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error('No se pudo cargar FFmpeg WebAssembly en el navegador.');
  })();

  try {
    return await loadPromise;
  } catch (err) {
    loadPromise = null;
    throw err;
  }
}

const MIME_MAP: Record<ExportFormat, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  gif: 'image/gif',
};

function buildArgs(
  inputName: string,
  outputName: string,
  format: ExportFormat,
  quality: ExportQuality
): string[] {
  switch (format) {
    case 'mp4': {
      const crf = quality === 'high' ? '20' : quality === 'compact' ? '29' : '24';
      return [
        '-y',
        '-i',
        inputName,
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        crf,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        quality === 'compact' ? '128k' : '160k',
        '-movflags',
        '+faststart',
        outputName,
      ];
    }
    case 'webm': {
      const crf = quality === 'high' ? '26' : quality === 'compact' ? '36' : '31';
      return [
        '-y',
        '-i',
        inputName,
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libvpx',
        '-crf',
        crf,
        '-b:v',
        quality === 'high' ? '3M' : quality === 'compact' ? '1M' : '2M',
        '-deadline',
        'realtime',
        '-cpu-used',
        '6',
        '-c:a',
        'libvorbis',
        outputName,
      ];
    }
    case 'mov': {
      const crf = quality === 'high' ? '20' : quality === 'compact' ? '28' : '24';
      return [
        '-y',
        '-i',
        inputName,
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        crf,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-f',
        'mov',
        outputName,
      ];
    }
    case 'mkv': {
      const crf = quality === 'high' ? '20' : quality === 'compact' ? '28' : '24';
      return [
        '-y',
        '-i',
        inputName,
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        crf,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        outputName,
      ];
    }
    case 'avi': {
      const q = quality === 'high' ? '4' : quality === 'compact' ? '9' : '6';
      return [
        '-y',
        '-i',
        inputName,
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'mpeg4',
        '-qscale:v',
        q,
        '-c:a',
        'libmp3lame',
        outputName,
      ];
    }
    case 'gif': {
      const width = quality === 'high' ? 800 : quality === 'compact' ? 420 : 640;
      const fps = quality === 'high' ? 15 : quality === 'compact' ? 10 : 12;
      return [
        '-y',
        '-i',
        inputName,
        '-vf',
        `fps=${fps},scale=${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=160[p];[s1][p]paletteuse=dither=bayer`,
        '-loop',
        '0',
        outputName,
      ];
    }
  }
}

export async function convertVideoInBrowser(
  sourceBlob: Blob,
  sourceExt: string,
  targetFormat: ExportFormat,
  quality: ExportQuality,
  onProgress?: (percent: number) => void,
  onStatus?: (msg: string) => void
): Promise<Blob> {
  const ffmpeg = await getBrowserFfmpeg(onStatus);
  const inputName = `input-${Date.now()}.${sourceExt || 'webm'}`;
  const outputName = `output-${Date.now()}.${targetFormat}`;

  const progressHandler = ({ progress }: { progress: number }) => {
    const pct = Math.max(0, Math.min(99, Math.round(progress * 100)));
    onProgress?.(pct);
  };

  ffmpeg.on('progress', progressHandler);
  try {
    onStatus?.(`Convirtiendo a ${targetFormat.toUpperCase()}...`);
    await ffmpeg.writeFile(inputName, await fetchFile(sourceBlob));
    const args = buildArgs(inputName, outputName, targetFormat, quality);
    const code = await ffmpeg.exec(args);
    if (code !== 0) {
      throw new Error(`La conversión finalizó con código ${code}.`);
    }
    const data = await ffmpeg.readFile(outputName);
    const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new TextEncoder().encode(String(data));
    onProgress?.(100);
    return new Blob([bytes], { type: MIME_MAP[targetFormat] });
  } finally {
    ffmpeg.off('progress', progressHandler);
    await Promise.allSettled([
      ffmpeg.deleteFile(inputName),
      ffmpeg.deleteFile(outputName),
    ]);
  }
}
