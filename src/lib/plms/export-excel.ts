// Types only — erased at build time. The library itself is imported on demand in workbook()
// so the 74 KB writer is not part of every route chunk; the cell helpers below build plain
// objects and need nothing from it.
import type { Cell, Row } from "write-excel-file/browser";
import type { CurrencyCode } from "./model";

export type { Cell, Row };

// Every statement and export in the app is written as a real .xlsx workbook rather than CSV, so
// amounts arrive in Excel as numbers it can sum and chart — a CSV hands over text that Excel
// re-guesses, which is how leading zeros and long reference numbers get mangled.
//
// Browser-only: this module touches the DOM to start the download, so it is kept out of
// model.ts, which the server functions import.

const MONEY_FORMAT = "#,##0.00";
const DATE_FORMAT = "dd/mm/yyyy";
const INK = "#171B22";
const RULE = "#C7C3B8";

/** A bold title, for the first line of a statement. */
export function title(text: string): Cell {
  return { value: text, fontWeight: "bold", fontSize: 14, textColor: INK };
}

/** A bold column heading with a rule underneath. */
export function heading(text: string): Cell {
  return {
    value: text,
    fontWeight: "bold",
    textColor: INK,
    bottomBorderColor: RULE,
    bottomBorderStyle: "thin",
    wrap: true,
  };
}

export function headingRow(labels: string[]): Row {
  return labels.map(heading);
}

/** A bold label for the left side of a label/value pair. */
export function label(text: string): Cell {
  return { value: text, fontWeight: "bold", textColor: INK };
}

export function text(value: string | null | undefined): Cell {
  return { value: value ?? "", type: String };
}

/** An amount, written as a number with two decimals so Excel can total it. */
export function money(value: number | null | undefined): Cell {
  if (value == null || !Number.isFinite(value)) return { value: "", type: String };
  return { value: Math.round(value * 100) / 100, type: Number, format: MONEY_FORMAT };
}

/** A whole number (counts, terms in months). */
export function count(value: number | null | undefined): Cell {
  if (value == null || !Number.isFinite(value)) return { value: "", type: String };
  return { value, type: Number, format: "0" };
}

export function percent(value: number | null | undefined): Cell {
  if (value == null || !Number.isFinite(value)) return { value: "", type: String };
  return { value, type: Number, format: "0.00" };
}

/**
 * A YYYY-MM-DD string as a real Excel date, so sorting and filtering by date work. Anything
 * that is not a clean calendar date is written through as text rather than silently shifted.
 */
export function date(value: string | null | undefined): Cell {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return { value: value ?? "", type: String };
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return { value, type: String };
  return { value: parsed, type: Date, format: DATE_FORMAT };
}

/** Column header that names the currency its amounts are in, e.g. "Amount (GHS)". */
export function amountHeading(name: string, currencyCode: CurrencyCode) {
  return heading(`${name} (${currencyCode})`);
}

export interface ExcelSheet {
  /** Tab name. Excel rejects \ / ? * [ ] : and anything over 31 characters. */
  name: string;
  rows: Row[];
  columnWidths?: number[];
}

function sheetName(name: string) {
  const cleaned = name.replace(/[\\/?*[\]:]/g, " ").trim();
  return (cleaned || "Sheet1").slice(0, 31);
}

/** Strip characters a filesystem will not take, and keep the name reasonable. */
function fileName(name: string) {
  const cleaned = name
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  return `${(cleaned || "export").slice(0, 120)}.xlsx`;
}

async function workbook(sheets: ExcelSheet | ExcelSheet[]) {
  const list = Array.isArray(sheets) ? sheets : [sheets];
  if (list.length === 0) throw new Error("There is nothing to export.");

  // Loaded only when someone actually exports.
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  return writeXlsxFile(
    list.map((sheet) => ({
      data: sheet.rows,
      sheet: sheetName(sheet.name),
      ...(sheet.columnWidths
        ? { columns: sheet.columnWidths.map((width) => ({ width })) }
        : {}),
    })),
    { fontFamily: "Calibri", fontSize: 11 },
  );
}

/** The .xlsx bytes, without touching the DOM. Exposed so the format can be tested. */
export async function buildExcel(sheets: ExcelSheet | ExcelSheet[]) {
  return (await workbook(sheets)).toBlob();
}

/** The filename a given export name produces, including the extension. */
export { fileName as excelFileName };

/**
 * Write one or more sheets and hand the file to the browser.
 *
 * Resolves once the download has started and rejects if the workbook could not be built, so the
 * caller can tell the user rather than leaving a button that appears to do nothing.
 */
export async function downloadExcel(name: string, sheets: ExcelSheet | ExcelSheet[]) {
  await (await workbook(sheets)).toFile(fileName(name));
}
