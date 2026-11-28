import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AudioSourceConfig,
  CameraConfig,
  CaptureMode,
  CropRect,
  ExportEstimate,
  ExportFormat,
  ExportQuality,
  ExportState,
  MediaDeviceOption,
  RecordingItem,
  RecordingSettings,
  RecordingStatus,
} from '../types/studio';
import { convertVideoInBrowser } from '../utils/clientFfmpeg';
import { formatBytes, getAspectNumeric, traceMaskPath } from '../utils/maskGeometry';

const DEFAULT_CAMERA: CameraConfig = {
  enabled: false,
  deviceId: '',
  x: 0.75,
  y: 0.66,
  widthRatio: 0.21,
  aspect: '1:1',
  maskShape: 'circle',
  cornerRadius: 18,
  polygonSides: 6,
  polygonRotation: 0,
  polygonStar: false,
  polygonInnerRatio: 0.45,
  polygonCornerRoundness: 8,
  opacity: 1,
  borderWidth: 3,
  borderColor: '#ffffff',
  mirrored: true,
  shadow: true,
};

const DEFAULT_CROP: CropRect = {
  x: 0.12,
  y: 0.12,
  width: 0.76,
  height: 0.76,
};

const DEFAULT_SETTINGS: RecordingSettings = {
  resolution: '1080p',
  fps: 30,
  bitrate: 'high',
  countdown: true,
};

function makeEven(n: number): number {
  const v = Math.round(n);
  return Math.max(2, v % 2 === 0 ? v : v - 1);
}

function getSupportedRecorderMime(): { mimeType: string; ext: string } {
  const candidates = [
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=h264,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export function useMediaStudio() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenImageRef = useRef<HTMLImageElement | null>(null);
  const screenFileUrlRef = useRef<string | null>(null);

  const screenStreamRef = useRef<MediaStream | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const sysSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const sysGainRef = useRef<GainNode | null>(null);
  const micGainRef = useRef<GainNode | null>(null);
  const sysAnalyserRef = useRef<AnalyserNode | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const countdownTimeoutRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef<number>(0);
  const segmentStartRef = useRef<number>(0);
  const lastThumbnailRef = useRef<string>('');

  const [cameras, setCameras] = useState<MediaDeviceOption[]>([]);
  const [microphones, setMicrophones] = useState<MediaDeviceOption[]>([]);

  const [captureMode, setCaptureMode] = useState<CaptureMode>('monitor');
  const [hasScreen, setHasScreen] = useState(false);
  const [screenSourceKind, setScreenSourceKind] = useState<'stream' | 'video-file' | 'image-file' | null>(null);
  const [displayCaptureBlocked, setDisplayCaptureBlocked] = useState(false);
  const [hasSystemAudioTrack, setHasSystemAudioTrack] = useState(false);
  const [hasCamera, setHasCamera] = useState(false);
  const [hasMic, setHasMic] = useState(false);

  const [isEditingCrop, setIsEditingCrop] = useState(false);
  const [cropRect, setCropRect] = useState<CropRect>(DEFAULT_CROP);
  const [camera, setCamera] = useState<CameraConfig>(DEFAULT_CAMERA);

  const [systemAudio, setSystemAudio] = useState<AudioSourceConfig>({
    enabled: true,
    deviceId: 'system',
    volume: 1,
    muted: false,
  });

  const [micAudio, setMicAudio] = useState<AudioSourceConfig>({
    enabled: false,
    deviceId: '',
    volume: 1,
    muted: false,
  });

  const [systemLevel, setSystemLevel] = useState(0);
  const [micLevel, setMicLevel] = useState(0);

  const [settings, setSettings] = useState<RecordingSettings>(DEFAULT_SETTINGS);
  const [recordingStatus, setRecordingStatus] = useState<RecordingStatus>('idle');
  const [countdownValue, setCountdownValue] = useState(3);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [canvasDims, setCanvasDims] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 720,
  });
  const [screenDims, setScreenDims] = useState<{ width: number; height: number }>({
    width: 1920,
    height: 1080,
  });

  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [serverFfmpeg, setServerFfmpeg] = useState<boolean>(false);
  const [availableExportFormats, setAvailableExportFormats] = useState<ExportFormat[]>([
    'mp4',
    'webm',
    'mov',
    'mkv',
    'avi',
    'gif',
  ]);
  const [exportState, setExportState] = useState<ExportState>({
    isExporting: false,
    progress: null,
    elapsedSec: 0,
    status: null,
    error: null,
    targetFormat: null,
  });

  // Latest state refs for compositor worker loop
  const stateRef = useRef({
    hasScreen,
    screenSourceKind,
    hasCamera,
    camera,
    captureMode,
    isEditingCrop,
    cropRect,
    settings,
    recordingStatus,
  });
  stateRef.current = {
    hasScreen,
    screenSourceKind,
    hasCamera,
    camera,
    captureMode,
    isEditingCrop,
    cropRect,
    settings,
    recordingStatus,
  };

  const ensureAudioGraph = useCallback(() => {
    if (!audioCtxRef.current) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const dest = ctx.createMediaStreamDestination();

      const sysGain = ctx.createGain();
      const micGain = ctx.createGain();
      const sysAnalyser = ctx.createAnalyser();
      const micAnalyser = ctx.createAnalyser();
      sysAnalyser.fftSize = 256;
      micAnalyser.fftSize = 256;

      sysGain.connect(sysAnalyser);
      sysAnalyser.connect(dest);

      micGain.connect(micAnalyser);
      micAnalyser.connect(dest);

      audioCtxRef.current = ctx;
      audioDestRef.current = dest;
      sysGainRef.current = sysGain;
      micGainRef.current = micGain;
      sysAnalyserRef.current = sysAnalyser;
      micAnalyserRef.current = micAnalyser;
    }

    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  // Sync audio gains dynamically
  useEffect(() => {
    if (sysGainRef.current) {
      sysGainRef.current.gain.value =
        systemAudio.enabled && !systemAudio.muted ? systemAudio.volume : 0;
    }
  }, [systemAudio]);

  useEffect(() => {
    if (micGainRef.current) {
      micGainRef.current.gain.value =
        micAudio.enabled && !micAudio.muted ? micAudio.volume : 0;
    }
  }, [micAudio]);

  // Real-time VU meter polling
  useEffect(() => {
    const dataSys = new Uint8Array(128);
    const dataMic = new Uint8Array(128);
    const id = window.setInterval(() => {
      if (sysAnalyserRef.current && hasSystemAudioTrack && systemAudio.enabled && !systemAudio.muted) {
        sysAnalyserRef.current.getByteTimeDomainData(dataSys);
        let peak = 0;
        for (let i = 0; i < dataSys.length; i++) {
          const v = Math.abs(dataSys[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        setSystemLevel(Math.min(100, Math.round(peak * 160)));
      } else {
        setSystemLevel(0);
      }

      if (micAnalyserRef.current && hasMic && micAudio.enabled && !micAudio.muted) {
        micAnalyserRef.current.getByteTimeDomainData(dataMic);
        let peak = 0;
        for (let i = 0; i < dataMic.length; i++) {
          const v = Math.abs(dataMic[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        setMicLevel(Math.min(100, Math.round(peak * 180)));
      } else {
        setMicLevel(0);
      }
    }, 60);
    return () => window.clearInterval(id);
  }, [hasSystemAudioTrack, systemAudio.enabled, systemAudio.muted, hasMic, micAudio.enabled, micAudio.muted]);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const vids = list
        .filter((d) => d.kind === 'videoinput')
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Cámara ${i + 1}`,
        }));
      const mics = list
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Micrófono ${i + 1}`,
        }));
      setCameras(vids);
      setMicrophones(mics);
    } catch {
      // Ignore enumerate failure before permissions
    }
  }, []);

  useEffect(() => {
    void refreshDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices);
    };
  }, [refreshDevices]);

  // Proactively detect if display-capture is unavailable or blocked by iframe Permissions-Policy
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      setDisplayCaptureBlocked(true);
      return;
    }
    const docAny = document as unknown as {
      featurePolicy?: { allowsFeature?: (name: string) => boolean };
      permissionsPolicy?: { allowsFeature?: (name: string) => boolean };
    };
    const allows =
      docAny.permissionsPolicy?.allowsFeature?.('display-capture') ??
      docAny.featurePolicy?.allowsFeature?.('display-capture');
    if (allows === false) {
      setDisplayCaptureBlocked(true);
    }
  }, []);

  const stopScreenCapture = useCallback(() => {
    if (sysSourceRef.current) {
      sysSourceRef.current.disconnect();
      sysSourceRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = null;
      screenVideoRef.current.removeAttribute('src');
      screenVideoRef.current.loop = false;
    }
    if (screenImageRef.current) {
      screenImageRef.current = null;
    }
    if (screenFileUrlRef.current) {
      URL.revokeObjectURL(screenFileUrlRef.current);
      screenFileUrlRef.current = null;
    }
    setHasScreen(false);
    setScreenSourceKind(null);
    setHasSystemAudioTrack(false);
    setIsEditingCrop(false);
  }, []);

  const stopRecordingInternalRef = useRef<() => void>(() => {});

  const startScreenCapture = useCallback(
    async (mode: CaptureMode, forceRepick = false) => {
      setErrorMessage(null);

      // If screen is already active and user switches to custom crop without forcing a repick,
      // immediately open the crop editor over the active screen!
      if (hasScreen && !forceRepick && mode === 'custom') {
        setCaptureMode('custom');
        setIsEditingCrop(true);
        return;
      }

      if (!navigator.mediaDevices?.getDisplayMedia) {
        setDisplayCaptureBlocked(true);
        setErrorMessage(
          'Tu navegador o vista integrada no habilita la captura de pantalla aquí. Abre la aplicación en una pestaña nueva o carga un video/imagen de fondo.'
        );
        return;
      }

      setCaptureMode(mode);
      try {
        const displaySurface =
          mode === 'monitor'
            ? 'monitor'
            : mode === 'window'
              ? 'window'
              : mode === 'browser'
                ? 'browser'
                : undefined;

        let stream: MediaStream;
        try {
          const constraints: DisplayMediaStreamOptions = {
            video: displaySurface
              ? ({
                  displaySurface,
                  frameRate: { ideal: settings.fps },
                } as MediaTrackConstraints)
              : { frameRate: { ideal: settings.fps } },
            audio: true,
          };
          stream = await navigator.mediaDevices.getDisplayMedia(constraints);
        } catch (firstErr) {
          const firstName = firstErr instanceof Error ? firstErr.name : '';
          const firstMsg = firstErr instanceof Error ? firstErr.message.toLowerCase() : '';
          const isPolicyOrCancel =
            firstName === 'NotAllowedError' ||
            firstMsg.includes('policy') ||
            firstMsg.includes('disallowed');

          if (isPolicyOrCancel) {
            throw firstErr;
          }

          // Fallback 1: plain video + audio without displaySurface/frameRate hints
          try {
            stream = await navigator.mediaDevices.getDisplayMedia({
              video: true,
              audio: true,
            });
          } catch (secondErr) {
            const secondName = secondErr instanceof Error ? secondErr.name : '';
            if (secondName === 'NotAllowedError') {
              throw secondErr;
            }
            // Fallback 2: video only (in case system audio loopback is unsupported)
            stream = await navigator.mediaDevices.getDisplayMedia({
              video: true,
              audio: false,
            });
          }
        }

        setDisplayCaptureBlocked(false);
        stopScreenCapture();
        screenStreamRef.current = stream;

        const videoEl = screenVideoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          videoEl.onloadedmetadata = () => {
            if (videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
              setScreenDims({
                width: videoEl.videoWidth,
                height: videoEl.videoHeight,
              });
            }
          };
          await videoEl.play().catch(() => {});
        }

        const vTrack = stream.getVideoTracks()[0];
        if (vTrack) {
          const trackSettings = vTrack.getSettings();
          if (trackSettings.width && trackSettings.height) {
            setScreenDims({ width: trackSettings.width, height: trackSettings.height });
          }
          vTrack.onended = () => {
            if (recorderRef.current && recorderRef.current.state !== 'inactive') {
              stopRecordingInternalRef.current();
            }
            stopScreenCapture();
          };
        }

        const audioTracks = stream.getAudioTracks();
        if (audioTracks.length > 0) {
          const ctx = ensureAudioGraph();
          const audioOnly = new MediaStream([audioTracks[0]]);
          const src = ctx.createMediaStreamSource(audioOnly);
          if (sysGainRef.current) {
            src.connect(sysGainRef.current);
          }
          sysSourceRef.current = src;
          setHasSystemAudioTrack(true);
        } else {
          setHasSystemAudioTrack(false);
        }

        setHasScreen(true);
        setScreenSourceKind('stream');
        if (mode === 'custom') {
          setIsEditingCrop(true);
        } else {
          setIsEditingCrop(false);
        }
      } catch (err) {
        const errName = err instanceof Error ? err.name : '';
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        const docAny = document as unknown as {
          featurePolicy?: { allowsFeature?: (name: string) => boolean };
          permissionsPolicy?: { allowsFeature?: (name: string) => boolean };
        };
        const policyAllows =
          docAny.permissionsPolicy?.allowsFeature?.('display-capture') ??
          docAny.featurePolicy?.allowsFeature?.('display-capture') ??
          true;

        const policyBlocked =
          !policyAllows ||
          msg.includes('policy') ||
          msg.includes('disallowed') ||
          msg.includes('display-capture');

        if (policyBlocked) {
          setDisplayCaptureBlocked(true);
          setErrorMessage(
            'La vista integrada bloquea la captura de pantalla (Permissions-Policy). Abre el estudio en una pestaña nueva para elegir pantalla/ventana/área, o carga un video o imagen de fondo.'
          );
        } else if (errName === 'NotAllowedError') {
          setErrorMessage(
            'No se otorgó permiso o se canceló la selección de pantalla.'
          );
        } else {
          setErrorMessage(
            `No se pudo iniciar la captura de pantalla${errName ? ` (${errName})` : ''}.`
          );
        }
      }
    },
    [ensureAudioGraph, hasScreen, settings.fps, stopScreenCapture]
  );

  const loadMediaFileAsScreen = useCallback(
    async (file: File, openCropEditor = false) => {
      setErrorMessage(null);
      stopScreenCapture();
      const url = URL.createObjectURL(file);
      screenFileUrlRef.current = url;

      if (file.type.startsWith('image/')) {
        const img = new Image();
        img.onload = () => {
          screenImageRef.current = img;
          setScreenDims({
            width: img.naturalWidth || 1920,
            height: img.naturalHeight || 1080,
          });
          setHasScreen(true);
          setScreenSourceKind('image-file');
          setDisplayCaptureBlocked(false);
          if (openCropEditor || captureMode === 'custom') {
            setCaptureMode('custom');
            setIsEditingCrop(true);
          }
        };
        img.onerror = () => {
          setErrorMessage('No se pudo cargar la imagen seleccionada.');
        };
        img.src = url;
        return;
      }

      if (file.type.startsWith('video/')) {
        const videoEl = screenVideoRef.current;
        if (!videoEl) return;
        videoEl.srcObject = null;
        videoEl.src = url;
        videoEl.loop = true;
        videoEl.muted = true;
        try {
          await videoEl.play();
          setScreenDims({
            width: videoEl.videoWidth || 1920,
            height: videoEl.videoHeight || 1080,
          });
          setHasScreen(true);
          setScreenSourceKind('video-file');
          setDisplayCaptureBlocked(false);
          if (openCropEditor || captureMode === 'custom') {
            setCaptureMode('custom');
            setIsEditingCrop(true);
          }
        } catch {
          setErrorMessage('No se pudo reproducir el archivo de video seleccionado.');
        }
        return;
      }

      setErrorMessage('Formato no compatible. Selecciona un archivo de video o imagen.');
    },
    [captureMode, stopScreenCapture]
  );

  const stopCamera = useCallback(() => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    if (camVideoRef.current) {
      camVideoRef.current.srcObject = null;
    }
    setHasCamera(false);
    setCamera((prev) => ({ ...prev, enabled: false }));
  }, []);

  const startCamera = useCallback(
    async (deviceId?: string) => {
      setErrorMessage(null);
      try {
        const targetId = deviceId ?? camera.deviceId;
        const stream = await navigator.mediaDevices.getUserMedia({
          video: targetId
            ? { deviceId: { exact: targetId }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (camStreamRef.current) {
          camStreamRef.current.getTracks().forEach((t) => t.stop());
        }
        camStreamRef.current = stream;
        if (camVideoRef.current) {
          camVideoRef.current.srcObject = stream;
          await camVideoRef.current.play().catch(() => {});
        }
        const activeId = stream.getVideoTracks()[0]?.getSettings()?.deviceId ?? targetId ?? '';
        setHasCamera(true);
        setCamera((prev) => ({ ...prev, enabled: true, deviceId: activeId }));
        await refreshDevices();
      } catch {
        setErrorMessage('No se pudo acceder a la cámara. Verifica los permisos del navegador.');
        setHasCamera(false);
        setCamera((prev) => ({ ...prev, enabled: false }));
      }
    },
    [camera.deviceId, refreshDevices]
  );

  const toggleCamera = useCallback(async () => {
    if (camera.enabled && hasCamera) {
      stopCamera();
    } else {
      await startCamera();
    }
  }, [camera.enabled, hasCamera, startCamera, stopCamera]);

  const stopMic = useCallback(() => {
    if (micSourceRef.current) {
      micSourceRef.current.disconnect();
      micSourceRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setHasMic(false);
    setMicAudio((prev) => ({ ...prev, enabled: false }));
  }, []);

  const startMic = useCallback(
    async (deviceId?: string) => {
      setErrorMessage(null);
      try {
        const targetId = deviceId ?? micAudio.deviceId;
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: targetId
            ? {
                deviceId: { exact: targetId },
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              }
            : {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
          video: false,
        });
        if (micSourceRef.current) {
          micSourceRef.current.disconnect();
          micSourceRef.current = null;
        }
        if (micStreamRef.current) {
          micStreamRef.current.getTracks().forEach((t) => t.stop());
        }
        micStreamRef.current = stream;

        const ctx = ensureAudioGraph();
        const src = ctx.createMediaStreamSource(stream);
        if (micGainRef.current) {
          src.connect(micGainRef.current);
        }
        micSourceRef.current = src;

        const activeId = stream.getAudioTracks()[0]?.getSettings()?.deviceId ?? targetId ?? '';
        setHasMic(true);
        setMicAudio((prev) => ({ ...prev, enabled: true, deviceId: activeId }));
        await refreshDevices();
      } catch {
        setErrorMessage('No se pudo acceder al micrófono. Verifica los permisos del navegador.');
        setHasMic(false);
        setMicAudio((prev) => ({ ...prev, enabled: false }));
      }
    },
    [ensureAudioGraph, micAudio.deviceId, refreshDevices]
  );

  const toggleMic = useCallback(async () => {
    if (micAudio.enabled && hasMic) {
      stopMic();
    } else {
      await startMic();
    }
  }, [hasMic, micAudio.enabled, startMic, stopMic]);

  // Draw one frame onto the compositor canvas
  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const st = stateRef.current;
    const screenVideo = screenVideoRef.current;
    const camVideo = camVideoRef.current;

    const screenImg = screenImageRef.current;
    const screenVideoReady =
      st.hasScreen &&
      st.screenSourceKind !== 'image-file' &&
      screenVideo &&
      screenVideo.readyState >= 2 &&
      screenVideo.videoWidth > 0;
    const screenImgReady =
      st.hasScreen &&
      st.screenSourceKind === 'image-file' &&
      screenImg &&
      screenImg.complete &&
      screenImg.naturalWidth > 0;
    const screenReady = screenVideoReady || screenImgReady;

    const camReady =
      st.hasCamera &&
      st.camera.enabled &&
      camVideo &&
      camVideo.readyState >= 2 &&
      camVideo.videoWidth > 0;

    let sx = 0;
    let sy = 0;
    let sw = 1280;
    let sh = 720;

    if (screenReady) {
      const vw = screenImgReady && screenImg ? screenImg.naturalWidth : screenVideo!.videoWidth;
      const vh = screenImgReady && screenImg ? screenImg.naturalHeight : screenVideo!.videoHeight;
      if (st.captureMode === 'custom' && !st.isEditingCrop) {
        sx = Math.max(0, Math.min(vw - 2, st.cropRect.x * vw));
        sy = Math.max(0, Math.min(vh - 2, st.cropRect.y * vh));
        sw = Math.max(32, Math.min(vw - sx, st.cropRect.width * vw));
        sh = Math.max(32, Math.min(vh - sy, st.cropRect.height * vh));
      } else {
        sx = 0;
        sy = 0;
        sw = vw;
        sh = vh;
      }
    }

    // Compute target output dimensions
    let targetW = sw;
    let targetH = sh;
    if (st.settings.resolution === '720p') {
      const scale = Math.min(1, 720 / sh, 1280 / sw);
      targetW = sw * scale;
      targetH = sh * scale;
    } else if (st.settings.resolution === '1080p') {
      const scale = Math.min(1, 1080 / sh, 1920 / sw);
      if (screenReady) {
        targetW = sw * scale;
        targetH = sh * scale;
      } else {
        targetW = 1920;
        targetH = 1080;
      }
    } else {
      // native, cap at 4K for safety
      const scale = Math.min(1, 2160 / sh, 3840 / sw);
      targetW = sw * scale;
      targetH = sh * scale;
    }

    const finalW = makeEven(targetW);
    const finalH = makeEven(targetH);

    // Avoid resizing canvas mid-recording
    if (st.recordingStatus === 'idle') {
      if (canvas.width !== finalW || canvas.height !== finalH) {
        canvas.width = finalW;
        canvas.height = finalH;
        setCanvasDims({ width: finalW, height: finalH });
      }
    }

    const cw = canvas.width;
    const ch = canvas.height;

    // Background fill
    ctx.fillStyle = '#0B0D11';
    ctx.fillRect(0, 0, cw, ch);

    if (screenImgReady && screenImg) {
      ctx.drawImage(screenImg, sx, sy, sw, sh, 0, 0, cw, ch);
      if (screenImg.naturalWidth !== screenDims.width || screenImg.naturalHeight !== screenDims.height) {
        setScreenDims({ width: screenImg.naturalWidth, height: screenImg.naturalHeight });
      }
    } else if (screenVideoReady && screenVideo) {
      ctx.drawImage(screenVideo, sx, sy, sw, sh, 0, 0, cw, ch);
      if (screenVideo.videoWidth !== screenDims.width || screenVideo.videoHeight !== screenDims.height) {
        setScreenDims({ width: screenVideo.videoWidth, height: screenVideo.videoHeight });
      }
    } else {
      // Subtle studio backdrop grid when only camera is active or before sharing screen
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.lineWidth = 1;
      const step = Math.round(cw / 16);
      for (let gx = step; gx < cw; gx += step) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, ch);
        ctx.stroke();
      }
      for (let gy = step; gy < ch; gy += step) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(cw, gy);
        ctx.stroke();
      }
    }

    // Draw camera overlay unless currently editing full-screen crop boundaries
    if (camReady && camVideo && !(st.captureMode === 'custom' && st.isEditingCrop)) {
      const boxW = Math.max(48, cw * st.camera.widthRatio);
      const aspectRatio = getAspectNumeric(st.camera.aspect, st.camera.maskShape);
      const boxH = Math.max(48, boxW / aspectRatio);
      const maxX = Math.max(0, cw - boxW);
      const maxY = Math.max(0, ch - boxH);
      const boxX = Math.max(0, Math.min(maxX, st.camera.x * cw));
      const boxY = Math.max(0, Math.min(maxY, st.camera.y * ch));

      // Subtle drop shadow behind mask
      if (st.camera.shadow) {
        ctx.save();
        ctx.globalAlpha = st.camera.opacity * 0.45;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
        ctx.shadowBlur = Math.max(12, cw * 0.018);
        ctx.shadowOffsetY = Math.max(4, cw * 0.006);
        traceMaskPath(ctx, boxX, boxY, boxW, boxH, st.camera);
        ctx.fillStyle = '#000000';
        ctx.fill();
        ctx.restore();
      }

      // Clipped camera frame
      ctx.save();
      ctx.globalAlpha = st.camera.opacity;
      traceMaskPath(ctx, boxX, boxY, boxW, boxH, st.camera);
      ctx.clip();

      // Cover fit math
      const vw = camVideo.videoWidth;
      const vh = camVideo.videoHeight;
      const vidAspect = vw / vh;
      const boxAspect = boxW / boxH;
      let csx = 0;
      let csy = 0;
      let csw = vw;
      let csh = vh;

      if (vidAspect > boxAspect) {
        csw = vh * boxAspect;
        csx = (vw - csw) / 2;
      } else {
        csh = vw / boxAspect;
        csy = (vh - csh) / 2;
      }

      if (st.camera.mirrored) {
        ctx.translate(boxX + boxW, boxY);
        ctx.scale(-1, 1);
        ctx.drawImage(camVideo, csx, csy, csw, csh, 0, 0, boxW, boxH);
      } else {
        ctx.drawImage(camVideo, csx, csy, csw, csh, boxX, boxY, boxW, boxH);
      }
      ctx.restore();

      // Mask border stroke
      if (st.camera.borderWidth > 0) {
        ctx.save();
        ctx.globalAlpha = st.camera.opacity;
        traceMaskPath(ctx, boxX, boxY, boxW, boxH, st.camera);
        ctx.lineWidth = st.camera.borderWidth * (cw / 1280);
        ctx.strokeStyle = st.camera.borderColor;
        ctx.stroke();
        ctx.restore();
      }
    }
  }, [screenDims.height, screenDims.width]);

  // Background-safe Web Worker compositor loop
  useEffect(() => {
    const workerCode = `
      let timer = null;
      self.onmessage = function(e) {
        if (e.data.cmd === 'start') {
          if (timer) clearInterval(timer);
          timer = setInterval(function() { self.postMessage('tick'); }, e.data.interval);
        } else if (e.data.cmd === 'stop') {
          if (timer) { clearInterval(timer); timer = null; }
        }
      };
    `;
    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(blob);
    const worker = new Worker(workerUrl);

    worker.onmessage = () => {
      if (stateRef.current.recordingStatus !== 'paused') {
        drawFrame();
      }
    };

    const interval = Math.max(15, Math.round(1000 / settings.fps));
    worker.postMessage({ cmd: 'start', interval });

    return () => {
      worker.postMessage({ cmd: 'stop' });
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
    };
  }, [drawFrame, settings.fps]);

  const stopTimer = useCallback(() => {
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  const startTimer = useCallback(() => {
    stopTimer();
    segmentStartRef.current = performance.now();
    timerIntervalRef.current = window.setInterval(() => {
      setElapsedMs(accumulatedMsRef.current + (performance.now() - segmentStartRef.current));
    }, 100);
  }, [stopTimer]);

  const beginActualRecording = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Ensure cropped canvas dimensions are settled
    drawFrame();
    try {
      lastThumbnailRef.current = canvas.toDataURL('image/jpeg', 0.78);
    } catch {
      lastThumbnailRef.current = '';
    }

    const canvasStream = canvas.captureStream(settings.fps);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    const hasAnyAudio =
      (hasSystemAudioTrack && systemAudio.enabled) || (hasMic && micAudio.enabled);

    if (hasAnyAudio && audioDestRef.current) {
      const ctx = ensureAudioGraph();
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const mixedAudioTracks = audioDestRef.current.stream.getAudioTracks();
      tracks.push(...mixedAudioTracks);
    }

    const combined = new MediaStream(tracks);
    const { mimeType, ext } = getSupportedRecorderMime();
    const videoBitsPerSecond =
      settings.bitrate === 'studio'
        ? 10_000_000
        : settings.bitrate === 'high'
          ? 5_500_000
          : 2_800_000;

    const options: MediaRecorderOptions = {
      videoBitsPerSecond,
      audioBitsPerSecond: 160_000,
    };
    if (mimeType) {
      options.mimeType = mimeType;
    }

    const recorder = new MediaRecorder(combined, options);
    chunksRef.current = [];

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = () => {
      stopTimer();
      const finalDuration = accumulatedMsRef.current;
      const finalMime = recorder.mimeType || mimeType || 'video/webm';
      const blob = new Blob(chunksRef.current, { type: finalMime });
      const url = URL.createObjectURL(blob);
      const count = Date.now();
      const item: RecordingItem = {
        id: crypto.randomUUID ? crypto.randomUUID() : String(count),
        name: `Grabación ${new Date().toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })}`,
        createdAt: count,
        durationMs: finalDuration,
        sizeBytes: blob.size,
        blob,
        url,
        mimeType: finalMime,
        sourceExt: finalMime.includes('mp4') ? 'mp4' : ext,
        width: canvas.width,
        height: canvas.height,
        thumbnailUrl: lastThumbnailRef.current,
      };
      setRecordings((prev) => [item, ...prev]);
      setRecordingStatus('idle');
      setElapsedMs(0);
      accumulatedMsRef.current = 0;
    };

    recorderRef.current = recorder;
    accumulatedMsRef.current = 0;
    setElapsedMs(0);
    recorder.start(250);
    setRecordingStatus('recording');
    startTimer();
  }, [
    drawFrame,
    ensureAudioGraph,
    hasMic,
    hasSystemAudioTrack,
    micAudio.enabled,
    settings.bitrate,
    settings.fps,
    startTimer,
    stopTimer,
    systemAudio.enabled,
  ]);

  const startRecording = useCallback(() => {
    setErrorMessage(null);
    if (!hasScreen && !(hasCamera && camera.enabled)) {
      setErrorMessage('Activa una pantalla o la cámara antes de iniciar la grabación.');
      return;
    }

    if (captureMode === 'custom' && isEditingCrop) {
      setIsEditingCrop(false);
    }

    if (settings.countdown) {
      setRecordingStatus('countdown');
      setCountdownValue(3);
      let rem = 3;
      const step = () => {
        rem -= 1;
        if (rem <= 0) {
          beginActualRecording();
        } else {
          setCountdownValue(rem);
          countdownTimeoutRef.current = window.setTimeout(step, 1000);
        }
      };
      countdownTimeoutRef.current = window.setTimeout(step, 1000);
    } else {
      // Wait 60ms so crop canvas dimensions settle if editingCrop just closed
      window.setTimeout(beginActualRecording, 60);
    }
  }, [
    beginActualRecording,
    camera.enabled,
    captureMode,
    hasCamera,
    hasScreen,
    isEditingCrop,
    settings.countdown,
  ]);

  const cancelCountdown = useCallback(() => {
    if (countdownTimeoutRef.current !== null) {
      window.clearTimeout(countdownTimeoutRef.current);
      countdownTimeoutRef.current = null;
    }
    setRecordingStatus('idle');
  }, []);

  const pauseRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state === 'recording') {
      rec.pause();
      accumulatedMsRef.current += performance.now() - segmentStartRef.current;
      stopTimer();
      setElapsedMs(accumulatedMsRef.current);
      setRecordingStatus('paused');
    }
  }, [stopTimer]);

  const resumeRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state === 'paused') {
      rec.resume();
      setRecordingStatus('recording');
      startTimer();
    }
  }, [startTimer]);

  const stopRecording = useCallback(() => {
    if (recordingStatus === 'countdown') {
      cancelCountdown();
      return;
    }
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      if (rec.state === 'recording') {
        accumulatedMsRef.current += performance.now() - segmentStartRef.current;
      }
      rec.stop();
    }
  }, [cancelCountdown, recordingStatus]);

  stopRecordingInternalRef.current = stopRecording;

  const deleteRecording = useCallback((id: string) => {
    setRecordings((prev) => {
      const target = prev.find((r) => r.id === id);
      if (target) {
        URL.revokeObjectURL(target.url);
      }
      return prev.filter((r) => r.id !== id);
    });
  }, []);

  const renameRecording = useCallback((id: string, name: string) => {
    setRecordings((prev) => prev.map((r) => (r.id === id ? { ...r, name } : r)));
  }, []);

  // Detect server-side FFmpeg availability for faster conversions
  useEffect(() => {
    fetch('./api/capabilities')
      .then(async (res) => {
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.includes('application/json')) return null;
        return res.json();
      })
      .then((data) => {
        if (data && data.ffmpegAvailable && Array.isArray(data.formats)) {
          setServerFfmpeg(true);
          setAvailableExportFormats(data.formats as ExportFormat[]);
        } else {
          setServerFfmpeg(false);
        }
      })
      .catch(() => {
        setServerFfmpeg(false);
      });
  }, []);

  const clearExportFeedback = useCallback(() => {
    setExportState((prev) => ({
      ...prev,
      status: null,
      error: null,
      progress: null,
    }));
  }, []);

  const estimateExportDuration = useCallback(
    (
      item: RecordingItem,
      targetFormat: ExportFormat,
      quality: ExportQuality
    ): ExportEstimate => {
      if (targetFormat === item.sourceExt) {
        return {
          requiresConversion: false,
          minSec: 0,
          maxSec: 0,
          label: 'Instantáneo (sin conversión)',
        };
      }

      const durSec = Math.max(2, item.durationMs / 1000);
      const resFactor = Math.max(
        0.45,
        Math.min(2.2, (item.width * item.height) / (1920 * 1080))
      );
      const qFactor = quality === 'high' ? 1.3 : quality === 'compact' ? 0.75 : 1.0;

      let minMult = 1.5;
      let maxMult = 3.0;
      const overhead = serverFfmpeg ? 2 : 5;

      if (serverFfmpeg) {
        if (targetFormat === 'webm') {
          minMult = 0.5;
          maxMult = 1.05;
        } else if (targetFormat === 'gif') {
          minMult = 0.3;
          maxMult = 0.7;
        } else {
          minMult = 0.2;
          maxMult = 0.45;
        }
      } else {
        if (targetFormat === 'webm') {
          minMult = 2.0;
          maxMult = 4.2;
        } else if (targetFormat === 'gif') {
          minMult = 1.1;
          maxMult = 2.2;
        } else {
          minMult = 1.5;
          maxMult = 3.2;
        }
      }

      const minSec = Math.max(2, Math.round(overhead + durSec * minMult * resFactor * qFactor));
      const maxSec = Math.max(
        minSec + 2,
        Math.round(overhead + 3 + durSec * maxMult * resFactor * qFactor)
      );

      let label: string;
      if (maxSec < 60) {
        label = `${minSec}–${maxSec} segundos`;
      } else {
        const loMin = Math.max(1, Math.round(minSec / 60));
        const hiMin = Math.max(loMin, Math.ceil(maxSec / 60));
        label =
          loMin === hiMin
            ? `~${loMin} ${loMin === 1 ? 'minuto' : 'minutos'}`
            : `${loMin}–${hiMin} minutos`;
      }

      return {
        requiresConversion: true,
        minSec,
        maxSec,
        label,
      };
    },
    [serverFfmpeg]
  );

  const triggerFileDownload = useCallback((blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, []);

  const exportRecording = useCallback(
    async (
      item: RecordingItem,
      targetFormat?: ExportFormat,
      quality: ExportQuality = 'high'
    ) => {
      if (exportState.isExporting) return;

      const resolvedFormat = (targetFormat ?? item.sourceExt) as ExportFormat;
      const safeName =
        item.name
          .replace(/[^a-z0-9\-_\s]/gi, '')
          .trim()
          .replace(/\s+/g, '-') || 'grabacion-prisma';

      // Default path: deliver original recorded format immediately without processing
      if (resolvedFormat === item.sourceExt) {
        triggerFileDownload(item.blob, `${safeName}.${item.sourceExt}`);
        setExportState({
          isExporting: false,
          progress: null,
          elapsedSec: 0,
          status: `Descargado al instante en formato original ${item.sourceExt.toUpperCase()} (${formatBytes(item.sizeBytes)}).`,
          error: null,
          targetFormat: resolvedFormat,
        });
        return;
      }

      const estimate = estimateExportDuration(item, resolvedFormat, quality);
      const startedAt = Date.now();

      setExportState({
        isExporting: true,
        progress: 4,
        elapsedSec: 0,
        status: `Preparando conversión a ${resolvedFormat.toUpperCase()}...`,
        error: null,
        targetFormat: resolvedFormat,
      });

      const elapsedTimer = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        setExportState((prev) => {
          if (!prev.isExporting) return prev;
          // If server FFmpeg doesn't stream granular progress, advance smoothly toward 90% based on estimate
          const estimatedMid = Math.max(4, (estimate.minSec + estimate.maxSec) / 2);
          const estimatedPct = serverFfmpeg
            ? Math.min(92, Math.max(prev.progress ?? 5, Math.round((elapsed / estimatedMid) * 90)))
            : prev.progress;
          return {
            ...prev,
            elapsedSec: elapsed,
            progress: estimatedPct,
          };
        });
      }, 400);

      try {
        let convertedBlob: Blob;

        if (serverFfmpeg) {
          setExportState((prev) => ({
            ...prev,
            status: `Convirtiendo a ${resolvedFormat.toUpperCase()}...`,
          }));
          const params = new URLSearchParams({
            format: resolvedFormat,
            quality,
            sourceExt: item.sourceExt,
            filename: safeName,
          });
          const response = await fetch(`./api/export?${params.toString()}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/octet-stream',
            },
            body: item.blob,
          });
          if (!response.ok) {
            const errData = await response.json().catch(() => null);
            throw new Error(errData?.error || `Error al exportar (${response.status})`);
          }
          convertedBlob = await response.blob();
        } else {
          convertedBlob = await convertVideoInBrowser(
            item.blob,
            item.sourceExt,
            resolvedFormat,
            quality,
            (pct) =>
              setExportState((prev) => ({
                ...prev,
                progress: pct,
              })),
            (msg) =>
              setExportState((prev) => ({
                ...prev,
                status: msg,
              }))
          );
        }

        triggerFileDownload(convertedBlob, `${safeName}.${resolvedFormat}`);
        setExportState({
          isExporting: false,
          progress: 100,
          elapsedSec: Math.floor((Date.now() - startedAt) / 1000),
          status: `Convertido y descargado en ${resolvedFormat.toUpperCase()} (${formatBytes(convertedBlob.size)}).`,
          error: null,
          targetFormat: resolvedFormat,
        });
      } catch (err) {
        setExportState({
          isExporting: false,
          progress: null,
          elapsedSec: Math.floor((Date.now() - startedAt) / 1000),
          status: null,
          error:
            err instanceof Error
              ? err.message
              : 'No se pudo completar la exportación.',
          targetFormat: resolvedFormat,
        });
      } finally {
        window.clearInterval(elapsedTimer);
      }
    },
    [estimateExportDuration, exportState.isExporting, serverFfmpeg, triggerFileDownload]
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopTimer();
      if (countdownTimeoutRef.current !== null) {
        window.clearTimeout(countdownTimeoutRef.current);
      }
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
    };
  }, [stopTimer]);

  return {
    canvasRef,
    screenVideoRef,
    camVideoRef,
    cameras,
    microphones,
    refreshDevices,
    captureMode,
    setCaptureMode,
    hasScreen,
    displayCaptureBlocked,
    hasSystemAudioTrack,
    hasCamera,
    hasMic,
    isEditingCrop,
    setIsEditingCrop,
    cropRect,
    setCropRect,
    camera,
    setCamera,
    systemAudio,
    setSystemAudio,
    micAudio,
    setMicAudio,
    systemLevel,
    micLevel,
    settings,
    setSettings,
    recordingStatus,
    countdownValue,
    elapsedMs,
    canvasDims,
    screenDims,
    recordings,
    errorMessage,
    setErrorMessage,
    startScreenCapture,
    loadMediaFileAsScreen,
    stopScreenCapture,
    startCamera,
    stopCamera,
    toggleCamera,
    startMic,
    stopMic,
    toggleMic,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    deleteRecording,
    renameRecording,
    serverFfmpeg,
    availableExportFormats,
    exportState,
    estimateExportDuration,
    exportRecording,
    clearExportFeedback,
  };
}
