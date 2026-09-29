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
