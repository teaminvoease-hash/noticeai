const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../server/src/middleware/SendEmail.js'), 'utf8');
function setup(env, failure = false) {
  const calls = [];
  const exports = {};
  const mailer = {
    verify: async () => { calls.push('verify'); if (failure) throw Error('private provider diagnostic'); },
    close: () => calls.push('close'),
    sendMail: async msg => { calls.push({ sendMail: msg }); return { accepted: [msg.to] }; },
  };
  vm.runInNewContext(source, {
    exports, process: { env },
    require: name => {
      assert.equal(name, 'nodemailer');
      return { createTransport: options => { calls.push({ options }); return mailer; } };
    },
  });
  return { calls, exports };
}
const env = { SMTP_HOST: 'smtp.example.test', SMTP_FROM: 'example@example.test', SMTP_PORT: '587', SMTP_USER: 'qa', SMTP_PASS: 'synthetic' };
test('SMTP readiness verifies authentication without dispatching mail', async () => {
  const { calls, exports } = setup(env);
  await exports.verifyEmailConnection();
  assert.equal(calls[0].options.requireTLS, true);
  assert.equal(calls[0].options.secure, false);
  assert.equal(calls[0].options.connectionTimeout, 8000);
  assert.deepEqual(calls.slice(1), ['verify', 'close']);
});
test('SMTP readiness fails closed for missing credentials and disabled staging delivery', async () => {
  for (const bad of [{}, { ...env, SMTP_PASS: '' }, { ...env, APP_ENV: 'staging' }]) {
    const { calls, exports } = setup(bad);
    await assert.rejects(exports.verifyEmailConnection(), err => err.status === 503);
    assert.equal(calls.length, 0);
  }
});
test('provider errors are not disclosed and the transport closes', async () => {
  const { calls, exports } = setup({ ...env, SMTP_PORT: '465' }, true);
  await assert.rejects(exports.verifyEmailConnection(), err => err.status === 503 && !err.message.includes('private provider'));
  assert.equal(calls[0].options.secure, true);
  assert.deepEqual(calls.slice(1), ['verify', 'close']);
});
