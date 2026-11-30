import Papa from "papaparse";
import { z } from "zod";
import { normalizeEmail } from "@/lib/profile";

export const MAX_IMPORT_EMAILS = 200;

export const importProfilesSchema = z
  .array(z.email().transform(normalizeEmail))
  .min(1, "No emails to import")
  .max(MAX_IMPORT_EMAILS, `At most ${MAX_IMPORT_EMAILS} emails per import`);

export type ParsedMemberCsv =
  | { ok: true; emails: string[]; invalid: string[] }
  | { ok: false; error: string };

const EMAIL_HEADER = "email address";

// Parses the Google Groups member export (csv) and returns emails column
export function parseMemberCsv(content: string): ParsedMemberCsv {
  const { data } = Papa.parse<string[]>(content, { skipEmptyLines: true });

  const headerRow = data.findIndex((row) =>
    row.some((cell) => cell.trim().toLowerCase() === EMAIL_HEADER)
  );
  if (headerRow === -1) {
    return { ok: false, error: 'No "Email address" column found.' };
  }
  const col = data[headerRow].findIndex(
    (cell) => cell.trim().toLowerCase() === EMAIL_HEADER
  );

  const emails = new Set<string>();
  const invalid: string[] = [];
  for (const row of data.slice(headerRow + 1)) {
    const raw = row[col]?.trim();
    if (!raw) continue;
    if (z.email().safeParse(raw).success) emails.add(normalizeEmail(raw));
    else invalid.push(raw);
  }

  if (!emails.size) {
    return { ok: false, error: "The file contains no valid emails." };
  }
  return { ok: true, emails: [...emails].sort(), invalid };
}
