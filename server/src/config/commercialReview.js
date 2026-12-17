// Technical safeguards do not legalise a referral, solicitation or fee-sharing model.
function commercialReady(env = process.env) {
  return (
    env.NODE_ENV !== "production" ||
    env.APP_ENV === "staging" ||
    env.LEGAL_MODEL_REVIEW_APPROVED === "true"
  );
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
module.exports = { commercialReady, requireCommercialReview };
