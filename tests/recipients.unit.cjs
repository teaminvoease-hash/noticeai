const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalize,
  parseSheet,
  columns,
} = require("../server/src/recipientSheet.mjs");
const example = {
  name: "Supplier",
  address: "Mumbai",
  totalDueAmount: 250.75,
  gstin: "27AAPFU0939F1ZV",
  lastInvoiceDate: "2024-02-29",
};
test("Excel date and paise survive XLSX roundtrip", async () => {
  const write = require("write-excel-file/node").default;
  const { readSheet } = require("read-excel-file/node");
  const book = await write([
    Object.values(columns).map((value) => ({ value })),
    Object.keys(columns).map((k) =>
      k === "lastInvoiceDate"
        ? { value: new Date(example[k]), format: "yyyy-mm-dd" }
        : { value: example[k] ?? null },
    ),
  ]).toBuffer();
  const result = parseSheet(await readSheet(book));
  assert.deepEqual(result, [{ line: 2, row: normalize(example) }]);
});
test("invalid amounts, dates, duplicates and missing names are flagged", () => {
  for (const field of [
    { totalDueAmount: -1 },
    { invoiceAmount: "abc" },
    { gstin: "123" },
    { lastInvoiceDate: "2026-02-29" },
    { name: "" },
  ])
    assert.throws(() => normalize({ ...example, ...field }));
  const row = ["100", "A", "B"];
  const data = parseSheet([["Due value", "Address", "Name"], row, row]);
  assert.equal(data[0].row.totalDueAmount, 100);
  assert.equal(data[1].error, "Duplicate row");
});
