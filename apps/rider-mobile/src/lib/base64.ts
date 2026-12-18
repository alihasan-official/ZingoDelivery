const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Decodes a base64 string to bytes without relying on atob/Buffer. */
export function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, "");
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  const length = Math.floor((clean.length * 3) / 4) - padding;
  const bytes = new Uint8Array(Math.max(0, length));

  let byteIndex = 0;
  for (let index = 0; index < clean.length; index += 4) {
    const c1 = BASE64_ALPHABET.indexOf(clean[index] ?? "A");
    const c2 = BASE64_ALPHABET.indexOf(clean[index + 1] ?? "A");
    const c3 = BASE64_ALPHABET.indexOf(clean[index + 2] ?? "A");
    const c4 = BASE64_ALPHABET.indexOf(clean[index + 3] ?? "A");

    const triple =
      ((c1 & 63) << 18) |
      ((c2 & 63) << 12) |
      ((c3 & 63) << 6) |
      (c4 & 63);

    if (byteIndex < length) {
      bytes[byteIndex++] = (triple >> 16) & 255;
    }
    if (byteIndex < length) {
      bytes[byteIndex++] = (triple >> 8) & 255;
    }
    if (byteIndex < length) {
      bytes[byteIndex++] = triple & 255;
    }
  }

  return bytes;
}

/** RFC 4122 v4 UUID for idempotent completion keys. */
export function uuidV4(): string {
  const bytes = new Uint8Array(16);
  for (let index = 0; index < 16; index += 1) {
    bytes[index] = Math.floor(Math.random() * 256);
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex: string[] = [];
  bytes.forEach((byte) => hex.push(byte.toString(16).padStart(2, "0")));
  return [
    hex.slice(0, 4).join(""),
    hex.slice(4, 6).join(""),
    hex.slice(6, 8).join(""),
    hex.slice(8, 10).join(""),
    hex.slice(10, 16).join(""),
  ].join("-");
}
