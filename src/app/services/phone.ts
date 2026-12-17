/** Mobile numbers are Indian 10-digit numbers, stored with this code in front (the API uses the same rule). */
export const DEFAULT_COUNTRY_CODE = '+91';

/**
 * Turns a typed 10-digit mobile number into the international form the API stores, e.g.
 * "98765 43210" -> "+919876543210". A +91, 91 or 0 typed in front is allowed and dropped.
 * Returns null unless exactly 10 digits remain.
 */
export function normalisePhone(typed: string): string | null {
  const digits = typed
    .trim()
    .replace(/[\s\-().]/g, '')
    .replace(/^(\+91|0091|91(?=\d{10}$)|0(?=\d{10}$))/, '');
  return /^\d{10}$/.test(digits) ? DEFAULT_COUNTRY_CODE + digits : null;
}

/** "+919876543210" -> "+91 98765 43210" for display. */
export function formatPhone(phone: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(phone);
  return m ? `+91 ${m[1]} ${m[2]}` : phone;
}

/** Shown under every mobile number field. */
export const PHONE_ERROR = 'Enter a 10-digit mobile number.';
