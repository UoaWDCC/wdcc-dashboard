"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FileField } from "@/components/admin/FileField";
import { parseMemberCsv, type ParsedMemberCsv } from "@/lib/profile-import";
import {
  importProfilesAction,
  listFlaggedProfilesAction,
} from "@/server/admin/actions";

// Dialog that adds members from a Google Groups export as personal profiles
// and lists personal profiles the export does not include.
export function UploadButton() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Upload from Google
        </Button>
      </DialogTrigger>

      <DialogContent
        showCloseButton={false}
        className="aspect-square content-start overflow-y-auto p-6 sm:max-w-md"
      >
        <DialogClose asChild>
          <Button variant="ghost" size="sm" className="absolute top-3 right-3">
            <ArrowLeftIcon />
            Back
          </Button>
        </DialogClose>

        <div className="space-y-1 pr-20">
          <DialogTitle>Upload from Google</DialogTitle>
          <DialogDescription asChild>
            <ol className="list-decimal space-y-0.5 pl-5">
              <li>Go to Google Groups.</li>
              <li>Click Team (team@wdcc.co.nz).</li>
              <li>On the left, click People &gt; Members.</li>
              <li>Above the list, click Export list*.</li>
            </ol>
          </DialogDescription>
          <p className="text-sm text-muted-foreground italic">
            *Requires who can manage members permission.
          </p>
        </div>

        <CsvImport />
      </DialogContent>
    </Dialog>
  );
}

// The CSV is parsed in the browser so only the email list reaches the server.
// Write action (importProfilesAction) is called first, then the read action
// (listFlaggedProfilesAction) is called only if the write succeeded.
function CsvImport() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedMemberCsv | null>(null);
  const {
    mutate,
    reset,
    isPending,
    data: result,
  } = useMutation({
    mutationFn: async (emails: string[]) => {
      const imported = await importProfilesAction(emails);
      const flagged = imported.ok
        ? await listFlaggedProfilesAction(emails)
        : null;
      return { imported, flagged };
    },
    onSuccess: ({ imported }) => {
      if (imported.ok) setParsed(null);
    },
  });
  const imported = result?.imported;
  const flagged = result?.flagged;

  // Clears the previous result, then parses the new file in the browser.
  async function handleFile(file: File) {
    reset();
    setFileName(file.name);
    setParsed(parseMemberCsv(await file.text()));
  }

  return (
    <div className="space-y-3 text-sm">
      <FileField label="Member CSV" fileName={fileName} onFile={handleFile} />

      {parsed?.ok === false && (
        <p className="text-destructive">{parsed.error}</p>
      )}

      {parsed?.ok && (
        <div className="space-y-2">
          <p>
            Found {parsed.emails.length} emails. Existing profiles are left
            unchanged.
          </p>
          {parsed.invalid.length > 0 && (
            <p className="text-amber-600 dark:text-amber-400">
              Skipping {parsed.invalid.length} invalid entries:{" "}
              {parsed.invalid.join(", ")}
            </p>
          )}
          <Button
            size="sm"
            disabled={isPending}
            onClick={() => mutate(parsed.emails)}
          >
            {isPending ? "Importing…" : `Import emails`}
          </Button>
        </div>
      )}

      {imported?.ok === false && (
        <p className="text-destructive">{imported.error}</p>
      )}

      {imported?.ok && (
        <div className="space-y-3">
          {(imported.added.length === 0 || imported.existing > 0) && (
            <p className="text-muted-foreground">
              {imported.added.length === 0 && "No new members added."}
              {imported.existing > 0 &&
                ` ${imported.existing} already existed.`}
            </p>
          )}
          {imported.added.length > 0 && (
            <EmailList
              title={`Added (${imported.added.length})`}
              emails={imported.added}
            />
          )}
          {flagged?.ok === false && (
            <p className="text-destructive">
              Could not list flagged profiles: {flagged.error}
            </p>
          )}
          {flagged?.ok && flagged.flagged.length > 0 && (
            <EmailList
              title={`Flagged Profiles (${flagged.flagged.length})`}
              description="Personal profiles in the database that this CSV does not include. Nothing was removed."
              emails={flagged.flagged}
            />
          )}
        </div>
      )}
    </div>
  );
}

// Scrollable list of emails used for added and flagged profiles.
function EmailList({
  title,
  description,
  emails,
}: {
  title: string;
  description?: string;
  emails: string[];
}) {
  return (
    <div className="space-y-1.5">
      <p className="font-medium">{title}</p>
      {description && (
        <p className="text-xs text-muted-foreground">{description}</p>
      )}
      <ul className="h-40 overflow-y-auto rounded-md border bg-muted/30 p-2 font-mono text-xs">
        {emails.map((email) => (
          <li key={email} className="truncate py-0.5" title={email}>
            {email}
          </li>
        ))}
      </ul>
    </div>
  );
}
