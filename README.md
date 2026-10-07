# Project

Staybound is a booking demonstration (Next.js, Prisma/PostgreSQL, Zod, React Query): hosts publish listings with seasonal
pricing rules and availability blocks; guests request stays; hosts approve; guests pay through a mock payment adapter;
either side can cancel with a policy-based refund quote; guests review after check-out.

## Source-based improvement course

[Start the course](astraupskill/README.md). UTC date-only stays, safe integer pricing, locked review eligibility and
mock-payment boundaries. See VERIFICATION for the exact commands and limits; no original database was reset.

## Running locally

Scripts from `package.json`:

| Script | Command |
|---|---|
| `dev` / `build` / `start` | Next.js |
| `test` | `vitest run` |
| `typecheck` | `tsc --noEmit` |
| `prisma:generate` / `prisma:migrate` / `prisma:seed` | Prisma client, `prisma migrate dev`, `tsx prisma/seed.ts` |

`.env.example` sets `DATABASE_URL` (PostgreSQL database `staybound`) and `DEMO_DEFAULT_USER_ID="guest-demo"`. The seed
creates `guest-demo`, `host-demo` and `admin-demo` users (`prisma/seed.ts:15-17`).

## Identity in this demo

There is no login. `src/lib/auth/session.ts:22-25` takes the user id from the `x-demo-user-id` header, else the
`demo_user_id` cookie, else `DEMO_DEFAULT_USER_ID`, and loads that user. Any client can act as any user by choosing the id.
Do not deploy this as-is.

## Where to read next

- Architecture: `docs/architecture/` (overview, auth, domain model, request lifecycle).
- Learning guides: `docs/learning/` (reading path, flow traces, load-bearing files, testing rationale, build journal).
