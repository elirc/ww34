# Date-only stays, safe prices and locked reviews

Staybound is a booking demonstration with guest requests, host approvals, simulated payments, cancellation quotes and post-stay reviews. The completed work defines the calendar and money contracts shared by those paths and moves review eligibility into the same locked transaction as review creation and its audit.

A stay now consists of UTC calendar dates. HTTP callers send YYYY-MM-DD; internal callers may supply valid Date objects at UTC midnight. Timestamps with a time-of-day or offset are rejected instead of being silently converted using the server's local timezone. Check-out is exclusive, stays contain one through 366 nights, and seasonal rule endpoints are inclusive. These are explicit demo product choices.

The pricing engine checks integer cents, signed seasonal adjustments, effective nightly prices and cumulative totals. Percentage adjustments use exact integer arithmetic with Math.round-compatible half rounding. A malformed rule or unsafe amount fails before a booking is written. Cancellation quotes use the same UTC day model; service fees remain nonrefundable, and no policy refunds on or after the check-in date.

The existing listing advisory lock, serializable booking transactions, overlap rechecks and audit writes were useful foundations. They are preserved. Review creation now acquires that listing lock and rereads booking ownership, status and check-out before checking for an existing review. The unique booking-review index remains the last persistence guard.

Payments are still deterministic mock operations. The adapter validates positive integer amounts and required references without persisting token material. No external provider was invoked. The course distinguishes mocked transaction evidence from actual timezone child-process tests and records accepted command results in VERIFICATION.

## How to use this course

Read [01-CODEBASE-MAP](01-CODEBASE-MAP.md) for the line-level map, then [02-CONCEPTS](02-CONCEPTS.md) for the calendar and
money rules, then [03-WORKED-CHANGE](03-WORKED-CHANGE.md) for the review locking change. Every chapter now ends its prose
with a Goal/Check exercise; [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) also lists senior-review findings that the
completed work did **not** address, most importantly that identity comes from a client-supplied `x-demo-user-id` header or
cookie (`src/lib/auth/session.ts:22-25`) and that payment capture and refund run inside database transactions that can still
roll back (`src/services/bookingService.ts:231-235, 310-313`).

## Source excerpt

From [src/lib/pricing/calendar.ts](../src/lib/pricing/calendar.ts).

```ts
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
```

## Course navigation

[README](README.md) / [01-CODEBASE-MAP](01-CODEBASE-MAP.md) / [02-CONCEPTS](02-CONCEPTS.md) / [03-WORKED-CHANGE](03-WORKED-CHANGE.md) / [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) / [05-PRACTICE](05-PRACTICE.md) / [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) / [07-TRACE-LAB](07-TRACE-LAB.md) / [VERIFICATION](VERIFICATION.md)
