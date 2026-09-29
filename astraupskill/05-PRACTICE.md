# Calendar and review exercises

Exercise one: price a March 7 through March 10 stay with a 10001-cent base, a 15 percent rule covering March 8 and 9, and a negative 100-cent fixed adjustment applying only on March 8. Calculate each night before calculating the total. Include cleaning and service fees separately and explain why check-out itself receives no nightly charge.

Exercise two: submit February 30, a local timestamp with an offset, a same-day stay and a guest count of 1.5 through the real schemas. Each should fail before persistence. Then submit a complete search date pair and compare it with a search containing only check-in. Explain why a partial pair should not silently disable availability filtering.

Exercise three: cancel a booking at 23:30 UTC on the day before check-in. Compare FLEXIBLE, MODERATE and STRICT quotes, including the nonrefundable service fee. Repeat exactly on the check-in date and after it. State the UTC-date policy rather than assuming a rolling twenty-four-hour window.

Exercise four: arrange for the transaction fixture to return PAID before the listing lock and CANCELLED after it. Assert that no review or audit is created. Repeat with a different guest owner and with a future check-out date. Inspect the recorded call sequence.

Exercise five: force a bookingId unique violation at review creation, then force a unique violation for a different column. Only the known review-duplication error should become a 409. Finally explain why replacing the mock payment adapter with a real capture API requires idempotency and reconciliation beyond the existing database transaction.

## Source excerpt

From [src/lib/pricing/pricingEngine.ts](../src/lib/pricing/pricingEngine.ts).

```ts
import type { SeasonalPricingRule } from "@prisma/client";
import { ValidationError } from "@/lib/http/errors";
import { calendarDate, DAY_MS, percentageCents, safeInteger, stayNights } from "./calendar";
type PricingInput = {
  checkIn: Date; checkOut: Date; baseNightlyRateCents: number;
  cleaningFeeCents: number; serviceFeeCents: number; rules: SeasonalPricingRule[];
};
export type PricingBreakdown = {
  nightlyCount: number; subtotalCents: number; seasonalAdjustmentCents: number;
  cleaningFeeCents: number; serviceFeeCents: number; totalCents: number;
};
export function calculateBookingPrice(input: PricingInput): PricingBreakdown {
  const nightlyCount = stayNights(input.checkIn, input.checkOut);
  const start = calendarDate(input.checkIn).getTime();
  safeInteger(input.baseNightlyRateCents, "Nightly rate");
  safeInteger(input.cleaningFeeCents, "Cleaning fee");
  safeInteger(input.serviceFeeCents, "Service fee");
  const rules = input.rules.map((rule) => {
    const start = calendarDate(rule.startDate).getTime();
    const end = calendarDate(rule.endDate).getTime();
    if (start > end || !["PERCENTAGE", "FIXED_AMOUNT"].includes(rule.adjustmentType)) {
      throw new ValidationError("Invalid seasonal rule range or type");
    }
    safeInteger(rule.adjustmentValue, "Seasonal adjustment", true);
    const adjustment = rule.adjustmentType === "PERCENTAGE"
      ? percentageCents(input.baseNightlyRateCents, rule.adjustmentValue) : rule.adjustmentValue;
    return { start, end, adjustment };
  });
  let subtotalCents = 0, seasonalAdjustmentCents = 0;
  for (let index = 0; index < nightlyCount; index++) {
    const day = start + index * DAY_MS;
    let adjustment = 0;
    for (const rule of rules) if (day >= rule.start && day <= rule.end) {
      adjustment = safeInteger(adjustment + rule.adjustment, "Night adjustment", true);
    }
    safeInteger(input.baseNightlyRateCents + adjustment, "Effective nightly rate");
    subtotalCents = safeInteger(subtotalCents + input.baseNightlyRateCents, "Subtotal");
    seasonalAdjustmentCents = safeInteger(seasonalAdjustmentCents + adjustment, "Seasonal total", true);
  }
  let totalCents = safeInteger(subtotalCents + seasonalAdjustmentCents, "Adjusted subtotal");
  totalCents = safeInteger(totalCents + input.cleaningFeeCents, "Total with cleaning");
  totalCents = safeInteger(totalCents + input.serviceFeeCents, "Total with service");
  return { nightlyCount, subtotalCents, seasonalAdjustmentCents,
    cleaningFeeCents: input.cleaningFeeCents, serviceFeeCents: input.serviceFeeCents, totalCents };
}
```

## Course navigation

[README](README.md) / [01-CODEBASE-MAP](01-CODEBASE-MAP.md) / [02-CONCEPTS](02-CONCEPTS.md) / [03-WORKED-CHANGE](03-WORKED-CHANGE.md) / [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) / [05-PRACTICE](05-PRACTICE.md) / [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) / [07-TRACE-LAB](07-TRACE-LAB.md) / [VERIFICATION](VERIFICATION.md)
