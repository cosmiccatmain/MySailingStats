// "stripe" once STRIPE_SECRET_KEY is set (see next.config.ts); until then plans are demo (no payment).
export const stripeBilling = process.env.NEXT_PUBLIC_BILLING === "stripe";
