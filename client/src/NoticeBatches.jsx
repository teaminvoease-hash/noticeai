import BatchPayment from "./BatchPayment";
import React, { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Layout from "./AdminDashboard/dashscreen/eraser/ClientPortalLayout";
import { fetchData } from "./helper/ApiCall";
export default function NoticeBatches() {
  const [params, setParams] = useSearchParams();
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState(null),
    [q, search] = useState(""),
    [filter, setFilter] = useState(""),
    [error, setError] = useState("");
  async function refresh() {
    try {
      const r = await fetchData("/api/client-portal/workflow");
      if (!r.success) throw Error(r.message);
      setRevision((v) => v + 1);
      setData(r.data.filter((n) => n.batchId));
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  const groups = new Map(
    (data || []).map((n) => [
      n.batchId,
      new Date(n.createdAt).toLocaleDateString("en-IN") +
        " · " +
        n.batchId.slice(0, 8),
    ]),
  );
  const batch =
    params.get("batch") ?? (groups.size === 1 ? [...groups.keys()][0] : "");
  const rows = (data || []).filter((n) => !batch || n.batchId === batch);
  const filters = {
    All: () => true,
    "Your action": (n) => n.workflow.owner === "client",
    "Awaiting payment": (n) => n.workflow.step === 1,
    "Under review": (n) => [2, 3, 4].includes(n.workflow.step),
    "In transit": (n) =>
      n.workflow.step === 6 && n.deliveryStatus !== "Returned",
    Returned: (n) => n.deliveryStatus === "Returned",
    Delivered: (n) => n.workflow.step === 7,
  };
  const shown = rows
    .filter(filters[filter || "All"])
    .filter((n) =>
      [
        n.noticeId,
        n.defaulterName,
        n.batchInvoice,
        n.batchGstin,
        n.trackingId,
        n.workflow.label,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase().trim()),
    );
  const headings = [
    "Recipient",
    "GSTIN",
    "Invoice",
    "Due (₹)",
    "Notice",
    "Payment",
    "Stage",
    "Responsible",
    "Next action",
    "Courier tracking",
    "Delivery",
    "Updated",
  ];
  const values = (n) => [
    n.defaulterName,
    n.batchGstin,
    n.batchInvoice,
    n.batchDue,
    n.noticeId,
    n.paymentStatus,
    n.workflow.label,
    n.workflow.owner,
    n.workflow.nextAction,
    n.trackingId,
    n.deliveryStatus,
    new Date(n.updatedAt).toLocaleString("en-IN"),
  ];
  async function download() {
    try {
      const { default: write } = await import("write-excel-file/browser");
      await write(
        [headings, ...shown.map(values)].map((row) =>
          row.map((value) => ({ value: value ?? "" })),
        ),
        { columns: headings.map(() => ({ width: 26 })) },
      ).toFile("NoticeX-status.xlsx");
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <Layout
      activeKey="batches"
      title="Notice batches"
      subtitle="Authority review → Payment → Assignment → Advocate review → Signing → Dispatch → Delivery"
      actions={
        <Link className="btn btn-light" to="/client-defaulters">
          Import Excel
        </Link>
      }
    >
      <article className="table-panel">
        {error && <p role="alert">{error}</p>}
        <div className="search-row">
          <select
            aria-label="Batch"
            value={batch}
            onChange={(e) => {
              setParams({ batch: e.target.value });
              search("");
              setFilter("");
            }}
          >
            <option value="">All batches</option>
            {[...groups].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <input
            placeholder="Name, GSTIN, invoice or tracking ID"
            aria-label="Search batch"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <button className="btn btn-light" onClick={refresh}>
            Refresh
          </button>
          <button
            disabled={!shown.length}
            className="btn btn-primary"
            onClick={download}
          >
            Export Excel
          </button>
        </div>
        {data &&
          rows.length > 0 &&
          (batch ? (
            <BatchPayment key={batch + revision} batch={batch} rows={rows} />
          ) : (
            <p className="nx-feedback">
              Choose a batch above to review and pay its outstanding fees
              together.
            </p>
          ))}
        <div className="nx-batch-filters">
          {Object.entries(filters).map(([name, test]) => (
            <button
              aria-pressed={(filter || "All") === name}
              key={name}
              className={
                "btn " +
                ((filter || "All") === name ? "btn-primary" : "btn-light")
              }
              onClick={() => setFilter(name)}
            >
              {name} · {rows.filter(test).length}
            </button>
          ))}
        </div>
        <p>
          {!data
            ? "Loading batches…"
            : !data.length
              ? "Import recipients and submit your first batch to start tracking."
              : shown.length +
                (shown.length === 1 ? " notice · ₹" : " notices · ₹") +
                (
                  shown.reduce(
                    (sum, n) => sum + Math.round(n.batchDue * 100),
                    0,
                  ) / 100
                ).toLocaleString("en-IN") +
                " outstanding at submission"}
        </p>
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Batch notices"
        >
          <table className="crud-table">
            <thead>
              <tr>
                <th>Recipient / Invoice</th>
                <th>Due</th>
                <th>Next step</th>
                <th>Payment</th>
                <th>Tracking</th>
                <th>Notice</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((n) => (
                <tr key={n._id}>
                  <td>
                    <strong>{n.defaulterName}</strong>
                    <br />
                    {n.batchInvoice} {n.batchGstin}
                  </td>
                  <td>₹{n.batchDue.toLocaleString("en-IN")}</td>
                  <td>
                    <Link
                      to={
                        n.workflow.step === 0
                          ? "/client-profile"
                          : "/matters/" + n._id + "#" + n.workflow.section
                      }
                    >
                      {n.workflow.label} →
                    </Link>
                    <br />
                    {n.workflow.owner === "client"
                      ? "Your action"
                      : n.workflow.owner === "lawyer"
                        ? "Advocate"
                        : n.workflow.owner || "Complete"}
                    <details>
                      <summary>What happens next?</summary>
                      {n.workflow.nextAction} {n.workflow.whatHappensNext}
                    </details>
                  </td>
                  <td>{n.paymentStatus}</td>
                  <td>
                    {n.trackingId || "—"} {n.deliveryStatus}
                  </td>
                  <td>
                    <Link to={"/matters/" + n._id}>{n.noticeId}</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </Layout>
  );
}
