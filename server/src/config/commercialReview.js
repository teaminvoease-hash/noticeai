// Technical safeguards do not legalise a referral, solicitation or fee-sharing model.
function commercialReady(env = process.env) {
  return (
    (env.NODE_ENV !== "production" && env.APP_ENV !== "production") ||
    env.APP_ENV === "staging" ||
    env.LEGAL_MODEL_REVIEW_APPROVED === "true"
  );
}
function checkoutUnavailable(env = process.env) {
  if (!commercialReady(env))
    return "Payments are paused pending independent review of the fee arrangement.";
  const staging = env.APP_ENV === "staging";
  const production = !staging && (env.APP_ENV === "production" || env.NODE_ENV === "production");
  if (staging && env.PAYU_IS_LIVE === "true") return "Live payments are disabled on staging.";
  if (production && env.PAYU_IS_LIVE !== "true") return "Test checkout is disabled in production.";
  if (!env.PAYU_KEY || !env.PAYU_SALT || !env.APP_ORIGIN)
    return "PayU is not configured. Contact the administrator.";
  return "";
}
function requireCommercialReview(req, res, next) {
  const path = req.path.toLowerCase().replace(/\/+$/, "");
  const newFinancial =
    (/^\/payu\/(?:initiate|batch-initiate)\/?$/i.test(req.path) ||
      path === "/client-portal/payments" ||
      path === "/wallet/credit" ||
      path === "/create-admin-withdrawal" ||
      (path.startsWith("/update-admin-withdrawal/") &&
        req.body.status === "approved")) &&
    req.method === "POST";
  if (newFinancial && !commercialReady())
    return res
      .status(503)
      .json({
        success: false,
        message:
          "New payment and payout processing is paused pending independent legal review of engagement and fee arrangements. Existing payment callbacks and records remain available.",
      });
  next();
}
module.exports = { commercialReady, requireCommercialReview, checkoutUnavailable };
