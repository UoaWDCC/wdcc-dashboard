import type {
  CheckInCell,
  CheckInMonth,
  CheckInPatch,
  CheckInSheet,
} from "@/lib/check-ins/types";
import { MAX_CHECK_IN_YEAR, MIN_CHECK_IN_YEAR } from "@/lib/check-ins/types";

type CellFields = Pick<CheckInCell, "checked" | "flag" | "note">;

export function cellKey(email: string, month: number) {
  return `${email}:${month}`;
}

export function emptyCell(
  profileEmail: string,
  month: CheckInMonth
): CheckInCell {
  return { profileEmail, month, checked: false, flag: null, note: null };
}

export function pickPatched(
  patch: Partial<CellFields>,
  source: Partial<CellFields>
): Partial<CellFields> {
  return {
    ...(patch.checked !== undefined && { checked: source.checked }),
    ...(patch.flag !== undefined && { flag: source.flag }),
    ...(patch.note !== undefined && { note: source.note }),
  };
}

export function parseYear(raw: string | undefined, fallback: number) {
  const n = Number(raw);
  return Number.isInteger(n) && n >= MIN_CHECK_IN_YEAR && n <= MAX_CHECK_IN_YEAR
    ? n
    : fallback;
}

export function yearOptions(
  currentYear: number,
  selectedYear: number,
  yearsWithRows: number[]
) {
  const first = Math.min(currentYear - 1, selectedYear, ...yearsWithRows);
  const last = Math.max(currentYear, selectedYear, ...yearsWithRows);
  return Array.from({ length: last - first + 1 }, (_, i) => last - i);
}

export function indexCells(sheet: CheckInSheet) {
  const byKey = new Map<string, CheckInCell>();
  const doneByMonth = new Map<number, number>();
  for (const cell of sheet.cells) {
    byKey.set(cellKey(cell.profileEmail, cell.month), cell);
    if (cell.checked) {
      doneByMonth.set(cell.month, (doneByMonth.get(cell.month) ?? 0) + 1);
    }
  }
  return { byKey, doneByMonth };
}

export function upsertCell(
  sheet: CheckInSheet,
  patch: CheckInPatch
): CheckInSheet {
  const key = cellKey(patch.profileEmail, patch.month);
  const index = sheet.cells.findIndex(
    (c) => cellKey(c.profileEmail, c.month) === key
  );
  const current =
    index === -1
      ? emptyCell(patch.profileEmail, patch.month)
      : sheet.cells[index];
  const next = { ...current, ...pickPatched(patch, patch) };
  const cells =
    index === -1
      ? [...sheet.cells, next]
      : sheet.cells.map((c, i) => (i === index ? next : c));
  return { ...sheet, cells };
}

export function findCell(
  sheet: CheckInSheet | undefined,
  email: string,
  month: CheckInMonth
): CheckInCell {
  const key = cellKey(email, month);
  return (
    sheet?.cells.find((c) => cellKey(c.profileEmail, c.month) === key) ??
    emptyCell(email, month)
  );
}

export function revertPatch(
  before: CheckInCell,
  patch: CheckInPatch
): CheckInPatch {
  return {
    profileEmail: patch.profileEmail,
    year: patch.year,
    month: patch.month,
    ...pickPatched(patch, before),
  };
}
