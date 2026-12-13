const COUNTRY_CODE = '84';
const VN_NATIONAL_DIGITS = 9;

/** Keeps only what a phone field may hold; a leading + is the sole non-digit allowed. */
export function sanitizePhoneInput(value: string): string {
  const plus = value.trimStart().startsWith('+') ? '+' : '';
  return plus + value.replace(/\D/g, '').slice(0, 15);
}

/** Normalizes typed or pasted Vietnamese numbers to E.164 (+84…); returns null when the backend pattern ^\+?[0-9]{7,15}$ or the 9-digit national length would fail. */
export function toE164Phone(value: string): string | null {
  const text = value.trim();
  if (/[^\d\s().+-]/.test(text) || text.lastIndexOf('+') > 0) return null;
  const digits = text.replace(/\D/g, '');
  if (!digits) return null;
  let national: string | null = null;
  if (text.startsWith('+')) {
    if (!digits.startsWith(COUNTRY_CODE)) return digits.length >= 7 && digits.length <= 15 ? `+${digits}` : null;
    national = digits.slice(COUNTRY_CODE.length);
  } else if (digits.startsWith('0')) {
    national = digits.slice(1);
  } else if (digits.startsWith(COUNTRY_CODE) && digits.length === COUNTRY_CODE.length + VN_NATIONAL_DIGITS) {
    national = digits.slice(COUNTRY_CODE.length);
  } else {
    national = digits;
  }
  if (national.startsWith('0')) national = national.slice(1);
  return national.length === VN_NATIONAL_DIGITS ? `+${COUNTRY_CODE}${national}` : null;
}
