# NoticeX P1: payment, workflow and email readiness

This change is based on the development branch, not the live Render/main
deployment. No real provider calls, charges, customer records, emails, or
production deployment were made in preparing this change.

## Confirmed audit results (23 December 2026)

For development commit f1ead2a12c44f344253b3d5b15e66638f4e866fc, the GitHub
Actions run 50147848107 reported success for unit tests, TypeScript,
Vercel build, filesystem and GridFS workflow integration, staging container
build, and isolated staging health. These are synthetic tests, not provider UAT.
The Vercel project metadata lists its vercel.app domain only; confirm the
actual noticex.in host before any production release. Its configuration
inventory lacks PAYU_KEY, PAYU_SALT and SMTP_HOST/SMTP_FROM/SMTP_USER/SMTP_PASS.
Do not configure secrets in Git or share them in chat.

## Changes

- The signed PayU callback is still required and bound to the initiated order.
  PayU's server-side verify_payment API must additionally confirm the order
  reference, ownership fields, total and final provider result before any
  new settlement. Success requires captured status, a valid provider reference,
  and an exact transaction_amount. Other unresolved states remain pending.
- Pending reservations are not released merely because a callback is missing
  or the provider is temporarily unavailable. Check the existing reference
  in Workflow operations > Verify PayU payments; this queries PayU without
  creating another payment. Admin-only; CSRF and ownership restrictions remain.
- Existing paid allocation replay protections remain. A conflicting late
  capture after an already recorded failure requires manual reconciliation,
  not a second automatic settlement. Existing payment records are not migrated.
- Record the verified provider reference, outcome, and reconciliation time.
  Newly started orders store test/live environment; do not change credentials
  or environments while checkouts are unresolved.
- The admin Service configuration screen can check SMTP connection and
  authentication without sending a notice. TLS and bounded connection
  timeouts are enforced. Staging external-delivery restrictions are retained.
  An SMTP verify success means the server accepted connectivity/authentication,
  not that an actual email is deliverable or that a notice has been served.

## Test before enabling production

1. Identify the authoritative host and domain; take a database/file backup.
   Keep preview isolated and only use synthetic customer and advocate records.
2. Set sandbox PAYU_KEY and PAYU_SALT securely in preview and leave
   PAYU_IS_LIVE=false. Check APP_ORIGIN for the exact approved staging origin.
   Do not enable public production payment or legal approval gates as a test.
3. Test single and 200-row batch fee allocation, successful and declined payment,
   abandoned checkout, provider timeout, invalid signature, incorrect amount,
   callback replay, lost callback recovery and concurrent attempts.
   For uncertain debits, check PayU and the same transaction before retrying.
   Refunds, chargebacks and late conflicting captures still need manual review;
   do not enable automatic refunds.
4. Test the complete client authority, request, payment, admin assignment,
   advocate vetting, correction, approved revision, signed PDF, controlled
   dispatch and courier evidence workflow. Ensure each role can only access
   its authorized records. Preserve professional and commercial review gates.
5. Configure SMTP on an authorized test host with separate credentials and
   external delivery approval. Verify SMTP without sending; then send an
   explicit synthetic test message to an authorized internal mailbox and check
   receipt/spam handling. Never send a real legal notice as QA.
6. Review current independent professional approval and payment terms, indexes,
   provider merchant activation, rollback plan and environment names before a
   separately authorized production release. Never bypass review by setting a
   flag without the actual approval.

PayU reference: https://docs.payu.in/reference/verify_payment_api
Environment / hash reference:
https://docs.payu.in/docs/apple-pay-integration-payu-hosted-checkout
