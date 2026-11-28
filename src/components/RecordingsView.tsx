import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Trash2,
  Video,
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

export const RecordingsView: React.FC<RecordingsViewProps> = ({
  recordings,
  selectedId,
  onSelect,
  onDelete,
  onRename,
  onBackToStudio,
}) => {
  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>('mp4');
  const [selectedQuality, setSelectedQuality] = useState<ExportQuality>('high');
  const [availableFormats, setAvailableFormats] = useState<string[]>([
    'mp4',
    'webm',
    'mov',
    'mkv',
    'avi',
    'gif',
  ]);
  const [serverFfmpeg, setServerFfmpeg] = useState<boolean | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<number | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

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

  const activeItem =
    recordings.find((r) => r.id === selectedId) ?? recordings[0] ?? null;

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

  const handleDirectDownload = () => {
    if (!activeItem) return;
    const safeName = activeItem.name.replace(/[^a-z0-9\-_\s]/gi, '').trim().replace(/\s+/g, '-') || 'grabacion';
    triggerBrowserDownload(activeItem.blob, `${safeName}.${activeItem.sourceExt}`);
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

    // If format matches original and quality is medium, we can still run FFmpeg or download directly
    if (selectedFormat === activeItem.sourceExt && selectedQuality === 'medium') {
      triggerBrowserDownload(activeItem.blob, `${safeName}.${selectedFormat}`);
      setExportStatus(`Descargado como ${selectedFormat.toUpperCase()}.`);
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
        `Exportado en ${selectedFormat.toUpperCase()} (${formatBytes(convertedBlob.size)}).`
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
          Cuando detengas una grabación en el estudio, aparecerá aquí lista para previsualizar y exportar a MP4, WebM, MOV, MKV, AVI o GIF.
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
                onClick={() => {
                  onSelect(item.id);
                  setExportStatus(null);
                  setExportError(null);
                }}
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
            {/* Clip Header & Rename */}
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
                  <span className="uppercase">{activeItem.sourceExt}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDirectDownload}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Descargar original (.{activeItem.sourceExt})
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
                    Exportar a formato de video
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Elige el contenedor y nivel de compresión para tu publicación o editor.
                  </p>
                </div>

                {/* Quality Selector */}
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
                      onClick={() => setSelectedQuality(q.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        selectedQuality === q.id
                          ? 'bg-[#1D2230] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Format Cards Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {EXPORT_FORMATS.map((fmt) => {
                  const supported = availableFormats.includes(fmt.id);
                  const active = selectedFormat === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      disabled={!supported}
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
                        <span className="text-[11px] font-mono text-slate-400">
                          {fmt.codec}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                        {fmt.description}
                      </p>
                    </button>
                  );
                })}
              </div>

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
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-blue-600/50 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isExporting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {exportProgress !== null
                        ? `Convirtiendo (${exportProgress}%)...`
                        : `Convirtiendo a ${selectedFormat.toUpperCase()}...`}
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      Exportar en {selectedFormat.toUpperCase()}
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
