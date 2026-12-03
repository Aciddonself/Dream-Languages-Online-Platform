import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ACTIVE_STATUSES } from "@/lib/auth";
import { adminHostAllowed, isAdminRole, isDesignatedAdministrator } from "@/lib/admin-host";

export const PUBLIC_SIGN_IN_ROLES = ["student", "teacher", "head_academics", "finance", "applicant"] as const;
export type SignInPortal = "public" | "admin";

/** Match a verified Supabase identity to an existing active DLA account and its portal. */
export async function validatePortalIdentity(
  identity: { id: string; email?: string | null },
  request: Request,
  portal: SignInPortal,
  publicRole?: string,
) {
  if (!identity.email) return null;
  const [account] = await db.select().from(users).where(and(
    eq(users.authId, identity.id),
    eq(users.email, identity.email.toLowerCase()),
    isNull(users.deletedAt),
  )).limit(1);
  if (!account || !ACTIVE_STATUSES.includes(account.status as (typeof ACTIVE_STATUSES)[number])) return null;
  if (!isDesignatedAdministrator(account.role, account.email)) return null;
  if (portal === "admin") {
    if (!isAdminRole(account.role) || !adminHostAllowed(request)) return null;
  } else if (isAdminRole(account.role) || publicRole !== account.role || !PUBLIC_SIGN_IN_ROLES.includes(account.role as (typeof PUBLIC_SIGN_IN_ROLES)[number])) {
    return null;
  }
  return account;
}
