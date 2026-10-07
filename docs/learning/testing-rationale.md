# Testing Rationale

## `host booking inbox authorization` in `src/tests/auth-permission-enforcement.test.ts`
This is worth a test because the host inbox exposes operational booking data and guest identity data. The route `src/app/api/dashboard/host-bookings/route.ts` should reject a guest actor before `src/repositories/bookingRepository.ts` — `findBookingsForHost()` ever runs. A more thorough production suite would add integration coverage for real session resolution and verify the exact JSON error envelope returned by `src/lib/http/api.ts` — `runRoute()`.

## `rejects a booking payload whose checkout is before checkin` in `src/tests/validation-boundary.test.ts`
This behavior matters because invalid date ranges create negative-night stays, broken pricing, and broken availability checks. The test guards the Zod boundary in `src/lib/validation/bookingSchemas.ts` and `src/lib/validation/common.ts`. A more thorough production suite would add fuzzing around timezone boundaries, same-day bookings, and max stay rules if the product later introduces them.

## `rejects skipping directly from REQUESTED to PAID` in `src/tests/booking-state-transition.test.ts`
This is worth testing because the host approval step is part of the product contract, not optional workflow glue. The test locks down `src/services/bookingStateMachine.ts` — `assertBookingTransition()` so future refactors cannot silently bypass approval. A more thorough production suite would add transition tests for every allowed and disallowed edge, including cancellation after payment and repeated terminal transitions.

## `scopes the guest trip query to the authenticated guest id` in `src/tests/data-isolation.test.ts`
This behavior matters because travel history is sensitive personal data. The test proves `src/services/bookingService.ts` — `getGuestTrips()` chooses the owner id from the actor rather than from client-controlled input before calling `src/repositories/bookingRepository.ts` — `findBookingsForGuest()`. A more thorough production suite would add database-backed tests with two guests and verify that no cross-user rows are returned at the SQL layer.

## `src/tests/pricing-boundaries.test.ts` (added with the calendar work)
Six cases (`it` at lines 14, 19, 22, 29, 34, 40) cover night counting with inclusive seasonal endpoints and exact rounding,
malformed rules and negative effective rates, direct date and guest-count validation, identical results across UTC,
Los Angeles and Tokyo child processes (fixture `src/tests/fixtures/price-tz.ts`), UTC cancellation thresholds, and mock
payment validation. The timezone case addresses the fuzzing suggestion above for the date-only model.

## `src/tests/review-workflows.test.ts` (added with the review locking work)
Five cases (lines 31, 41, 45, 49, 56) drive the real `reviewService` with transaction-bound repository mocks: re-read after
the listing lock, foreign or missing booking, audit failure rollback, narrow P2002 mapping, and malformed direct commands.

## Still missing

| Missing test | Would expose | Location |
|---|---|---|
| ADMIN creates a review on a guest's booking | Admin becomes review author | `src/services/reviewService.ts:25, 35` |
| Partial refund, then read the payment row | `REFUNDED` with original amount | `src/services/bookingService.ts:315-321` |
| Commit failure after mock capture | Charge without a payment row (real provider) | `bookingService.ts:231-235` |
| Admin host inbox | Self-scoped, empty result | `bookingService.ts:354-357` |

**Exercise — Goal:** pick one and write it. **Check:** the admin-review test needs only the existing review fixture with the actor
switched to `{ role: "ADMIN" }`; assert what `reviewRepository.create` receives as `authorId`.
