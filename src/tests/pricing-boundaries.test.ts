import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import type { SeasonalPricingRule } from "@prisma/client";
import { calculateBookingPrice } from "@/lib/pricing/pricingEngine";
import { calendarDate, percentageCents } from "@/lib/pricing/calendar";
import { calculateRefundQuote } from "@/services/cancellationService";
import { paymentService } from "@/services/paymentService";
import { createBookingSchema } from "@/lib/validation/bookingSchemas";
import { searchListingsSchema } from "@/lib/validation/listingSchemas";
const base = { checkIn: new Date("2026-03-07"), checkOut: new Date("2026-03-10"), baseNightlyRateCents: 10001, cleaningFeeCents: 50, serviceFeeCents: 99, rules: [] as SeasonalPricingRule[] };
const rule = (patch: Partial<SeasonalPricingRule> = {}): SeasonalPricingRule => ({ id: "r", listingId: "l", label: "Season", startDate: new Date("2026-03-08"), endDate: new Date("2026-03-09"), adjustmentType: "PERCENTAGE", adjustmentValue: 15, createdAt: new Date(), ...patch } as SeasonalPricingRule);
describe("calendar and money boundaries", () => {
 it.each(["2026-02-30", "2026-3-07", "2026-03-07T12:00:00Z", new Date(NaN), new Date("2026-03-07T01:00:00Z")])("rejects non-calendar date %s", value => expect(() => calendarDate(value)).toThrow());
 it("counts nights, inclusive seasonal dates and per-night exact rounding", () => {
  expect(calculateBookingPrice({ ...base, rules: [rule(), rule({ adjustmentType: "FIXED_AMOUNT", adjustmentValue: -100, endDate: new Date("2026-03-08") })] })).toEqual({ nightlyCount: 3, subtotalCents: 30003, seasonalAdjustmentCents: 2900, cleaningFeeCents: 50, serviceFeeCents: 99, totalCents: 33052 });
  expect(percentageCents(101, -50)).toBe(-50); expect(percentageCents(101, 50)).toBe(51);
 });
 it.each([{ checkOut: base.checkIn }, { checkOut: new Date("2026-03-06") }, { checkOut: new Date("2028-03-07") }, { baseNightlyRateCents: NaN }, { cleaningFeeCents: -1 }, { serviceFeeCents: 0.5 }, { baseNightlyRateCents: Number.MAX_SAFE_INTEGER }])("rejects malformed/overflowing price %s", patch => expect(() => calculateBookingPrice({ ...base, ...patch })).toThrow());
 it("rejects unknown/reversed rules and negative effective nightly rates", () => {
  for (const r of [rule({ startDate: new Date("2026-03-10") }), rule({ adjustmentType: "unknown" as never }), rule({ adjustmentValue: -101 }), rule({ adjustmentValue: Infinity })]) expect(() => calculateBookingPrice({ ...base, rules: [r] })).toThrow();
 });
 it("validates direct request/search dates and finite integer guest count", () => {
  const input = { listingId: "listing", checkIn: "2026-03-07", checkOut: "2026-03-10", guestCount: 2 };
  expect(createBookingSchema.parse(input).checkIn.toISOString()).toBe("2026-03-07T00:00:00.000Z");
  for (const guestCount of [0, -1, 1.5, Infinity, NaN]) expect(createBookingSchema.safeParse({ ...input, guestCount }).success).toBe(false);
  expect(searchListingsSchema.safeParse({ checkIn: input.checkIn }).success).toBe(false);
  expect(searchListingsSchema.safeParse({ checkIn: input.checkOut, checkOut: input.checkIn }).success).toBe(false);
 });
 it("has identical results across UTC, Los Angeles DST and Tokyo child processes", () => {
  const results = ["UTC", "America/Los_Angeles", "Asia/Tokyo"].map(TZ => JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "src/tests/fixtures/price-tz.ts"], { cwd: process.cwd(), env: { ...process.env, TZ }, encoding: "utf8", timeout: 120000 }).trim()));
  expect(results[1]).toEqual(results[0]); expect(results[2]).toEqual(results[0]);
  expect(results[0].price.nightlyCount).toBe(3); expect(results[0].refund.daysBeforeCheckIn).toBe(1);
 }, 360000);
 it("uses UTC policy thresholds, excludes service fees and stops refunds at check-in", () => {
  const quote = (policy: "FLEXIBLE"|"MODERATE"|"STRICT", days: number) => calculateRefundQuote({ ...base, subtotalCents: 10001, seasonalAdjustmentCents: -100, cancellationPolicy: policy, checkIn: new Date("2026-03-10"), cancelledAt: new Date(Date.parse("2026-03-10") - days*86400000) });
  expect(quote("FLEXIBLE", 1).refundPercentage).toBe(1); expect(quote("FLEXIBLE", 0).refundableAmountCents).toBe(0); expect(quote("FLEXIBLE", -1).refundableAmountCents).toBe(0);
  expect(quote("MODERATE", 5).refundableAmountCents).toBe(9951); expect(quote("MODERATE", 4).refundableAmountCents).toBe(4976); expect(quote("MODERATE", 0).refundableAmountCents).toBe(0);
  expect(quote("STRICT", 7).refundableAmountCents).toBe(4976); expect(quote("STRICT", 6).refundableAmountCents).toBe(0); expect(quote("MODERATE", 5).nonRefundableAmountCents).toBe(99);
 });
 it("validates mock amounts/tokens and never returns payment token material", async () => {
  for (const amountCents of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER+1]) {
   await expect(paymentService.capturePayment({ bookingId: "b", amountCents, paymentMethodToken: "private-token" })).rejects.toThrow();
   await expect(paymentService.refundPayment({ providerReference: "cap", amountCents })).rejects.toThrow();
  }
  await expect(paymentService.capturePayment({ bookingId: "b", amountCents: 1, paymentMethodToken: " " })).rejects.toThrow();
  const result = await paymentService.capturePayment({ bookingId: "b", amountCents: 100, paymentMethodToken: "private-token" });
  expect(result.providerReference).toBe("mock_cap_b"); expect(JSON.stringify(result)).not.toContain("token");
 });
});
