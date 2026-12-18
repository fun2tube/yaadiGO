import { describe, expect, it } from "vitest";
import zlib from "node:zlib";
import { buildXlsx } from "./xlsx";

/** Pull one file out of a zip built with deflate (enough for this writer). */
function readEntry(buf, name) {
  let i = 0;
  while (i < buf.length - 4 && buf.readUInt32LE(i) === 0x04034b50) {
    const method = buf.readUInt16LE(i + 8);
    const size = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26);
    const extra = buf.readUInt16LE(i + 28);
    const entry = buf.subarray(i + 30, i + 30 + nameLen).toString();
    const data = buf.subarray(i + 30 + nameLen + extra, i + 30 + nameLen + extra + size);
    if (entry === name) return (method === 8 ? zlib.inflateRawSync(data) : data).toString();
    i += 30 + nameLen + extra + size;
  }
  return null;
}

describe("buildXlsx", () => {
  it("writes a zip with text and numbers, no formulas", () => {
    const buf = Buffer.from(buildXlsx([{ name: "Staff report", rows: [["Name", "Sales"], ["=SUM(A1)", 1200], ["A & B", null]] }]));
    expect(buf.subarray(0, 2).toString()).toBe("PK");
    const sheet = readEntry(buf, "xl/worksheets/sheet1.xml");
    expect(sheet).toContain("<v>1200</v>");
    expect(sheet).toContain("=SUM(A1)");
    expect(sheet).not.toContain("<f>");
    expect(sheet).toContain("A &amp; B");
    expect(readEntry(buf, "xl/workbook.xml")).toContain('name="Staff report"');
  });
});
