# Trace a request through the actual boundaries

The common validation module exposes unrefined dateRangeFields for schemas that need to extend or partially select fields, then applies validStay at the completed boundary. This fixes the original attempt to call extend and partial on a refined ZodEffects value. createBookingSchema requires both dates and a valid guest count. Search permits either no date filter or a complete valid pair.

bookingService parses direct creation, payment and cancellation commands itself. A TypeScript annotation does not validate runtime data, and an internal caller must meet the same invariants as an HTTP route. The creation path compares check-in with utcToday, then retains the existing listing lock, published-listing lookup, capacity check and blocking-booking query before pricing and persistence.

listingService uses the search schema before querying candidate listings and calls the same pricing engine for previews. APPROVED and PAID bookings remain the blocking statuses. A REQUESTED booking is not described as a reserved date merely because it has been saved.

reviewService coordinates a separate post-stay command. Its initial transaction-scoped lookup identifies and authorizes the booking, its lock serializes listing lifecycle changes, and its second lookup supplies the facts actually used for eligibility and review creation. reviewRepository accepts the transaction client for duplicate reads and writes; auditRepository records the success in that same transaction.

## Line-level map

| Concern | Location |
|---|---|
| Demo identity | `src/lib/auth/session.ts:19-38` — `x-demo-user-id` header, then `demo_user_id` cookie, then `DEMO_DEFAULT_USER_ID` (`.env.example:2` sets `guest-demo`); the id is looked up in the database |
| Role and ownership guards | `src/lib/guards/authorization.ts:16-40` — `requireRole`, `requireOwnershipOrAdmin`, `requireGuestBookingActor` (ADMIN always passes) |
| Calendar primitives | `src/lib/pricing/calendar.ts` — `calendarDate` (4), `utcToday` (14), `stayNights` (18), `safeInteger` (23), `percentageCents` (30) |
| Schema helpers | `src/lib/validation/common.ts:3-15` — `isoDateSchema` wraps `calendarDate`; `dateRangeFields` is unrefined; `dateRangeSchema` adds `validStay` |
| Booking lifecycle | `src/services/bookingService.ts` — create (52-140), approve (142-196), pay (198-267), cancel (269-352) |
| State machine | `src/services/bookingStateMachine.ts:15-28` |
| Listing lock | `src/repositories/bookingRepository.ts:43-46` — `pg_advisory_xact_lock(hashtext(listingId))` |
| Overlap query | `bookingRepository.ts:48-76` — blocking statuses, `checkIn < other.checkOut AND checkOut > other.checkIn` |
| Pricing | `src/lib/pricing/pricingEngine.ts:12-45` |
| Cancellation quote | `src/services/cancellationService.ts:9-29` |
| Reviews | `src/services/reviewService.ts:17-47` |
| Payments (mock) | `src/services/paymentService.ts` — `positiveAmount` (14), capture (21), refund (34) |

## Pattern shared by every booking mutation

Each of approve, pay and cancel follows the same five steps inside one serializable transaction: read the booking,
authorize on that read, take the listing advisory lock, **re-read** the booking, then validate the transition and
overlaps against the re-read. Creation takes the lock first because there is no booking yet. Reviews now follow the
same pattern (`reviewService.ts:23-33`).

**Exercise — Goal:** confirm the pattern. **Check:** for `payBooking`, give the line numbers of the first read (202), the
authorization (208), the lock (210), the re-read (212), the transition check (218) and the overlap re-check (220-229).

## Source excerpt

From [src/services/reviewService.ts](../src/services/reviewService.ts).

```ts
import { Prisma } from "@prisma/client";
import type { SessionUser } from "@/lib/auth/session";
import { requireGuestBookingActor } from "@/lib/guards/authorization";
import { ConflictError, NotFoundError } from "@/lib/http/errors";
import { prisma } from "@/lib/db/prisma";
import { calendarDate } from "@/lib/pricing/calendar";
import { createReviewSchema } from "@/lib/validation/reviewSchemas";
import { auditRepository } from "@/repositories/auditRepository";
import { bookingRepository } from "@/repositories/bookingRepository";
import { reviewRepository } from "@/repositories/reviewRepository";

export function isDuplicateBookingReview(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") return false;
  const target = error.meta?.target;
  return (Array.isArray(target) && target.length === 1 && target[0] === "bookingId") || target === "Review_bookingId_key";
}
export const reviewService = {
  async createReview(actor: SessionUser, input: { bookingId: string; rating: number; body: string }, now = new Date()) {
    input = createReviewSchema.parse(input);
    if (!Number.isFinite(now.getTime())) throw new Error("Invalid review clock");
    try {
      return await prisma.$transaction(async (tx) => {
        const initial = await bookingRepository.findById(input.bookingId, tx);
        if (!initial) throw new NotFoundError("Booking not found");
        requireGuestBookingActor(actor, initial.guestId);
        await bookingRepository.acquireListingLock(tx, initial.listingId);
        const booking = await bookingRepository.findById(input.bookingId, tx);
        if (!booking) throw new NotFoundError("Booking not found");
        requireGuestBookingActor(actor, booking.guestId);
        if (booking.listingId !== initial.listingId) throw new ConflictError("Booking listing changed");
        if (!["PAID", "COMPLETED"].includes(booking.status)) throw new ConflictError("Only completed stays can be reviewed");
        if (calendarDate(booking.checkOut) > now) throw new ConflictError("You can review only after checkout");
        if (await reviewRepository.findByBookingId(input.bookingId, tx)) throw new ConflictError("This booking already has a review");
        const review = await reviewRepository.create(tx, {
          bookingId: booking.id, listingId: booking.listingId, authorId: actor.id,
          recipientId: booking.listing.hostId, rating: input.rating, body: input.body,
        });
        await auditRepository.log(tx, { actorId: actor.id, entityType: "REVIEW", entityId: review.id,
          action: "review.created", metadata: { bookingId: booking.id, listingId: booking.listingId, rating: input.rating } });
        return review;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (isDuplicateBookingReview(error)) throw new ConflictError("This booking already has a review");
      throw error;
    }
  },
};
```

## Course navigation

[README](README.md) / [01-CODEBASE-MAP](01-CODEBASE-MAP.md) / [02-CONCEPTS](02-CONCEPTS.md) / [03-WORKED-CHANGE](03-WORKED-CHANGE.md) / [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) / [05-PRACTICE](05-PRACTICE.md) / [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) / [07-TRACE-LAB](07-TRACE-LAB.md) / [VERIFICATION](VERIFICATION.md)
