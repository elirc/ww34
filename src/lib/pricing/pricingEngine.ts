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
