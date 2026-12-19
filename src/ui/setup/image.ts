/** Prepares a photo in the browser before it is uploaded. */
import { LIMITS } from '../../shared/schema';

/**
 * Crops the image to a square and shrinks it to at most 1200 x 1200.
 * Tall images keep a little more of the top, where faces usually are.
 */
export async function squarePhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const edge = Math.min(LIMITS.photoEdge, side);
    const canvas = document.createElement('canvas');
    canvas.width = edge;
    canvas.height = edge;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    const sx = (bitmap.width - side) / 2;
    const sy = (bitmap.height - side) * (bitmap.height > bitmap.width ? 0.3 : 0.5);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, sx, sy, side, side, 0, 0, edge, edge);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('encoding failed'))),
        'image/jpeg',
        0.9,
      );
    });
  } finally {
    bitmap.close();
  }
}
