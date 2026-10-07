# Auth And Permissions

Auth is demo-friendly but still explicit. Session resolution happens in `src/lib/auth/session.ts` inside `getSessionUser()`, which reads `x-demo-user-id`, then `demo_user_id`, then `DEMO_DEFAULT_USER_ID`, and finally loads the actual user record through `src/repositories/userRepository.ts` — `findSessionUserById()`. The important design choice is that the trusted boundary is the loaded `User`, not the raw header or cookie string.

Role-based access control is centralized in `src/lib/guards/authorization.ts`. `requireRole()` gates coarse role access, `requireOwnershipOrAdmin()` protects host-owned resources, and `requireGuestBookingActor()` protects guest-owned booking actions. Those guards are used from services rather than from components, for example:

- `src/services/listingService.ts` — `createListing()` calls `requireRole(actor, ["HOST", "ADMIN"])`.
- `src/services/bookingService.ts` — `approveBooking()` calls `requireOwnershipOrAdmin(actor, booking.listing.hostId)`.
- `src/services/bookingService.ts` — `payBooking()` and `src/services/reviewService.ts` — `createReview()` call `requireGuestBookingActor(actor, booking.guestId)`.

The route layer does not hide the auth flow. Each protected route resolves the actor explicitly before calling the service:

- Session is verified in `src/app/api/bookings/route.ts` via `getSessionUser()` before the request reaches `src/services/bookingService.ts` — `createBookingRequest()`.
- Session is verified in `src/app/api/bookings/[bookingId]/approve/route.ts` via `getSessionUser()` before the request reaches `src/services/bookingService.ts` — `approveBooking()`.
- Session is verified in `src/app/api/dashboard/host-bookings/route.ts` via `getSessionUser()` and the role check fires in `src/services/bookingService.ts` — `getHostInbox()` before any host-scoped repository read.

Ownership scoping is also centralized. The service methods choose the owner id; the client never gets to supply it:

- Guest trip reads are scoped in `src/services/bookingService.ts` — `getGuestTrips(actor)` which calls `src/repositories/bookingRepository.ts` — `findBookingsForGuest(actor.id)`.
- Host inbox reads are scoped in `src/services/bookingService.ts` — `getHostInbox(actor)` which calls `src/repositories/bookingRepository.ts` — `findBookingsForHost(actor.id)`.
- Listing ownership for approval is enforced in `src/services/bookingService.ts` — `approveBooking()` by comparing `actor.id` with `booking.listing.hostId`.

Inventory protection is part of authorization-adjacent security. `src/services/bookingService.ts` does not trust that earlier availability checks were enough. Both `approveBooking()` and `payBooking()` acquire a listing-scoped advisory lock through `src/repositories/bookingRepository.ts` — `acquireListingLock()`, then re-read the booking, then re-run `findOverlappingBlockingBooking()`.

## Role matrix

- `GUEST`
  Can search listings through `src/app/api/listings/route.ts` — `GET`.
  Can create booking requests through `src/app/api/bookings/route.ts` — `POST`.
  Can pay their own approved booking through `src/services/bookingService.ts` — `payBooking()`.
  Can cancel their own requested, approved, or paid booking through `src/services/bookingService.ts` — `cancelBooking()`.
  Cannot read the host inbox because `src/services/bookingService.ts` — `getHostInbox()` calls `requireRole(actor, ["HOST", "ADMIN"])`.
- `HOST`
  Can create listings through `src/services/listingService.ts` — `createListing()`.
  Can read their own host inbox through `src/services/bookingService.ts` — `getHostInbox()`.
  Can approve pending requests they own through `src/services/bookingService.ts` — `approveBooking()`.
  Can reject or cancel bookings on their own listings through `src/services/bookingService.ts` — `cancelBooking()`.
  Cannot pay as a guest because `src/services/bookingService.ts` — `payBooking()` calls `requireGuestBookingActor()`.
- `ADMIN`
  Bypasses ownership checks in `src/lib/guards/authorization.ts` — `requireOwnershipOrAdmin()` and `requireGuestBookingActor()` but still goes through the same service methods and transaction boundaries as regular actors.

## Review notes on this model

- **Which user is loaded is the caller's choice.** Loading the `User` record (`src/lib/auth/session.ts:31-35`) proves the id
  exists, not that the caller is that user. The id comes from `x-demo-user-id`, the `demo_user_id` cookie, or
  `DEMO_DEFAULT_USER_ID` (lines 22-25). Treat this as a demo seam; a real provider would replace `getSessionUser()`.
- **ADMIN bypasses are broad.** `requireGuestBookingActor()` returns early for ADMIN (`src/lib/guards/authorization.ts:33-35`),
  so an admin can pay for, and review, any booking; in `createReview` the admin becomes the review's `authorId`
  (`src/services/reviewService.ts:35`).
- **ADMIN dashboards are self-scoped.** `getHostInbox()` and `getGuestTrips()` accept ADMIN but query by `actor.id`
  (`src/services/bookingService.ts:354-362`), so an admin sees only their own rows, not everyone's.
- **Reviews now follow the lock-and-reread pattern** too (`reviewService.ts:23-33`), not only approve and pay.

**Exercise — Goal:** check an admin path. **Check:** as `admin-demo`, call `GET /api/dashboard/host-bookings`; predict 200 with
an empty list (the admin owns no listings) and cite the line that scopes the query.

## Multi-tenancy note

Multi-tenancy is not implemented. To add it later without a rewrite:

- Add `tenantId` to tenant-owned models in `prisma/schema.prisma`, especially `User`, `Listing`, `Booking`, `Review`, and `AuditLog`.
- Extend `src/lib/auth/session.ts` — `getSessionUser()` to resolve both actor identity and tenant context.
- Update repository filters in `src/repositories/listingRepository.ts`, `src/repositories/bookingRepository.ts`, and `src/repositories/reviewRepository.ts` so every tenant-owned query includes `tenantId`.
- Keep tenant scoping in repositories and ownership/role rules in services; do not push tenant checks into UI files.
