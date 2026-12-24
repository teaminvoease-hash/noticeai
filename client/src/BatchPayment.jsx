import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "./lib/api";
import { openPayU, rupees } from "./lib/payu";
import { CreditCard, ShieldCheck } from "@phosphor-icons/react";

export default function BatchPayment({ batch, rows }) {
  const [quote, setQuote] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [review, setReview] = useState(false),
    [agree, setAgree] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api(
      "/api/payu/batch-quote?batchId=" + encodeURIComponent(batch),
      "GET",
      undefined,
      controller.signal,
    )
      .then(setQuote)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [batch]);
  async function checkout() {
    setBusy(true);
    try {
      const d = await api("/api/payu/batch-initiate", "POST", {
        batchId: batch,
        token: quote.token,
        confirmed: agree,
      });
      openPayU(d);
    } catch (e) {
      setBusy(false);
      setError(e.message);
    }
  }
  if (error)
    return (
      <div className="nx-feedback" role="alert">
        {error} <Link to="/client-profile">Check authority letter</Link> ·{" "}
        <Link to="/client-payments">View payments</Link> · Refresh the batch to
        check its status.
      </div>
    );
  if (!quote) return <p role="status">Checking outstanding notice fees…</p>;
  const lines = rows.filter((n) => quote.ids.includes(n.noticeId));
  if (!quote.ids.length)
    return (
      <div className="nx-feedback">
        {quote.excluded
          ? "All outstanding notices already have payments awaiting verification."
          : "All notice fees in this batch are paid."}{" "}
        <Link to="/client-payments">View payment records →</Link>
      </div>
    );
  if (lines.length !== quote.ids.length)
    return <p role="alert">The batch changed. Refresh before you pay.</p>;
  return (
    <section className="nx-bill" aria-label="Batch checkout">
      <div className="nx-bill-top">
        <CreditCard size={32} />
        <div>
          <h2>
            {quote.resume ? "Existing checkout" : "Batch payment"}
            {quote.test ? " · Test mode" : ""}
          </h2>
          <p>
            {lines.length} notices {quote.unitPaise == null ? "· Individual fees" : "× " + rupees(quote.unitPaise) + " each"} ·{" "}
            {quote.paid} paid · {quote.excluded} reserved separately
          </p>
        </div>
        <strong>{rupees(quote.totalPaise)}</strong>
        <button
          className="btn btn-primary"
          disabled={busy || !!quote.reason}
          aria-expanded={review}
          onClick={() => {
            setReview(!review);
            setAgree(false);
          }}
        >
          {review ? "Close review" : "Review payment"}
        </button>
      </div>
      {quote.reason ? (
        <p role="status">{quote.reason}</p>
      ) : (
        <p>
          This covers all eligible notice fees in this batch, including rows
          hidden by search. Invoice balances are not charged.
        </p>
      )}
      {review && (
        <div className="nx-bill-review">
          <h3>Review {lines.length} allocations before paying</h3>
          <div
            className="table-scroll"
            tabIndex={0}
            aria-label="Included notices"
          >
            <table className="crud-table">
              <thead>
                <tr>
                  <th>Notice</th>
                  <th>Recipient</th>
                  <th>Invoice</th>
                  <th>Fee</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((n) => (
                  <tr key={n._id}>
                    <td>{n.noticeId}</td>
                    <td>{n.defaulterName}</td>
                    <td>{n.batchInvoice || "—"}</td>
                    <td>{rupees(quote.amounts?.[n.noticeId] ?? quote.unitPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            One PayU transaction covers the listed matters. Each requires
            separate advocate review before signature and dispatch. Payment does
            not establish an engagement or guarantee a result. See{" "}
            <Link to="/terms" target="_blank">
              terms
            </Link>{" "}
            and{" "}
            <Link to="/refund" target="_blank">
              refund policy
            </Link>
            .
          </p>
          {quote.resume && (
            <p>
              Reference {quote.resume}. If you were debited, check the ledger
              and contact support before retrying.
            </p>
          )}
          <label>
            <input
              type="checkbox"
              checked={agree}
              disabled={busy}
              onChange={(e) => setAgree(e.target.checked)}
            />{" "}
            I checked the scope, fees and included notices and am authorised to
            pay this total.
          </label>
          <button
            className="btn btn-primary"
            disabled={busy || !agree}
            onClick={checkout}
          >
            <ShieldCheck size={19} />{" "}
            {busy
              ? "Opening PayU…"
              : (quote.resume ? "Resume" : "Continue to") +
                " PayU · " +
                rupees(quote.totalPaise)}
          </button>
        </div>
      )}
    </section>
  );
}

