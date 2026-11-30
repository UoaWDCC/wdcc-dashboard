"use server";

import "server-only";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { profile, task, taskAssignee } from "@/server/db/schema";
import { requireUser } from "@/server/auth/access";
import { normalizeEmail } from "@/lib/profile";
import {
  insertMissingPersonalProfiles,
  upsertProfile,
} from "@/server/profile/mutations";
import { listFlaggedProfiles } from "@/server/profile/queries";
import { syncDocsAccessGroup } from "@/server/cloudflare";
import { TEAMS, PROFILE_KINDS } from "@/lib/types";
import { importProfilesSchema } from "@/lib/profile-import";
import {
  parseEmail,
  parseEnum,
  parseRequiredString,
  parseString,
} from "@/lib/form-parser";

export async function upsertProfileAction(formData: FormData) {
  const session = await requireUser("/admin");
  const email = parseEmail(formData, "email");
  const name = parseRequiredString(formData, "name");
  const team = parseEnum(formData, "team", TEAMS);
  const kind = parseEnum(formData, "kind", PROFILE_KINDS);
  if (!kind) throw new Error("Missing or invalid field: kind");
  const note = parseString(formData, "note");
  await upsertProfile({
    email,
    name,
    team,
    kind,
    note,
    createdBy: session.user.id,
  });
  scheduleDocsSync("upsertProfileAction");
  revalidatePath("/admin");
  revalidatePath("/tasks");
}

// Fire CF sync after response so admins aren't blocked on Cloudflare latency
// (worst-case two sequential ~10s API calls). On failure the DB truth stands
// and the operator can reconcile via Resync.
function scheduleDocsSync(context: string) {
  after(async () => {
    try {
      await syncDocsAccessGroup();
    } catch (err) {
      console.error(`[${context}] syncDocsAccessGroup failed:`, err);
    }
  });
}

export async function removeProfileAction(formData: FormData) {
  await requireUser("/admin");
  const raw = parseRequiredString(formData, "email");
  const email = normalizeEmail(raw);
  await db.transaction(async (tx) => {
    // Capture tasks currently assigned to this profile before cascade delete,
    // so demotion only touches those tasks (not unrelated active rows that
    // happen to be assignee-less due to other bugs/races).
    const affected = await tx
      .select({ taskId: taskAssignee.taskId })
      .from(taskAssignee)
      .where(eq(taskAssignee.profileEmail, email));

    const deleted = await tx
      .delete(profile)
      .where(eq(profile.email, email))
      .returning({ email: profile.email });
    if (!deleted.length) return;

    if (!affected.length) return;
    const affectedIds = [...new Set(affected.map((r) => r.taskId))];

    const toDemote = await tx
      .select({ id: task.id })
      .from(task)
      .where(
        and(
          inArray(task.id, affectedIds),
          eq(task.status, "active"),
          isNull(task.deletedAt),
          sql`NOT EXISTS (SELECT 1 FROM ${taskAssignee} WHERE ${taskAssignee.taskId} = ${task.id})`
        )
      );

    for (const row of toDemote) {
      await tx
        .update(task)
        .set({ status: "backlog" })
        .where(eq(task.id, row.id));
    }
  });
  // Removal is security-sensitive: revoking a user must actually close their
  // docs access before we return success. Run the CF sync inline (worst case
  // ~10s per API call, capped by AbortSignal) and surface failure so the admin
  // knows to retry via the Resync button instead of a silent stale allowlist.
  await syncDocsAccessGroup();
  revalidatePath("/admin");
  revalidatePath("/tasks");
}

export type ResyncResult = { ok: true } | { ok: false; error: string };

export async function resyncDocsAccessGroupAction(): Promise<ResyncResult> {
  await requireUser("/admin");
  try {
    await syncDocsAccessGroup();
    return { ok: true };
  } catch (err) {
    // Return the error text instead of throwing: Next masks thrown server-action
    // errors in production, so the client would otherwise show a generic message.
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Sync failed",
    };
  }
}

export type ImportProfilesResult =
  | { ok: true; added: string[]; existing: number }
  | { ok: false; error: string };

// Adds personal profiles for emails from an uploaded CSV.
export async function importProfilesAction(
  raw: unknown
): Promise<ImportProfilesResult> {
  const session = await requireUser("/admin");
  const parsed = importProfilesSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid email list",
    };
  }
  try {
    const emails = [...new Set(parsed.data)];
    const added = await insertMissingPersonalProfiles(emails, session.user.id);
    if (added.length > 0) {
      scheduleDocsSync("importProfilesAction");
      revalidatePath("/admin");
      revalidatePath("/tasks");
    }
    return { ok: true, added, existing: emails.length - added.length };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Import failed",
    };
  }
}

export type FlaggedProfilesResult =
  | { ok: true; flagged: string[] }
  | { ok: false; error: string };

// Lists personal profiles that an uploaded CSV does not contain. Read only:
// nothing is removed. Validated because, unlike other read actions, it takes
// client input beyond the session.
export async function listFlaggedProfilesAction(
  raw: unknown
): Promise<FlaggedProfilesResult> {
  await requireUser("/admin");
  const parsed = importProfilesSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid email list",
    };
  }
  try {
    return { ok: true, flagged: await listFlaggedProfiles(parsed.data) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not list profiles",
    };
  }
}
