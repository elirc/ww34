# Use separate evidence for time, money and transactions

The pricing-boundaries suite invokes the actual pricing, cancellation, validation and mock-payment modules. Cases include impossible dates, timestamp inputs, same-day and reversed stays, excessive duration, unsafe money, malformed seasonal rules and negative effective nightly rates. The successful calculation combines percentage and fixed adjustments to verify that endpoints and rounding agree with the stated contract.

A child-process fixture runs identical calculations with TZ set to UTC, America/Los_Angeles and Asia/Tokyo. The stay crosses the March daylight-saving transition. Comparing the full serialized outputs proves the selected calculations do not depend on those host timezones, rather than merely changing a variable inside a process whose date behavior may already be initialized.

Review tests use actual service code and mocked repositories bound to a fake transaction. They simulate changed ownership, canceled state, future check-out, a different listing, existing reviews and a final audit failure. The fixture commits or restores its cloned state to make the rollback expectation explicit.

The original permission, state-transition, validation and guest-scope tests remain in the full run. The guest-query mock uses vi.hoisted so module import order cannot reference an uninitialized mock. When a check fails, distinguish a setup/import failure from a failed business assertion, retain its log, and rerun the complete affected suite after correcting the cause.

## Test inventory (by `it(` location)

| File | Line | Case |
|---|---|---|
| `src/tests/pricing-boundaries.test.ts` | 14 | night counting, inclusive rule endpoints, exact rounding |
| | 19 | unknown/reversed rules, negative effective rate |
| | 22 | direct request/search dates and integer guest count |
| | 29 | identical results in UTC, Los Angeles and Tokyo child processes (`src/tests/fixtures/price-tz.ts`) |
| | 34 | UTC policy thresholds, service fee excluded, no refund at check-in |
| | 40 | mock payment amounts/tokens; no token material returned |
| `src/tests/review-workflows.test.ts` | 31, 41, 45, 49, 56 | re-read after lock; foreign/missing booking; audit rollback; P2002 mapping; malformed commands |
| `src/tests/auth-permission-enforcement.test.ts` | 22 | guest rejected from host inbox |
| `src/tests/booking-state-transition.test.ts` | 6 | REQUESTED -> PAID rejected |
| `src/tests/data-isolation.test.ts` | 27 | guest trip query scoped to the guest id |
| `src/tests/validation-boundary.test.ts` | 6 | check-out before check-in rejected |

The recorded full run counts 31 tests; some `it` blocks may expand (for example through loops), so the table lists
locations rather than a count.

## What none of the tests cover

- `payBooking` and `cancelBooking` end to end (the payment and refund adapters are tested alone).
- The admin review path described in [03-WORKED-CHANGE.md](03-WORKED-CHANGE.md).
- A real PostgreSQL run of the advisory lock or of serializable conflicts; Prisma does not retry serialization failures,
  so a conflicting request surfaces as an error to the client.

**Exercise — Goal:** write a missing test. **Check:** with repository doubles, cancel a `PAID` FLEXIBLE booking two days
before check-in and assert that `upsertPayment` receives `status: "REFUNDED"` and `amountCents` equal to the **original**
payment amount (`bookingService.ts:315-321`) — then decide whether that is what you want stored.

## Source excerpt

From [src/tests/pricing-boundaries.test.ts](../src/tests/pricing-boundaries.test.ts).

```ts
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
```

## Course navigation

[README](README.md) / [01-CODEBASE-MAP](01-CODEBASE-MAP.md) / [02-CONCEPTS](02-CONCEPTS.md) / [03-WORKED-CHANGE](03-WORKED-CHANGE.md) / [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) / [05-PRACTICE](05-PRACTICE.md) / [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) / [07-TRACE-LAB](07-TRACE-LAB.md) / [VERIFICATION](VERIFICATION.md)
