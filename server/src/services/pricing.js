const { AdminPayment } = require("../models/adminPayment.model");
// Used only when no valid active global fee exists. Admin can replace it in Notice fees.
const DEFAULT_NOTICE_FEE = 1200;
function validPrice(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 &&
    Number.isSafeInteger(Math.round(value * 100)) &&
    Math.abs(Math.round(value * 100) - value * 100) < 0.0000001;
}
async function configuredPrice(filter, session) {
  const rows = await AdminPayment.find({
    ...filter, status: { $in: ["verified", "active"] },
  }).sort({ updatedAt: -1, _id: -1 }).session(session || null).lean();
  return rows.find(row => validPrice(row.totalAmount))?.totalAmount;
}
async function priceFor(clientId, matter, session) {
  if (matter && matter.clientId === clientId && validPrice(matter.priceOverride))
    return matter.priceOverride;
  const client = clientId ? await configuredPrice({ paymentScope: "per_client", clientId }, session) : undefined;
  if (client !== undefined) return client;
  return (await configuredPrice({ paymentScope: "global" }, session)) ?? DEFAULT_NOTICE_FEE;
}
module.exports = { priceFor, validPrice, DEFAULT_NOTICE_FEE };
