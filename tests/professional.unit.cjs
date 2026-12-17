const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  express = require("express"),
  request = require("supertest");
test("production commercial review gate preserves callbacks, reconciliation and rejection paths", async () => {
  const old = {
    node: process.env.NODE_ENV,
    app: process.env.APP_ENV,
    approved: process.env.LEGAL_MODEL_REVIEW_APPROVED,
  };
  try {
    process.env.NODE_ENV = "production";
    delete process.env.APP_ENV;
    delete process.env.LEGAL_MODEL_REVIEW_APPROVED;
    const app = express();
    app.use(
      express.json(),
      require("../server/src/config/commercialReview").requireCommercialReview,
    );
    app.use((_req, res) => res.json({ success: true }));
    for (const url of [
      "/payu/initiate",
      "/payu/batch-initiate",
      "/payu/batch-initiate/",
      "/client-portal/payments",
      "/wallet/credit",
      "/create-admin-withdrawal",
    ])
      assert.equal((await request(app).post(url).send({})).status, 503);
    for (const url of [
      "/payu/success",
      "/payu/failure",
      "/payment-ledger/123/verify",
    ])
      assert.equal((await request(app).post(url).send({})).status, 200);
    assert.equal(
      (
        await request(app)
          .post("/update-admin-withdrawal/123")
          .send({ status: "rejected" })
      ).status,
      200,
    );
    assert.equal(
      (
        await request(app)
          .post("/update-admin-withdrawal/123")
          .send({ status: "approved" })
      ).status,
      503,
    );
    process.env.APP_ENV = "staging";
    assert.equal(
      (await request(app).post("/payu/initiate").send({})).status,
      200,
    );
  } finally {
    for (const [k, v] of [
      ["NODE_ENV", old.node],
      ["APP_ENV", old.app],
      ["LEGAL_MODEL_REVIEW_APPROVED", old.approved],
    ])
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  }
});
test("notice email uses only the advocate-approved destination and rejects manual service", () => {
  const {
    emailDestination,
  } = require("../server/src/services/professionalReview");
  assert.equal(
    emailDestination({
      professionalReview: {
        serviceRoute: {
          mode: "through_counsel",
          email: "counsel@example.test",
        },
      },
    }),
    "counsel@example.test",
  );
  assert.equal(
    emailDestination({
      professionalReview: {
        serviceRoute: {
          mode: "unrepresented_email",
          email: "recipient@example.test",
        },
      },
    }),
    "recipient@example.test",
  );
  assert.throws(
    () =>
      emailDestination({
        professionalReview: { serviceRoute: { mode: "manual_service" } },
      }),
    (e) => e.status === 409,
  );
  assert.throws(
    () => emailDestination({}),
    (e) => e.status === 409,
  );
});
test('India review records multiple jurisdictions without guessing or accepting incomplete answers',()=>{
 const {regions,jurisdictionReview}=require('../server/src/services/jurisdiction')
 assert.equal(new Set(regions).size,36)
 const evidence={regions:['Delhi','Tamil Nadu'],source:'Test source and reference',assessment:'Example of a recorded assessment for QA.'}
 assert.deepEqual(jurisdictionReview(evidence),evidence)
 for(const change of [{regions:[]},{regions:['India']},{regions:['Goa','Goa']},{assessment:''},{source:''}])assert.throws(()=>jurisdictionReview({...evidence,...change}),{status:400})
})

test("checkout separates live and test mode and requires commercial approval on either production flag", () => {
  const {checkoutUnavailable} = require("../server/src/config/commercialReview");
  const configured = { PAYU_KEY:"test", PAYU_SALT:"test", APP_ORIGIN:"https://example.test" };
  for (const flag of ["NODE_ENV","APP_ENV"]) {
    const prod = {...configured,[flag]:"production"};
    assert.match(checkoutUnavailable(prod), /independent review/);
    const approved = {...prod,LEGAL_MODEL_REVIEW_APPROVED:"true"};
    assert.match(checkoutUnavailable(approved), /Test checkout/);
    assert.equal(checkoutUnavailable({...approved,PAYU_IS_LIVE:"true"}),"");
  }
  const staging={...configured,NODE_ENV:"production",APP_ENV:"staging"};
  assert.equal(checkoutUnavailable(staging),"");
  assert.match(checkoutUnavailable({...staging,PAYU_IS_LIVE:"true"}), /disabled/);
});
