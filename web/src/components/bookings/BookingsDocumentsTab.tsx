import {
  ALLOWED_ATTACHMENT_MIMES,
  MAX_ATTACHMENT_BYTES,
  type Attachment,
  type AttachmentMimeType,
  type LinkableEntityType,
} from '@carnet-de-route/shared';
import { Check, Copy, FileText, Paperclip, Trash2 } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import type { DataRepository, TripBundle } from '../../data/repository.js';

interface BookingsDocumentsTabProps {
  repository: DataRepository;
  bundle: TripBundle;
  onOpenAttachment: (attachment: Attachment) => void;
}

type FilterKind = 'all' | 'accommodations' | 'flight' | 'train' | 'rental' | 'ticket';

export function BookingsDocumentsTab({
  repository,
  bundle,
  onOpenAttachment,
}: BookingsDocumentsTabProps) {
  const [filter, setFilter] = useState<FilterKind>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleCopyRef = async (id: string, refText: string) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(refText);
      }
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      setCopiedId(null);
    }
  };

  const handleUpload = async (
    entityType: LinkableEntityType,
    entityId: string,
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    setUploadError(null);
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!ALLOWED_ATTACHMENT_MIMES.includes(file.type as AttachmentMimeType)) {
      setUploadError(`Format non autorisé (${file.type || 'inconnu'}). Utilisez PDF, JPG, PNG ou WebP.`);
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setUploadError('Le fichier dépasse la limite de 20 Mo.');
      return;
    }

    await repository.addAttachment(bundle.trip.id, entityType, entityId, {
      filename: file.name,
      mimeType: file.type as AttachmentMimeType,
      blob: file,
    });
  };

  const renderAttachmentsBlock = (entityType: LinkableEntityType, entityId: string) => {
    const items = bundle.attachments.filter(
      (att) => att.entity_id === entityId && att.deleted_at === null,
    );

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {items.map((att) => (
            <div key={att.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                className="btn btn--sm btn--primary"
                onClick={() => onOpenAttachment(att)}
              >
                <FileText size={14} />
                {att.filename}
              </button>
              <button
                type="button"
                className="btn btn--sm btn--danger"
                aria-label={`Supprimer ${att.filename}`}
                onClick={() => {
                  if (window.confirm(`Supprimer le document « ${att.filename} » ?`)) {
                    void repository.deleteAttachment(att.id);
                  }
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}

          <label className="btn btn--sm" style={{ cursor: 'pointer' }}>
            <Paperclip size={14} />
            Joindre PDF / Photo
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              style={{ display: 'none' }}
              onChange={(e) => void handleUpload(entityType, entityId, e)}
            />
          </label>
        </div>
      </div>
    );
  };

  const filteredAccommodations =
    filter === 'all' || filter === 'accommodations' ? bundle.accommodations : [];

  const filteredBookings = bundle.bookings.filter((bk) => {
    if (filter === 'all') return true;
    if (filter === 'accommodations') return false;
    if (filter === 'rental') return bk.type === 'car_rental' || bk.type === 'other_rental';
    return bk.type === filter;
  });

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
        {(
          [
            ['all', 'Tout voir'],
            ['accommodations', 'Hébergements'],
            ['flight', 'Vols'],
            ['train', 'Trains'],
            ['rental', 'Locations'],
            ['ticket', 'Billets'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`btn btn--sm ${filter === key ? 'btn--primary' : ''}`}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {uploadError && (
        <div
          className="card"
          style={{ marginBottom: 12, borderColor: 'var(--danger)', background: 'var(--danger-soft)' }}
        >
          {uploadError}
        </div>
      )}

      <div className="timeline-list">
        {filteredAccommodations.map((acc) => (
          <article key={acc.id} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <span className="badge badge--ok">Hébergement</span>
                <h3 style={{ margin: '6px 0 2px' }}>{acc.name}</h3>
                <div style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
                  Du {acc.check_in_date} ({acc.check_in_time ?? '--:--'}) au {acc.check_out_date} (
                  {acc.check_out_time ?? '--:--'})
                </div>
                {acc.address && <div style={{ fontSize: '0.88rem' }}>{acc.address}</div>}
              </div>

              {acc.booking_ref && (
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => void handleCopyRef(acc.id, acc.booking_ref!)}
                >
                  {copiedId === acc.id ? <Check size={14} /> : <Copy size={14} />}
                  <span style={{ fontFamily: 'var(--font-mono)' }}>{acc.booking_ref}</span>
                </button>
              )}
            </div>
            {renderAttachmentsBlock('accommodations', acc.id)}
          </article>
        ))}

        {filteredBookings.map((bk) => (
          <article key={bk.id} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <span className="badge badge--primary">{bk.provider ?? bk.type}</span>
                <h3 style={{ margin: '6px 0 2px' }}>{bk.title}</h3>
                <div style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
                  Départ : {bk.start_local_datetime.replace('T', ' ')}
                  {bk.start_timezone ? ` (${bk.start_timezone})` : ''}
                </div>
                {bk.end_local_datetime && (
                  <div style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
                    Arrivée : {bk.end_local_datetime.replace('T', ' ')}
                    {bk.end_timezone ? ` (${bk.end_timezone})` : ''}
                  </div>
                )}
              </div>

              {bk.booking_ref && (
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => void handleCopyRef(bk.id, bk.booking_ref!)}
                >
                  {copiedId === bk.id ? <Check size={14} /> : <Copy size={14} />}
                  <span style={{ fontFamily: 'var(--font-mono)' }}>{bk.booking_ref}</span>
                </button>
              )}
            </div>
            {renderAttachmentsBlock('bookings', bk.id)}
          </article>
        ))}
      </div>
    </div>
  );
}
