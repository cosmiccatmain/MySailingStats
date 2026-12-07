// Set NEXT_PUBLIC_BILLING=stripe once Stripe keys are added; until then plans are demo (no payment).
export const stripeBilling = process.env.NEXT_PUBLIC_BILLING === "stripe";
