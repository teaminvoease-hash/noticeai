import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import RoleShell from "./components/platform/RoleShell";
import { api } from "./lib/api";
import { ArrowRight } from "@phosphor-icons/react";

const stageNames = [
  "Authority",
  "Payment",
  "Assignment",
  "Advocate review",
  "Signature",
  "Dispatch",
  "Delivery",
  "Delivered",
];
const people = {
  admin: "Administration",
  client: "Client",
  lawyer: "Advocate",
};
const shortcuts = {
  admin: [
    "Matter management",
    "Check authority and payment, assign an advocate, then record service from the signed matter.",
    "/admin-operations#ledger",
    "Payment ledger",
  ],
  client: [
    "My matters",
    "Check who acts next. Open a notice for its documents, payment history and delivery evidence.",
    "/client-batches",
    "Notice batches",
  ],
  lawyer: [
    "Assigned matters",
    "Open a matter to check conflicts and evidence, revise the draft and record your independent review.",
    "/lawyer-document-requests-display",
    "Document responses",
  ],
};
export default function MatterQueue({ role, signed = false }) {
  const [rows, setRows] = useState(null),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState(""),
    [group, setGroup] = useState(""),
    [page, setPage] = useState(0),
    [error, setError] = useState("");
  const [title, subtitle, path, link] = shortcuts[role];
  async function reload() {
    try {
      const data = await api("/api/client-portal/workflow");
      setRows(data.filter((n) => !signed || n.workflow.step >= 4));
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    reload();
  }, [role, signed]);
  const groups = new Map(
    (rows || [])
      .filter((n) => n.batchId)
      .map((n) => [n.batchId, n.clientName + " · " + n.batchId.slice(0, 8)]),
  );
  const shown = (rows || []).filter(
    (n) =>
      (!group || n.batchId === group) &&
      (!filter ||
        (filter === "mine" && n.workflow.owner === role) ||
        String(n.workflow.step) === filter) &&
      [
        n.noticeId,
        n.subject,
        n.batchId,
        n.batchInvoice,
        n.defaulterName,
        n.batchGstin,
        n.category,
        n.lawyerName,
        n.clientName,
        n.trackingId,
        n.paymentStatus,
        n.workflow.label,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const size = 20,
    at = Math.max(0, Math.min(page, Math.ceil(shown.length / size) - 1));
  return (
    <RoleShell
      role={role}
      activeKey={signed ? "signed" : role === "lawyer" ? "assigned" : "notices"}
      title={signed ? "Signed notices" : title}
      subtitle={
        signed
          ? "Check the approved revision before uploading a signed PDF. Open a signed matter for its delivery record."
          : subtitle
      }
      actions={
        <Link
          to={signed ? "/lawyer-assigned-notices" : path}
          className="btn btn-light"
        >
          {signed ? "Assigned matters" : link}
        </Link>
      }
    >
      <article className="table-panel">
        <div className="search-row">
          <input
            type="search"
            aria-label="Search all matters"
            placeholder="Recipient, notice, invoice or GSTIN"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
          />
          <select
            aria-label="Filter by batch"
            value={group}
            onChange={(e) => {
              setGroup(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All batches & single notices</option>
            {[...groups].map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by step"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All steps</option>
            <option value="mine">Needs my action</option>
            {stageNames.map(
              (label, i) =>
                (!signed || i >= 4) && (
                  <option value={i} key={label}>
                    {label}
                  </option>
                ),
            )}
          </select>
          <button className="btn btn-light" onClick={reload}>
            Refresh
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {!rows && !error ? (
          <p role="status">Loading matters…</p>
        ) : !shown.length ? (
          <p className="nx-feedback">
            No matching matters.{" "}
            {role === "client" && (
              <Link to="/client-defaulters">
                Add recipients or import Excel →
              </Link>
            )}
          </p>
        ) : (
          <>
            <div className="nx-pages">
              <span role="status">
                {at * size + 1}–{Math.min(shown.length, (at + 1) * size)} of{" "}
                {shown.length} matters
              </span>
              <button
                className="btn btn-light"
                disabled={at === 0}
                onClick={() => setPage(at - 1)}
              >
                Previous
              </button>
              <button
                className="btn btn-light"
                disabled={(at + 1) * size >= shown.length}
                onClick={() => setPage(at + 1)}
              >
                Next
              </button>
            </div>
            <ul className="nx-list">
              {shown.slice(at * size, (at + 1) * size).map((n) => {
                const url = "/matters/" + n._id;
                const mine = n.workflow.owner === role;
                return (
                  <li key={n._id}>
                    <div>
                      <Link to={url}>{n.defaulterName || n.subject}</Link>
                      <small>
                        {n.noticeId} {n.batchInvoice && " · " + n.batchInvoice}
                      </small>
                      <small>
                        {role === "client" ? n.category : n.clientName}{" "}
                        {n.batchId && " · Batch " + n.batchId.slice(0, 8)}
                      </small>
                    </div>
                    <div>
                      <strong>{n.workflow.label}</strong>
                      <small>
                        {mine
                          ? "Your action"
                          : people[n.workflow.owner] || "Complete"}{" "}
                        ·{" "}
                        {n.paymentStatus === "Paid"
                          ? "Fee paid"
                          : "Fee outstanding"}
                      </small>
                      {n.trackingId && <small>{n.trackingId}</small>}
                    </div>
                    <div>
                      {role === "client" &&
                      n.batchId &&
                      n.workflow.step === 1 ? (
                        <Link
                          className="btn btn-primary"
                          to={"/client-batches?batch=" + n.batchId}
                        >
                          Review batch fees
                        </Link>
                      ) : (
                        <Link
                          className={
                            "btn " + (mine ? "btn-primary" : "btn-light")
                          }
                          to={
                            url +
                            "#" +
                            (signed
                              ? "signed"
                              : mine
                                ? n.workflow.section || "next-action"
                                : "next-action")
                          }
                        >
                          {signed
                            ? n.signedFile
                              ? "View signed file"
                              : "Upload signed PDF"
                            : mine
                              ? "Next action"
                              : "View progress"}{" "}
                          <ArrowRight size={16} />
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </article>
    </RoleShell>
  );
}
