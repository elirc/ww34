/**
 * What this file does:
 * Simulates payment capture and refund calls behind a service boundary so the booking workflow stays provider-agnostic.
 * What calls it:
 * src/services/bookingService.ts.
 * What it calls:
 * Mock in-memory payload construction only in this learning project.
 * One thing a junior engineer would likely get wrong when writing something similar:
 * Calling a payment provider directly from a route handler and mixing network side effects with domain validation.
 */
import { safeInteger } from "@/lib/pricing/calendar";
import { ValidationError } from "@/lib/http/errors";

function positiveAmount(amount: number) {
  safeInteger(amount, "Payment amount");
  if (amount === 0) throw new ValidationError("Payment amount must be positive");
}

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
