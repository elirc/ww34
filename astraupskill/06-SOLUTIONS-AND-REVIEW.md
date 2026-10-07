# Expected calendar, price and review outcomes

The example stay has three nights. The two applicable 15 percent adjustments each round to 1500 cents, while the fixed discount removes 100 cents from only the first seasonal night. The base subtotal is 30003 cents and the seasonal total is 2900. With 50 cents cleaning and 99 cents service, the final total is 33052 cents. Rules add against the base rate and do not compound.

February 30 fails the date round-trip check. Arbitrary timestamps fail the date-only contract even if Date can parse them. Same-day and reversed stays fail validStay, and a fractional guest count fails the integer schema. A search without dates is valid, while supplying only one endpoint is rejected because the service cannot make a coherent availability decision from it.

At 23:30 UTC before check-in, the calendar difference is one. FLEXIBLE refunds the refundable base, MODERATE refunds half and STRICT refunds none. On the check-in date all three return zero. Service fees remain part of the nonrefundable amount, and exact integer rounding keeps the two amounts consistent with the accepted booking total.

A changed booking fails after the second transaction-scoped read and before duplicate lookup or creation. An audit failure after creation restores the review fixture. A typed bookingId unique violation maps to conflict, but unrelated failures retain their original meaning. Reviewers should verify those boundaries in production calls rather than accepting a test of a separate helper as proof of service wiring.

## Solutions to the additional exercises

6. With a real provider, a commit failure after capture (for example a serialization error) leaves the card charged while
   the booking stays `APPROVED` and no `Payment` row exists. Retrying would charge again unless the provider call carries an
   idempotency key derived from the booking. Same shape for refunds at lines 310-313.
7. `amountCents` stays the original captured amount and `status` becomes `REFUNDED` even for a partial refund; the refunded
   amount is only visible in the audit metadata's `refundQuote`.
8. None. `COMPLETED` exists in the enum and state machine only.
9. Send `x-demo-user-id: <any user id>` or set the `demo_user_id` cookie; with neither, the server uses
   `DEMO_DEFAULT_USER_ID`. The header wins over the cookie.

## Senior-review findings

1. **Identity is a client-chosen id** — `src/lib/auth/session.ts:22-25`. The comment at line 40 calls the loaded user record
   the trusted boundary, but which user gets loaded is entirely up to the caller.
2. **External calls inside database transactions** — `bookingService.ts:231-235` (capture) and `310-313` (refund) run inside
   serializable transactions that may still roll back.
3. **Partial refunds are recorded as full `REFUNDED`** — `bookingService.ts:315-321`; the payment row cannot answer "how much
   was refunded".
4. **Admins can author reviews for other people's stays** — `reviewService.ts:25, 29, 35` with `authorization.ts:33-35`.
5. **`COMPLETED` is unreachable** — no writer; reviews rely on `PAID` plus check-out date instead.
6. **Admin inbox and trips are empty** — `getHostInbox` and `getGuestTrips` accept ADMIN but query by the admin's own id
   (`bookingService.ts:354-362`), so they return only the admin's own bookings.
7. **Serialization failures are not retried** — every booking mutation uses `Serializable` (for example line 137) with no retry
   wrapper, so contention surfaces as errors.
8. **Advisory lock keys can collide** — `hashtext` is 32-bit (`bookingRepository.ts:45`); unrelated listings occasionally
   serialize against each other. Harmless for correctness, worth knowing for latency.

## Source excerpt

From [src/services/reviewService.ts](../src/services/reviewService.ts).

```ts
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
