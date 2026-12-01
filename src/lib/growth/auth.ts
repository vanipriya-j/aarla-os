import "server-only";
import { cookies } from "next/headers";
import { isAuthEnabled, readAuthCredentialsFromEnv } from "@/lib/auth/credentials";
import { SESSION_COOKIE_NAME } from "@/lib/auth/session-cookie";
import { resolveAuthSession } from "@/lib/auth/sessions";
import type { Actor } from "./model";
import { GrowthError } from "./model";

export async function growthActor(): Promise<Actor> {
  if (!isAuthEnabled() && process.env.NODE_ENV !== "production") {
    return { role: "admin", username: "local" };
  }
  const session = await resolveAuthSession((await cookies()).get(SESSION_COOKIE_NAME)?.value);
  if (!session || session.role === "crm" ||
      !readAuthCredentialsFromEnv().some(user => user.username === session.username && user.role === session.role)) {
    throw new GrowthError("Sign in with a Growth or founder account.");
  }
  return { role: session.role, username: session.username };
}

export function growthOwners(actor: Actor) {
  const owners = readAuthCredentialsFromEnv()
    .filter(user => user.role === "admin" || user.role === "growth")
    .map(user => user.username);
  return actor.role === "admin" ? [...new Set([...owners, actor.username])] : [actor.username];
}
