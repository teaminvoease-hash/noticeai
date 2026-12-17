import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { columns, parseSheet } from "../../server/src/recipientSheet.mjs";
import { fetchData } from "./helper/ApiCall";
import NoticeFee from "./NoticeFee";
async function template() {
  const { default: write } = await import("write-excel-file/browser");
  await write(
    [
      Object.values(columns).map((value) => ({
        value,
        fontWeight: "bold",
        color: "#ffffff",
        backgroundColor: "#182d49",
      })),
    ],
    {
      columns: Object.keys(columns).map((k) => ({
        width: k === "address" ? 50 : 24,
      })),
    },
  ).toFile("NoticeX-recipients.xlsx");
}
export default function RecipientImport({ selected, setSelected, onSaved }) {
  const [preview, setPreview] = useState([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const navigate = useNavigate();
  async function run(fn) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function load(file) {
    setReview(null);
    setPreview([]);
    if (
      !file ||
      !file.name.toLowerCase().endsWith(".xlsx") ||
      file.size > 2 * 1024 * 1024
    )
      throw Error("Choose an .xlsx workbook up to 2 MB.");
    const { readSheet } = await import("read-excel-file/browser");
    const data = parseSheet(await readSheet(file));
    if (!data.length) throw Error("Fill in the first sheet before uploading.");
    setPreview(data);
  }
  async function save() {
    const rows = preview.map((r) => r.row);
    if (new Blob([JSON.stringify(rows)]).size > 1000000)
      throw Error("Split this workbook into smaller files.");
    const r = await fetchData("/api/recipient-import", "POST", { rows });
    if (!r.success) throw Error(r.message);
    onSaved(r.data);
    setSelected(r.data.length <= 200 ? r.data.map((x) => x._id) : []);
    setReview(null);
    setPreview([]);
    setMessage(
      r.data.length +
        " recipients available. Identical imports reuse saved records. " +
        (r.data.length > 200
          ? "Select up to 200 below."
          : "Review your selection below."),
    );
  }
  const [review, setReview] = useState(null);
  const [confirmed, confirm] = useState(false);
  const current = review?.ids.join() === selected.join() ? review : null;
  const count = current?.rows.filter((r) => !r.existing).length || 0;
  async function prepare(submit = false) {
    const r = await fetchData("/api/recipient-requests", "POST", {
      ids: selected,
      confirmation: submit ? current.token : undefined,
    });
    if (!r.success) throw Error(r.message);
    if (submit) navigate("/client-batches?batch=" + r.data);
    else {
      setReview({ ...r.data, ids: selected });
      confirm(false);
    }
  }
  const bad = preview.filter((x) => x.error).length;
  return (
    <article className="form-panel" style={{ marginBottom: 20 }}>
      <h2>Import recipients from Excel</h2>
      <p>
        1. Fill in the first sheet · 2. Review and save · 3. Select recipients
        and prepare payment demands
      </p>
      <p>
        Use one row per recipient. Name, address and due value are required.
        Enter amounts in ₹ and dates as YYYY-MM-DD. Up to 200 rows.
      </p>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          alignItems: "center",
        }}
      >
        <button
          className="btn btn-light"
          disabled={busy}
          onClick={() => run(template)}
        >
          Download Excel template
        </button>
        <input
          aria-label="Upload Excel workbook"
          type="file"
          accept=".xlsx"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files[0];
            e.target.value = "";
            if (f) run(() => load(f));
          }}
        />
      </div>
      <p role="status">{busy ? "Working…" : message}</p>
      {preview.length > 0 && (
        <>
          <h3>
            {preview.length} rows ·{" "}
            {bad
              ? bad + " need correction. Fix the workbook and upload again."
              : "Ready to save"}
          </h3>
          <div style={{ overflow: "auto", maxHeight: 310 }}>
            <table className="crud-table">
              <thead>
                <tr>
                  <th>Row</th>
                  {Object.values(columns).map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.map(({ line, row, error }) => (
                  <tr key={line}>
                    <td>{line}</td>
                    {error ? (
                      <td colSpan={10}>{error}</td>
                    ) : (
                      Object.keys(columns).map((k) => (
                        <td key={k}>{row[k] ?? "—"}</td>
                      ))
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            className="btn btn-primary"
            disabled={busy || !!bad}
            onClick={() => run(save)}
          >
            Save recipients
          </button>{" "}
          <button disabled={busy} onClick={() => setPreview([])}>
            Cancel import
          </button>
        </>
      )}
      <hr style={{ margin: "18px 0" }} />
      <h3>Payment demands · {selected.length} selected</h3>
      <NoticeFee count={selected.length} />
      <p>
        Review up to 200 payment demands together. A signed{" "}
        <Link to="/client-profile">authority letter</Link> and a configured fee
        are required. For other notice types or upfront attachments use a{" "}
        <Link to="/client-notice-submission">single request</Link>.
      </p>
      <button
        className="btn btn-primary"
        disabled={
          busy || !selected.length || selected.length > 200 || !!preview.length
        }
        onClick={() => run(prepare)}
      >
        Review {selected.length || ""} requests →
      </button>{" "}
      {selected.length > 0 && (
        <button onClick={() => setSelected([])}>Clear selection</button>
      )}{" "}
      <Link to="/client-batches">Track notice batches</Link>
      {current && (
        <section>
          <h3>
            Confirm {count} new requests · ₹
            {(count * current.fee).toLocaleString("en-IN")} estimated
          </h3>
          <p>
            Identical previous batch requests are skipped. Check for earlier
            individual requests and changed invoices before submitting.
          </p>
          <div style={{ maxHeight: 360, overflow: "auto" }}>
            <table className="crud-table">
              <thead>
                <tr>
                  {[
                    "Recipient",
                    "Address",
                    "GSTIN",
                    "Invoice",
                    "Date",
                    "Value",
                    "Due",
                    "Request",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {current.rows.map((r) => (
                  <tr key={r._id}>
                    <td>
                      {r.name} {r.companyName}
                    </td>
                    <td>{r.address}</td>
                    <td>{r.gstin}</td>
                    <td>{r.invoiceNumber}</td>
                    <td>{r.lastInvoiceDate}</td>
                    <td>{r.invoiceAmount}</td>
                    <td>₹{r.totalDueAmount}</td>
                    <td>{r.existing ? "Skip " + r.existing : "New"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => confirm(e.target.checked)}
            />{" "}
            I checked these recipients, invoice details and balances. Prepare
            preliminary notices for advocate review.
          </label>
          <p>
            No payment or dispatch now. Track each request in Notice batches.
          </p>
          <button
            className="btn btn-primary"
            disabled={!confirmed || !count || busy}
            onClick={() => run(() => prepare(true))}
          >
            Submit {count} requests
          </button>
        </section>
      )}
    </article>
  );
}
