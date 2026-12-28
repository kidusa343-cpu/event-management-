import { LISTING_PHOTO_MIME_TYPES, MAX_PHOTO_BYTES } from '@event-platform/shared';

/** Longest side sent to the server: sharp on a large screen, small enough to upload from a phone. */
export const MAX_PHOTO_SIDE = 2400;
const QUALITIES = [0.86, 0.75, 0.6] as const;

export class PhotoError extends Error {
  override readonly name = 'PhotoError';
}

/** Width and height that fit within `max`, keeping the photo's shape. Never enlarges. */
export function fitWithin(width: number, height: number, max = MAX_PHOTO_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Gets a photo ready to upload: turned the right way up, at most 2400 px, saved again as JPEG. Saving it
 * again also leaves out what cameras add to a file, such as where the photo was taken.
 */
export async function preparePhoto(file: File): Promise<Blob> {
  if (!(LISTING_PHOTO_MIME_TYPES as readonly string[]).includes(file.type)) {
    throw new PhotoError(`${file.name} is not a JPEG, PNG or WebP photo.`);
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoError(`${file.name} could not be opened. The file may be damaged.`);
  }
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new PhotoError('This browser cannot prepare photos. Try another browser.');
    context.fillStyle = '#ffffff'; // transparent areas become white, not black
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    for (const quality of QUALITIES) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= MAX_PHOTO_BYTES) return blob;
    }
    throw new PhotoError(`${file.name} is too large. Use a photo under 5 MB.`);
  } finally {
    bitmap.close();
  }
}
