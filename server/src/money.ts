// Created by Deekay1085

// Money is stored as integer cents so 0.1 + 0.2 is exactly "0.30".
export function formatCents(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

// Returns integer cents, or null when the amount is not a number > 0 with at most 2 decimals.
export function toCents(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  const cents = Math.round(value * 100);
  if (Math.abs(value * 100 - cents) > 1e-6) return null;
  if (!Number.isSafeInteger(cents) || cents < 1) return null;
  return cents;
}
