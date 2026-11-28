import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express, { type Request, type Response } from 'express';

const PORT = 3000;

interface ExportSpec {
  ext: string;
  mime: string;
  args: (inputPath: string, outputPath: string, quality: string) => string[];
}

const EXPORT_SPECS: Record<string, ExportSpec> = {
  mp4: {
    ext: 'mp4',
    mime: 'video/mp4',
    args: (input, output, quality) => {
      const crf = quality === 'high' ? '18' : quality === 'compact' ? '28' : '23';
      const preset = quality === 'high' ? 'medium' : 'veryfast';
      return [
        '-y',
        '-i',
        input,
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        preset,
        '-crf',
        crf,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        quality === 'compact' ? '128k' : '192k',
        '-movflags',
        '+faststart',
        output,
      ];
    },
  },
  webm: {
    ext: 'webm',
    mime: 'video/webm',
    args: (input, output, quality) => {
      const crf = quality === 'high' ? '24' : quality === 'compact' ? '36' : '30';
      return [
        '-y',
        '-i',
        input,
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libvpx-vp9',
        '-crf',
        crf,
        '-b:v',
        '0',
        '-deadline',
        'realtime',
        '-cpu-used',
        '5',
        '-c:a',
        'libopus',
        '-b:a',
        quality === 'compact' ? '96k' : '160k',
        output,
      ];
    },
  },
  mov: {
    ext: 'mov',
    mime: 'video/quicktime',
    args: (input, output, quality) => {
      const crf = quality === 'high' ? '18' : quality === 'compact' ? '27' : '22';
      return [
        '-y',
        '-i',
        input,
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        crf,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-f',
        'mov',
        output,
      ];
    },
  },
  mkv: {
    ext: 'mkv',
    mime: 'video/x-matroska',
    args: (input, output, quality) => {
      const crf = quality === 'high' ? '18' : quality === 'compact' ? '27' : '22';
      return [
        '-y',
        '-i',
        input,
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        crf,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        output,
      ];
    },
  },
  avi: {
    ext: 'avi',
    mime: 'video/x-msvideo',
    args: (input, output, quality) => {
      const qscale = quality === 'high' ? '3' : quality === 'compact' ? '8' : '5';
      return [
        '-y',
        '-i',
        input,
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libxvid',
        '-qscale:v',
        qscale,
        '-c:a',
        'libmp3lame',
        '-b:a',
        '192k',
        output,
      ];
    },
  },
  gif: {
    ext: 'gif',
    mime: 'image/gif',
    args: (input, output, quality) => {
      const width = quality === 'high' ? 960 : quality === 'compact' ? 480 : 720;
      const fps = quality === 'high' ? 18 : quality === 'compact' ? 10 : 14;
      return [
        '-y',
        '-i',
        input,
        '-vf',
        `fps=${fps},scale=${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=192[p];[s1][p]paletteuse=dither=bayer`,
        '-loop',
        '0',
        output,
      ];
    },
  },
};

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
      if (stderr.length > 8000) {
        stderr = stderr.slice(-8000);
      }
    });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-600)}`));
      }
    });
  });
}

function checkFfmpeg(): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', ['-version'], { stdio: 'ignore' });
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
}

async function startServer() {
  const app = express();

  app.use((_req, res, next) => {
    res.setHeader(
      'Permissions-Policy',
      'display-capture=*, camera=*, microphone=*'
    );
    next();
  });

  app.get('/api/capabilities', async (_req: Request, res: Response) => {
    const ffmpegAvailable = await checkFfmpeg();
    res.json({
      ffmpegAvailable,
      formats: ffmpegAvailable ? Object.keys(EXPORT_SPECS) : ['webm'],
    });
  });

  app.post(
    '/api/export',
    express.raw({ type: '*/*', limit: '512mb' }),
    async (req: Request, res: Response) => {
      const formatParam = String(req.query.format ?? 'mp4').toLowerCase();
      const qualityParam = String(req.query.quality ?? 'medium').toLowerCase();
      const inputExtParam = String(req.query.sourceExt ?? 'webm').replace(/[^a-z0-9]/gi, '') || 'webm';
      const rawName = String(req.query.filename ?? 'grabacion-prisma').replace(/[^a-z0-9\-_]/gi, '-');

      const spec = EXPORT_SPECS[formatParam];
      if (!spec) {
        res.status(400).json({ error: `Formato no soportado: ${formatParam}` });
        return;
      }

      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        res.status(400).json({ error: 'No se recibió archivo de video para convertir.' });
        return;
      }

      const jobId = crypto.randomUUID();
      const tmpDir = os.tmpdir();
      const inputPath = path.join(tmpDir, `prisma-in-${jobId}.${inputExtParam}`);
      const outputPath = path.join(tmpDir, `prisma-out-${jobId}.${spec.ext}`);

      try {
        await fs.writeFile(inputPath, body);
        const args = spec.args(inputPath, outputPath, qualityParam);
        await runFfmpeg(args);

        const outputBuffer = await fs.readFile(outputPath);
        res.setHeader('Content-Type', spec.mime);
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${rawName}.${spec.ext}"`
        );
        res.setHeader('Content-Length', String(outputBuffer.length));
        res.send(outputBuffer);
      } catch (error) {
        console.error('Export error:', error);
        res.status(500).json({
          error:
            error instanceof Error
              ? error.message
              : 'Error al convertir el video con FFmpeg.',
        });
      } finally {
        await Promise.allSettled([
          fs.rm(inputPath, { force: true }),
          fs.rm(outputPath, { force: true }),
        ]);
      }
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Prisma Studio server listening on http://localhost:${PORT}`);
  });
}

startServer();
