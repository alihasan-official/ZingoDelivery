import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

const PREFIX = "v1";
const KEY_ENV = "WEBSITE_IMPORT_SECRET_KEY";
const MIN_KEY_LENGTH = 32;

class SecretConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecretConfigError";
  }
}

function encryptionKey(): Buffer {
  const raw = process.env[KEY_ENV]?.trim() ?? "";
  if (raw.length >= MIN_KEY_LENGTH) {
    return createHash("sha256").update(raw, "utf8").digest();
  }
  // Zero-manual fallback: derive the key from the service-role key, which
  // the server must already have for background import/sync jobs. Rotating
  // the service-role key invalidates stored credentials (re-enter them);
  // set WEBSITE_IMPORT_SECRET_KEY explicitly to pin an independent key.
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  if (serviceKey.length >= MIN_KEY_LENGTH) {
    return createHash("sha256")
      .update(`zingo-website-import:v1:${serviceKey}`, "utf8")
      .digest();
  }
  throw new SecretConfigError(
    `${KEY_ENV} (at least ${MIN_KEY_LENGTH} characters) or SUPABASE_SERVICE_ROLE_KEY must be configured before authorized credentials can be stored.`,
  );
}

export function isCredentialEncryptionConfigured(): boolean {
  return (
    (process.env[KEY_ENV]?.trim().length ?? 0) >= MIN_KEY_LENGTH ||
    (process.env.SUPABASE_SERVICE_ROLE_KEY?.trim().length ?? 0) >=
      MIN_KEY_LENGTH
  );
}

export function encryptWebsiteSecret(plaintext: string): string {
  if (!plaintext.trim()) {
    return "";
  }
  const key = encryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    PREFIX,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(":");
}

export function decryptWebsiteSecret(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new SecretConfigError("The stored credential has an unsupported format.");
  }

  const key = encryptionKey();
  const iv = Buffer.from(parts[1], "base64url");
  const tag = Buffer.from(parts[2], "base64url");
  const encrypted = Buffer.from(parts[3], "base64url");

  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new SecretConfigError(
      "The stored credential could not be decrypted. The encryption key may have changed (WEBSITE_IMPORT_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY) — re-enter the access credential.",
    );
  }
}
