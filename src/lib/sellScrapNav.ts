export const SELL_BOOKING_URL = "/dashboard?book=true";
export const SELL_LOGIN_URL = "/login?callbackUrl=%2Fdashboard%3Fbook%3Dtrue";

/**
 * Ensures any redirect callback URL stays within this application origin.
 */
export function sanitizeCallbackUrl(
  rawUrl?: string | null,
  fallback = "/dashboard"
): string {
  if (!rawUrl || typeof rawUrl !== "string") return fallback;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return fallback;
  }
  return trimmed;
}

/**
 * Routes any public "Sell Scrap" CTA through the unified customer dashboard flow:
 * - Authenticated customers go straight to /dashboard?book=true
 * - Guests go to /login?callbackUrl=%2Fdashboard%3Fbook%3Dtrue
 */
export async function navigateToSellScrap(
  router: { push: (href: string) => void },
  knownCustomer?: { id: string } | null | "unknown"
): Promise<void> {
  if (knownCustomer && knownCustomer !== "unknown") {
    router.push(SELL_BOOKING_URL);
    return;
  }

  if (knownCustomer === null) {
    router.push(SELL_LOGIN_URL);
    return;
  }

  try {
    const res = await fetch("/api/customer/me", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      if (data?.success && data?.customer?.id) {
        router.push(SELL_BOOKING_URL);
        return;
      }
    }
  } catch {
    // Fall back to login route on network uncertainty
  }

  router.push(SELL_LOGIN_URL);
}
