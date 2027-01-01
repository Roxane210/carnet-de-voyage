import type { Attachment } from '@carnet-de-route/shared';
import { ChevronLeft, ChevronRight, Download, X, ZoomIn, ZoomOut } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';
import type { DataRepository } from '../../data/repository.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

interface AttachmentViewerModalProps {
  repository: DataRepository;
  attachment: Attachment;
  onClose: () => void;
}

export function AttachmentViewerModal({
  repository,
  attachment,
  onClose,
}: AttachmentViewerModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [scale, setScale] = useState(1.25);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const fetched = await repository.getAttachmentBlob(attachment.id);
        if (cancelled) return;
        setBlob(fetched);
        if (fetched) {
          createdUrl = URL.createObjectURL(fetched);
          setObjectUrl(createdUrl);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Erreur de lecture du document.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [attachment.id, repository]);

  useEffect(() => {
    if (!blob || attachment.mime_type !== 'application/pdf') {
      setPdfDoc(null);
      return;
    }

    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    async function loadPdfDocument() {
      if (!blob) return;
      try {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (cancelled) return;
        const task = pdfjsLib.getDocument({ data: bytes });
        loadingTask = task;
        const doc = await task.promise;
        if (cancelled) return;

        setError(null);
        setTotalPages(doc.numPages);
        setPageNumber(1);
        setPdfDoc(doc);
      } catch (err) {
        if (!cancelled) {
          setPdfDoc(null);
          setError(err instanceof Error ? err.message : 'Impossible de charger ce PDF.');
        }
      }
    }

    void loadPdfDocument();
    return () => {
      cancelled = true;
      setPdfDoc(null);
      if (loadingTask) {
        void loadingTask.destroy().catch(() => {});
      }
    };
  }, [attachment.mime_type, blob]);

  useEffect(() => {
    if (!pdfDoc) {
      return;
    }

    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    async function renderCurrentPage() {
      if (!pdfDoc) return;
      try {
        const safePage = Math.min(Math.max(1, pageNumber), pdfDoc.numPages);
        if (safePage !== pageNumber) {
          setPageNumber(safePage);
          return;
        }

        const page = await pdfDoc.getPage(safePage);
        if (cancelled) return;

        const canvas = canvasRef.current;
        if (!canvas) return;
        const viewport = page.getViewport({ scale });
        canvas.width = viewport.width;
        canvas.height = viewport.height;

        const task = page.render({ canvas, viewport });
        renderTask = task;
        await task.promise;
      } catch (err) {
        const isCancelled =
          cancelled || (err instanceof Error && err.name === 'RenderingCancelledException');
        if (!isCancelled) {
          setError(err instanceof Error ? err.message : 'Impossible de rendre ce PDF.');
        }
      }
    }

    void renderCurrentPage();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNumber, scale]);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={attachment.filename}>
      <div className="modal-panel" style={{ maxWidth: 880 }}>
        <div className="modal-panel__head">
          <div style={{ minWidth: 0 }}>
            <strong style={{ display: 'block', wordBreak: 'break-word' }}>
              {attachment.filename}
            </strong>
            <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
              {(attachment.size_bytes / 1024).toFixed(1)} Ko · {attachment.mime_type}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
            {objectUrl && (
              <a
                className="btn btn--sm"
                href={objectUrl}
                download={attachment.filename}
                rel="noopener noreferrer"
              >
                <Download size={15} />
                Télécharger
              </a>
            )}
            <button type="button" className="btn btn--sm" onClick={onClose}>
              <X size={16} />
              Fermer
            </button>
          </div>
        </div>

        {loading && <p>Chargement du document...</p>}

        {!loading && error && (
          <div className="card" style={{ borderColor: 'var(--danger)', background: 'var(--danger-soft)' }}>
            {error}
          </div>
        )}

        {!loading && !error && !blob && (
          <div className="card" style={{ borderColor: 'var(--warning)', background: 'var(--warning-soft)' }}>
            Ce document n&apos;est pas encore en cache local sur cet appareil. Utilisez le bouton{' '}
            <strong>« Préparer les PDF hors-ligne »</strong> depuis la liste des voyages dès que Tailscale
            est actif.
          </div>
        )}

        {!loading && !error && blob && attachment.mime_type !== 'application/pdf' && objectUrl && (
          <div className="pdf-canvas-wrap">
            <img
              src={objectUrl}
              alt={attachment.filename}
              style={{ maxWidth: '100%', maxHeight: '72dvh', objectFit: 'contain' }}
            />
          </div>
        )}

        {!loading && !error && blob && attachment.mime_type === 'application/pdf' && (
          <div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={pageNumber <= 1}
                  onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={15} />
                  Préc.
                </button>
                <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                  Page {pageNumber} / {totalPages}
                </span>
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={pageNumber >= totalPages}
                  onClick={() => setPageNumber((p) => Math.min(totalPages, p + 1))}
                >
                  Suiv.
                  <ChevronRight size={15} />
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn--sm"
                  aria-label="Zoom arrière"
                  onClick={() => setScale((s) => Math.max(0.75, Math.round((s - 0.25) * 100) / 100))}
                >
                  <ZoomOut size={15} />
                </button>
                <span style={{ fontSize: '0.85rem' }}>{Math.round(scale * 100)}%</span>
                <button
                  type="button"
                  className="btn btn--sm"
                  aria-label="Zoom avant"
                  onClick={() => setScale((s) => Math.min(2.5, Math.round((s + 0.25) * 100) / 100))}
                >
                  <ZoomIn size={15} />
                </button>
              </div>
            </div>

            <div className="pdf-canvas-wrap">
              <canvas ref={canvasRef} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
