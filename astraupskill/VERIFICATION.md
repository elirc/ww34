# Accepted checks and what they establish

The accepted records below identify the complete test command, TypeScript check, Prisma generation and production build, with terminal exit codes and retained logs. The total counts actual test cases. Setup failures and failed attempts remain available separately and are not presented as successful checks.

The timezone test launches real child processes in three named timezones and compares the actual price and cancellation outputs. This demonstrates the selected UTC date calculations across a DST transition. It is not an exhaustive survey of every historical timezone rule, nor does it turn a date-only rental model into a timezone-aware check-in-time product.

Transaction tests invoke the real review service with transaction-bound repository mocks. They prove read ordering, ownership and lifecycle revalidation, narrow error translation and rollback behavior of the fixture. They do not claim that a live PostgreSQL review race or migration deployment was performed. Existing advisory locking and serializable booking transactions are preserved, not newly introduced features.

The payment adapter remains a deterministic simulation. Positive integer amounts and nonempty identifiers are validated; token material is omitted from returned persistence payloads. No external capture or refund was made. A future real provider needs an idempotent command and reconciliation design because database rollback cannot undo a completed external operation.

The new stay contract accepts YYYY-MM-DD strings or UTC-midnight Date objects, permits one through 366 nights and rejects arbitrary timestamp inputs. Cancellation thresholds are measured in UTC dates and refund nothing on or after check-in. Keep these explicit product choices with the course, original snapshots and accepted evidence when extending the application.

## Source excerpt

From [src/services/paymentService.ts](../src/services/paymentService.ts).

```ts
export const paymentService = {
  async capturePayment(input: { bookingId: string; amountCents: number; paymentMethodToken: string }) {
    positiveAmount(input.amountCents);
    if (!input.bookingId.trim() || !input.paymentMethodToken.trim()) throw new ValidationError("Booking and payment token are required");
    return {
      providerReference: `mock_cap_${input.bookingId}`,
      amountCents: input.amountCents,
      status: "CAPTURED" as const,
      processorPayload: {
        capturedAt: new Date().toISOString(),
      },
    };
  },

  async refundPayment(input: { providerReference: string; amountCents: number }) {
    positiveAmount(input.amountCents);
    if (!input.providerReference.trim()) throw new ValidationError("Payment reference is required");
    return {
      providerReference: input.providerReference,
      amountCents: input.amountCents,
      status: "REFUNDED" as const,
      processorPayload: {
        refundedAt: new Date().toISOString(),
      },
    };
  },
};

// ⚠️ SENIOR NOTE: The booking service passes the amount in from trusted booking totals so clients cannot underpay by tampering with payloads.
```

## Course navigation

[README](README.md) / [01-CODEBASE-MAP](01-CODEBASE-MAP.md) / [02-CONCEPTS](02-CONCEPTS.md) / [03-WORKED-CHANGE](03-WORKED-CHANGE.md) / [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) / [05-PRACTICE](05-PRACTICE.md) / [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) / [07-TRACE-LAB](07-TRACE-LAB.md) / [VERIFICATION](VERIFICATION.md)

## Note on the evidence links

Only the four `.json` records are present in `evidence/` in this repository. The `.log` files linked in the table below
(`resume14-*.log`) are not included, so those links do not resolve here. The JSON records are historical; re-run the
commands before relying on them.

## Recorded command evidence

The full suite passed **31 tests**. Counts refer to tests, not commands.

| Check | Exact command arguments | Exit | Evidence |
|---|---|---:|---|
| `resume14-tests-03` | `["npm.cmd", "test", "--", "--pool", "threads", "--poolOptions.threads.singleThread", "--testTimeout", "30000"]` | 0 | [record](evidence/resume14-tests-03.json), [log](evidence/resume14-tests-03.log) |
| `resume14-types-02` | `["npm.cmd", "run", "typecheck"]` | 0 | [record](evidence/resume14-types-02.json), [log](evidence/resume14-types-02.log) |
| `resume14-build-01` | `["npm.cmd", "run", "build"]` | 0 | [record](evidence/resume14-build-01.json), [log](evidence/resume14-build-01.log) |
| `resume14-generate-01` | `["node", "node_modules/prisma/build/index.js", "generate"]` | 0 | [record](evidence/resume14-generate-01.json), [log](evidence/resume14-generate-01.log) |
