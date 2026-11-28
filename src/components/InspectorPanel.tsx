import React, { useState } from 'react';
import {
  Camera,
  FlipHorizontal2,
  Mic,
  Monitor,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AudioSourceConfig,
  CameraAspect,
  CameraConfig,
  CaptureMode,
  CropAspectPreset,
  CropRect,
  MaskShape,
  MediaDeviceOption,
  RecordingSettings,
  RecordingStatus,
} from '../types/studio';
import { getAspectNumeric, getMaskSvgPath } from '../utils/maskGeometry';

interface InspectorPanelProps {
  captureMode: CaptureMode;
  hasScreen: boolean;
  hasSystemAudioTrack: boolean;
  hasCamera: boolean;
  hasMic: boolean;
  isEditingCrop: boolean;
  setIsEditingCrop: (v: boolean) => void;
  cropRect: CropRect;
  setCropRect: React.Dispatch<React.SetStateAction<CropRect>>;
  cropAspect: CropAspectPreset;
  setCropAspect: (preset: CropAspectPreset) => void;
  screenDims: { width: number; height: number };
  canvasDims: { width: number; height: number };
  cameras: MediaDeviceOption[];
  microphones: MediaDeviceOption[];
  camera: CameraConfig;
  setCamera: React.Dispatch<React.SetStateAction<CameraConfig>>;
  systemAudio: AudioSourceConfig;
  setSystemAudio: React.Dispatch<React.SetStateAction<AudioSourceConfig>>;
  micAudio: AudioSourceConfig;
  setMicAudio: React.Dispatch<React.SetStateAction<AudioSourceConfig>>;
  systemLevel: number;
  micLevel: number;
  settings: RecordingSettings;
  setSettings: React.Dispatch<React.SetStateAction<RecordingSettings>>;
  recordingStatus: RecordingStatus;
  onRefreshDevices: () => void;
  onSelectCaptureMode: (mode: CaptureMode, forceRepick?: boolean) => void;
  onLoadMediaFile: (file: File, openCrop?: boolean) => void;
  onStartCamera: (deviceId?: string) => void;
  onStopCamera: () => void;
  onStartMic: (deviceId?: string) => void;
  onStopMic: () => void;
}

const MASK_OPTIONS: { id: MaskShape; label: string }[] = [
  { id: 'circle', label: 'Círculo' },
  { id: 'rounded-rect', label: 'Cuadrado' },
  { id: 'triangle', label: 'Triángulo' },
  { id: 'diamond', label: 'Diamante' },
  { id: 'pentagon', label: 'Pentágono' },
  { id: 'hexagon', label: 'Hexágono' },
  { id: 'octagon', label: 'Octágono' },
  { id: 'star', label: 'Estrella' },
  { id: 'custom-polygon', label: 'Polígono' },
];

const BORDER_COLORS = [
  '#ffffff',
  '#0f172a',
  '#e11d48',
  '#3b82f6',
  '#10b981',
  '#f59e0b',
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  captureMode,
  hasScreen,
  hasSystemAudioTrack,
  hasCamera,
  hasMic,
  isEditingCrop,
  setIsEditingCrop,
  cropRect,
  setCropRect,
  cropAspect,
  setCropAspect,
  screenDims,
  canvasDims,
  cameras,
  microphones,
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
  onRefreshDevices,
  onSelectCaptureMode,
  onLoadMediaFile,
  onStartCamera,
  onStopCamera,
  onStartMic,
  onStopMic,
}) => {
  const [activeTab, setActiveTab] = useState<'sources' | 'mask' | 'settings'>('sources');
  const isRecordingLocked = recordingStatus !== 'idle';

  const applyAspectCrop = (preset: CropAspectPreset) => {
    setCropAspect(preset);
    if (preset === 'free') return;

    const targetRatio =
      preset === '16:9'
        ? 16 / 9
        : preset === '9:16'
          ? 9 / 16
          : preset === '4:3'
            ? 4 / 3
            : 1;
    const screenAspect =
      screenDims.height > 0 ? screenDims.width / screenDims.height : 16 / 9;

    let w = cropRect.width;
    let h = (w * screenAspect) / targetRatio;
    if (h > 0.9) {
      h = 0.8;
      w = (h * targetRatio) / screenAspect;
    }
    if (w > 0.95) {
      w = 0.85;
      h = (w * screenAspect) / targetRatio;
    }
    const x = Math.max(0, Math.min(1 - w, 0.5 - w / 2));
    const y = Math.max(0, Math.min(1 - h, 0.5 - h / 2));
    setCropRect({ x, y, width: w, height: h });
  };

  const snapCamera = (corner: 'tl' | 'tr' | 'bl' | 'br' | 'center') => {
    const aspectNum = getAspectNumeric(camera.aspect, camera.maskShape);
    const w = camera.widthRatio;
    const h = (w * canvasDims.width) / (aspectNum * canvasDims.height);
    const padX = 0.035;
    const padY = 0.05;
    if (corner === 'tl') setCamera((p) => ({ ...p, x: padX, y: padY }));
    if (corner === 'tr') setCamera((p) => ({ ...p, x: Math.max(0, 1 - w - padX), y: padY }));
    if (corner === 'bl') setCamera((p) => ({ ...p, x: padX, y: Math.max(0, 1 - h - padY) }));
    if (corner === 'br')
      setCamera((p) => ({ ...p, x: Math.max(0, 1 - w - padX), y: Math.max(0, 1 - h - padY) }));
    if (corner === 'center')
      setCamera((p) => ({
        ...p,
        x: Math.max(0, 0.5 - w / 2),
        y: Math.max(0, 0.5 - h / 2),
      }));
  };

  const isPolygonShape =
    camera.maskShape !== 'circle' && camera.maskShape !== 'rounded-rect';

  return (
    <aside className="w-full lg:w-[348px] shrink-0 border-t lg:border-t-0 lg:border-l border-white/[0.08] bg-[#11141C] flex flex-col h-full overflow-hidden">
      {/* Inspector Tab Switcher */}
      <div className="p-3 border-b border-white/[0.08] shrink-0">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0B0D11] border border-white/[0.06]">
          <button
            type="button"
            onClick={() => setActiveTab('sources')}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'sources'
                ? 'bg-[#1D2230] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            Fuentes
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mask')}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'mask'
                ? 'bg-[#1D2230] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Máscara
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'settings'
                ? 'bg-[#1D2230] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Ajustes
          </button>
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {activeTab === 'sources' && (
          <>
            {/* Screen / Custom Area Section */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-300">
                  Captura de pantalla
                </h3>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {hasScreen ? `${screenDims.width}×${screenDims.height}` : 'Inactiva'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'monitor', label: 'Pantalla completa' },
                    { id: 'window', label: 'Ventana' },
                    { id: 'browser', label: 'Pestaña' },
                    { id: 'custom', label: 'Área personalizada' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isRecordingLocked}
                    onClick={() => onSelectCaptureMode(opt.id)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium border text-left transition-colors whitespace-nowrap truncate cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      captureMode === opt.id && hasScreen
                        ? 'bg-blue-600/15 border-blue-500/60 text-blue-200'
                        : 'bg-[#0B0D11] border-white/[0.08] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B0D11] border border-white/[0.08] hover:border-white/20 text-xs text-slate-300 transition-colors cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5 text-slate-400" />
                  Cargar video o imagen
                  <input
                    type="file"
                    accept="video/*,image/*"
                    className="hidden"
                    disabled={isRecordingLocked}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onLoadMediaFile(f, captureMode === 'custom');
                      e.target.value = '';
                    }}
                  />
                </label>
                {hasScreen && (
                  <button
                    type="button"
                    disabled={isRecordingLocked}
                    onClick={() => onSelectCaptureMode(captureMode, true)}
                    className="px-3 py-2 rounded-lg bg-[#0B0D11] border border-white/[0.08] hover:border-white/20 text-xs text-slate-300 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45"
                  >
                    Cambiar fuente
                  </button>
                )}
              </div>

              {captureMode === 'custom' && hasScreen && (
                <div className="p-3 rounded-lg bg-[#0B0D11] border border-white/[0.08] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-300">
                      Proporción del área
                    </span>
                    <button
                      type="button"
                      disabled={isRecordingLocked}
                      onClick={() => {
                        setCropAspect('free');
                        setCropRect({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restablecer
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(['free', '16:9', '9:16', '4:3', '1:1'] as const).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={isRecordingLocked}
                        onClick={() => applyAspectCrop(preset)}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                          cropAspect === preset
                            ? 'bg-blue-600 text-white border-blue-500'
                            : 'bg-white/[0.04] text-slate-300 border-white/[0.08] hover:text-white'
                        }`}
                      >
                        {preset === 'free' ? 'Libre' : preset}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums pt-1 border-t border-white/[0.06]">
                    <span>
                      {Math.round(cropRect.width * screenDims.width)} ×{' '}
                      {Math.round(cropRect.height * screenDims.height)} px
                    </span>
                    <button
                      type="button"
                      disabled={isRecordingLocked}
                      onClick={() => setIsEditingCrop(!isEditingCrop)}
                      className="text-blue-400 hover:text-blue-300 font-sans font-medium cursor-pointer"
                    >
                      {isEditingCrop ? 'Fijar recorte' : 'Editar recorte'}
                    </button>
                  </div>
                </div>
              )}
            </section>

            <div className="h-px bg-white/[0.06]" />

            {/* Camera Device Section */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Camera className="w-4 h-4 text-slate-400" />
                  <h3 className="text-xs font-semibold text-slate-300">Cámara</h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onRefreshDevices}
                    title="Actualizar dispositivos"
                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      hasCamera && camera.enabled ? onStopCamera() : onStartCamera()
                    }
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      hasCamera && camera.enabled
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                        : 'bg-white/[0.06] text-slate-300 border border-white/[0.08] hover:text-white'
                    }`}
                  >
                    {hasCamera && camera.enabled ? 'Activa' : 'Activar'}
                  </button>
                </div>
              </div>

              <select
                value={camera.deviceId}
                onChange={(e) => {
                  const id = e.target.value;
                  setCamera((prev) => ({ ...prev, deviceId: id }));
                  if (hasCamera && camera.enabled) {
                    onStartCamera(id);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0D11] border border-white/[0.08] text-xs text-slate-200 outline-none focus:border-blue-500"
              >
                {cameras.length === 0 && <option value="">Cámara predeterminada</option>}
                {cameras.map((c) => (
                  <option key={c.deviceId} value={c.deviceId}>
                    {c.label}
                  </option>
                ))}
              </select>
            </section>

            <div className="h-px bg-white/[0.06]" />

            {/* System Audio Section */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-slate-400" />
                  <h3 className="text-xs font-semibold text-slate-300">Audio del equipo</h3>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSystemAudio((prev) => ({ ...prev, muted: !prev.muted }))
                  }
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                    hasSystemAudioTrack && !systemAudio.muted
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : 'bg-white/[0.04] text-slate-400 border-white/[0.08]'
                  }`}
                >
                  {systemAudio.muted ? 'Silenciado' : hasSystemAudioTrack ? 'Capturando' : 'Sin señal'}
                </button>
              </div>

              {!hasSystemAudioTrack && (
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Al seleccionar pantalla o pestaña, marca la casilla <span className="text-slate-200 font-medium">Compartir audio</span> para capturar el sonido del sistema.
                </p>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setSystemAudio((prev) => ({ ...prev, muted: !prev.muted }))
                    }
                    className="text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Silenciar audio del equipo"
                  >
                    {systemAudio.muted ? (
                      <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={systemAudio.muted ? 0 : systemAudio.volume}
                    onChange={(e) =>
                      setSystemAudio((prev) => ({
                        ...prev,
                        muted: false,
                        volume: parseFloat(e.target.value),
                      }))
                    }
                    className="studio-slider flex-1 mx-3"
                  />
                  <span className="font-mono text-[11px] tabular-nums text-slate-400 w-9 text-right">
                    {Math.round((systemAudio.muted ? 0 : systemAudio.volume) * 100)}%
                  </span>
                </div>

                {/* Live VU Bar */}
                <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-[width] duration-75"
                    style={{ width: `${systemLevel}%` }}
                  />
                </div>
              </div>
            </section>

            <div className="h-px bg-white/[0.06]" />

            {/* Microphone Section */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Mic className="w-4 h-4 text-slate-400" />
                  <h3 className="text-xs font-semibold text-slate-300">Micrófono</h3>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    hasMic && micAudio.enabled ? onStopMic() : onStartMic()
                  }
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    hasMic && micAudio.enabled
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                      : 'bg-white/[0.06] text-slate-300 border border-white/[0.08] hover:text-white'
                  }`}
                >
                  {hasMic && micAudio.enabled ? 'Activo' : 'Activar'}
                </button>
              </div>

              <select
                value={micAudio.deviceId}
                onChange={(e) => {
                  const id = e.target.value;
                  setMicAudio((prev) => ({ ...prev, deviceId: id }));
                  if (hasMic && micAudio.enabled) {
                    onStartMic(id);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0D11] border border-white/[0.08] text-xs text-slate-200 outline-none focus:border-blue-500"
              >
                {microphones.length === 0 && (
                  <option value="">Micrófono predeterminado</option>
                )}
                {microphones.map((m) => (
                  <option key={m.deviceId} value={m.deviceId}>
                    {m.label}
                  </option>
                ))}
              </select>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setMicAudio((prev) => ({ ...prev, muted: !prev.muted }))
                    }
                    className="text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Silenciar micrófono"
                  >
                    {micAudio.muted ? (
                      <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                    ) : (
                      <Mic className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={micAudio.muted ? 0 : micAudio.volume}
                    onChange={(e) =>
                      setMicAudio((prev) => ({
                        ...prev,
                        muted: false,
                        volume: parseFloat(e.target.value),
                      }))
                    }
                    className="studio-slider flex-1 mx-3"
                  />
                  <span className="font-mono text-[11px] tabular-nums text-slate-400 w-9 text-right">
                    {Math.round((micAudio.muted ? 0 : micAudio.volume) * 100)}%
                  </span>
                </div>

                {/* Live Mic VU Bar */}
                <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full bg-blue-500 transition-[width] duration-75"
                    style={{ width: `${micLevel}%` }}
                  />
                </div>
              </div>
            </section>
          </>
        )}

        {activeTab === 'mask' && (
          <>
            {!hasCamera && (
              <div className="p-3.5 rounded-lg bg-[#0B0D11] border border-white/[0.08] flex items-center justify-between gap-3">
                <p className="text-xs text-slate-400">
                  Activa la cámara para ver la máscara en vivo sobre la pantalla.
                </p>
                <button
                  type="button"
                  onClick={() => onStartCamera()}
                  className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Activar
                </button>
              </div>
            )}

            {/* Mask Shape Selector */}
            <section className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-300">
                Máscara de cámara
              </h3>
              <div className="grid grid-cols-3 gap-2">
                {MASK_OPTIONS.map((item) => {
                  const active = camera.maskShape === item.id;
                  const svgPath = getMaskSvgPath(item.id, camera, 36);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        setCamera((prev) => ({ ...prev, maskShape: item.id }))
                      }
                      className={`flex flex-col items-center gap-1.5 p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-600/15 border-blue-500/70 text-white'
                          : 'bg-[#0B0D11] border-white/[0.08] text-slate-400 hover:text-slate-200 hover:border-white/20'
                      }`}
                    >
                      <svg viewBox="0 0 36 36" className="w-7 h-7">
                        <path
                          d={svgPath}
                          fill={active ? 'rgba(59,130,246,0.3)' : 'rgba(255,255,255,0.08)'}
                          stroke={active ? '#60a5fa' : '#94a3b8'}
                          strokeWidth="1.6"
                        />
                      </svg>
                      <span className="text-[11px] font-medium whitespace-nowrap">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Conditional Shape Geometry Controls */}
            {camera.maskShape === 'rounded-rect' && (
              <section className="p-3 rounded-lg bg-[#0B0D11] border border-white/[0.08] space-y-3.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Redondez de esquinas</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {camera.cornerRadius}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    step={1}
                    value={camera.cornerRadius}
                    onChange={(e) =>
                      setCamera((prev) => ({
                        ...prev,
                        cornerRadius: Number(e.target.value),
                      }))
                    }
                    className="studio-slider w-full"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs text-slate-300 block">Proporción del marco</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['1:1', '4:3', '16:9'] as CameraAspect[]).map((asp) => (
                      <button
                        key={asp}
                        type="button"
                        onClick={() => setCamera((prev) => ({ ...prev, aspect: asp }))}
                        className={`py-1.5 rounded text-xs font-mono border transition-colors cursor-pointer ${
                          camera.aspect === asp
                            ? 'bg-blue-600 text-white border-blue-500'
                            : 'bg-white/[0.04] text-slate-300 border-white/[0.08]'
                        }`}
                      >
                        {asp}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {isPolygonShape && (
              <section className="p-3 rounded-lg bg-[#0B0D11] border border-white/[0.08] space-y-3.5">
                {camera.maskShape === 'custom-polygon' && (
                  <>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">Lados del polígono</span>
                        <span className="font-mono tabular-nums text-slate-400">
                          {camera.polygonSides}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={3}
                        max={12}
                        step={1}
                        value={camera.polygonSides}
                        onChange={(e) =>
                          setCamera((prev) => ({
                            ...prev,
                            polygonSides: Number(e.target.value),
                          }))
                        }
                        className="studio-slider w-full"
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-300">Modo estrella</span>
                      <button
                        type="button"
                        onClick={() =>
                          setCamera((prev) => ({
                            ...prev,
                            polygonStar: !prev.polygonStar,
                          }))
                        }
                        className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
                          camera.polygonStar
                            ? 'bg-blue-600 text-white border-blue-500'
                            : 'bg-white/[0.04] text-slate-400 border-white/[0.08]'
                        }`}
                      >
                        {camera.polygonStar ? 'Activado' : 'Desactivado'}
                      </button>
                    </div>

                    {camera.polygonStar && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-300">Profundidad de puntas</span>
                          <span className="font-mono tabular-nums text-slate-400">
                            {Math.round(camera.polygonInnerRatio * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.25}
                          max={0.85}
                          step={0.02}
                          value={camera.polygonInnerRatio}
                          onChange={(e) =>
                            setCamera((prev) => ({
                              ...prev,
                              polygonInnerRatio: Number(e.target.value),
                            }))
                          }
                          className="studio-slider w-full"
                        />
                      </div>
                    )}
                  </>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Rotación</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {camera.polygonRotation}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={5}
                    value={camera.polygonRotation}
                    onChange={(e) =>
                      setCamera((prev) => ({
                        ...prev,
                        polygonRotation: Number(e.target.value),
                      }))
                    }
                    className="studio-slider w-full"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Suavizado de vértices</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {camera.polygonCornerRoundness}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={30}
                    step={1}
                    value={camera.polygonCornerRoundness}
                    onChange={(e) =>
                      setCamera((prev) => ({
                        ...prev,
                        polygonCornerRoundness: Number(e.target.value),
                      }))
                    }
                    className="studio-slider w-full"
                  />
                </div>
              </section>
            )}

            <div className="h-px bg-white/[0.06]" />

            {/* Size, Opacity & Position */}
            <section className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">Opacidad</span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {Math.round(camera.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.02}
                  value={camera.opacity}
                  onChange={(e) =>
                    setCamera((prev) => ({ ...prev, opacity: Number(e.target.value) }))
                  }
                  className="studio-slider w-full"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">Tamaño</span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {Math.round(camera.widthRatio * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.65}
                  step={0.01}
                  value={camera.widthRatio}
                  onChange={(e) =>
                    setCamera((prev) => ({
                      ...prev,
                      widthRatio: Number(e.target.value),
                    }))
                  }
                  className="studio-slider w-full"
                />
              </div>

              <div className="space-y-2">
                <span className="text-xs text-slate-300 font-medium block">
                  Posición rápida
                </span>
                <div className="grid grid-cols-5 gap-1.5">
                  {(
                    [
                      { id: 'tl', label: 'Sup I' },
                      { id: 'tr', label: 'Sup D' },
                      { id: 'center', label: 'Centro' },
                      { id: 'bl', label: 'Inf I' },
                      { id: 'br', label: 'Inf D' },
                    ] as const
                  ).map((pos) => (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() => snapCamera(pos.id)}
                      className="py-1.5 px-1 rounded bg-[#0B0D11] border border-white/[0.08] hover:border-white/25 text-[11px] text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500">
                  También puedes arrastrar y redimensionar la cámara directamente sobre el lienzo.
                </p>
              </div>
            </section>

            <div className="h-px bg-white/[0.06]" />

            {/* Border, Mirror & Shadow */}
            <section className="space-y-3.5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">Grosor del borde</span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {camera.borderWidth} px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={1}
                  value={camera.borderWidth}
                  onChange={(e) =>
                    setCamera((prev) => ({
                      ...prev,
                      borderWidth: Number(e.target.value),
                    }))
                  }
                  className="studio-slider w-full"
                />
              </div>

              {camera.borderWidth > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-300">Color del borde</span>
                  <div className="flex items-center gap-1.5">
                    {BORDER_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() =>
                          setCamera((prev) => ({ ...prev, borderColor: color }))
                        }
                        style={{ backgroundColor: color }}
                        className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${
                          camera.borderColor === color
                            ? 'border-blue-400 scale-110 ring-2 ring-blue-500/40'
                            : 'border-white/25'
                        }`}
                        aria-label={`Color ${color}`}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-slate-300 flex items-center gap-1.5">
                  <FlipHorizontal2 className="w-3.5 h-3.5 text-slate-400" />
                  Modo espejo horizontal
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCamera((prev) => ({ ...prev, mirrored: !prev.mirrored }))
                  }
                  className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
                    camera.mirrored
                      ? 'bg-blue-600 text-white border-blue-500'
                      : 'bg-white/[0.04] text-slate-400 border-white/[0.08]'
                  }`}
                >
                  {camera.mirrored ? 'Activo' : 'Normal'}
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-300">Sombra flotante</span>
                <button
                  type="button"
                  onClick={() =>
                    setCamera((prev) => ({ ...prev, shadow: !prev.shadow }))
                  }
                  className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
                    camera.shadow
                      ? 'bg-blue-600 text-white border-blue-500'
                      : 'bg-white/[0.04] text-slate-400 border-white/[0.08]'
                  }`}
                >
                  {camera.shadow ? 'Activa' : 'Sin sombra'}
                </button>
              </div>
            </section>
          </>
        )}

        {activeTab === 'settings' && (
          <div className="space-y-5">
            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-300">
                Resolución de salida
              </h3>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: '720p', label: '720p HD' },
                    { id: '1080p', label: '1080p FHD' },
                    { id: 'native', label: 'Nativa' },
                  ] as const
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    disabled={isRecordingLocked}
                    onClick={() =>
                      setSettings((prev) => ({ ...prev, resolution: r.id }))
                    }
                    className={`py-2 px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer disabled:opacity-45 ${
                      settings.resolution === r.id
                        ? 'bg-blue-600/15 border-blue-500/70 text-white'
                        : 'bg-[#0B0D11] border-white/[0.08] text-slate-300'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-300">
                Cuadros por segundo (FPS)
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {([30, 60] as const).map((fps) => (
                  <button
                    key={fps}
                    type="button"
                    disabled={isRecordingLocked}
                    onClick={() => setSettings((prev) => ({ ...prev, fps }))}
                    className={`py-2 px-3 rounded-lg text-xs font-mono tabular-nums border transition-colors cursor-pointer disabled:opacity-45 ${
                      settings.fps === fps
                        ? 'bg-blue-600/15 border-blue-500/70 text-white'
                        : 'bg-[#0B0D11] border-white/[0.08] text-slate-300'
                    }`}
                  >
                    {fps} FPS
                  </button>
                ))}
              </div>
            </section>

            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-300">
                Tasa de bits (Bitrate)
              </h3>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'standard', label: 'Estándar' },
                    { id: 'high', label: 'Alta' },
                    { id: 'studio', label: 'Estudio' },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    disabled={isRecordingLocked}
                    onClick={() =>
                      setSettings((prev) => ({ ...prev, bitrate: b.id }))
                    }
                    className={`py-2 px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer disabled:opacity-45 ${
                      settings.bitrate === b.id
                        ? 'bg-blue-600/15 border-blue-500/70 text-white'
                        : 'bg-[#0B0D11] border-white/[0.08] text-slate-300'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </section>

            <div className="h-px bg-white/[0.06]" />

            <section className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-slate-200">
                  Cuenta regresiva (3s)
                </div>
                <div className="text-[11px] text-slate-500">
                  Muestra 3, 2, 1 antes de empezar a grabar
                </div>
              </div>
              <button
                type="button"
                disabled={isRecordingLocked}
                onClick={() =>
                  setSettings((prev) => ({ ...prev, countdown: !prev.countdown }))
                }
                className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                  settings.countdown
                    ? 'bg-blue-600 text-white border-blue-500'
                    : 'bg-[#0B0D11] text-slate-400 border-white/[0.08]'
                }`}
              >
                {settings.countdown ? 'Activa' : 'Omitir'}
              </button>
            </section>
          </div>
        )}
      </div>
    </aside>
  );
};
