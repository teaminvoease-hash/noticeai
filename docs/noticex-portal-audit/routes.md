# Screen checks

[Back to the operating guide](README.md) · [Desktop screenshots](desktop.jpg) · [Phone screenshots](phone.jpg)

Chromium loaded the built client with synthetic API responses at 1366 × 900 and 390 × 900 CSS pixels. All 56 views were captured at each width before and after changes. The phone measurement is the document width. A width over 390 indicated a page-level horizontal overflow. A scrollable table can still require horizontal movement inside its own region.

The field check counted input, select and textarea elements lacking an associated label, aria-label or aria-labelledby, excluding hidden inputs. It included editor controls and repeated rows. The desktop count fell from 158 to zero in these fixtures. A programmatic name does not prove its quality. The check does not cover every modal, validation state, permission, focus order, contrast ratio or assistive technology. No generic error boundary appeared in the final captures. Aliases, unrelated routes and other devices were outside the sweep.

## Interactive checks

- Download Excel, import 200 synthetic rows, save, select and review 200 requests, confirm submission, filter the tracker and export the single matching record. The filtered table did not change the 200 allocations reviewed for payment.
- Check that the PayU button needs explicit agreement. Intercept the outgoing test form locally and assert one checkout request and the correct ₹1,55,400 total. Separately confirm that the admin form submits a ₹777 fee scoped to the selected client.
- In each role, page through a 200-matter fixture, locate invoice 199, select the action filter and open the matter. Check the highlighted step. Record two locations in the advocate form without submitting a real approval.
- Open the phone navigation, select Notice batches, review allocations and check the agreement without making a payment.
- The three retired advocate draft aliases already redirect to Assigned matters. The integrations creation route uses the service configuration view. The table includes the two payment return paths and one matter detail per role.

## Measured views

| Route | Desktop fields lacking a name, before → after | Phone width, before → after | Phone fields lacking a name, before → after |
| --- | ---: | ---: | ---: |
| `/admin-credential-checks` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/admin-enquiries` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/admin-operations` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/admin-dashboard` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/admin-users` | 3 → 0 | 390 → 390 | 3 → 0 |
| `/admin-users-create` | 9 → 0 | 390 → 390 | 9 → 0 |
| `/admin-advocates` | 4 → 0 | 390 → 390 | 4 → 0 |
| `/admin-advocates-create` | 14 → 0 | 390 → 390 | 14 → 0 |
| `/admin-notices` | 16 → 0 | 390 → 390 | 16 → 0 |
| `/admin-notices-create` | 6 → 0 | 390 → 390 | 6 → 0 |
| `/admin-payments` | 2 → 0 | 390 → 390 | 2 → 0 |
| `/admin-payments-create` | 5 → 0 | 390 → 390 | 5 → 0 |
| `/admin-withdrawals` | 3 → 0 | 390 → 390 | 3 → 0 |
| `/admin-withdrawals-create` | 11 → 0 | 390 → 390 | 11 → 0 |
| `/admin-documents` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/admin-documents-create` | 6 → 0 | 390 → 390 | 6 → 0 |
| `/admin-templates` | 3 → 0 | 390 → 390 | 3 → 0 |
| `/admin-templates-create` | 9 → 0 | 390 → 390 | 9 → 0 |
| `/admin-integrations` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/admin-integrations-create` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/client-dashboard` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/client-notice-submission` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/client-batches` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/client-defaulters` | 3 → 0 | 399 → 390 | 3 → 0 |
| `/client-defaulters-create` | 11 → 0 | 390 → 390 | 11 → 0 |
| `/client-my-notices` | 4 → 0 | 390 → 390 | 4 → 0 |
| `/client-documents` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/client-payments` | 3 → 0 | 390 → 390 | 3 → 0 |
| `/client-delivery-tracking` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/client-downloads` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/client-profile` | 9 → 0 | 390 → 390 | 9 → 0 |
| `/client-notifications` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/lawyer-dashboard` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/lawyer-assigned-notices` | 10 → 0 | 390 → 390 | 10 → 0 |
| `/lawyer-document-requests` | 4 → 0 | 390 → 390 | 4 → 0 |
| `/lawyer-document-requests-display` | 3 → 0 | 390 → 390 | 3 → 0 |
| `/lawyer-signed-uploads` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/lawyer-wallet` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/lawyer-withdrawal-requests` | 10 → 0 | 390 → 390 | 10 → 0 |
| `/lawyer-profile` | 10 → 0 | 547 → 390 | 10 → 0 |
| `/admin-login` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/client-login` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/client-signup` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/lawyer-login` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/lawyer-signup` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/client-payment-success` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/client-payment-failure` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/matters/:id (client)` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/matters/:id (admin)` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/matters/:id (lawyer)` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/compliance` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/terms` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/refund` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/privacy` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/contact` | 0 → 0 | 390 → 390 | 0 → 0 |
| `/` | 0 → 0 | 390 → 390 | 0 → 0 |
