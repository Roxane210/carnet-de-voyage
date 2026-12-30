import type { AttachmentMimeType } from '@carnet-de-route/shared';
import { Paperclip } from 'lucide-react';
import { useRef, type ChangeEvent } from 'react';
import type { AttachmentUploadInput } from '../../data/repository.js';
import { validateAttachmentFile } from '../../utils/attachments.js';

interface AttachmentUploadButtonProps {
  label?: string;
  ariaLabel: string;
  disabled?: boolean;
  onValidFile: (upload: AttachmentUploadInput) => Promise<void> | void;
  onError: (message: string) => void;
}

export function AttachmentUploadButton({
  label = 'Joindre PDF / Photo',
  ariaLabel,
  disabled = false,
  onValidFile,
  onError,
}: AttachmentUploadButtonProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const validationError = validateAttachmentFile(file);
    if (validationError) {
      onError(validationError);
      return;
    }

    try {
      await onValidFile({
        filename: file.name,
        mimeType: file.type as AttachmentMimeType,
        blob: file,
      });
    } catch (err) {
      onError(
        err instanceof Error && err.message
          ? `Échec lors de l'ajout de « ${file.name} » : ${err.message}`
          : `Impossible de joindre le fichier « ${file.name} ».`,
      );
    }
  };

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center' }}>
      <button
        type="button"
        className="btn btn--sm"
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          inputRef.current?.click();
        }}
      >
        <Paperclip size={14} />
        {label}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,image/jpeg,image/png,image/webp"
        tabIndex={-1}
        aria-hidden="true"
        style={{ display: 'none' }}
        onChange={(e) => void handleChange(e)}
      />
    </span>
  );
}
