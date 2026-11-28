import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Crop,
  Mic,
  MicOff,
  Monitor,
  Pause,
  Play,
  Square,
  Volume2,
  VolumeX,
  AppWindow,
  Globe,
  Circle,
  ExternalLink,
  Upload,
} from 'lucide-react';
import type {
  AudioSourceConfig,
  CameraConfig,
  CaptureMode,
  CropAspectPreset,
  CropRect,
  RecordingStatus,
} from '../types/studio';
import { formatDuration, getAspectNumeric } from '../utils/maskGeometry';

interface StageViewportProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  canvasDims: { width: number; height: number };
  screenDims: { width: number; height: number };
  captureMode: CaptureMode;
  hasScreen: boolean;
  displayCaptureBlocked: boolean;
  hasCamera: boolean;
  hasMic: boolean;
  hasSystemAudioTrack: boolean;
  isEditingCrop: boolean;
  setIsEditingCrop: (v: boolean) => void;
  cropRect: CropRect;
  setCropRect: React.Dispatch<React.SetStateAction<CropRect>>;
  cropAspect: CropAspectPreset;
  camera: CameraConfig;
  setCamera: React.Dispatch<React.SetStateAction<CameraConfig>>;
  systemAudio: AudioSourceConfig;
  setSystemAudio: React.Dispatch<React.SetStateAction<AudioSourceConfig>>;
  micAudio: AudioSourceConfig;
  recordingStatus: RecordingStatus;
  countdownValue: number;
  elapsedMs: number;
  onSelectCaptureMode: (mode: CaptureMode) => void;
  onLoadMediaFile: (file: File, openCrop?: boolean) => void;
  onStopScreen: () => void;
  onToggleCamera: () => void;
  onToggleMic: () => void;
  onStartRecording: () => void;
  onPauseRecording: () => void;
  onResumeRecording: () => void;
  onStopRecording: () => void;
}

type DragMode =
  | { kind: 'cam-move'; startX: number; startY: number; initX: number; initY: number }
  | {
      kind: 'cam-resize';
      corner: 'nw' | 'ne' | 'sw' | 'se';
      startX: number;
      startY: number;
      initX: number;
      initY: number;
      initW: number;
    }
  | { kind: 'crop-move'; startX: number; startY: number; init: CropRect }
  | {
      kind: 'crop-resize';
      handle: 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';
      startX: number;
      startY: number;
      init: CropRect;
    };

export const StageViewport: React.FC<StageViewportProps> = ({
  canvasRef,
  canvasDims,
  screenDims,
  captureMode,
  hasScreen,
  displayCaptureBlocked,
  hasCamera,
  hasMic,
  hasSystemAudioTrack,
  isEditingCrop,
  setIsEditingCrop,
  cropRect,
  setCropRect,
  cropAspect,
  camera,
  setCamera,
  systemAudio,
  setSystemAudio,
  micAudio,
  recordingStatus,
  countdownValue,
  elapsedMs,
  onSelectCaptureMode,
  onLoadMediaFile,
  onStopScreen,
  onToggleCamera,
  onToggleMic,
  onStartRecording,
  onPauseRecording,
  onResumeRecording,
  onStopRecording,
}) => {
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const [dragMode, setDragMode] = useState<DragMode | null>(null);
  const [camHovered, setCamHovered] = useState(false);

  const aspectNum = getAspectNumeric(camera.aspect, camera.maskShape);
  const camNormW = camera.widthRatio;
  const camNormH = (camNormW * canvasDims.width) / (aspectNum * canvasDims.height);
  const clampedCamX = Math.max(0, Math.min(Math.max(0, 1 - camNormW), camera.x));
  const clampedCamY = Math.max(0, Math.min(Math.max(0, 1 - camNormH), camera.y));

  const getPresetRatio = useCallback((): number | null => {
    switch (cropAspect) {
      case '16:9':
        return 16 / 9;
      case '9:16':
        return 9 / 16;
      case '4:3':
        return 4 / 3;
      case '1:1':
        return 1;
      default:
        return null;
    }
  }, [cropAspect]);

  useEffect(() => {
    if (!dragMode) return;

    const handleMove = (e: PointerEvent) => {
      const box = stageBoxRef.current?.getBoundingClientRect();
      if (!box || box.width === 0 || box.height === 0) return;

      const dx = (e.clientX - dragMode.startX) / box.width;
      const dy = (e.clientY - dragMode.startY) / box.height;

      if (dragMode.kind === 'cam-move') {
        const maxX = Math.max(0, 1 - camNormW);
        const maxY = Math.max(0, 1 - camNormH);
        const nx = Math.max(0, Math.min(maxX, dragMode.initX + dx));
        const ny = Math.max(0, Math.min(maxY, dragMode.initY + dy));
        setCamera((prev) => ({ ...prev, x: nx, y: ny }));
      } else if (dragMode.kind === 'cam-resize') {
        const delta =
          dragMode.corner === 'se' || dragMode.corner === 'ne' ? dx : -dx;
        const newW = Math.max(0.1, Math.min(0.65, dragMode.initW + delta));
        const newH = (newW * canvasDims.width) / (aspectNum * canvasDims.height);
        let nx = dragMode.initX;
        let ny = dragMode.initY;

        if (dragMode.corner === 'nw' || dragMode.corner === 'sw') {
          nx = dragMode.initX + (dragMode.initW - newW);
        }
        if (dragMode.corner === 'nw' || dragMode.corner === 'ne') {
          const oldH = (dragMode.initW * canvasDims.width) / (aspectNum * canvasDims.height);
          ny = dragMode.initY + (oldH - newH);
        }

        nx = Math.max(0, Math.min(Math.max(0, 1 - newW), nx));
        ny = Math.max(0, Math.min(Math.max(0, 1 - newH), ny));
        setCamera((prev) => ({ ...prev, widthRatio: newW, x: nx, y: ny }));
      } else if (dragMode.kind === 'crop-move') {
        const nx = Math.max(0, Math.min(1 - dragMode.init.width, dragMode.init.x + dx));
        const ny = Math.max(0, Math.min(1 - dragMode.init.height, dragMode.init.y + dy));
        setCropRect({ ...dragMode.init, x: nx, y: ny });
      } else if (dragMode.kind === 'crop-resize') {
        const minSize = 0.1;
        let { x, y, width, height } = dragMode.init;
        const h = dragMode.handle;

        if (h.includes('e')) {
          width = Math.max(minSize, Math.min(1 - x, dragMode.init.width + dx));
        }
        if (h.includes('s')) {
          height = Math.max(minSize, Math.min(1 - y, dragMode.init.height + dy));
        }
        if (h.includes('w')) {
          const newX = Math.max(0, Math.min(dragMode.init.x + dragMode.init.width - minSize, dragMode.init.x + dx));
          width = dragMode.init.width + (dragMode.init.x - newX);
          x = newX;
        }
        if (h.includes('n')) {
          const newY = Math.max(0, Math.min(dragMode.init.y + dragMode.init.height - minSize, dragMode.init.y + dy));
          height = dragMode.init.height + (dragMode.init.y - newY);
          y = newY;
        }

        const ratio = getPresetRatio();
        if (ratio && screenDims.width > 0 && screenDims.height > 0) {
          const screenAspect = screenDims.width / screenDims.height;
          if (h === 'n' || h === 's') {
            const targetW = (height * ratio) / screenAspect;
            if (x + targetW <= 1 && targetW >= minSize) {
              width = targetW;
            } else {
              width = 1 - x;
              height = Math.min(1 - y, (width * screenAspect) / ratio);
            }
          } else {
            const targetH = (width * screenAspect) / ratio;
            if (y + targetH <= 1 && targetH >= minSize) {
              height = targetH;
            } else {
              height = 1 - y;
              width = Math.min(1 - x, (height * ratio) / screenAspect);
            }
          }
        }

        setCropRect({ x, y, width, height });
      }
    };

    const handleUp = () => setDragMode(null);

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [
    aspectNum,
    camNormH,
    camNormW,
    canvasDims.height,
    canvasDims.width,
    dragMode,
    getPresetRatio,
    screenDims.height,
    screenDims.width,
    setCamera,
    setCropRect,
  ]);

  const showCameraOverlay =
    hasCamera && camera.enabled && !(captureMode === 'custom' && isEditingCrop);
  const showCropEditor = hasScreen && captureMode === 'custom' && isEditingCrop;
  const isEmptyStage = !hasScreen && !(hasCamera && camera.enabled);

  const cropPixelW = Math.round(cropRect.width * screenDims.width);
  const cropPixelH = Math.round(cropRect.height * screenDims.height);

  return (
    <div className="flex flex-col flex-1 min-w-0 h-full bg-[#0B0D11]">
      {/* Canvas Stage Area */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center p-4 lg:p-6 overflow-hidden">
        <div
          ref={stageBoxRef}
          className="relative flex items-center justify-center max-w-full max-h-full rounded-lg overflow-hidden border border-white/[0.08] bg-[#07090C] shadow-2xl"
          style={{
            aspectRatio: `${canvasDims.width} / ${canvasDims.height}`,
            width: canvasDims.width >= canvasDims.height ? '100%' : 'auto',
            height: canvasDims.height > canvasDims.width ? '100%' : 'auto',
            maxHeight: '100%',
            maxWidth: '100%',
          }}
        >
          <canvas
            ref={canvasRef}
            className="w-full h-full block object-contain"
          />

          {/* Empty Stage Onboarding */}
          {isEmptyStage && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#0B0D11]/90">
              <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mb-4">
                <Monitor className="w-6 h-6 text-slate-300" />
              </div>
              <h2 className="text-lg font-semibold text-white tracking-tight mb-1.5">
                Prepara tu estudio de grabación
              </h2>
              <p className="text-sm text-slate-400 max-w-md mb-6 leading-relaxed">
                Selecciona una pantalla, ventana o área personalizada y activa tu cámara con máscaras geométricas en tiempo real.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onSelectCaptureMode('monitor')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Monitor className="w-4 h-4" />
                  Compartir pantalla
                </button>
                <button
                  type="button"
                  onClick={() => onSelectCaptureMode('custom')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-slate-100 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Crop className="w-4 h-4" />
                  Área personalizada
                </button>
                <button
                  type="button"
                  onClick={onToggleCamera}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-slate-100 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Activar cámara
                </button>
                <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-slate-100 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                  <Upload className="w-4 h-4" />
                  Cargar video o imagen
                  <input
                    type="file"
                    accept="video/*,image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onLoadMediaFile(f, true);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {displayCaptureBlocked && (
                <div className="mt-5 p-3.5 rounded-lg bg-[#11141C] border border-amber-500/35 max-w-lg text-left space-y-2.5">
                  <p className="text-xs text-amber-200 leading-relaxed">
                    La vista previa incrustada tiene bloqueado el permiso de captura de pantalla del navegador (<span className="font-mono">display-capture</span>). Ábrelo en una pestaña independiente para elegir cualquier pantalla, ventana o área personalizada, o carga un video/imagen arriba.
                  </p>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-100 text-xs font-medium transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Abrir estudio en pestaña nueva
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Interactive Draggable & Resizable Camera Overlay Hitbox */}
          {showCameraOverlay && (
            <div
              onPointerEnter={() => setCamHovered(true)}
              onPointerLeave={() => setCamHovered(false)}
              onPointerDown={(e) => {
                e.stopPropagation();
                setDragMode({
                  kind: 'cam-move',
                  startX: e.clientX,
                  startY: e.clientY,
                  initX: clampedCamX,
                  initY: clampedCamY,
                });
              }}
              style={{
                left: `${clampedCamX * 100}%`,
                top: `${clampedCamY * 100}%`,
                width: `${camNormW * 100}%`,
                height: `${camNormH * 100}%`,
              }}
              className={`absolute select-none touch-none cursor-grab active:cursor-grabbing transition-[outline] duration-150 ${
                camHovered || dragMode?.kind.startsWith('cam')
                  ? 'outline-2 outline-dashed outline-blue-400/90'
                  : 'outline-1 outline-transparent'
              }`}
              title="Arrastra para mover la cámara o usa las esquinas para redimensionar"
            >
              {(camHovered || dragMode?.kind.startsWith('cam')) && (
                <>
                  {/* Live numeric readout while adjusting */}
                  <div className="absolute -top-7 left-0 px-2 py-0.5 rounded bg-[#0B0D11]/90 border border-white/15 text-[11px] font-mono tabular-nums text-slate-200 whitespace-nowrap pointer-events-none">
                    {Math.round(camera.widthRatio * 100)}% · Opacidad {Math.round(camera.opacity * 100)}%
                  </div>

                  {/* 4 Corner Resize Handles */}
                  {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
                    const posClass =
                      corner === 'nw'
                        ? '-top-1.5 -left-1.5 cursor-nwse-resize'
                        : corner === 'ne'
                          ? '-top-1.5 -right-1.5 cursor-nesw-resize'
                          : corner === 'sw'
                            ? '-bottom-1.5 -left-1.5 cursor-nesw-resize'
                            : '-bottom-1.5 -right-1.5 cursor-nwse-resize';
                    return (
                      <div
                        key={corner}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setDragMode({
                            kind: 'cam-resize',
                            corner,
                            startX: e.clientX,
                            startY: e.clientY,
                            initX: clampedCamX,
                            initY: clampedCamY,
                            initW: camera.widthRatio,
                          });
                        }}
                        className={`absolute w-3.5 h-3.5 rounded-sm bg-blue-500 border border-white shadow-sm ${posClass}`}
                      />
                    );
                  })}
                </>
              )}
            </div>
          )}

          {/* Interactive Custom Crop Overlay */}
          {showCropEditor && (
            <div className="absolute inset-0 select-none touch-none">
              {/* Scrim panels around crop area */}
              <div
                className="absolute bg-black/65 pointer-events-none"
                style={{ left: 0, top: 0, right: 0, height: `${cropRect.y * 100}%` }}
              />
              <div
                className="absolute bg-black/65 pointer-events-none"
                style={{
                  left: 0,
                  top: `${(cropRect.y + cropRect.height) * 100}%`,
                  right: 0,
                  bottom: 0,
                }}
              />
              <div
                className="absolute bg-black/65 pointer-events-none"
                style={{
                  left: 0,
                  top: `${cropRect.y * 100}%`,
                  width: `${cropRect.x * 100}%`,
                  height: `${cropRect.height * 100}%`,
                }}
              />
              <div
                className="absolute bg-black/65 pointer-events-none"
                style={{
                  left: `${(cropRect.x + cropRect.width) * 100}%`,
                  top: `${cropRect.y * 100}%`,
                  right: 0,
                  height: `${cropRect.height * 100}%`,
                }}
              />

              {/* Active Crop Box */}
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDragMode({
                    kind: 'crop-move',
                    startX: e.clientX,
                    startY: e.clientY,
                    init: { ...cropRect },
                  });
                }}
                style={{
                  left: `${cropRect.x * 100}%`,
                  top: `${cropRect.y * 100}%`,
                  width: `${cropRect.width * 100}%`,
                  height: `${cropRect.height * 100}%`,
                }}
                className="absolute border-2 border-blue-400 cursor-move"
              >
                {/* Rule of thirds subtle guides */}
                <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 opacity-35">
                  <div className="border-r border-b border-white/30" />
                  <div className="border-r border-b border-white/30" />
                  <div className="border-b border-white/30" />
                  <div className="border-r border-b border-white/30" />
                  <div className="border-r border-b border-white/30" />
                  <div className="border-b border-white/30" />
                  <div className="border-r border-white/30" />
                  <div className="border-r border-white/30" />
                  <div />
                </div>

                {/* Top Crop Info & Apply Action */}
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`absolute left-0 flex items-center gap-2 bg-[#12151E] border border-white/15 rounded-md px-2.5 py-1 shadow-lg whitespace-nowrap ${
                    cropRect.y < 0.09 ? 'top-2 left-2' : '-top-10 left-0'
                  }`}
                >
                  <span className="text-xs font-mono tabular-nums text-slate-200">
                    {cropPixelW} × {cropPixelH} px
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsEditingCrop(false)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    Aplicar área
                  </button>
                </div>

                {/* 8 Crop Resize Handles */}
                {(['nw', 'ne', 'sw', 'se', 'n', 's', 'e', 'w'] as const).map((handle) => {
                  const posMap: Record<typeof handle, string> = {
                    nw: '-top-1.5 -left-1.5 cursor-nwse-resize',
                    ne: '-top-1.5 -right-1.5 cursor-nesw-resize',
                    sw: '-bottom-1.5 -left-1.5 cursor-nesw-resize',
                    se: '-bottom-1.5 -right-1.5 cursor-nwse-resize',
                    n: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize',
                    s: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize',
                    w: 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize',
                    e: 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize',
                  };
                  return (
                    <div
                      key={handle}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setDragMode({
                          kind: 'crop-resize',
                          handle,
                          startX: e.clientX,
                          startY: e.clientY,
                          init: { ...cropRect },
                        });
                      }}
                      className={`absolute w-3 h-3 rounded-xs bg-white border border-blue-600 shadow ${posMap[handle]}`}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {/* Countdown Overlay */}
          {recordingStatus === 'countdown' && (
            <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-4 z-20">
              <div className="text-7xl font-bold font-mono tabular-nums text-white tracking-tight">
                {countdownValue}
              </div>
              <button
                type="button"
                onClick={onStopRecording}
                className="px-4 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-sm text-slate-200 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Transport & Quick Controls Bar */}
      <div className="border-t border-white/[0.08] bg-[#11141C] px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
        {/* Left: Capture Target Segmented Switcher */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="inline-flex items-center p-1 rounded-lg bg-[#0B0D11] border border-white/[0.08]">
            {(
              [
                { id: 'monitor', label: 'Pantalla', icon: Monitor },
                { id: 'window', label: 'Ventana', icon: AppWindow },
                { id: 'browser', label: 'Pestaña', icon: Globe },
                { id: 'custom', label: 'Área', icon: Crop },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = captureMode === item.id && hasScreen;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={recordingStatus !== 'idle'}
                  onClick={() => onSelectCaptureMode(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    active
                      ? 'bg-blue-600 text-white'
                      : captureMode === item.id
                        ? 'bg-white/[0.08] text-white'
                        : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {hasScreen && captureMode === 'custom' && recordingStatus === 'idle' && (
            <button
              type="button"
              onClick={() => setIsEditingCrop(!isEditingCrop)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isEditingCrop
                  ? 'bg-blue-600/20 border-blue-500/50 text-blue-300'
                  : 'bg-white/[0.04] border-white/[0.08] text-slate-300 hover:text-white'
              }`}
            >
              {isEditingCrop ? 'Fijar área' : 'Ajustar área'}
            </button>
          )}

          {hasScreen && recordingStatus === 'idle' && (
            <button
              type="button"
              onClick={onStopScreen}
              className="px-2.5 py-1.5 rounded-md text-xs text-slate-400 hover:text-rose-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Quitar pantalla
            </button>
          )}
        </div>

        {/* Center/Right: Quick Media Toggles + Recording Clock + Transport */}
        <div className="flex items-center gap-3 shrink-0">
          {/* Quick Hardware Toggles */}
          <div className="hidden sm:flex items-center gap-1.5 pr-3 border-r border-white/[0.08]">
            <button
              type="button"
              onClick={onToggleCamera}
              title={hasCamera && camera.enabled ? 'Desactivar cámara' : 'Activar cámara'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                hasCamera && camera.enabled
                  ? 'bg-white/[0.09] border-white/[0.15] text-white'
                  : 'bg-transparent border-white/[0.06] text-slate-400 hover:text-slate-200'
              }`}
            >
              {hasCamera && camera.enabled ? (
                <Camera className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <CameraOff className="w-3.5 h-3.5" />
              )}
              Cámara
            </button>

            <button
              type="button"
              onClick={onToggleMic}
              title={hasMic && micAudio.enabled ? 'Desactivar micrófono' : 'Activar micrófono'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                hasMic && micAudio.enabled && !micAudio.muted
                  ? 'bg-white/[0.09] border-white/[0.15] text-white'
                  : 'bg-transparent border-white/[0.06] text-slate-400 hover:text-slate-200'
              }`}
            >
              {hasMic && micAudio.enabled && !micAudio.muted ? (
                <Mic className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <MicOff className="w-3.5 h-3.5" />
              )}
              Mic
            </button>

            {hasSystemAudioTrack && (
              <button
                type="button"
                onClick={() =>
                  setSystemAudio((prev) => ({ ...prev, muted: !prev.muted }))
                }
                title={systemAudio.muted ? 'Activar audio del equipo' : 'Silenciar audio del equipo'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                  !systemAudio.muted && systemAudio.enabled
                    ? 'bg-white/[0.09] border-white/[0.15] text-white'
                    : 'bg-transparent border-white/[0.06] text-slate-400 hover:text-slate-200'
                }`}
              >
                {!systemAudio.muted && systemAudio.enabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
                Sistema
              </button>
            )}
          </div>

          {/* Live Clock & Canvas Specs */}
          <div className="flex items-center gap-2.5 px-2.5 py-1 rounded-md bg-[#0B0D11] border border-white/[0.08]">
            {recordingStatus === 'recording' && (
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
            )}
            {recordingStatus === 'paused' && (
              <span className="text-[11px] font-medium text-amber-400">PAUSA</span>
            )}
            <span className="font-mono text-sm font-medium tabular-nums text-white">
              {formatDuration(elapsedMs)}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums hidden md:inline">
              · {canvasDims.width}×{canvasDims.height}
            </span>
          </div>

          {/* Transport Actions */}
          {recordingStatus === 'idle' && (
            <button
              type="button"
              onClick={onStartRecording}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Circle className="w-3.5 h-3.5 fill-current" />
              Iniciar grabación
            </button>
          )}

          {recordingStatus === 'countdown' && (
            <button
              type="button"
              onClick={onStopRecording}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancelar ({countdownValue}s)
            </button>
          )}

          {(recordingStatus === 'recording' || recordingStatus === 'paused') && (
            <div className="flex items-center gap-2">
              {recordingStatus === 'recording' ? (
                <button
                  type="button"
                  onClick={onPauseRecording}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5" />
                  Pausar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onResumeRecording}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Reanudar
                </button>
              )}

              <button
                type="button"
                onClick={onStopRecording}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Detener
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
