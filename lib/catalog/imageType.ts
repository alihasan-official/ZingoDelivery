export type DetectedImageType = {
  mime: "image/jpeg" | "image/png" | "image/webp";
  extension: "jpg" | "png" | "webp";
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

function matches(buffer: Uint8Array, offset: number, bytes: number[]): boolean {
  if (buffer.length < offset + bytes.length) {
    return false;
  }
  return bytes.every((byte, index) => buffer[offset + index] === byte);
}

function ascii(buffer: Uint8Array, offset: number, length: number): string {
  let value = "";
  for (let index = 0; index < length; index += 1) {
    value += String.fromCharCode(buffer[offset + index] ?? 0);
  }
  return value;
}

/** Identify JPEG, PNG and WebP from magic bytes, never from the extension. */
export function detectImageType(buffer: Uint8Array): DetectedImageType | null {
  if (buffer.length < 12) {
    return null;
  }

  if (matches(buffer, 0, [...PNG_SIGNATURE])) {
    return { mime: "image/png", extension: "png" };
  }

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: "image/jpeg", extension: "jpg" };
  }

  if (ascii(buffer, 0, 4) === "RIFF" && ascii(buffer, 8, 4) === "WEBP") {
    return { mime: "image/webp", extension: "webp" };
  }

  return null;
}

function readUint16LE(buffer: Uint8Array, offset: number): number {
  return (buffer[offset] ?? 0) | ((buffer[offset + 1] ?? 0) << 8);
}

function readUint16BE(buffer: Uint8Array, offset: number): number {
  return ((buffer[offset] ?? 0) << 8) | (buffer[offset + 1] ?? 0);
}

function readUint24LE(buffer: Uint8Array, offset: number): number {
  return (
    (buffer[offset] ?? 0) |
    ((buffer[offset + 1] ?? 0) << 8) |
    ((buffer[offset + 2] ?? 0) << 16)
  );
}

function readUint32LE(buffer: Uint8Array, offset: number): number {
  return (
    (buffer[offset] ?? 0) |
    ((buffer[offset + 1] ?? 0) << 8) |
    ((buffer[offset + 2] ?? 0) << 16) |
    ((buffer[offset + 3] ?? 0) << 24)
  ) >>> 0;
}

type Dimensions = { width: number; height: number };

function pngDimensions(buffer: Uint8Array): Dimensions | null {
  if (buffer.length < 24 || ascii(buffer, 12, 4) !== "IHDR") {
    return null;
  }
  const width = readUint32BE(buffer, 16);
  const height = readUint32BE(buffer, 20);
  return width > 0 && height > 0 ? { width, height } : null;
}

function readUint32BE(buffer: Uint8Array, offset: number): number {
  return (
    ((buffer[offset] ?? 0) << 24) |
    ((buffer[offset + 1] ?? 0) << 16) |
    ((buffer[offset + 2] ?? 0) << 8) |
    (buffer[offset + 3] ?? 0)
  ) >>> 0;
}

function jpegDimensions(buffer: Uint8Array): Dimensions | null {
  let offset = 2;

  while (offset + 3 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    const marker = buffer[offset + 1] ?? 0;
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 2;
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }

    const segmentLength = readUint16BE(buffer, offset + 2);
    if (segmentLength < 2 || offset + 2 + segmentLength > buffer.length) {
      return null;
    }

    const isStartOfFrame =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);

    if (isStartOfFrame && segmentLength >= 7) {
      const height = readUint16BE(buffer, offset + 5);
      const width = readUint16BE(buffer, offset + 7);
      return width > 0 && height > 0 ? { width, height } : null;
    }

    if (marker === 0xda) {
      return null;
    }

    offset += 2 + segmentLength;
  }

  return null;
}

function webpDimensions(buffer: Uint8Array): Dimensions | null {
  const chunkType = ascii(buffer, 12, 4);

  if (chunkType === "VP8X" && buffer.length >= 30) {
    const width = readUint24LE(buffer, 24) + 1;
    const height = readUint24LE(buffer, 27) + 1;
    return { width, height };
  }

  if (chunkType === "VP8 " && buffer.length >= 30) {
    if (
      buffer[23] !== 0x9d ||
      buffer[24] !== 0x01 ||
      buffer[25] !== 0x2a
    ) {
      return null;
    }
    const width = readUint16LE(buffer, 26) & 0x3fff;
    const height = readUint16LE(buffer, 28) & 0x3fff;
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (chunkType === "VP8L" && buffer.length >= 25 && buffer[20] === 0x2f) {
    const bits = readUint32LE(buffer, 21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }

  return null;
}

/** Parse intrinsic dimensions for the three accepted image formats. */
export function imageDimensions(
  buffer: Uint8Array,
  type: DetectedImageType,
): Dimensions | null {
  switch (type.mime) {
    case "image/png":
      return pngDimensions(buffer);
    case "image/jpeg":
      return jpegDimensions(buffer);
    case "image/webp":
      return webpDimensions(buffer);
  }
}

export const MAX_IMAGE_PIXELS = 40_000_000;
