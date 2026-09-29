# Trace a request through the actual boundaries

The common validation module exposes unrefined dateRangeFields for schemas that need to extend or partially select fields, then applies validStay at the completed boundary. This fixes the original attempt to call extend and partial on a refined ZodEffects value. createBookingSchema requires both dates and a valid guest count. Search permits either no date filter or a complete valid pair.

bookingService parses direct creation, payment and cancellation commands itself. A TypeScript annotation does not validate runtime data, and an internal caller must meet the same invariants as an HTTP route. The creation path compares check-in with utcToday, then retains the existing listing lock, published-listing lookup, capacity check and blocking-booking query before pricing and persistence.

listingService uses the search schema before querying candidate listings and calls the same pricing engine for previews. APPROVED and PAID bookings remain the blocking statuses. A REQUESTED booking is not described as a reserved date merely because it has been saved.

reviewService coordinates a separate post-stay command. Its initial transaction-scoped lookup identifies and authorizes the booking, its lock serializes listing lifecycle changes, and its second lookup supplies the facts actually used for eligibility and review creation. reviewRepository accepts the transaction client for duplicate reads and writes; auditRepository records the success in that same transaction.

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
