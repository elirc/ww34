import { calculateBookingPrice } from "../../lib/pricing/pricingEngine";
import { calculateRefundQuote } from "../../services/cancellationService";
const price = calculateBookingPrice({ checkIn: new Date("2026-03-07"), checkOut: new Date("2026-03-10"), baseNightlyRateCents: 10001, cleaningFeeCents: 50, serviceFeeCents: 99, rules: [] });
const refund = calculateRefundQuote({ cancellationPolicy: "MODERATE", checkIn: new Date("2026-03-10"), cancelledAt: new Date("2026-03-09T23:30:00Z"), subtotalCents: 10001, seasonalAdjustmentCents: 0, cleaningFeeCents: 50, serviceFeeCents: 99 });
console.log(JSON.stringify({ price, refund }));
