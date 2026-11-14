import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { user } from "@/server/db/schema";

export async function isAdminUser(userId: string) {
  const rows = await db
    .select({ isAdmin: user.isAdmin })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return rows[0]?.isAdmin === true;
}
