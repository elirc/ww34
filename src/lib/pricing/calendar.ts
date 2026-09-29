import { ValidationError } from "@/lib/http/errors";
export const DAY_MS = 86_400_000;
/** Stays use date-only UTC midnights, never the host machine's local timezone. */
export function calendarDate(value: unknown): Date {
  const date = value instanceof Date ? new Date(value) :
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T00:00:00.000Z`) : new Date(NaN);
  if (!Number.isFinite(date.getTime()) || date.getTime() % DAY_MS !== 0 ||
      (typeof value === "string" && date.toISOString().slice(0, 10) !== value)) {
    throw new ValidationError("Expected a real YYYY-MM-DD date or UTC-midnight Date");
  }
  return date;
}
export function utcToday(now: Date): Date {
  if (!Number.isFinite(now.getTime())) throw new ValidationError("Invalid clock");
  return new Date(Math.floor(now.getTime() / DAY_MS) * DAY_MS);
}
export function stayNights(checkIn: Date, checkOut: Date): number {
  const count = (calendarDate(checkOut).getTime() - calendarDate(checkIn).getTime()) / DAY_MS;
  if (count < 1 || count > 366) throw new ValidationError("Stay must contain 1 through 366 nights");
  return count;
}
export function safeInteger(value: number, label: string, allowNegative = false): number {
  if (!Number.isSafeInteger(value) || (!allowNegative && value < 0)) {
    throw new ValidationError(`${label} must be safe integer cents`);
  }
  return value;
}
/** Math.round semantics, with exact integer arithmetic including negative adjustments. */
export function percentageCents(base: number, percent: number): number {
  safeInteger(base, "Base"); safeInteger(percent, "Percentage", true);
  const numerator = BigInt(base) * BigInt(percent) + 50n;
  const rounded = numerator >= 0n ? numerator / 100n : (numerator - 99n) / 100n;
  return safeInteger(Number(rounded), "Percentage result", true);
}
