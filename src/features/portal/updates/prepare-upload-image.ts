/**
 * Shrinks a build-update image in the browser before it travels in a Server Action body.
 *
 * Next.js caps a Server Action body at 1MB by default, and both images share one form
 * submission with the draft text, so each one is brought under `UPLOAD_IMAGE_TARGET_BYTES`.
 * A 2400px WebP screenshot comfortably fits. Small images pass through untouched, keeping
 * their original format and bytes.
 */
export const UPLOAD_IMAGE_TARGET_BYTES = 450_000;
const MAX_EDGE = 2400;
const QUALITY_STEPS = [0.86, 0.76, 0.66] as const;

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality));
}

export async function prepareUploadImage(file: File): Promise<File> {
  if (file.size <= UPLOAD_IMAGE_TARGET_BYTES) return file;

  const bitmap = await createImageBitmap(file);
  try {
    let scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    // Each pass either lowers quality or, once quality is exhausted, the dimensions.
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) return file;
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      for (const quality of QUALITY_STEPS) {
        const blob = await toBlob(canvas, quality);
        // A browser without WebP encoding returns PNG; the server only accepts real WebP here.
        if (!blob || blob.type !== "image/webp") return file;
        if (blob.size <= UPLOAD_IMAGE_TARGET_BYTES) {
          const name = file.name.replace(/\.[^.]+$/, "") || "image";
          return new File([blob], `${name}.webp`, { type: "image/webp" });
        }
      }
      scale *= 0.75;
    }
    return file;
  } finally {
    bitmap.close();
  }
}
