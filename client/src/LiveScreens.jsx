import MatterQueue from "./MatterQueue";
import { AuthorityAdmin } from "./Authority";
import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { fetchData } from "./helper/ApiCall";
import ClientLayout from "./AdminDashboard/dashscreen/eraser/ClientPortalLayout";
import LawyerLayout from "./AdminDashboard/dashscreen/eraser/LawyerPortalLayout";
import AdminLayout from "./AdminDashboard/dashscreen/eraser/AdminPortalLayout";
function useData(url) {
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  const load = () =>
    fetchData(url)
      .then((r) => {
        if (!r.success) throw new Error(r.message);
        setData(r.data);
        setError("");
      })
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, [url]);
  return { data, error, load };
}
function Table({ rows, columns }) {
  return (
    <article className="table-panel">
      <div
        className="table-scroll"
        role="region"
        aria-label="Records"
        tabIndex={0}
      >
        <table className="crud-table">
          <thead>
            <tr>
              {columns.map(([key, label]) => (
                <th key={key}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!rows ? (
              <tr>
                <td colSpan={columns.length}>Loading…</td>
              </tr>
            ) : !rows.length ? (
              <tr>
                <td colSpan={columns.length}>No records yet.</td>
              </tr>
            ) : (
              rows.map((r, i) => (
                <tr key={r._id || i}>
                  {columns.map(([key, , render]) => (
                    <td key={key}>
                      {render ? render(r) : String(r[key] || "—")}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </article>
  );
}
export function Downloads() {
  const { data, error } = useData("/api/client-portal/downloads");
  return (
    <ClientLayout
      title="Downloads"
      activeKey="downloads"
      subtitle="Only uploaded signed notices and recorded delivery proofs appear here."
    >
      <p role="alert">{error}</p>
      <Table
        rows={data}
        columns={[
          ["noticeId", "Notice"],
          ["fileType", "Type"],
          [
            "fileName",
            "Document",
            (r) => (
              <a href={"/uploads/" + encodeURIComponent(r.fileName)}>
                Download ↓
              </a>
            ),
          ],
        ]}
      />
      <p>
        Payment history is available in{" "}
        <Link to="/client-payments">Payments</Link>.
      </p>
    </ClientLayout>
  );
}
export function Delivery() {
  const { data, error } = useData("/api/client-portal/delivery-tracking");
  return (
    <ClientLayout
      title="Delivery tracking"
      activeKey="delivery"
      subtitle="Courier receipts and updates recorded by administration or your assigned advocate."
    >
      <p role="alert">{error}</p>
      <Table
        rows={data}
        columns={[
          [
            "noticeId",
            "Notice",
            (r) => (
              <Link to={"/matters/" + r._id + "#delivery"}>{r.noticeId}</Link>
            ),
          ],
          ["courier", "Carrier"],
          ["trackingId", "Tracking reference"],
          ["dispatchDate", "Dispatched"],
          ["status", "Status"],
          [
            "courierReceipt",
            "Courier receipt",
            (r) =>
              r.courierReceipt ? (
                <a href={"/uploads/" + encodeURIComponent(r.courierReceipt)}>
                  View receipt
                </a>
              ) : (
                "Not uploaded"
              ),
          ],
          [
            "proofOfDelivery",
            "Proof",
            (r) =>
              r.proofOfDelivery ? (
                <a href={"/uploads/" + r.proofOfDelivery}>Download</a>
              ) : (
                "Not uploaded"
              ),
          ],
        ]}
      />
    </ClientLayout>
  );
}
export { default as Notifications } from "./components/platform/ClientNotifications";
export function Wallet() {
  const { data, error } = useData("/api/wallet");
  return (
    <LawyerLayout
      title="Advocate wallet"
      activeKey="wallet"
      subtitle="Credits recorded by the administrator; withdrawals reserve your available balance."
    >
      <p role="alert">{error}</p>
      <section className="stat-grid">
        {[
          ["Available balance", data?.balance],
          ["Pending withdrawals", data?.pending],
          ["Approved withdrawals", data?.paid],
        ].map(([label, value]) => (
          <article className="stat-item" key={label}>
            <p>{label}</p>
            <h2>{value == null ? "…" : "₹" + value.toLocaleString("en-IN")}</h2>
          </article>
        ))}
      </section>
      <Link className="btn btn-primary" to="/lawyer-withdrawal-requests">
        Request withdrawal
      </Link>
      <Table
        rows={data?.entries}
        columns={[
          [
            "createdAt",
            "Date",
            (r) => new Date(r.createdAt).toLocaleDateString(),
          ],
          ["amount", "Credit"],
          ["note", "Accounting reference"],
        ]}
      />
      <p>
        Approval records are maintained by the operator; they do not execute a
        bank transfer.
      </p>
    </LawyerLayout>
  );
}
export function SignedUploads() {
  return <MatterQueue role="lawyer" signed />;
}
export function PaymentResult() {
  const txn = new URLSearchParams(useLocation().search).get("txnid");
  const { data, error } = useData("/api/client-portal/payments");
  const lines =
    data?.filter((p) => txn && (p.gatewayTxnId || p.txnId) === txn) || [];
  const first = lines[0];
  const total = lines.reduce((sum, p) => sum + Math.round(p.amount * 100), 0);
  const status =
    first && lines.every((p) => p.status === first.status)
      ? first.status
      : "Check with administration";
  return (
    <ClientLayout
      activeKey="payments"
      title="Payment result"
      subtitle="Your account ledger is the source of this payment status."
    >
      <section className="form-panel">
        <p role="status">
          {error ||
            (!data
              ? "Checking payment…"
              : first
                ? status +
                  " · " +
                  (total / 100).toLocaleString("en-IN", {
                    style: "currency",
                    currency: "INR",
                  }) +
                  " · " +
                  lines.length +
                  " notice(s)"
                : "No matching payment found in your account.")}
        </p>
        {first && (
          <>
            <p>PayU reference {txn}</p>
            <p>
              {status === "Paid"
                ? "Next, administration coordinates assignment for individual advocate review."
                : "Check the ledger before retrying. If your account was debited, contact support with the transaction reference."}
            </p>
          </>
        )}
        <Link
          className="btn btn-primary"
          to={
            first?.batchId
              ? "/client-batches?batch=" + first.batchId
              : "/client-payments"
          }
        >
          {first?.batchId ? "Track this batch" : "View payments"}
        </Link>
      </section>
    </ClientLayout>
  );
}
export function Operations() {
  const [ledgerSearch, setLedgerSearch] = useState("");
  const lawyers = useData("/api/get-lawyer"),
    payments = useData("/api/payment-ledger");
  const [message, setMessage] = useState("");
  const [checkingPayU, setCheckingPayU] = useState(false);
  async function reconcilePayU(e) {
    e.preventDefault();
    const id = new FormData(e.currentTarget).get("id");
    if (!id || checkingPayU) return;
    setCheckingPayU(true);
    setMessage("Checking PayU…");
    try {
      const r = await fetchData("/api/payu/reconcile/" + encodeURIComponent(id), "POST", {});
      setMessage(r.message || (r.success ? "Reconciled" : "Verification unavailable"));
      if (r.success) payments.load();
    } catch { setMessage("Verification unavailable. Do not retry collection until reconciled."); }
    finally { setCheckingPayU(false); }
  }
  async function submit(e, url) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    if (body.amount) body.amount = Number(body.amount);
    const id = body.id;
    delete body.id;
    const r = await fetchData(url.replace(":id", id), "POST", body);
    setMessage(
      r.message || (r.success ? "Saved successfully" : "Unable to save"),
    );
    if (r.success) {
      payments.load();
    }
  }
  return (
    <AdminLayout
      title="Workflow operations"
      activeKey="operations"
      subtitle="Record verified accounting and delivery information."
    >
      <p role="status">{message || lawyers.error || payments.error}</p>
      <AuthorityAdmin />
      <div className="module-grid">
        <section className="form-panel">
          <h3>Dispatch & delivery</h3>
          <p>
            Open the matter, check the signed PDF and service instructions, then
            upload the courier receipt with the tracking reference. Record
            delivery or return against the same matter.
          </p>
          <Link className="btn btn-primary" to="/admin-notices">
            Find a matter →
          </Link>
        </section>
        <form
          className="form-panel live-form"
          onSubmit={(e) => submit(e, "/api/wallet/credit")}
        >
          <h3>Record advocate credit</h3>
          <label>
            Lawyer
            <select name="lawyerId" required>
              <option value="">Choose lawyer</option>
              {lawyers.data?.map((l) => (
                <option key={l._id} value={l._id}>
                  {l.name} ({l.advocate_id})
                </option>
              ))}
            </select>
          </label>
          <label>
            Verified fee amount
            <input
              type="number"
              min="0.01"
              step="0.01"
              name="amount"
              required
            />
          </label>
          <label>
            Accounting / settlement reference
            <input name="note" required />
          </label>
          <button className="btn btn-primary">Record credit</button>
          <p>This records verified fee accounting, not a transfer of funds.</p>
        </form>
      </div>
      <h3 id="ledger" tabIndex={-1}>
        Payment ledger
      </h3>
      <p>
        One row per notice. Rows with the same PayU reference are allocations of
        one transaction.
      </p>
      <input
        className="nx-search"
        aria-label="Search payment ledger"
        placeholder="Filter by PayU reference, batch, notice or status"
        value={ledgerSearch}
        onChange={(e) => setLedgerSearch(e.target.value)}
      />
      <Table
        rows={payments.data?.filter((p) =>
          [p.gatewayTxnId, p.txnId, p.batchId, p.noticeId, p.status]
            .join(" ")
            .toLowerCase()
            .includes(ledgerSearch.trim().toLowerCase()),
        )}
        columns={[
          [
            "txnId",
            "Transaction",
            (r) =>
              r.gatewayTxnId ? (
                <button
                  className="nx-next"
                  onClick={() => setLedgerSearch(r.gatewayTxnId)}
                >
                  {r.gatewayTxnId}
                </button>
              ) : (
                r.txnId
              ),
          ],
          ["noticeId", "Notice"],
          ["amount", "Fee (₹)"],
          ["status", "Status"],
          ["method", "Method"],
          ["gatewayReference", "PayU confirmation"],
        ]}
      />
      <h3>Verify PayU payments</h3>
      <form className="form-panel live-form" onSubmit={reconcilePayU}>
        <p>Recover missed callbacks by checking PayU directly. No new charge is created.</p>
        <label>
          Original PayU transaction
          <select name="id" required disabled={checkingPayU}>
            <option value="">Choose a pending PayU payment</option>
            {payments.data?.filter(p => p.method === "PayU" && p.status === "Pending" && (!p.gatewayTxnId || p.gatewayTxnId === p.txnId)).map(p => (
              <option key={p._id} value={p.txnId}>{p.txnId} — ₹{Number(p.gatewayTotalPaise ? p.gatewayTotalPaise / 100 : p.amount).toFixed(2)}</option>
            ))}
          </select>
        </label>
        <button className="btn btn-primary" disabled={checkingPayU}>{checkingPayU ? "Checking…" : "Verify with PayU"}</button>
      </form>
      <h3>External payment reconciliation</h3>
      <form
        className="form-panel live-form"
        onSubmit={(e) => submit(e, "/api/payment-ledger/:id/verify")}
      >
        <label>
          Pending external reference
          <select name="id" required>
            <option value="">Choose a pending payment</option>
            {payments.data
              ?.filter((p) => p.status === "Pending" && p.method !== "PayU")
              .map((p) => (
                <option key={p._id} value={p._id}>
                  {p.txnId} — {p.amount}
                </option>
              ))}
          </select>
        </label>
        <label>
          Bank reconciliation reference
          <input name="reference" required />
        </label>
        <button className="btn btn-primary">Confirm reconciled payment</button>
      </form>
    </AdminLayout>
  );
}
export function Integrations() {
  const { data, error } = useData("/api/integrations");
  const [smtpMessage, setSmtpMessage] = useState("");
  const [smtpBusy, setSmtpBusy] = useState(false);
  async function checkSmtp() {
    if (smtpBusy) return;
    setSmtpBusy(true);
    setSmtpMessage("Checking SMTP connection…");
    try {
      const r = await fetchData("/api/integrations/smtp/verify", "POST", {});
      setSmtpMessage(r.message || (r.success ? "SMTP verified" : "SMTP not verified"));
    } catch { setSmtpMessage("SMTP verification unavailable. No email sent."); }
    finally { setSmtpBusy(false); }
  }
  return (
    <AdminLayout
      title="Service configuration"
      activeKey="integrations"
      subtitle="Configure credentials through server environment variables, never in the browser."
    >
      <p>{error}</p>
      <Table
        rows={data}
        columns={[
          ["service", "Service"],
          ["status", "Configuration"],
        ]}
      />
      <section className="form-panel">
        <h3>SMTP connection test</h3>
        <p>Verifies connectivity and authentication without sending an email.</p>
        <button type="button" className="btn btn-primary" onClick={checkSmtp} disabled={smtpBusy}>{smtpBusy ? "Checking…" : "Verify SMTP"}</button>
        <p role="status">{smtpMessage}</p>
      </section>
    </AdminLayout>
  );
}

export function AdminDocuments() {
  const { data, error } = useData("/api/client-portal/documents");
  return (
    <AdminLayout
      title="Client documents"
      activeKey="documents"
      subtitle="Actual document requests and uploads linked to notices."
    >
      <p>{error}</p>
      <Table
        rows={data}
        columns={[
          ["noticeId", "Notice"],
          ["type", "Type"],
          ["status", "Status"],
          [
            "fileName",
            "Document",
            (r) =>
              r.fileName ? (
                <a href={"/uploads/" + r.fileName}>Download</a>
              ) : (
                "Not uploaded"
              ),
          ],
          [
            "responseFiles",
            "Responses",
            (r) =>
              (r.responseFiles || []).map((f) => (
                <p key={f}>
                  <a href={"/uploads/" + f}>{f}</a>
                </p>
              )),
          ],
        ]}
      />
    </AdminLayout>
  );
}
