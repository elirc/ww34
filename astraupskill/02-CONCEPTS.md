# Separate calendar dates from instants and cents from floats

A rental date is not a host-local midnight. If one server interprets a date in Los Angeles and another in Tokyo, host-local iteration can produce different boundaries. The completed contract stores accepted dates at UTC midnight and advances an integer number of UTC days. DST in the server timezone therefore does not change the number of nights.

Seasonal rules apply to each included night, with inclusive start and end dates. The stay itself excludes check-out. Overlapping rules add their adjustments to the original base nightly rate, rather than compounding percentages against an already adjusted rate. Each rule is validated before iteration, including rules outside the requested stay, so corrupt stored configuration is not silently ignored.

Cents must remain safe integers throughout the calculation. Percentage multiplication can overflow ordinary floating-point precision even when the final divided result would be small enough. percentageCents uses BigInt for the multiplication and rounding, then validates the converted result. Negative adjustments follow Math.round's ties-toward-positive-infinity convention; a final negative effective nightly rate is rejected.

Cancellation uses the UTC date containing the injected cancelledAt instant. FLEXIBLE refunds the refundable base at least one date before check-in; MODERATE refunds all at five days and half at one through four; STRICT refunds half at seven or more. Service fees are excluded in every case. These are the demo's written rules, not claims about an external rental platform.

## Source excerpt

From [src/services/cancellationService.ts](../src/services/cancellationService.ts).

```ts
import type { CancellationPolicy } from "@prisma/client";
import { ValidationError } from "@/lib/http/errors";
import { calendarDate, DAY_MS, percentageCents, safeInteger, utcToday } from "@/lib/pricing/calendar";
type CancellationQuoteInput = {
  cancellationPolicy: CancellationPolicy; checkIn: Date; subtotalCents: number;
  seasonalAdjustmentCents: number; cleaningFeeCents: number; serviceFeeCents: number;
  cancelledAt: Date;
};
export function calculateRefundQuote(input: CancellationQuoteInput) {
  const checkIn = calendarDate(input.checkIn);
  const daysBeforeCheckIn = (checkIn.getTime() - utcToday(input.cancelledAt).getTime()) / DAY_MS;
  safeInteger(input.subtotalCents, "Subtotal");
  safeInteger(input.seasonalAdjustmentCents, "Seasonal total", true);
  safeInteger(input.cleaningFeeCents, "Cleaning fee");
  safeInteger(input.serviceFeeCents, "Service fee");
  const adjusted = safeInteger(input.subtotalCents + input.seasonalAdjustmentCents, "Adjusted subtotal");
  const refundableBase = safeInteger(adjusted + input.cleaningFeeCents, "Refundable base");
  const total = safeInteger(refundableBase + input.serviceFeeCents, "Booking total");
  let percent: number;
  switch (input.cancellationPolicy) {
    case "FLEXIBLE": percent = daysBeforeCheckIn >= 1 ? 100 : 0; break;
    case "MODERATE": percent = daysBeforeCheckIn >= 5 ? 100 : daysBeforeCheckIn >= 1 ? 50 : 0; break;
    case "STRICT": percent = daysBeforeCheckIn >= 7 ? 50 : 0; break;
    default: throw new ValidationError("Unknown cancellation policy");
  }
  const refundableAmountCents = percentageCents(refundableBase, percent);
  return { daysBeforeCheckIn, refundPercentage: percent / 100, refundableAmountCents,
    nonRefundableAmountCents: total - refundableAmountCents };
}
```

## Course navigation

[README](README.md) / [01-CODEBASE-MAP](01-CODEBASE-MAP.md) / [02-CONCEPTS](02-CONCEPTS.md) / [03-WORKED-CHANGE](03-WORKED-CHANGE.md) / [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) / [05-PRACTICE](05-PRACTICE.md) / [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) / [07-TRACE-LAB](07-TRACE-LAB.md) / [VERIFICATION](VERIFICATION.md)
