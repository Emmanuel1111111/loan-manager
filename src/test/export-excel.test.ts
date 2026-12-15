import { describe, expect, it } from "vitest";
import {
  amountHeading,
  buildExcel,
  count,
  date,
  excelFileName,
  heading,
  headingRow,
  label,
  money,
  percent,
  text,
  title,
} from "@/lib/plms/export-excel";

// Exports are .xlsx workbooks rather than CSV. The point of that is typed cells: an amount has
// to arrive in Excel as a number it can total, and a date as a date it can sort — not as text
// Excel re-guesses. These tests check the cell types and that the bytes really are a workbook.

// jsdom 20's Blob predates Blob.arrayBuffer(), so fall back to FileReader there. Real browsers
// take the first branch.
async function bytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === "function") return new Uint8Array(await blob.arrayBuffer());

  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const result = reader.result;
      if (result instanceof ArrayBuffer) resolve(result);
      else reject(new Error("Expected an ArrayBuffer from FileReader."));
    });
    reader.addEventListener("error", () => {
      reject(reader.error ?? new Error("Could not read the blob."));
    });
    reader.readAsArrayBuffer(blob);
  });
  return new Uint8Array(buffer);
}

describe("Excel cell types", () => {
  it("writes money as a two-decimal number, not text", () => {
    expect(money(1234.5)).toEqual({ value: 1234.5, type: Number, format: "#,##0.00" });
    // Rounded to the pesewa, so float drift never reaches the sheet.
    expect(money(0.1 + 0.2)).toEqual({ value: 0.3, type: Number, format: "#,##0.00" });
  });

  it("leaves a blank rather than a zero when an amount is missing", () => {
    for (const missing of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY])
      expect(money(missing)).toEqual({ value: "", type: String });
  });

  it("writes a calendar date as a real Date so Excel can sort it", () => {
    const cell = date("2026-03-09");
    expect(cell).toMatchObject({ type: Date, format: "dd/mm/yyyy" });
    // Cell is a union of the object form and a bare primitive, so narrow before reading value.
    const value = typeof cell === "object" && cell !== null && "value" in cell ? cell.value : cell;
    expect(value).toBeInstanceOf(Date);
    if (value instanceof Date) expect(value.toISOString()).toBe("2026-03-09T00:00:00.000Z");
  });

  it("passes anything that is not a clean date through as text, never shifted", () => {
    for (const value of ["", "not a date", "09/03/2026", "2026-13-01"])
      expect(date(value)).toEqual({ value, type: String });
    expect(date(null)).toEqual({ value: "", type: String });
  });

  it("writes counts and percentages as numbers", () => {
    expect(count(6)).toEqual({ value: 6, type: Number, format: "0" });
    expect(percent(12.5)).toEqual({ value: 12.5, type: Number, format: "0.00" });
  });

  it("never emits null or undefined as a text value", () => {
    expect(text(null)).toEqual({ value: "", type: String });
    expect(text(undefined)).toEqual({ value: "", type: String });
    expect(text("LN-ABC123")).toEqual({ value: "LN-ABC123", type: String });
  });

  it("marks headings and labels bold", () => {
    expect(heading("Amount")).toMatchObject({ fontWeight: "bold" });
    expect(label("Total due")).toMatchObject({ fontWeight: "bold" });
    expect(title("Loan statement")).toMatchObject({ fontWeight: "bold" });
    expect(headingRow(["A", "B"])).toHaveLength(2);
  });

  it("names the currency in an amount heading", () => {
    expect(amountHeading("Amount", "GHS")).toMatchObject({ value: "Amount (GHS)" });
    expect(amountHeading("Amount", "USD")).toMatchObject({ value: "Amount (USD)" });
  });

  // A text cell cannot be interpreted as a formula in xlsx — formulas are a separate cell type —
  // so the CSV formula-injection guard the old exporter needed does not apply. Verify a leading
  // "=" survives as literal text rather than being turned into a formula cell.
  it("keeps a leading = as literal text, not a formula", () => {
    expect(text("=1+1")).toEqual({ value: "=1+1", type: String });
    expect(heading("=cmd")).toMatchObject({ value: "=cmd" });
  });
});

describe("workbook output", () => {
  const sheet = {
    name: "Statement",
    columnWidths: [20, 14],
    rows: [
      [title("Loan statement — LN-TEST01")],
      [],
      [label("Customer"), text("Ama Mensah")],
      [label("Total due"), money(11000)],
      [],
      [heading("Payment date"), amountHeading("Amount", "GHS" as const)],
      [date("2026-03-09"), money(500)],
    ],
  };

  it("produces a real xlsx file, not a CSV", async () => {
    const blob = await buildExcel(sheet);
    const head = await bytes(blob);
    // xlsx is a zip archive: it starts with the "PK\x03\x04" local file header.
    expect([head[0], head[1], head[2], head[3]]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(blob.size).toBeGreaterThan(500);
  });

  it("contains the workbook parts Excel needs", async () => {
    const raw = new TextDecoder("latin1").decode(await bytes(await buildExcel(sheet)));
    // Zip entry names appear in the archive's central directory as plain text.
    for (const part of ["[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml"])
      expect(raw, `missing ${part}`).toContain(part);
  });

  it("writes multiple sheets when given several", async () => {
    const blob = await buildExcel([
      { name: "Portfolio", rows: [headingRow(["Loan"]), [text("LN-1")]] },
      { name: "Repayments", rows: [headingRow(["Amount"]), [money(250)]] },
    ]);
    const raw = new TextDecoder("latin1").decode(await bytes(blob));
    expect(raw).toContain("xl/worksheets/sheet1.xml");
    expect(raw).toContain("xl/worksheets/sheet2.xml");
  });

  it("refuses an empty workbook with a message, rather than writing a broken file", async () => {
    await expect(buildExcel([])).rejects.toThrow("nothing to export");
  });
});

describe("file and sheet naming", () => {
  it("adds the .xlsx extension", () => {
    expect(excelFileName("Loan Manager - Portfolio")).toBe("Loan Manager - Portfolio.xlsx");
  });

  it("strips characters a filesystem will not accept", () => {
    expect(excelFileName('a/b\\c:d*e?f"g<h>i|j')).toBe("a-b-c-d-e-f-g-h-i-j.xlsx");
  });

  it("falls back to a usable name when given nothing", () => {
    expect(excelFileName("")).toBe("export.xlsx");
    expect(excelFileName("   ")).toBe("export.xlsx");
  });

  it("accepts a sheet name Excel would otherwise reject", async () => {
    // Excel rejects \ / ? * [ ] : in tab names and caps them at 31 characters.
    const blob = await buildExcel({
      name: "Report: 2026/03 [draft]*?",
      rows: [[text("ok")]],
    });
    expect(blob.size).toBeGreaterThan(0);
  });
});
