export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export function readOptionalString(
  formData: FormData,
  key: string,
): string | null {
  const value = readString(formData, key);
  return value.length > 0 ? value : null;
}

export function readDecimal(formData: FormData, key: string): number | null {
  const raw = readString(formData, key);
  if (raw === "") {
    return null;
  }

  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function readInteger(formData: FormData, key: string): number | null {
  const value = readDecimal(formData, key);
  if (value === null || !Number.isInteger(value)) {
    return null;
  }

  return value;
}
