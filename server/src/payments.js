const crypto = require("node:crypto"),
  express = require("express"),
  mongoose = require("mongoose");
const {
  wrap,
  allow,
  fail,
  noticeAccess,
  ClientNotice,
  Client,
  ClientNotification,
} = require("./access");
const { ClientPayment } = require("./models/clientPayment.model");
const { MatterEvent } = require("./models/matterWork.model");
const { priceFor } = require("./services/pricing");
const { checkoutUnavailable: availability } = require("./config/commercialReview");
const { verifyPayment, paymentEnvironment } = require("./services/payuVerification");
const sha = (s) => crypto.createHash("sha512").update(s).digest("hex");
function responseHash(d, salt, key) {
  let s = `${salt}|${d.status}||||||${d.udf5 || ""}|${d.udf4 || ""}|${d.udf3 || ""}|${d.udf2 || ""}|${d.udf1 || ""}|${d.email}|${d.firstname}|${d.productinfo}|${d.amount}|${d.txnid}|${key}`;
  if (d.additionalCharges) s = d.additionalCharges + "|" + s;
  return sha(s);
}
const router = express.Router();
const money = (n) => Math.round(n * 100);
function checkout(p) {
  if (p.gatewayEnvironment && p.gatewayEnvironment !== paymentEnvironment())
    fail(409, "This checkout belongs to a different PayU environment. Reconcile it before creating another.");
  const data = {
    key: process.env.PAYU_KEY,
    txnid: p.gatewayTxnId || p.txnId,
    amount: ((p.gatewayTotalPaise || money(p.amount)) / 100).toFixed(2),
    ...p.gatewayRequest,
  };
  data.hash = sha(
    `${data.key}|${data.txnid}|${data.amount}|${data.productinfo}|${data.firstname}|${data.email}|${data.udf1}|${data.udf2}|||||||||${process.env.PAYU_SALT}`,
  );
  const base = process.env.APP_ORIGIN;
  data.surl = base + "/api/payu/success";
  data.furl = base + "/api/payu/failure";
  data.payuUrl =
    process.env.PAYU_IS_LIVE === "true"
      ? "https://secure.payu.in/_payment"
      : "https://test.payu.in/_payment";
  return data;
}
function batchFilter(clientId, batchId) {
  if (typeof batchId !== "string" || !/^[-a-f0-9]{36}$/i.test(batchId))
    fail(400, "Choose one notice batch.");
  return { clientId, batchId };
}
// A resumed order retains the agreed amount and its exact allocation set.
// Individual checkouts and external records are excluded from new batch quotes.
async function quote(clientId, batchId, session) {
  const filter = batchFilter(clientId, batchId);
  const notices = await ClientNotice.find(filter)
    .select("noticeId paymentStatus")
    .sort({ noticeId: 1 })
    .session(session)
    .lean();
  if (!notices.length) fail(404, "Batch not found.");
  const unpaid = notices
    .filter((n) => n.paymentStatus !== "Paid")
    .map((n) => n.noticeId);
  const pending = await ClientPayment.find({
    clientId,
    noticeId: { $in: unpaid },
    status: "Pending",
  })
    .session(session)
    .lean();
  const resume = pending.find((p) => p.batchId === batchId && p.gatewayTxnId);
  const reserved = new Set(pending.map((p) => p.noticeId));
  const ids = resume
    ? pending
        .filter((p) => p.gatewayTxnId === resume.gatewayTxnId)
        .map((p) => p.noticeId)
        .sort()
    : unpaid.filter((id) => !reserved.has(id));
  if (resume && resume.allocationCount !== ids.length)
    fail(409, "The existing checkout needs administrator review.");
  const unitPaise = resume
    ? money(resume.amount)
    : ids.length
      ? money(await priceFor(clientId))
      : 0;
  const totalPaise = unitPaise * ids.length;
  if (
    !Number.isSafeInteger(totalPaise) ||
    ids.length > 200 ||
    (resume && resume.gatewayTotalPaise !== totalPaise)
  )
    fail(409, "Check the fee and batch size with the administrator.");
  const token = sha(
    JSON.stringify([clientId, batchId, ids, totalPaise, resume?.gatewayTxnId]),
  );
  return {
    batchId,
    ids,
    unitPaise,
    totalPaise,
    token,
    resume: resume?.gatewayTxnId,
    paid: notices.length - unpaid.length,
    excluded: unpaid.length - ids.length,
  };
}
router.get(
  "/batch-quote",
  allow("client"),
  wrap(async (req, res) => {
    const clientId = req.session.user.id;
    const data = await quote(clientId, req.query.batchId, null);
    await require("./authority").requireAuthority(clientId);
    res.json({
      success: true,
      data: {
        ...data,
        reason: availability(),
        test: process.env.PAYU_IS_LIVE !== "true",
      },
    });
  }),
);
async function initiate(req, res, bulk) {
  const clientId = req.session.user.id;
  const reason = availability();
  if (reason) fail(503, reason);
  if (!bulk) {
    if (typeof req.body.noticeId !== "string") fail(400, "Choose a notice.");
    await noticeAccess(req, req.body.noticeId, true);
  }
  await require("./authority").requireAuthority(clientId);
  let order;
  try {
    order = await mongoose.connection.transaction(async (session) => {
      const client = await Client.findById(clientId).session(session);
      if (!client?.authorityLetter || client.authorityStatus !== "approved")
        fail(409, "Approved authority is required.");
      let ids, unitPaise, batchId;
      if (bulk) {
        batchId = req.body.batchId;
        const q = await quote(clientId, batchId, session);
        if (
          !q.ids.length ||
          req.body.token !== q.token ||
          req.body.confirmed !== true
        )
          fail(
            409,
            "Refresh and review the current batch and fee before payment.",
          );
        if (q.resume)
          return ClientPayment.findOne({
            clientId,
            txnId: q.resume,
            status: "Pending",
          })
            .session(session)
            .lean();
        ids = q.ids;
        unitPaise = q.unitPaise;
      } else {
        ids = [req.body.noticeId];
        const n = await ClientNotice.findOne({
          clientId,
          noticeId: ids[0],
        }).session(session);
        if (!n || n.paymentStatus === "Paid")
          fail(409, "Notice already paid or unavailable.");
        const pending = await ClientPayment.findOne({
          clientId,
          noticeId: ids[0],
          status: "Pending",
        })
          .session(session)
          .lean();
        if (pending) {
          if (pending.batchId)
            fail(
              409,
              "Resume payment in Notice batches. This matter is included in an existing checkout.",
            );
          if (pending.method !== "PayU" || !pending.gatewayRequest?.firstname)
            fail(409, "A pending payment requires reconciliation.");
          return pending;
        }
        unitPaise = money(await priceFor(clientId));
      }
      // Write each matter within the same transaction as its unique pending reservation.
      const lock = await ClientNotice.updateMany(
        {
          clientId,
          noticeId: { $in: ids },
          paymentStatus: { $ne: "Paid" },
          ...(bulk ? { batchId } : {}),
        },
        { $set: { paymentStatus: "Pending" } },
        { session },
      );
      if (lock.matchedCount !== ids.length)
        fail(409, "Payment state changed. Please refresh.");
      const txnId = crypto.randomBytes(12).toString("hex");
      const gatewayRequest = {
        firstname: client.name,
        email: client.email,
        phone: client.phone || "",
        productinfo: bulk
          ? "NoticeX batch - " + ids.length + " requests"
          : "Legal Notice - " + ids[0],
        udf1: clientId,
        udf2: bulk ? batchId : ids[0],
      };
      if (
        !client.name ||
        !client.email ||
        [client.name, client.email].some((v) => v.includes("|"))
      )
        fail(400, "Check your billing name and email in Profile.");
      const allocations = ids.map((noticeId, i) => ({
        clientId,
        noticeId,
        txnId: i ? txnId + "-" + i : txnId,
        amount: unitPaise / 100,
        method: "PayU",
        gatewayEnvironment: paymentEnvironment(),
        billingEmail: client.email,
        status: "Pending",
        activeGatewayNotice: clientId + ":" + noticeId,
        gatewayRequest,
        ...(bulk
          ? {
              gatewayTxnId: txnId,
              batchId,
              allocationCount: ids.length,
              gatewayTotalPaise: unitPaise * ids.length,
            }
          : {}),
      }));
      await ClientPayment.insertMany(allocations, { session });
      return allocations[0];
    });
  } catch (e) {
    if (e.code === 11000)
      fail(409, "Checkout already started. Refresh to resume.");
    throw e;
  }
  if (!order) fail(409, "The order changed. Refresh to check its status.");
  res.json({ success: true, data: checkout(order) });
}
router.post(
  "/initiate",
  allow("client"),
  wrap((req, res) => initiate(req, res, false)),
);
router.post(
  "/batch-initiate",
  allow("client"),
  wrap((req, res) => initiate(req, res, true)),
);

function validCallback(d, p) {
  const request = p.gatewayRequest;
  return (
    p.method === "PayU" &&
    p.clientId === d.udf1 &&
    (p.batchId || p.noticeId) === d.udf2 &&
    (!p.gatewayTxnId || p.gatewayTxnId === d.txnid) &&
    /^\d+(\.\d{1,2})?$/.test(d.amount) &&
    money(Number(d.amount)) === (p.gatewayTotalPaise || money(p.amount)) &&
    (!request?.firstname ||
      ["firstname", "email", "productinfo"].every((k) => request[k] === d[k]))
  );
}
async function settle(p, verified, session) {
  const { paid, reference, outcome } = verified;
  const filter = {
    clientId: p.clientId,
    method: "PayU",
    ...(p.gatewayTxnId
      ? { gatewayTxnId: p.gatewayTxnId, batchId: p.batchId }
      : { _id: p._id }),
  };
  const lines = await ClientPayment.find(filter).session(session).lean();
  const ids = lines.map((l) => l.noticeId);
  if (
    lines.length !== (p.allocationCount || 1) ||
    new Set(ids).size !== ids.length ||
    lines.reduce((sum, l) => sum + money(l.amount), 0) !==
      (p.gatewayTotalPaise || money(p.amount))
  )
    fail(409, "Payment allocation mismatch. Contact administration.");
  if (lines.every((l) => l.status === "Paid")) return true;
  if (!paid && lines.every((l) => l.status === "Failed")) return false;
  if (lines.some((l) => l.status !== "Pending"))
    fail(409, "Conflicting gateway result. Reconciliation required.");
  const settled = await ClientPayment.updateMany(
    { ...filter, status: "Pending" },
    {
      $set: {
        status: paid ? "Paid" : "Failed",
        gatewayReference: reference,
        gatewayOutcome: outcome,
        gatewayReconciledAt: new Date(),
        ...(paid ? { verifiedAt: new Date() } : {}),
      },
      $unset: { activeGatewayNotice: 1 },
    },
    { session },
  );
  if (settled.modifiedCount !== ids.length)
    fail(409, "Payment changed. Check the ledger.");
  if (!paid) return false;
  const matterFilter = {
    clientId: p.clientId,
    noticeId: { $in: ids },
    paymentStatus: { $ne: "Paid" },
    ...(p.batchId ? { batchId: p.batchId } : {}),
  };
  const changed = await ClientNotice.updateMany(
    matterFilter,
    { $set: { paymentStatus: "Paid", draftStatus: "Generated" } },
    { session },
  );
  if (changed.matchedCount !== ids.length)
    fail(
      409,
      "Settlement conflict. Contact administration before paying again.",
    );
  await MatterEvent.insertMany(
    ids.map((noticeId) => ({
      noticeId,
      actorRole: "gateway",
      label: "Payment verified by gateway",
      detail: p.txnId,
    })),
    { session },
  );
  if (p.batchId) {
    await ClientNotification.create(
      [
        {
          clientId: p.clientId,
          notificationId: "NTF-" + crypto.randomUUID(),
          channel: "Portal",
          message:
            "Payment verified for " +
            ids.length +
            " notices. Track assignment in Notice batches. Reference " +
            p.txnId,
        },
      ],
      { session },
    );
  } else {
    const n = await ClientNotice.findOne({
      clientId: p.clientId,
      noticeId: p.noticeId,
    }).session(session);
    await require("./services/clientUpdates").notifyClient(
      n,
      "Payment verified. Administration will assign your request to an advocate for mandatory review.",
      session,
      "assignment",
    );
  }
  return true;
}
router.post(
  ["/success", "/failure"],
  wrap(async (req, res) => {
    const d = req.body;
    if (!process.env.PAYU_KEY || !process.env.PAYU_SALT)
      fail(503, "PayU is not configured");
    if (
      !Object.values(d).every((v) => typeof v === "string") ||
      !/^([a-f0-9]{128})$/.test(d.hash || "") ||
      !crypto.timingSafeEqual(
        Buffer.from(
          responseHash(d, process.env.PAYU_SALT, process.env.PAYU_KEY),
        ),
        Buffer.from(d.hash),
      )
    )
      fail(400, "Invalid payment signature");
    if (!["success", "failure", "failed", "userCancelled"].includes(d.status))
      fail(409, "Gateway outcome pending. Check the payment ledger.");
    const p = await ClientPayment.findOne({ txnId: d.txnid });
    if (!p || !validCallback(d, p))
      fail(400, "Payment details do not match the initiated transaction");
    const verified = await verifyPayment(p);
    if (d.status === "success" && !verified.paid)
      fail(409, "PayU callback and verification disagree. Reconciliation required.");
    const paid = await mongoose.connection.transaction((session) =>
      settle(p, verified, session),
    );
    res.redirect(
      (process.env.APP_ORIGIN || "") +
        (paid ? "/client-payment-success" : "/client-payment-failure") +
        "?txnid=" +
        encodeURIComponent(p.txnId),
    );
  }),
);
// Recover pending checkouts when a callback is missed. Never accept a client-
// supplied amount or status, and never manually override PayU results.
router.post(
  "/reconcile/:id",
  allow("admin"),
  wrap(async (req, res) => {
    const id = req.params.id;
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) fail(400, "Invalid PayU reference.");
    const p = await ClientPayment.findOne({ txnId: id, method: "PayU" });
    if (!p || (p.gatewayTxnId && p.gatewayTxnId !== id))
      fail(404, "Choose the original PayU transaction reference.");
    const verified = await verifyPayment(p);
    const paid = await mongoose.connection.transaction(session => settle(p, verified, session));
    res.json({ success: true, data: { txnId: id, status: paid ? "Paid" : "Failed" },
      message: paid ? "PayU confirmed the captured payment." : "PayU confirmed a failed payment." });
  })
);
module.exports = { router, responseHash, validCallback };
