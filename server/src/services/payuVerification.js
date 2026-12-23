const crypto = require('node:crypto');

const VERIFY_URLS = Object.freeze({
  test: 'https://test.payu.in/merchant/postservice.php?form=2',
  live: 'https://info.payu.in/merchant/postservice.php?form=2',
});
function pendingError(message, status = 409) {
  return Object.assign(new Error(message), { status });
}
function paise(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value);
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, frac = ''] = text.split('.');
  const result = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return Number.isSafeInteger(result) ? result : null;
}
function paymentEnvironment(env = process.env) {
  return env.PAYU_IS_LIVE === 'true' ? 'live' : 'test';
}
function parseVerification(payload, order) {
  const txnId = order.gatewayTxnId || order.txnId;
  const expected = order.gatewayTotalPaise || paise(order.amount);
  if (!payload || ![1, '1'].includes(payload.status) ||
      !Object.hasOwn(payload.transaction_details || {}, txnId))
    throw pendingError('PayU has not confirmed this transaction. Check again before retrying.');
  const row = payload.transaction_details[txnId];
  if (!row || row.txnid !== txnId || !Number.isSafeInteger(expected) || expected <= 0 ||
      paise(row.transaction_amount) !== expected)
    throw pendingError('PayU reference or amount differs from the order. Reconciliation required.');
  const request = order.gatewayRequest || {};
  for (const key of ['udf1', 'udf2']) {
    if (request[key] && row[key] !== request[key])
      throw pendingError('PayU transaction allocation differs. Reconciliation required.');
  }
  const reference = String(row.mihpayid ?? '');
  if (!/^\d{1,40}$/.test(reference))
    throw pendingError('PayU reference is unavailable. Reconciliation required.');
  const status = String(row.status || '').toLowerCase();
  const unmapped = String(row.unmappedstatus || '').toLowerCase();
  if (status === 'success' && unmapped === 'captured')
    return { paid: true, reference, outcome: 'captured' };
  // Pending, authorised, dropped, cancelled, or not found are not assumed
  // terminal. Keep the original reservation until the provider confirms.
  if (status === 'failure' && unmapped === 'failed')
    return { paid: false, reference, outcome: 'failed' };
  throw pendingError('PayU outcome is not final. Leave this payment pending and reconcile before retrying.');
}
async function verifyPayment(order, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const environment = paymentEnvironment(env);
  if (order.gatewayEnvironment && order.gatewayEnvironment !== environment)
    throw pendingError('The checkout was initiated in a different PayU environment. Reconcile with the original account.');
  if (!env.PAYU_KEY || !env.PAYU_SALT)
    throw pendingError('PayU verification is not configured.', 503);
  if (env.APP_ENV === 'staging' && environment === 'live')
    throw pendingError('Live PayU verification is disabled in staging.', 503);
  const txn = order.gatewayTxnId || order.txnId;
  if (typeof txn !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(txn))
    throw pendingError('Invalid PayU transaction reference.');
  const command = 'verify_payment';
  const hash = crypto.createHash('sha512')
    .update([env.PAYU_KEY, command, txn, env.PAYU_SALT].join('|')).digest('hex');
  let payload;
  try {
    const response = await fetchImpl(VERIFY_URLS[environment], {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ key: env.PAYU_KEY, command, var1: txn, hash }),
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('Provider unavailable');
    payload = await response.json();
  } catch {
    // Do not log provider response data, credentials or signed URLs.
    throw pendingError('PayU verification unavailable. Payment remains unresolved; do not pay again until reconciled.', 503);
  }
  return parseVerification(payload, order);
}

module.exports = { verifyPayment, parseVerification, paymentEnvironment, paise };
