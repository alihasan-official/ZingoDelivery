export type ResizedImage = {
  blob: Blob;
  extension: "webp" | "jpg";
  contentType: "image/webp" | "image/jpeg";
};

const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, quality);
  });
}

/**
 * Resizes an image in the browser so the longest edge is at most `maxDimension`
 * and encodes it as WebP with a JPEG fallback.
 */
export async function resizeImage(
  file: File,
  maxDimension = 800,
): Promise<ResizedImage> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file.");
  }

  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error("Image is larger than 25 MB. Choose a smaller photo.");
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(
      "This image format could not be read. Try a JPEG or PNG photo.",
    );
  }

  const scale = Math.min(
    1,
    maxDimension / Math.max(bitmap.width, bitmap.height),
  );
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("Image editing is not supported on this device.");
  }

  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const webp = await canvasToBlob(canvas, "image/webp", 0.82);
  if (webp) {
    return { blob: webp, extension: "webp", contentType: "image/webp" };
  }

  const jpeg = await canvasToBlob(canvas, "image/jpeg", 0.85);
  if (!jpeg) {
    throw new Error("Could not compress this image. Try a different photo.");
  }

  return { blob: jpeg, extension: "jpg", contentType: "image/jpeg" };
}
