const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { verifyPayment, parseVerification, paise } = require('../server/src/services/payuVerification');
const env = { PAYU_KEY: 'qa-key', PAYU_SALT: 'qa-salt', PAYU_IS_LIVE: 'false' };
const order = { txnId: 'qa-transaction', amount: 1200, gatewayEnvironment: 'test', gatewayRequest: { udf1: 'qa-client', udf2: 'qa-notice' } };
function reply(extra = {}) {
  return { status: 1, transaction_details: { [order.txnId]: {
    txnid: order.txnId, transaction_amount: '1200.00', mihpayid: '123456789', status: 'success',
    unmappedstatus: 'captured', udf1: 'qa-client', udf2: 'qa-notice', ...extra
  } } };
}
test('verify_payment uses fixed test endpoint and provider hash, never trusts browser amounts', async () => {
  const result = await verifyPayment(order, { env, fetchImpl: async (url, options) => {
    assert.equal(url, 'https://test.payu.in/merchant/postservice.php?form=2');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.body.get('command'), 'verify_payment');
    assert.equal(options.body.get('var1'), order.txnId);
    const hash = crypto.createHash('sha512').update('qa-key|verify_payment|qa-transaction|qa-salt').digest('hex');
    assert.equal(options.body.get('hash'), hash);
    assert.equal(options.body.has('salt'), false);
    return { ok: true, json: async () => reply() };
  } });
  assert.deepEqual(result, { paid: true, reference: '123456789', outcome: 'captured' });
});
test('mismatched amount, transaction, owner and not-final outcomes do not settle', () => {
  for (const row of [
    { transaction_amount: '0.01' }, { txnid: 'wrong' }, { udf1: 'other' }, { udf2: 'other' },
    { unmappedstatus: 'auth' }, { status: 'pending', unmappedstatus: 'pending' },
    { mihpayid: 'Not Found' }, { transaction_amount: '1200.001' }, { transaction_amount: undefined },
  ]) assert.throws(() => parseVerification(reply(row), order), err => err.status === 409);
  assert.throws(() => parseVerification({ status: 0, transaction_details: {} }, order));
  assert.deepEqual(parseVerification(reply({ status: 'failure', unmappedstatus: 'failed' }), order),
    { paid: false, reference: '123456789', outcome: 'failed' });
  assert.equal(paise('0.01'), 1);
  assert.equal(paise('1200.01'), 120001);
  assert.equal(paise('1e3'), null);
  assert.equal(paise('100000000000000000000'), null);
});
test('batch reference and complete total, rather than a single allocation, are verified', () => {
  const batch = { ...order, txnId: 'qa-allocation-2', gatewayTxnId: 'qa-transaction', gatewayTotalPaise: 240000 };
  assert.throws(() => parseVerification(reply(), batch));
  assert.equal(parseVerification(reply({ transaction_amount: '2400.00' }), batch).paid, true);
});
test('network failures retain unresolved state and staging never verifies with live credentials', async () => {
  await assert.rejects(verifyPayment(order, { env, fetchImpl: async () => { throw Error('offline'); } }), err => err.status === 503);
  await assert.rejects(verifyPayment(order, { env: { ...env, PAYU_IS_LIVE: 'true' }, fetchImpl: async () => assert.fail('must not query wrong environment') }), err => err.status === 409);
  await assert.rejects(verifyPayment({ ...order, gatewayEnvironment: 'live' }, { env: { ...env, APP_ENV: 'staging', PAYU_IS_LIVE: 'true' }, fetchImpl: async () => assert.fail('no live verification in staging') }), err => err.status === 503);
});
