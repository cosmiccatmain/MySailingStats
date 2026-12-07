// Supabase settings. Everything account-related checks `supabaseReady` first, so
// the site keeps working (without accounts) until the keys are added.

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
// Supabase's newer "publishable" key and the older "anon" key work the same way.
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const supabaseReady = Boolean(SUPABASE_URL && SUPABASE_KEY);

/** Sign in with Google is offered only once the provider is switched on in Supabase. */
export const googleSignIn = process.env.NEXT_PUBLIC_AUTH_GOOGLE === "1";
