/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Circle, Film, Monitor, X } from 'lucide-react';
import { InspectorPanel } from './components/InspectorPanel';
import { RecordingsView } from './components/RecordingsView';
import { StageViewport } from './components/StageViewport';
import { useMediaStudio } from './hooks/useMediaStudio';
import type { CropAspectPreset } from './types/studio';
import { formatDuration } from './utils/maskGeometry';

export default function App() {
  const studio = useMediaStudio();
  const [view, setView] = useState<'studio' | 'recordings'>('studio');
  const [selectedRecordingId, setSelectedRecordingId] = useState<string | null>(null);
  const [cropAspect, setCropAspect] = useState<CropAspectPreset>('free');

  const prevRecordingsCountRef = useRef(0);

  // Automatically navigate to the newly finished recording for preview & export
  useEffect(() => {
    if (studio.recordings.length > prevRecordingsCountRef.current) {
      const newest = studio.recordings[0];
      if (newest) {
        setSelectedRecordingId(newest.id);
        setView('recordings');
      }
    }
    prevRecordingsCountRef.current = studio.recordings.length;
  }, [studio.recordings]);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0D11] text-slate-100 overflow-hidden">
      {/* Hidden hardware video decoders kept inside viewport so browsers never suspend frame decoding */}
      <video
        ref={studio.screenVideoRef}
        muted
        playsInline
        autoPlay
        className="fixed bottom-0 right-0 w-2 h-2 opacity-[0.001] pointer-events-none -z-50"
      />
      <video
        ref={studio.camVideoRef}
        muted
        playsInline
        autoPlay
        className="fixed bottom-0 right-0 w-2 h-2 opacity-[0.001] pointer-events-none -z-50"
      />

      {/* Top Navigation Bar (3-zone contract) */}
      <header className="h-14 shrink-0 border-b border-white/[0.08] bg-[#11141C] px-5 flex items-center justify-between gap-8">
        <a
          href="#studio"
          onClick={(e) => {
            e.preventDefault();
            setView('studio');
          }}
          className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          Prisma Studio
        </a>

        <nav className="flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => setView('studio')}
            className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              view === 'studio'
                ? 'border-rose-500 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            <Monitor className="w-4 h-4" />
            Estudio
          </button>

          <button
            type="button"
            onClick={() => setView('recordings')}
            className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              view === 'recordings'
                ? 'border-rose-500 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            <Film className="w-4 h-4" />
            Grabaciones
            {studio.recordings.length > 0 && (
              <span className="font-mono text-xs tabular-nums text-slate-400">
                ({studio.recordings.length})
              </span>
            )}
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {studio.recordingStatus === 'recording' || studio.recordingStatus === 'paused' ? (
            <button
              type="button"
              onClick={() => {
                setView('studio');
              }}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-rose-600/15 border border-rose-500/40 text-rose-200 text-xs font-mono tabular-nums whitespace-nowrap shrink-0 cursor-pointer"
            >
              {studio.recordingStatus === 'recording' && (
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
              )}
              {studio.recordingStatus === 'paused' ? 'PAUSA' : 'REC'}{' '}
              {formatDuration(studio.elapsedMs)}
            </button>
          ) : view === 'recordings' ? (
            <button
              type="button"
              onClick={() => setView('studio')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Circle className="w-3.5 h-3.5 fill-current" />
              Nueva grabación
            </button>
          ) : (
            <button
              type="button"
              onClick={() => studio.startScreenCapture(studio.captureMode, studio.hasScreen)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5" />
              {studio.hasScreen ? 'Cambiar pantalla' : 'Elegir pantalla'}
            </button>
          )}
        </div>
      </header>

      {/* Non-blocking Error Notification Bar */}
      {studio.errorMessage && (
        <div className="shrink-0 bg-rose-950/70 border-b border-rose-500/30 px-5 py-2 flex flex-wrap items-center justify-between gap-4 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{studio.errorMessage}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {studio.displayCaptureBlocked && (
              <a
                href={typeof window !== 'undefined' ? window.location.href : '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 font-medium whitespace-nowrap"
              >
                Abrir en pestaña nueva
              </a>
            )}
            <button
              type="button"
              onClick={() => studio.setErrorMessage(null)}
              className="p-1 text-rose-300 hover:text-white cursor-pointer"
              aria-label="Cerrar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Proactive Iframe Display-Capture Policy Notice */}
      {!studio.errorMessage && studio.displayCaptureBlocked && !studio.hasScreen && (
        <div className="shrink-0 bg-amber-950/50 border-b border-amber-500/30 px-5 py-2 flex flex-wrap items-center justify-between gap-4 text-xs text-amber-100">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Este visor integrado restringe la captura de pantalla (<span className="font-mono">display-capture</span>), aunque cámara y micrófono funcionan. Ábrelo en una pestaña nueva para elegir pantalla, ventana o área personalizada.
            </span>
          </div>
          <a
            href={typeof window !== 'undefined' ? window.location.href : '#'}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1 rounded bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-50 font-medium whitespace-nowrap shrink-0"
          >
            Abrir en pestaña nueva
          </a>
        </div>
      )}

      {/* Main Workspace */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {view === 'studio' ? (
          <>
            <StageViewport
              canvasRef={studio.canvasRef}
              canvasDims={studio.canvasDims}
              screenDims={studio.screenDims}
              captureMode={studio.captureMode}
              hasScreen={studio.hasScreen}
              displayCaptureBlocked={studio.displayCaptureBlocked}
              hasCamera={studio.hasCamera}
              hasMic={studio.hasMic}
              hasSystemAudioTrack={studio.hasSystemAudioTrack}
              isEditingCrop={studio.isEditingCrop}
              setIsEditingCrop={studio.setIsEditingCrop}
              cropRect={studio.cropRect}
              setCropRect={studio.setCropRect}
              cropAspect={cropAspect}
              camera={studio.camera}
              setCamera={studio.setCamera}
              systemAudio={studio.systemAudio}
              setSystemAudio={studio.setSystemAudio}
              micAudio={studio.micAudio}
              recordingStatus={studio.recordingStatus}
              countdownValue={studio.countdownValue}
              elapsedMs={studio.elapsedMs}
              onSelectCaptureMode={(mode) => studio.startScreenCapture(mode)}
              onLoadMediaFile={studio.loadMediaFileAsScreen}
              onStopScreen={studio.stopScreenCapture}
              onToggleCamera={studio.toggleCamera}
              onToggleMic={studio.toggleMic}
              onStartRecording={studio.startRecording}
              onPauseRecording={studio.pauseRecording}
              onResumeRecording={studio.resumeRecording}
              onStopRecording={studio.stopRecording}
            />

            <InspectorPanel
              captureMode={studio.captureMode}
              hasScreen={studio.hasScreen}
              hasSystemAudioTrack={studio.hasSystemAudioTrack}
              hasCamera={studio.hasCamera}
              hasMic={studio.hasMic}
              isEditingCrop={studio.isEditingCrop}
              setIsEditingCrop={studio.setIsEditingCrop}
              cropRect={studio.cropRect}
              setCropRect={studio.setCropRect}
              cropAspect={cropAspect}
              setCropAspect={setCropAspect}
              screenDims={studio.screenDims}
              canvasDims={studio.canvasDims}
              cameras={studio.cameras}
              microphones={studio.microphones}
              camera={studio.camera}
              setCamera={studio.setCamera}
              systemAudio={studio.systemAudio}
              setSystemAudio={studio.setSystemAudio}
              micAudio={studio.micAudio}
              setMicAudio={studio.setMicAudio}
              systemLevel={studio.systemLevel}
              micLevel={studio.micLevel}
              settings={studio.settings}
              setSettings={studio.setSettings}
              recordingStatus={studio.recordingStatus}
              onRefreshDevices={studio.refreshDevices}
              onSelectCaptureMode={(mode, forceRepick) =>
                studio.startScreenCapture(mode, forceRepick)
              }
              onLoadMediaFile={studio.loadMediaFileAsScreen}
              onStartCamera={studio.startCamera}
              onStopCamera={studio.stopCamera}
              onStartMic={studio.startMic}
              onStopMic={studio.stopMic}
            />
          </>
        ) : (
          <RecordingsView
            recordings={studio.recordings}
            selectedId={selectedRecordingId}
            onSelect={(id) => setSelectedRecordingId(id)}
            onDelete={studio.deleteRecording}
            onRename={studio.renameRecording}
            onBackToStudio={() => setView('studio')}
            serverFfmpeg={studio.serverFfmpeg}
            availableExportFormats={studio.availableExportFormats}
            exportState={studio.exportState}
            estimateExportDuration={studio.estimateExportDuration}
            onExportRecording={studio.exportRecording}
            onClearExportFeedback={studio.clearExportFeedback}
          />
        )}
      </main>
    </div>
  );
}
