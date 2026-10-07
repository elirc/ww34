# Revalidate reviews after the listing lock

The original review service checked ownership, booking status, check-out and duplicate review before opening its write transaction. Those reads could become stale while another request canceled or otherwise changed the booking. Wrapping only create and audit did not make the earlier eligibility decision atomic with the write.

The completed service validates the direct command, begins a serializable transaction and looks up the booking through that transaction. It checks the actor before taking the listing lock, then rereads the booking after acquiring the lock. Ownership, listing identity, eligible PAID or COMPLETED status and elapsed check-out are checked against that second result. The duplicate read also uses the transaction client.

Review creation and audit follow only after those checks. If the audit fails, the transaction rolls back the review. A duplicate conflict is translated only for an actual Prisma P2002 error naming the bookingId target or its expected index. A different unique constraint or an ordinary error containing the word duplicate propagates unchanged.

The fixture tests record the exact order of reads, lock, duplicate check, creation and audit. They then replace booking facts at lock acquisition to demonstrate why the second read matters. This verifies real service orchestration against a transaction-aware mock; it does not establish how a live PostgreSQL scheduler interleaves two requests.

## The current review command, line by line (`src/services/reviewService.ts`)

1. Line 19 — `createReviewSchema.parse(input)`; the route also parses (`src/app/api/reviews/route.ts:19`), so direct callers
   get the same validation.
2. Line 20 — an invalid injected clock throws.
3. Line 22 — serializable transaction.
4. Lines 23-25 — first read and `requireGuestBookingActor` (ADMIN passes for any booking).
5. Line 26 — listing advisory lock.
6. Lines 27-32 — re-read; repeat the actor check; listing unchanged; status `PAID` or `COMPLETED`; check-out not in the future.
7. Line 33 — duplicate check through the transaction client.
8. Lines 34-39 — create with `authorId: actor.id` and `recipientId: listing.hostId`, then audit.
9. Lines 42-45 — a Prisma `P2002` whose target is exactly `bookingId` (or the index name `Review_bookingId_key`) becomes 409;
   anything else propagates.

## Two consequences of the code as written

- **No booking ever becomes `COMPLETED`.** Only `bookingStateMachine.ts:19` mentions it; no service writes it. Reviews are
  therefore always written against `PAID` bookings whose check-out has passed.
- **An ADMIN can author a review on any booking.** `requireGuestBookingActor` returns early for ADMIN
  (`authorization.ts:33-35`), and `authorId` is the actor (line 35), so the review appears to come from the admin, not the guest.

**Exercise — Goal:** predict the admin path. **Check:** an ADMIN posts a review for a guest's past `PAID` booking; state
whether it succeeds (yes), whose id becomes `authorId` (the admin's), and which line would need to change to forbid it.

## Source excerpt

From [src/tests/review-workflows.test.ts](../src/tests/review-workflows.test.ts).

```ts
describe("actual review service transaction boundary", () => {
 it("rereads after listing lock, uses scoped transaction for duplicate/create and audits the result", async () => {
  const result=await reviewService.createReview(actor,input,now);
  expect(h.events).toEqual(["read","lock","read","duplicate","create","audit"]);
  expect(result).toMatchObject({ authorId:"guest", recipientId:"host", body:input.body.trim() }); expect(h.rows).toHaveLength(1); expect(h.audit).toHaveLength(1);
  await expect(reviewService.createReview(actor,input,now)).rejects.toMatchObject({statusCode:409}); expect(h.rows).toHaveLength(1);
 });
 it.each([{status:"CANCELLED"},{guestId:"other"},{checkOut:new Date("2026-09-20")},{listingId:"changed"}])("revalidates changed locked state %s", async patch => {
  h.lockedBooking={...h.booking,...patch}; await expect(reviewService.createReview(actor,input,now)).rejects.toThrow();
  expect(h.events).toEqual(["read","lock","read"]); expect(h.rows).toHaveLength(0); expect(h.audit).toHaveLength(0);
 });
 it("rejects foreign or missing booking before lock", async () => {
  h.booking.guestId="other"; await expect(reviewService.createReview(actor,input,now)).rejects.toMatchObject({statusCode:403}); expect(h.events).toEqual(["read"]);
  h.events=[];h.booking=null;await expect(reviewService.createReview(actor,input,now)).rejects.toMatchObject({statusCode:404});expect(h.events).toEqual(["read"]);
 });
 it("rolls back a created review when the final audit fails", async () => {
  h.auditFailure=true; await expect(reviewService.createReview(actor,input,now)).rejects.toThrow("audit unavailable");
  expect(h.events).toContain("create");expect(h.rows).toHaveLength(0);expect(h.audit).toHaveLength(0);
 });
 it("maps only the expected typed booking unique constraint", async () => {
  h.createError=new Prisma.PrismaClientKnownRequestError("duplicate",{code:"P2002",clientVersion:"test",meta:{target:["bookingId"]}});
  await expect(reviewService.createReview(actor,input,now)).rejects.toMatchObject({statusCode:409});
  h.createError=new Prisma.PrismaClientKnownRequestError("duplicate",{code:"P2002",clientVersion:"test",meta:{target:["id"]}});
  await expect(reviewService.createReview(actor,input,now)).rejects.toBe(h.createError);
  h.createError=new Error("unique bookingId");await expect(reviewService.createReview(actor,input,now)).rejects.toBe(h.createError);
 });
 it("rejects direct malformed review and booking commands before transactions", async () => {
  for(const rating of [0,6,1.5,NaN]) await expect(reviewService.createReview(actor,{...input,rating},now)).rejects.toThrow();
  for(const guestCount of [0,-1,1.5,NaN]) await expect(bookingService.createBookingRequest(actor,{listingId:"listing",checkIn:new Date("2099-01-01"),checkOut:new Date("2099-01-03"),guestCount})).rejects.toThrow();
  expect(h.transaction).not.toHaveBeenCalled();expect(h.createRequest).not.toHaveBeenCalled();
 });
});
```

## Course navigation

[README](README.md) / [01-CODEBASE-MAP](01-CODEBASE-MAP.md) / [02-CONCEPTS](02-CONCEPTS.md) / [03-WORKED-CHANGE](03-WORKED-CHANGE.md) / [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) / [05-PRACTICE](05-PRACTICE.md) / [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) / [07-TRACE-LAB](07-TRACE-LAB.md) / [VERIFICATION](VERIFICATION.md)
