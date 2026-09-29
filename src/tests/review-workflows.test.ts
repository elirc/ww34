import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { reviewService } from "@/services/reviewService";
import { bookingService } from "@/services/bookingService";
const h = vi.hoisted(() => ({ tx: { tag: "transaction" }, events: [] as string[], booking: {} as any, lockedBooking: null as any, rows: [] as any[], audit: [] as any[], auditFailure: false, createError: null as any, transaction: vi.fn(), createRequest: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: h.transaction } }));
vi.mock("@/repositories/bookingRepository", () => ({ bookingRepository: {
 findById: vi.fn(async (_id, tx) => { expect(tx).toBe(h.tx); h.events.push("read"); return structuredClone(h.booking); }),
 acquireListingLock: vi.fn(async (tx, id) => { expect(tx).toBe(h.tx); expect(id).toBe("listing"); h.events.push("lock"); if (h.lockedBooking) h.booking = h.lockedBooking; }),
 createRequest: h.createRequest,
} }));
vi.mock("@/repositories/reviewRepository", () => ({ reviewRepository: {
 findByBookingId: vi.fn(async (_id, tx) => { expect(tx).toBe(h.tx); h.events.push("duplicate"); return h.rows[0] ?? null; }),
 create: vi.fn(async (tx, data) => { expect(tx).toBe(h.tx); h.events.push("create"); if (h.createError) throw h.createError; const row = { id: "review", ...data }; h.rows.push(row); return row; }),
} }));
vi.mock("@/repositories/auditRepository", () => ({ auditRepository: { log: vi.fn(async (tx, data) => {
 expect(tx).toBe(h.tx); h.events.push("audit"); if (h.auditFailure) throw new Error("audit unavailable"); h.audit.push(data);
}) } }));
const actor = { id: "guest", email: "guest@example.com", name: "Guest", role: "GUEST" as const };
const input = { bookingId: "booking", rating: 5, body: "  A detailed review describing a comfortable stay.  " };
const now = new Date("2026-09-19T12:00:00Z");
beforeEach(() => {
 vi.clearAllMocks(); h.events=[]; h.rows=[]; h.audit=[]; h.auditFailure=false; h.createError=null; h.lockedBooking=null;
 h.booking={ id: "booking", guestId: "guest", listingId: "listing", listing: {hostId:"host"}, status:"PAID", checkOut:new Date("2026-09-18") };
 h.transaction.mockImplementation(async (run, options) => {
  expect(options.isolationLevel).toBe("Serializable"); const rows=structuredClone(h.rows),audit=structuredClone(h.audit);
  try { return await run(h.tx); } catch(error) { h.rows=rows; h.audit=audit; throw error; }
 });
});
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
