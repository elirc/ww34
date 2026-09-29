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
