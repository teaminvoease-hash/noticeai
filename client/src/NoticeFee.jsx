import React, { useState, useEffect } from "react";
import { fetchData } from "./helper/ApiCall";
export default function NoticeFee({ count = 1 }) {
  const [fee, set] = useState();
  useEffect(() => {
    fetchData("/api/notice-fee")
      .then((r) => set(r.success ? r.data : null))
      .catch(() => set(null));
  }, []);
  const money = (n) =>
    n.toLocaleString("en-IN", { style: "currency", currency: "INR" });
  return (
    <p role="status">
      {fee === undefined ? (
        "Checking fee…"
      ) : fee ? (
        <>
          <strong>{money(fee)} per notice</strong>
          {count > 1 &&
            " · " + money(fee * count) + " for " + count + " notices"}{" "}
          · Current estimate. Confirm the fee before paying.
        </>
      ) : (
        "Fee unavailable. Contact the administrator before payment."
      )}
    </p>
  );
}
