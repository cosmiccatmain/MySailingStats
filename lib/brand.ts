// The site's name and address in one place.

export const BRAND = "sailingstats.com";
export const DOMAIN = "sailingstats.com";
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || `https://www.${DOMAIN}`).replace(/\/$/, "");
