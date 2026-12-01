/**
 * Role-based access for Aarla OS (cookie sessions).
 *
 * - admin: full founder OS
 * - crm: Customer Calls outreach only (+ commerce sync APIs it needs)
 */

export type AppRole = "admin" | "crm" | "growth" | "mentor";

export const AUTH_ROLE_HEADER = "x-aarla-role";
export const AUTH_USER_HEADER = "x-aarla-user";
export const AUTH_SESSION_HEADER = "x-aarla-session-id";

/** Paths CRM may open (prefix match). */
const CRM_PATH_PREFIXES = [
  "/customer-calls",
  "/api/commerce/sync",
] as const;

/**
 * Always public (no login), even when auth is enabled.
 * /setup + /api/setup stay open so first-time migration can create auth_sessions
 * before anyone can log in; /api/setup is still gated by SETUP_SECRET.
 */
const PUBLIC_PATH_PREFIXES = [
  "/api/health",
  "/login",
  "/api/auth/login",
  "/api/auth/logout",
  "/setup",
  "/api/setup",
  // Machine callers (Shopify) — route still gated by SHOPIFY_INTEGRATION_SECRET.
  "/api/integrations/shopify/reservations",
  "/api/integrations/shopify/commerce-events",
  // Machine callers (GYVFT) — gated by STORY_LEADS_API_KEY / HMAC.
  "/api/integrations/story/leads",
] as const;

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATH_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

export function isStaticAssetPath(pathname: string): boolean {
  return (
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    /\.(?:png|jpg|jpeg|gif|svg|webp|ico|txt|xml|webmanifest)$/i.test(pathname)
  );
}

export function crmHomePath(): string {
  return "/customer-calls";
}

export function canAccessPath(role: AppRole, pathname: string): boolean {
  if (role === "admin") return true;
  if (isPublicPath(pathname) || isStaticAssetPath(pathname)) return true;
  if (role === "growth" || role === "mentor") {
    return pathname === "/growth" || pathname.startsWith("/growth/");
  }
  return CRM_PATH_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

/** Default landing after login / forbidden redirect. */
export function homePathForRole(role: AppRole): string {
  if (role === "growth") return "/growth/today";
  if (role === "mentor") return "/growth";
  return role === "crm" ? crmHomePath() : "/";
}
