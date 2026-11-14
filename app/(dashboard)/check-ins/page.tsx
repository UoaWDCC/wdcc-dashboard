import { requireAdmin } from "@/server/auth/access";
import { getCheckInSheet, listCheckInYears } from "@/server/check-ins/queries";
import { CheckInsView } from "@/components/check-ins/CheckInsView";
import { parseYear, yearOptions } from "@/lib/check-ins/utils";
import { getTodayIso } from "@/lib/date";
import { getFirstElement } from "@/lib/utils";

export default async function CheckInsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const currentYear = Number(getTodayIso().slice(0, 4));
  const year = parseYear(getFirstElement(params.year), currentYear);
  await requireAdmin(
    year === currentYear ? "/check-ins" : `/check-ins?year=${year}`
  );
  const [sheet, years] = await Promise.all([
    getCheckInSheet(year),
    listCheckInYears(),
  ]);

  return (
    <CheckInsView
      key={year}
      initialSheet={sheet}
      years={yearOptions(currentYear, year, years)}
    />
  );
}
