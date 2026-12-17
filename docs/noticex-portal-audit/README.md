# NoticeX portal review and rollout guide

This development review covers the client, administration and advocate journeys for a pan-India payment-demand batch. The most important control is the separation between paying for requests and authorising each notice. A single payment may cover up to 200 requests. Each matter keeps its own evidence, professional decision, signed PDF, dispatch and delivery history.

[Excel template](../NoticeX-recipients.xlsx) · [Desktop screens](desktop.jpg) · [Phone screens](phone.jpg) · [Route checks](routes.md)

## How to handle 200 notices

| Step | Person and page | Work and handoff |
| --- | --- | --- |
| 1 | Admin · Pricing & payments → Set notice fee | Choose **Per Client**, select the client, enter the agreed fixed fee for one notice and record the scope or agreement reference. Verify only after approval. The latest verified client price takes precedence over the verified global price. A pending record does not replace a verified one. |
| 2 | Client · Business profile | Confirm business details and upload the signed authority letter. The admin reviews it under Workflow operations. A submitted letter is needed to request notices. Approval is needed to pay. |
| 3 | Client · Recipients & Excel | Download the template and complete the first sheet. Enter one recipient per row, up to 200. Name, address and positive due value in rupees are required. Include company, GSTIN, email, phone, invoice number, invoice value and last invoice date (YYYY-MM-DD) as applicable. A format check cannot prove identity, tax registration, the debt or limitation. |
| 4 | Client · Recipients & Excel | Correct flagged rows and save. Select saved recipients, review invoice details, exclusions and estimated fees, then confirm. Identical saved rows are reused. Previously submitted identical requests are skipped. Changes to an existing debt can create a different request, so check for prior demands before submission. |
| 5 | Client · Notice batches | Select one batch and choose **Review payment**. Inspect every allocation and confirm the total. The checkout covers all eligible requests in the selected batch, even when the table is filtered. Recipient debt is never the checkout amount. Example test data used 200 × ₹777 = ₹1,55,400. |
| 6 | Admin · Workflow operations → Payment ledger | Search a PayU reference to reconcile its allocations. A shared reference represents one payment. A pending external payment needs the actual bank reference. Do not manually verify a PayU callback. If a debit is uncertain, check the provider before retrying. |
| 7 | Admin · Matter management | Filter by batch and assignment. Confirm current practising credentials under Credential checks. Assign each paid request to the appropriate advocate. Active account status alone cannot authorise professional approval. |
| 8 | Advocate · Assigned matters | Review conflicts, engagement and authority before acting. Ask for missing records and check the client response. Confirm the facts, GST and invoice figures, correct the draft and record the local assessment for each matter. Put the matter on hold for unresolved conflicts or missing evidence. |
| 9 | Advocate · Signed notices | Check the approved revision against the signed PDF, upload the correct file and follow the approved communication route. Email requires a separate decision and confirmation. Review prior dispatch history first. |
| 10 | Admin or assigned advocate · Matter → Delivery | Record the actual dispatch date, tracking reference and carrier. Attach the receipt, update progress and record returns or delivery with evidence. The portal accepts delivery updates without a file, so the status alone is insufficient evidence of legally effective service. |
| 11 | Client · Notice batches, Documents and Downloads | Filter by who acts next, respond to document requests and download signed copies or recorded proofs. Export Excel includes only the displayed filter results. Protect the file as confidential. |

![Allocation review with a simulated payment](payment.jpg)

## Findings and changes

| Priority | Finding | Result |
| --- | --- | --- |
| High | 200 separate fee checkouts created avoidable work and possible payment overlap. | A server quote fixes the eligible IDs and price for confirmation. A pending batch resumes the same order. Paid notices and separate pending payments are excluded. Signed callback checks and database transactions protect allocations and per-notice events. |
| High | Separate matter lists mixed draft, financial and dispatch actions. Someone could mistake a pending payment or draft download for a final result. | Shared queues now use the workflow stage. Users open the same matter for evidence, assignment, revision, professional checks, signed upload, dispatch and history. The admin legacy tracking entry is explicitly identified as separate. |
| High | A generic professional checkbox supplied too little context for interstate matters. | New approvals require relevant states or union territories, source references and assessment. Previously signed v1 records retain their existing lifecycle. Unsigned v1 records need fresh review. |
| High | New pricing offered a preset remuneration split. | New forms default to a client-specific fixed amount with no automatic split. Creating a global fee adds a record. Existing allocations are preserved and remain subject to professional review. |
| Medium | The dashboard stopped at 30 matters. Static page indicators and long role tables obscured next steps. | The dashboard and matter queues now use 20-row pages with search, action filters and navigation. Separate lists use actual counts. Each role has a linked process guide. |
| Medium | Recipient import and advocate profile extended beyond the phone viewport. Multiple forms lacked programmatic field associations. | Responsive grids, constrained inputs, focusable scrolling regions, linked labels and editor control names. See [measurements](routes.md). |

[Admin queue](admin.jpg) · [Advocate dashboard](advocate.jpg) · [Phone profile before](profile-before.jpg) · [Phone profile after](profile-after.jpg) · [Client checkout on phone](batch-phone.jpg)

## Pan-India professional and operating review

The following is an engineering control map. It provides no certification, legal opinion or claim of BCI approval. The reference links come from the [existing review](../PROFESSIONAL-REVIEW-AND-ACCESSIBILITY.md). Official pages could not be retrieved during this audit. Current amendments, court directions and individual State Bar Council circulars require independent verification. The 28 states and eight union territories are selectable locations. The software does not determine applicable law or automatically verify citations.

| Area and reference for counsel | Implemented control | Open decision before use |
| --- | --- | --- |
| [Online services and Rule 36](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2043470) | Role-based private workspaces, no ranking during assignment, public price and production commercial safeguards. | Examine the full public site, contact forms, signup, SEO, referral channels and advocate allocation for solicitation or indirect promotion. Review operator identity, support contacts and branding across NoticeX and ResolveX. |
| [Instructions and professional fees, Rules 19–20](https://ksbc.org.in/advo_act63.php) | Authority record, confirmation of batch scope, fixed fee per request, independent engagement attestation. | Confirm actual client instructions, fee agreements, itemisation, taxes, handling of money, accounting, expenses, partial refunds and cases declined after payment. No contingent fee or percentage of recovery. |
| [Professional conduct, Rules 33–37](https://ksbc.org.in/advo_act64.php) | Assigned advocate checks conflicts, independent judgment, corrections, evidence, confidentiality and approved service route. Direct email is unavailable for manual service. | Check represented-party communications through counsel, service basis, authority, confidentiality and whether work must be declined or escalated. Review notes and local assessment can be seen by clients and admins. Keep privileged strategy and unrelated personal data out. |
| [Right to practise, Chapter III Rule 2](https://ksbc.org.in/advo_act68.php) | Recorded enrolment, State Bar Council, current practice check and source. Production payment and payout gate retained. | Check practising entitlement and current certificate requirements against official records. Counsel must assess the operator, professional independence, wallet flows, commissions, referral or fee-sharing arrangements. A configuration flag cannot validate a business model. |
| Each matter and every applicable location | The assigned advocate records multiple states or UTs, sources and a written assessment on the approved draft. | Check governing law, cause of action, forum, contract, special statutes, limitation, mandatory notice period, language, service and proof. Consider current state rules, local court directions and applicable stamp or other formalities. Recheck on material changes. The enrolment council alone does not decide jurisdiction. |
| Privacy, security and accessibility | Role-scoped records, separate review, policy text on spreadsheets, combined payments and disputes. | Verify data-processing authority, minimisation, processor terms, retention and deletion, grievance handling and incident response. Test assistive technology, real devices, zoom and translations with users. |

![Advocate local review with synthetic entries](review.jpg)

## Release checks

- Keep production financial processing paused until independent review of the actual arrangements. The server checks `LEGAL_MODEL_REVIEW_APPROVED` and production checkout requires `PAYU_IS_LIVE=true`, merchant credentials and the correct `APP_ORIGIN`. Keep test credentials in isolated staging. Review `PUBLIC_PRICE_DISPLAY_APPROVED` separately.
- Use a MongoDB replica set. Confirm indexes for unique pending reservations, transaction IDs and batch keys on the deployment database. Back up records and rehearse [staging and rollback](../STAGING-AND-ROLLBACK.md). Rotate any exposed credentials and invalidate temporary sessions.
- Run PayU sandbox orders with approved test credentials, including the intended high-value amount, transaction limits, failed and abandoned checkout, callback delivery, retries, disputed debits and partial refunds. Reconcile against provider records. The implementation validates callback signatures and allocations. It does not independently query settlement, automate refunds or resolve conflicting late success callbacks.
- Test actual document storage, permissions, draft-to-signed PDF comparison, delivery evidence, email routing to controlled addresses and updated professional policies. Human checks remain necessary. Do not send real notices during rehearsal.
- Run `npm test`, `npm run typecheck`, `npm run build` and `npm run test:integration` in an isolated environment. The integration suite requires an isolated local test replica set. Local browser checks used synthetic responses. GitHub CI provides database coverage. No live client records, provider payments or dispatch were used for this audit.
