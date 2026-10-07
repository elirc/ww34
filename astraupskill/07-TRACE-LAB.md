# Trace a malformed direct booking request

Begin with a guest actor and a direct call to createBookingRequest. Supply a future check-in, a later check-out and an invalid guest count such as NaN. The role guard accepts the guest role, but createBookingSchema rejects the malformed command before a transaction is opened. The test asserts that neither transaction nor repository create was called.

Now replace the guest count with a valid integer and trace the normal path in bookingService. The accepted dates are UTC-midnight Date objects. utcToday establishes whether check-in is in the past using the same calendar convention. The existing transaction and listing advisory lock precede listing, overlap and host-block checks.

Pricing uses server-owned listing amounts and rules. A corrupt stored seasonal adjustment can still fail here even though the request itself is valid. That distinction matters: request validation protects the command shape, while pricing validation protects arithmetic and stored configuration. Either failure occurs before createRequest and its success audit.

After a booking is approved, payBooking parses the token command and rechecks state and overlaps under the existing lock before invoking the mock adapter. The adapter returns a deterministic reference and timestamp metadata without raw token or token suffix. No external capture happens in this demonstration.

Finally inspect cancellation and review separately. Cancellation uses stored booking totals and an explicit instant for its quote. Review requires the stay to have ended and repeats ownership after its lock. Sharing a calendar contract does not make these different lifecycle decisions interchangeable.

## Trace table — booking lifecycle with line numbers (`src/services/bookingService.ts`)

| Step | Lines | Lock? | Outcome on failure |
|---|---|---|---|
| role guard | 56 | no | 403 |
| command parse | 58 | no | 400 (Zod) |
| past check-in | 59-61 | no | 400 |
| advisory lock | 65 | yes | — |
| published listing | 67-71 | yes | 404 |
| own listing / capacity | 73-79 | yes | 409 / 400 |
| overlapping APPROVED/PAID booking | 81-89 | yes | 409 |
| host availability block | 91-97 | yes | 409 |
| price | 99-106 | yes | 400 on bad rule or unsafe cents |
| create + audit | 108-132 | yes | — |

| Transition | Function | Allowed from (`bookingStateMachine.ts:15-22`) |
|---|---|---|
| APPROVED | `approveBooking` (142-196) | REQUESTED |
| PAID | `payBooking` (198-267) | APPROVED |
| REJECTED | `cancelBooking` by host/admin (289-291) | REQUESTED |
| CANCELLED | `cancelBooking` | REQUESTED (guest), APPROVED, PAID |

**Exercise — Goal:** trace a cancel by the host of a `REQUESTED` booking. **Check:** `nextStatus` is `REJECTED` (line 291), no
refund quote (no payment), audit action `booking.rejected` (line 335).

## Source excerpt

From [src/services/bookingService.ts](../src/services/bookingService.ts).

```ts
  async createBookingRequest(
    actor: SessionUser,
    input: { listingId: string; checkIn: Date; checkOut: Date; guestCount: number },
  ) {
    requireRole(actor, ["GUEST", "ADMIN"]);

    input = createBookingSchema.parse(input);
    if (input.checkIn < utcToday(new Date())) {
      throw new ValidationError("checkIn must be today or later");
    }

    return prisma.$transaction(
      async (tx) => {
        await bookingRepository.acquireListingLock(tx, input.listingId);

        const listing = await listingRepository.findPublishedById(input.listingId, tx);

        if (!listing) {
          throw new NotFoundError("Listing not found");
        }

        if (listing.hostId === actor.id) {
          throw new ConflictError("Hosts cannot book their own listing");
        }

        if (input.guestCount > listing.maxGuests) {
          throw new ValidationError("guestCount exceeds listing capacity");
        }

        const conflictingBooking = await bookingRepository.findOverlappingBlockingBooking(tx, {
          listingId: input.listingId,
          checkIn: input.checkIn,
          checkOut: input.checkOut,
        });

        if (conflictingBooking) {
          throw new ConflictError("These dates are no longer available");
        }

        const conflictingBlock = listing.availabilityBlocks.find((block) =>
          overlaps(block.startDate, block.endDate, input.checkIn, input.checkOut),
        );

        if (conflictingBlock) {
          throw new ConflictError("Host availability blocks make these dates unavailable");
        }

        const pricing = calculateBookingPrice({
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          baseNightlyRateCents: listing.baseNightlyRateCents,
          cleaningFeeCents: listing.cleaningFeeCents,
          serviceFeeCents: listing.serviceFeeCents,
          rules: listing.pricingRules,
        });

        const booking = await bookingRepository.createRequest(tx, {
          listingId: listing.id,
          guestId: actor.id,
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          guestCount: input.guestCount,
          status: "REQUESTED",
          subtotalCents: pricing.subtotalCents,
          cleaningFeeCents: pricing.cleaningFeeCents,
          serviceFeeCents: pricing.serviceFeeCents,
          seasonalAdjustmentCents: pricing.seasonalAdjustmentCents,
          totalCents: pricing.totalCents,
        });

        await auditRepository.log(tx, {
          actorId: actor.id,
          entityType: "BOOKING",
          entityId: booking.id,
          action: "booking.requested",
          metadata: {
            listingId: listing.id,
            checkIn: input.checkIn.toISOString(),
            checkOut: input.checkOut.toISOString(),
          },
        });

        return booking;
      },
      {
```

## Course navigation

[README](README.md) / [01-CODEBASE-MAP](01-CODEBASE-MAP.md) / [02-CONCEPTS](02-CONCEPTS.md) / [03-WORKED-CHANGE](03-WORKED-CHANGE.md) / [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) / [05-PRACTICE](05-PRACTICE.md) / [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) / [07-TRACE-LAB](07-TRACE-LAB.md) / [VERIFICATION](VERIFICATION.md)
