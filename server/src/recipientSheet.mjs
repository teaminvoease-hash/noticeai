export const columns = {
  name: "Name",
  address: "Address",
  companyName: "Company",
  gstin: "GSTIN",
  email: "Email",
  phone: "Phone",
  invoiceNumber: "Invoice number",
  invoiceAmount: "Invoice value",
  totalDueAmount: "Due value",
  lastInvoiceDate: "Last invoice date",
};
export function normalize(row) {
  const r = {};
  for (const [key, label] of Object.entries(columns)) {
    let v = row[key] ?? "";
    if (typeof v !== "string" && typeof v !== "number")
      throw Error("Check " + label);
    v = String(v).trim();
    if (v.length > ({ address: 2000, email: 254, phone: 40 }[key] || 200))
      throw Error(label + " is too long");
    r[key] = v;
  }
  if (!r.name || !r.address) throw Error("Name and address required");
  r.gstin = r.gstin.toUpperCase();
  if (r.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(r.gstin))
    throw Error("Check GSTIN format");
  if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email))
    throw Error("Check email");
  for (const k of ["invoiceAmount", "totalDueAmount"]) {
    if (!r[k] && k === "invoiceAmount") {
      r[k] = null;
      continue;
    }
    if (!/^\d{1,12}(\.\d{1,2})?$/.test(r[k]) || Number(r[k]) <= 0)
      throw Error("Enter a positive " + columns[k] + " in rupees");
    r[k] = Number(r[k]);
  }
  const d = r.lastInvoiceDate;
  if (
    d &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(d) ||
      !Number.isFinite(Date.parse(d)) ||
      new Date(d).toISOString().slice(0, 10) !== d)
  )
    throw Error("Use YYYY-MM-DD for invoice date");
  return r;
}
export function parseSheet([header = [], ...rows]) {
  const keys = header.map((h) =>
    Object.keys(columns).find(
      (k) => columns[k].toLowerCase() === String(h).trim().toLowerCase(),
    ),
  );
  if (
    ["name", "address", "totalDueAmount"].some((k) => !keys.includes(k)) ||
    keys.some((k) => !k) ||
    new Set(keys).size !== keys.length
  )
    throw Error(
      "Use the template headings once each. Name, Address and Due value are required.",
    );
  if (rows.length > 200) throw Error("Import up to 200 rows per file.");
  const seen = new Set();
  return rows.flatMap((cells, i) => {
    if (!cells.some((v) => v != null && v !== "")) return [];
    try {
      const raw = Object.fromEntries(
        keys.map((key, j) => [
          key,
          cells[j] instanceof Date
            ? cells[j].toISOString().slice(0, 10)
            : cells[j],
        ]),
      );
      const row = normalize(raw),
        id = JSON.stringify(row);
      if (seen.has(id)) throw Error("Duplicate row");
      seen.add(id);
      return [{ row, line: i + 2 }];
    } catch (e) {
      return [{ error: e.message, line: i + 2 }];
    }
  });
}
