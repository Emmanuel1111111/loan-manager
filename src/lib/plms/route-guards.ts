import { redirect } from "@tanstack/react-router";
import { getIdentityFn } from "./server";
import { isRoleValue, type Role } from "./model";

/**
 * Redirect anyone who is not signed in to the sign-in page, and anyone still holding a
 * temporary password to the account page where they can change it.
 *
 * Every content route uses this. Only /settings and /staff had a beforeLoad guard before, and
 * the rest relied on a gate inside the page shell — data was protected server-side either way,
 * but the two paths could disagree about what a signed-out visitor saw.
 */
export async function requireSignedIn(allowed?: readonly Role[]) {
  const user = await getIdentityFn();
  if (!user) throw redirect({ to: "/auth" });
  if (user.mustChangePassword) throw redirect({ to: "/account" });
  if (allowed && isRoleValue(user.role) && user.role !== "admin" && !allowed.includes(user.role))
    throw redirect({ to: "/" });
  return user;
}

export async function requireAdmin() {
  const user = await getIdentityFn();
  if (!user) throw redirect({ to: "/auth" });
  if (user.mustChangePassword) throw redirect({ to: "/account" });
  if (user.role !== "admin") throw redirect({ to: "/" });
  return user;
}

/** The account page itself only needs a session — it is where a forced change is completed. */
export async function requireSession() {
  const user = await getIdentityFn();
  if (!user) throw redirect({ to: "/auth" });
  return user;
}
