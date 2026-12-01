import { useEffect, useRef, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import {
  exportPosterBlob,
  PosterRenderData,
  renderPosterToCanvas,
  triggerBlobDownload,
} from '../lib/posterRenderer';
import { PosterTemplate } from '../types';

interface PosterCanvasPreviewProps {
  template: PosterTemplate;
  data: PosterRenderData;
  onDownloaded?: (format: 'png' | 'jpeg') => void;
  showDownloadButtons?: boolean;
  fileNamePrefix?: string;
}

export function PosterCanvasPreview({
  template,
  data,
  onDownloaded,
  showDownloadButtons = true,
  fileNamePrefix,
}: PosterCanvasPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(true);
  const [downloading, setDownloading] = useState<'png' | 'jpeg' | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const draw = async () => {
      if (!canvasRef.current) return;
      setRendering(true);
      setRenderError(null);
      try {
        await renderPosterToCanvas(canvasRef.current, template, data);
      } catch (err) {
        if (active) {
          setRenderError(
            err instanceof Error ? err.message : "Erreur de rendu de l'affiche."
          );
        }
      } finally {
        if (active) setRendering(false);
      }
    };
    void draw();
    return () => {
      active = false;
    };
  }, [template, data]);

  const handleDownload = async (format: 'png' | 'jpeg') => {
    setDownloading(format);
    try {
      const blob = await exportPosterBlob(template, data, format);
      const safeName = (
        fileNamePrefix ||
        `MCA-Mon-Verset-${data.year}-${data.participantName}`
      )
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 64);
      triggerBlobDownload(blob, `${safeName}.${format === 'jpeg' ? 'jpg' : 'png'}`);
      onDownloaded?.(format);
    } catch (err) {
      setRenderError(
        err instanceof Error ? err.message : 'Impossible de télécharger le fichier.'
      );
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="relative bg-stone-100 border border-stone-200 rounded-xl p-3 sm:p-5 flex items-center justify-center overflow-hidden">
        {rendering && (
          <div className="absolute inset-0 bg-white/70 backdrop-blur-[1px] flex items-center justify-center z-10">
            <div className="flex items-center gap-2 text-sm font-medium text-[#0B1B3B]">
              <Loader2 className="w-4 h-4 animate-spin text-[#B88A1E]" />
              Rendu haute résolution…
            </div>
          </div>
        )}
        <canvas
          ref={canvasRef}
          className="max-w-full max-h-[680px] w-auto h-auto rounded-lg shadow-sm border border-stone-200/80"
        />
      </div>

      {renderError && (
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
          {renderError}
        </p>
      )}

      {showDownloadButtons && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-slate-500 tabular-nums">
            Format {template.format} · {template.width} × {template.height} px · Haute résolution
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => handleDownload('png')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#0B1B3B] hover:bg-[#162B54] text-white text-xs sm:text-sm font-bold tracking-wide transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap border border-[#B88A1E]"
            >
              {downloading === 'png' ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#E6C767]" />
              ) : (
                <Download className="w-4 h-4 text-[#E6C767]" />
              )}
              TÉLÉCHARGER EN PNG
            </button>
            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => handleDownload('jpeg')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white hover:bg-amber-50/70 text-[#0B1B3B] border-2 border-[#B88A1E] text-xs sm:text-sm font-bold tracking-wide transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {downloading === 'jpeg' ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#B88A1E]" />
              ) : (
                <Download className="w-4 h-4 text-[#B88A1E]" />
              )}
              TÉLÉCHARGER EN JPEG
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
