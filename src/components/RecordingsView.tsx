import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Film,
  Loader2,
  Trash2,
  Video,
  Zap,
} from 'lucide-react';
import type { ExportFormat, ExportQuality, RecordingItem } from '../types/studio';
import { convertVideoInBrowser } from '../utils/clientFfmpeg';
import { EXPORT_FORMATS, formatBytes, formatDuration } from '../utils/maskGeometry';

interface RecordingsViewProps {
  recordings: RecordingItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onBackToStudio: () => void;
}

function formatApproxRange(minSec: number, maxSec: number): string {
  const lo = Math.max(2, Math.round(minSec));
  const hi = Math.max(lo + 2, Math.round(maxSec));
  if (hi < 60) {
    return `${lo}–${hi} segundos`;
  }
  const loMin = Math.max(1, Math.round(lo / 60));
  const hiMin = Math.max(loMin, Math.ceil(hi / 60));
  if (loMin === hiMin) {
    return `~${loMin} ${loMin === 1 ? 'minuto' : 'minutos'}`;
  }
  return `${loMin}–${hiMin} minutos`;
}

function estimateConversionRange(
  item: RecordingItem,
  targetFormat: ExportFormat,
  quality: ExportQuality,
  isServer: boolean
): string {
  const durSec = Math.max(2, item.durationMs / 1000);
  const resFactor = Math.max(0.45, Math.min(2.2, (item.width * item.height) / (1920 * 1080)));
  const qFactor = quality === 'high' ? 1.3 : quality === 'compact' ? 0.75 : 1.0;

  let minMult = 1.5;
  let maxMult = 3.0;
  let overhead = isServer ? 2 : 5;

  if (isServer) {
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

  const minSec = overhead + durSec * minMult * resFactor * qFactor;
  const maxSec = overhead + 3 + durSec * maxMult * resFactor * qFactor;
  return formatApproxRange(minSec, maxSec);
}

export const RecordingsView: React.FC<RecordingsViewProps> = ({
  recordings,
  selectedId,
  onSelect,
  onDelete,
  onRename,
  onBackToStudio,
}) => {
  const activeItem =
    recordings.find((r) => r.id === selectedId) ?? recordings[0] ?? null;

  const nativeFormat = (activeItem?.sourceExt === 'mp4' ? 'mp4' : 'webm') as ExportFormat;

  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>(nativeFormat);
  const [selectedQuality, setSelectedQuality] = useState<ExportQuality>('high');
  const [availableFormats, setAvailableFormats] = useState<string[]>([
    'mp4',
    'webm',
    'mov',
    'mkv',
    'avi',
    'gif',
  ]);
  const [serverFfmpeg, setServerFfmpeg] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<number | null>(null);
  const [exportElapsedSec, setExportElapsedSec] = useState(0);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // Sync default selected format to the recorded clip's native format whenever clip changes
  useEffect(() => {
    if (activeItem) {
      const nat = (activeItem.sourceExt === 'mp4' ? 'mp4' : 'webm') as ExportFormat;
      setSelectedFormat(nat);
      setExportStatus(null);
      setExportError(null);
    }
  }, [activeItem?.id, activeItem?.sourceExt]);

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
          setAvailableFormats(data.formats);
        } else {
          setServerFfmpeg(false);
        }
      })
      .catch(() => {
        setServerFfmpeg(false);
      });
  }, []);

  useEffect(() => {
    if (!isExporting) {
      setExportElapsedSec(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setExportElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [isExporting]);

  const requiresConversion = activeItem
    ? selectedFormat !== activeItem.sourceExt
    : false;

  const estimatedTimeLabel = useMemo(() => {
    if (!activeItem || !requiresConversion) return null;
    return estimateConversionRange(
      activeItem,
      selectedFormat,
      selectedQuality,
      serverFfmpeg
    );
  }, [activeItem, requiresConversion, selectedFormat, selectedQuality, serverFfmpeg]);

  const triggerBrowserDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExport = async () => {
    if (!activeItem || isExporting) return;
    setExportError(null);
    setExportStatus(null);

    const safeName =
      activeItem.name
        .replace(/[^a-z0-9\-_\s]/gi, '')
        .trim()
        .replace(/\s+/g, '-') || 'grabacion-prisma';

    // Default native format: instant download with zero conversion wait
    if (selectedFormat === activeItem.sourceExt) {
      triggerBrowserDownload(activeItem.blob, `${safeName}.${activeItem.sourceExt}`);
      setExportStatus(
        `Descargado al instante en formato original ${activeItem.sourceExt.toUpperCase()} (${formatBytes(activeItem.sizeBytes)}).`
      );
      return;
    }

    setIsExporting(true);
    setExportProgress(null);
    try {
      let convertedBlob: Blob;

      if (serverFfmpeg) {
        const params = new URLSearchParams({
          format: selectedFormat,
          quality: selectedQuality,
          sourceExt: activeItem.sourceExt,
          filename: safeName,
        });

        const response = await fetch(`./api/export?${params.toString()}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
          },
          body: activeItem.blob,
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => null);
          throw new Error(errData?.error || `Error al exportar (${response.status})`);
        }
        convertedBlob = await response.blob();
      } else {
        convertedBlob = await convertVideoInBrowser(
          activeItem.blob,
          activeItem.sourceExt,
          selectedFormat,
          selectedQuality,
          (pct) => setExportProgress(pct),
          (msg) => setExportStatus(msg)
        );
      }

      triggerBrowserDownload(convertedBlob, `${safeName}.${selectedFormat}`);
      setExportStatus(
        `Convertido y descargado en ${selectedFormat.toUpperCase()} (${formatBytes(convertedBlob.size)}).`
      );
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : 'No se pudo completar la exportación.'
      );
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  if (recordings.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[#0B0D11]">
        <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mb-4">
          <Film className="w-6 h-6 text-slate-400" />
        </div>
        <h2 className="text-lg font-semibold text-white mb-1.5">
          Aún no hay grabaciones
        </h2>
        <p className="text-sm text-slate-400 max-w-md mb-6">
          Cuando detengas una grabación en el estudio, aparecerá aquí lista para descargar de inmediato o convertir opcionalmente a otros formatos.
        </p>
        <button
          type="button"
          onClick={onBackToStudio}
          className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-medium transition-colors cursor-pointer"
        >
          Volver al estudio
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 bg-[#0B0D11]">
      {/* Left Sidebar: Recorded Clips List */}
      <aside className="w-full lg:w-[300px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#11141C] flex flex-col max-h-64 lg:max-h-none overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-300">
            Clips grabados
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {recordings.length}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {recordings.map((item) => {
            const active = activeItem?.id === item.id;
            return (
              <div
                key={item.id}
                onClick={() => onSelect(item.id)}
                className={`group flex items-center gap-3 p-2 rounded-lg border cursor-pointer transition-colors ${
                  active
                    ? 'bg-blue-600/15 border-blue-500/60'
                    : 'bg-[#0B0D11] border-white/[0.06] hover:border-white/20'
                }`}
              >
                <div className="w-16 h-10 rounded bg-black overflow-hidden shrink-0 border border-white/[0.08] flex items-center justify-center">
                  {item.thumbnailUrl ? (
                    <img
                      src={item.thumbnailUrl}
                      alt={item.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Video className="w-4 h-4 text-slate-500" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium text-slate-100 truncate">
                    {item.name}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5 truncate">
                    {formatDuration(item.durationMs)} · {formatBytes(item.sizeBytes)}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(item.id);
                  }}
                  title="Eliminar grabación"
                  className="p-1.5 rounded text-slate-500 hover:text-rose-400 hover:bg-white/[0.06] opacity-70 group-hover:opacity-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Main Preview & Multi-Format Export Stage */}
      {activeItem && (
        <div className="flex-1 overflow-y-auto p-4 lg:p-8">
          <div className="max-w-4xl mx-auto space-y-6">
            {/* Clip Header & Quick Native Download */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex-1 min-w-[220px]">
                <input
                  type="text"
                  value={activeItem.name}
                  onChange={(e) => onRename(activeItem.id, e.target.value)}
                  className="w-full max-w-md bg-transparent text-lg font-semibold text-white border-b border-transparent hover:border-white/20 focus:border-blue-500 outline-none pb-0.5"
                />
                <div className="flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums mt-1">
                  <span>{formatDuration(activeItem.durationMs)}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {activeItem.width}×{activeItem.height}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatBytes(activeItem.sizeBytes)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="uppercase">Grabado en {activeItem.sourceExt}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const safeName =
                    activeItem.name
                      .replace(/[^a-z0-9\-_\s]/gi, '')
                      .trim()
                      .replace(/\s+/g, '-') || 'grabacion';
                  triggerBrowserDownload(activeItem.blob, `${safeName}.${activeItem.sourceExt}`);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                Descarga rápida (.{activeItem.sourceExt})
              </button>
            </div>

            {/* Video Player */}
            <div className="rounded-lg overflow-hidden border border-white/[0.08] bg-black aspect-video flex items-center justify-center">
              <video
                key={activeItem.id}
                src={activeItem.url}
                controls
                playsInline
                className="w-full h-full object-contain"
              />
            </div>

            {/* Format Export Panel */}
            <div className="p-5 rounded-xl bg-[#11141C] border border-white/[0.08] space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Exportar grabación
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Por defecto descarga el formato original sin espera. Opcionalmente elige otro formato para convertirlo.
                  </p>
                </div>

                {/* Quality Selector only applies when converting to another format */}
                {requiresConversion && (
                  <div className="inline-flex items-center p-1 rounded-lg bg-[#0B0D11] border border-white/[0.08]">
                    {(
                      [
                        { id: 'high', label: 'Alta calidad' },
                        { id: 'medium', label: 'Equilibrada' },
                        { id: 'compact', label: 'Compacta' },
                      ] as const
                    ).map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        disabled={isExporting}
                        onClick={() => setSelectedQuality(q.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                          selectedQuality === q.id
                            ? 'bg-[#1D2230] text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Format Cards Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {EXPORT_FORMATS.map((fmt) => {
                  const supported = availableFormats.includes(fmt.id);
                  const isNative = fmt.id === activeItem.sourceExt;
                  const active = selectedFormat === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      disabled={!supported || isExporting}
                      onClick={() => {
                        setSelectedFormat(fmt.id);
                        setExportStatus(null);
                        setExportError(null);
                      }}
                      className={`p-3 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-blue-600/15 border-blue-500 text-white'
                          : 'bg-[#0B0D11] border-white/[0.08] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">{fmt.label}</span>
                        <span
                          className={`text-[11px] font-mono ${
                            isNative ? 'text-emerald-400' : 'text-slate-400'
                          }`}
                        >
                          {isNative ? 'Original · Sin espera' : fmt.codec}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                        {fmt.description}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Conversion Warning + Estimated Time when picking non-native format */}
              {requiresConversion && estimatedTimeLabel && (
                <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-start gap-3 text-xs text-amber-100">
                  <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 leading-relaxed">
                    <div>
                      Convertir de <span className="font-mono font-semibold uppercase">{activeItem.sourceExt}</span> a{' '}
                      <span className="font-mono font-semibold uppercase">{selectedFormat}</span> requiere recodificar el video
                      {!serverFfmpeg ? ' directamente en tu navegador' : ''}, por lo que tomará un momento antes de iniciar la descarga.
                    </div>
                    <div className="text-amber-300 font-medium tabular-nums">
                      Tiempo estimado aproximado: {estimatedTimeLabel}
                    </div>
                  </div>
                </div>
              )}

              {/* Export Progress Bar when converting */}
              {isExporting && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-300 font-mono tabular-nums">
                    <span>
                      {exportProgress !== null
                        ? `Progreso: ${exportProgress}%`
                        : 'Procesando video...'}
                    </span>
                    <span>Transcurrido: {formatDuration(exportElapsedSec * 1000)}</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-[width] duration-200"
                      style={{
                        width: `${exportProgress !== null ? Math.max(4, exportProgress) : 35}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Export Action & Status */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/[0.06]">
                <div className="text-xs min-h-[20px]">
                  {exportError && (
                    <span className="text-rose-400">{exportError}</span>
                  )}
                  {exportStatus && !exportError && (
                    <span className="inline-flex items-center gap-1.5 text-emerald-400">
                      {!isExporting && <CheckCircle2 className="w-3.5 h-3.5" />}
                      {exportStatus}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleExport}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-55 ${
                    requiresConversion
                      ? 'bg-blue-600 hover:bg-blue-500'
                      : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  {isExporting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {exportProgress !== null
                        ? `Convirtiendo (${exportProgress}%)...`
                        : `Convirtiendo a ${selectedFormat.toUpperCase()}...`}
                    </>
                  ) : requiresConversion ? (
                    <>
                      <Download className="w-4 h-4" />
                      Convertir y exportar en {selectedFormat.toUpperCase()}
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      Descargar {selectedFormat.toUpperCase()} (instantáneo)
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
