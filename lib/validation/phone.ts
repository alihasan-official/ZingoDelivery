/**
 * Normalises a Bangladeshi mobile number to local 01XXXXXXXXX format.
 * Returns null when the number is not a valid BD mobile number.
 */
export function normalizeBdPhone(input: string): string | null {
  const compact = input.replace(/[\s()-]/g, "");
  let local = compact;

  if (local.startsWith("+880")) {
    local = `0${local.slice(4)}`;
  } else if (local.startsWith("880")) {
    local = `0${local.slice(3)}`;
  }

  return /^01[3-9]\d{8}$/.test(local) ? local : null;
}
