const router = require("express").Router();
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const { allow, wrap, fail, ClientDefaulter } = require("./access");
router.get(
  "/notice-fee",
  allow("client"),
  wrap(async (req, res) => {
    const matter = req.query.noticeId === undefined ? undefined :
      await require("./access").noticeAccess(req, String(req.query.noticeId), true);
    const { priceFor } = require("./services/pricing");
    const existing = matter && await require("./models/clientPayment.model").ClientPayment.findOne({
      clientId: req.session.user.id, noticeId: matter.noticeId, status: "Pending"
    }).sort({ createdAt: -1 }).lean();
    const data = existing ? existing.amount : await priceFor(req.session.user.id, matter);
    res.json({ success: true, data });
  }),
);
router.post(
  "/recipient-import",
  allow("client"),
  wrap(async (req, res) => {
    const {normalize}=await import("./recipientSheet.mjs");
    const { rows } = req.body,
      clientId = req.session.user.id;
    if (!Array.isArray(rows) || !rows.length || rows.length > 200)
      fail(400, "Select 1 to 200 recipients.");
    const entries = rows.map((raw, i) => {
      let row;
      try {
        row = normalize(raw);
      } catch (e) {
        fail(400, "Row " + (i + 1) + " — " + e.message);
      }
      const importKey = crypto
        .createHash("sha256")
        .update(JSON.stringify([clientId, row]))
        .digest("hex");
      return {
        clientId,
        importKey,
        ...row,
        defaulterId: "REC-" + crypto.randomUUID(),
      };
    });
    await ClientDefaulter.bulkWrite(
      entries.map((doc) => ({
        updateOne: {
          filter: { clientId, importKey: doc.importKey },
          update: { $setOnInsert: doc },
          upsert: true,
        },
      })),
    );
    const data = await ClientDefaulter.find({
      clientId,
      importKey: { $in: entries.map((d) => d.importKey) },
    });
    res.json({ success: true, data });
  }),
);
function prefill(r) {
  return {
    category: "Invoice / Outstanding Payment Demand Notice",
    subject: (
      "Payment demand — " +
      r.name +
      (r.invoiceNumber ? " · " + r.invoiceNumber : "")
    ).slice(0, 200),
    defaulterId: String(r._id),
    recipientDetails: [
      r.name,
      r.companyName,
      r.address,
      r.gstin && "GSTIN " + r.gstin,
      r.email,
      r.phone,
    ]
      .filter(Boolean)
      .join("\n"),
    caseSummary: [
      r.invoiceNumber && "Invoice number " + r.invoiceNumber,
      r.lastInvoiceDate && "Last invoice dated " + r.lastInvoiceDate,
      r.invoiceAmount && "Invoice value INR " + r.invoiceAmount,
      r.totalDueAmount &&
        "Outstanding payment of INR " + r.totalDueAmount + " is due.",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}
const { Client, ClientNotice, ClientNotification } = require("./access");
const { MatterEvent } = require("./models/matterWork.model");
const digest = (value) =>
  crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
router.post(
  "/recipient-requests",
  allow("client"),
  wrap(async (req, res) => {
    const {normalize}=await import("./recipientSheet.mjs");
    const { ids, confirmation } = req.body,
      clientId = req.session.user.id;
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 200 ||
      ids.some((id) => typeof id !== "string" || !/^[a-f0-9]{24}$/.test(id))
    )
      fail(400, "Select 1 to 200 recipients.");
    const recipients = await ClientDefaulter.find({
      clientId,
      _id: { $in: ids },
    })
      .sort({ _id: 1 })
      .lean();
    if (recipients.length !== ids.length)
      fail(404, "Check selected recipients.");
    const client = await Client.findById(clientId)
      .select("authorityLetter name email phone address company")
      .lean();
    if (!client?.authorityLetter?.trim())
      fail(
        409,
        "Upload a signed authority letter in Profile before requesting notices.",
      );
    const rows = recipients.map((r) => {
      let row;
      try {
        row = normalize(r);
      } catch (e) {
        fail(400, r.name + " — " + e.message);
      }
      return { ...row, _id: String(r._id), batchKey: digest([clientId, row]) };
    });
    if (new Set(rows.map((r) => r.batchKey)).size !== rows.length)
      fail(400, "Remove duplicate recipients with identical invoice details.");
    const previous = await ClientNotice.find({
      clientId,
      batchKey: { $in: rows.map((r) => r.batchKey) },
    })
      .select("batchKey noticeId")
      .lean();
    const existing = new Map(previous.map((n) => [n.batchKey, n.noticeId]));
    const fresh = rows.filter((r) => !existing.has(r.batchKey));
    const fee = await require("./services/pricing").priceFor(clientId);
    const token = digest([clientId, client.authorityLetter, fee, fresh]);
    if (!confirmation)
      return res.json({
        success: true,
        data: {
          fee,
          token,
          rows: rows.map((r) => ({ ...r, existing: existing.get(r.batchKey) })),
        },
      });
    if (confirmation !== token || !fresh.length)
      fail(
        409,
        "The selection, fee or submission status changed. Check your batches and review again.",
      );
    const batchId = crypto.randomUUID();
    const {
      generateNoticeWithFallback,
    } = require("./controller/clientPortal.controller");
    const notices = await Promise.all(
      fresh.map(async (r) => {
        const fields = prefill(r);
        return {
          ...fields,
          clientId,
          batchId,
          batchKey: r.batchKey,
          batchInvoice: r.invoiceNumber,
          batchDue: r.totalDueAmount,
          batchGstin: r.gstin,
          noticeId: "LN-" + crypto.randomUUID().slice(0, 13).toUpperCase(),
          defaulterName: r.name,
          authorityLetter: client.authorityLetter,
          generatedNotice: await generateNoticeWithFallback({
            ...fields,
            client,
            defaulter: r,
          }),
        };
      }),
    );
    try {
      await mongoose.connection.transaction(async (session) => {
        await ClientNotice.insertMany(notices, { session });
        await MatterEvent.insertMany(
          notices.map((n) => ({
            noticeId: n.noticeId,
            label: "Batch request submitted",
            actorId: clientId,
            actorRole: "client",
          })),
          { session },
        );
        await ClientNotification.create(
          [
            {
              clientId,
              notificationId: "NTF-" + batchId,
              channel: "Portal",
              message:
                notices.length +
                " preliminary notice requests created. Open Notice batches to track progress.",
            },
          ],
          { session },
        );
      });
    } catch (e) {
      if (e.code === 11000)
        fail(
          409,
          "A request already exists. Check Notice batches before retrying.",
        );
      throw e;
    }
    res.json({ success: true, data: batchId });
  }),
);
module.exports = router;

