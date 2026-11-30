import "server-only";

import { and, eq, notInArray } from "drizzle-orm";
import { db } from "@/server/db";
import { profile } from "@/server/db/schema";
import { normalizeEmail } from "@/lib/profile";

export async function isAllowed(email: string) {
  const normalized = normalizeEmail(email);
  const hit = await db
    .select({ email: profile.email })
    .from(profile)
    .where(eq(profile.email, normalized))
    .limit(1);
  return hit.length > 0;
}

export async function getProfile(email: string) {
  const rows = await db
    .select()
    .from(profile)
    .where(eq(profile.email, normalizeEmail(email)))
    .limit(1);
  return rows[0] ?? null;
}

export async function listProfiles() {
  return db.select().from(profile).orderBy(profile.email);
}

// Flags personal profiles whose email is not in `emails`.
export async function listFlaggedProfiles(emails: string[]): Promise<string[]> {
  const normalized = [...new Set(emails.map(normalizeEmail))];
  const rows = await db
    .select({ email: profile.email })
    .from(profile)
    .where(
      normalized.length
        ? and(
            eq(profile.kind, "personal"),
            notInArray(profile.email, normalized)
          )
        : eq(profile.kind, "personal")
    )
    .orderBy(profile.email);
  return rows.map((r) => r.email);
}
