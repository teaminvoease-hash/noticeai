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
const sha = (s) => crypto.createHash("sha512").update(s).digest("hex");
function responseHash(d, salt, key) {
  let s = `${salt}|${d.status}||||||${d.udf5 || ""}|${d.udf4 || ""}|${d.udf3 || ""}|${d.udf2 || ""}|${d.udf1 || ""}|${d.email}|${d.firstname}|${d.productinfo}|${d.amount}|${d.txnid}|${key}`;
  if (d.additionalCharges) s = d.additionalCharges + "|" + s;
  return sha(s);
}
const router = express.Router();
const money = (n) => Math.round(n * 100);
function checkout(p) {
  const data = {
    key: process.env.PAYU_KEY,
    txnid: p.gatewayTxnId || p.txnId,
    amount: ((p.gatewayTotalPaise || money(p.amount)) / 100).toFixed(2),
    ...p.gatewayRequest,
  };
  data.hash = sha([
    data.key, data.txnid, data.amount, data.productinfo, data.firstname, data.email,
    data.udf1 || "", data.udf2 || "", data.udf3 || "", data.udf4 || "", data.udf5 || "",
    "", "", "", "", "", process.env.PAYU_SALT,
  ].join("|"));
  const base = process.env.APP_ORIGIN.replace(/\/+$/, "");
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
    .select("noticeId paymentStatus clientId priceOverride")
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
  const amounts = {};
  if (resume) {
    for (const id of ids) amounts[id] = money(pending.find(p => p.noticeId === id && p.gatewayTxnId === resume.gatewayTxnId).amount);
  } else if (ids.length) {
    const standard = await priceFor(clientId, undefined, session);
    const { validPrice } = require("./services/pricing");
    for (const n of notices) if (ids.includes(n.noticeId))
      amounts[n.noticeId] = money(validPrice(n.priceOverride) ? n.priceOverride : standard);
  }
  const totalPaise = ids.reduce((sum, id) => sum + amounts[id], 0);
  const unitPaise = ids.length && ids.every(id => amounts[id] === amounts[ids[0]]) ? amounts[ids[0]] : null;
  if (!Number.isSafeInteger(totalPaise) || ids.length > 200 ||
      (resume && resume.gatewayTotalPaise !== totalPaise))
    fail(409, "Check the fee and batch size with the administrator.");
  const token = sha(JSON.stringify([clientId, batchId, ids, ids.map(id => amounts[id]), totalPaise, resume?.gatewayTxnId]));
  return {
    batchId,
    ids,
    unitPaise,
    amounts,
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
      let ids, amounts, totalPaise, batchId;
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
        amounts = q.amounts;
        totalPaise = q.totalPaise;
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
        totalPaise = money(await priceFor(clientId, n, session));
        if (req.body.confirmedAmount !== undefined && (typeof req.body.confirmedAmount !== "number" || money(req.body.confirmedAmount) !== totalPaise))
          fail(409, "The notice fee has changed. Refresh and review the current price before paying.");
        amounts = { [n.noticeId]: totalPaise };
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
        firstname: String(client.name || "").trim(),
        email: String(client.email || "").trim(),
        phone: String(client.phone || "").replace(/[^0-9]/g, "").replace(/^91(?=\d{10}$)/, ""),
        productinfo: bulk
          ? "NoticeX batch - " + ids.length + " requests"
          : "Legal Notice - " + ids[0],
        udf1: clientId,
        udf2: bulk ? batchId : ids[0],
      };
      if (
        !gatewayRequest.firstname ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(gatewayRequest.email) ||
        !/^\d{10}$/.test(gatewayRequest.phone) ||
        [gatewayRequest.firstname, gatewayRequest.email].some((v) => v.includes("|"))
      )
        fail(400, "Check your billing name, email and 10-digit mobile number in Profile.");
      const allocations = ids.map((noticeId, i) => ({
        clientId,
        noticeId,
        txnId: i ? txnId + "-" + i : txnId,
        amount: amounts[noticeId] / 100,
        method: "PayU",
        billingEmail: client.email,
        status: "Pending",
        activeGatewayNotice: clientId + ":" + noticeId,
        gatewayRequest,
        ...(bulk
          ? {
              gatewayTxnId: txnId,
              batchId,
              allocationCount: ids.length,
              gatewayTotalPaise: totalPaise,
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
  // An existing single-notice live attempt may have reached the gateway even
  // if its browser callback never returned. Do not create a second order until
  // PayU has confirmed the first is terminal.
  if (!bulk && order._id && process.env.PAYU_IS_LIVE === "true") {
    const result = await require("./services/payuVerification").verifyPayment(order);
    if (result === "paid" || result === "failed") {
      const paid = await mongoose.connection.transaction(session =>
        settle(order, result === "paid", session));
      return res.json({ success: true, data: { paymentResolved: paid ? "paid" : "failed" } });
    }
    if (result !== "not-found")
      fail(409, "Your existing payment is still awaiting PayU confirmation. Do not pay again. Please refresh later or contact the administrator with the transaction reference below.");
    // PayU has no record of the ID under the current merchant credentials.
    // Submit that same ID, not a second potentially chargeable transaction.
  }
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
async function settle(p, paid, session) {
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
    const paid = await mongoose.connection.transaction((session) =>
      settle(p, d.status === "success", session),
    );
    res.redirect(
      (process.env.APP_ORIGIN || "") +
        (paid ? "/client-payment-success" : "/client-payment-failure") +
        "?txnid=" +
        encodeURIComponent(p.txnId),
    );
  }),
);
module.exports = { router, responseHash, validCallback };

