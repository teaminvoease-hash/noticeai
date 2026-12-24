const crypto = require("node:crypto");

// Only the authenticated PayU verification API can resolve an ambiguous attempt.
// Not Found is NOT permission to generate a different transaction ID.
function classifyVerification(body, payment) {
  const txnid = payment.gatewayTxnId || payment.txnId;
  const row = body?.transaction_details?.[txnid];
  if (!row || typeof row !== "object") return "unknown";
  if ((body.status === 0 || body.status === "0") &&
      row.status === "Not Found" && row.mihpayid === "Not Found") return "not-found";
  if (String(body.status) !== "1" || row.txnid !== txnid ||
      !row.mihpayid || row.mihpayid === "Not Found") return "unknown";
  const expectedPaise = payment.gatewayTotalPaise || Math.round(payment.amount * 100);
  const amount = String(row.transaction_amount ?? row.amt ?? "");
  if (!/^\d+(\.\d{1,2})?$/.test(amount) || Math.round(Number(amount) * 100) !== expectedPaise)
    return "unknown";
  const request = payment.gatewayRequest;
  if (!request || String(row.udf1) !== String(request.udf1) ||
      String(row.udf2) !== String(request.udf2) ||
      row.productinfo !== request.productinfo) return "unknown";
  const status = String(row.status).toLowerCase();
  const state = String(row.unmappedstatus).toLowerCase();
  if (status === "success" && state === "captured") return "paid";
  // Dropped, authorised, pending and refund states can require reconciliation.
  if (status === "failure" && ["failed", "bounced", "usercancelled"].includes(state)) return "failed";
  return "unknown";
}
async function verifyPayment(payment, env = process.env, fetcher = globalThis.fetch) {
  const key = env.PAYU_KEY, salt = env.PAYU_SALT;
  const txnid = payment.gatewayTxnId || payment.txnId;
  if (!key || !salt || !txnid) return "unknown";
  const command = "verify_payment";
  const hash = crypto.createHash("sha512").update([key, command, txnid, salt].join("|")).digest("hex");
  const url = env.PAYU_IS_LIVE === "true"
    ? "https://info.payu.in/merchant/postservice.php?form=2"
    : "https://test.payu.in/merchant/postservice.php?form=2";
  try {
    const response = await fetcher(url, {
      method: "POST", redirect: "error",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ key, command, var1: txnid, hash }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return "unknown";
    return classifyVerification(await response.json(), payment);
  } catch {
    return "unknown";
  }
}
module.exports = { classifyVerification, verifyPayment };
