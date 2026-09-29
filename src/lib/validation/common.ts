import { z } from "zod";
import { calendarDate, DAY_MS } from "@/lib/pricing/calendar";
export const isoDateSchema = z.unknown().transform((value, ctx) => {
  try { return calendarDate(value); }
  catch { ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Expected a real date-only YYYY-MM-DD" }); return z.NEVER; }
});
export const positiveCentsSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const dateRangeFields = z.object({ checkIn: isoDateSchema, checkOut: isoDateSchema });
export function validStay(value: { checkIn: Date; checkOut: Date }) {
  const count = (value.checkOut.getTime() - value.checkIn.getTime()) / DAY_MS;
  return count >= 1 && count <= 366;
}
export const dateRangeSchema = dateRangeFields.refine(validStay, {
  message: "Stay must contain 1 through 366 nights", path: ["checkOut"],
});
