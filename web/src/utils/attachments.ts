import {
  ALLOWED_ATTACHMENT_MIMES,
  MAX_ATTACHMENT_BYTES,
  type AttachmentMimeType,
} from '@carnet-de-route/shared';

export function validateAttachmentFile(file: File): string | null {
  if (file.size <= 0) {
    return 'Le fichier sélectionné est vide (0 octet).';
  }
  if (!ALLOWED_ATTACHMENT_MIMES.includes(file.type as AttachmentMimeType)) {
    return `Format non autorisé (${file.type || 'inconnu'}). Utilisez PDF, JPG, PNG ou WebP.`;
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return 'Le fichier dépasse la limite de 20 Mo.';
  }
  return null;
}
