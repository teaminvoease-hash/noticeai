import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Swal from "sweetalert2";
import AdminPortalLayout from "./AdminPortalLayout";
import { fetchData } from "../../../helper/ApiCall";
import { END_POINT, METHODS } from "../../../helper/helper";

const AdminPaymentsCreatePage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [clients, setClients] = useState([]);
  const [globalPaymentId, setGlobalPaymentId] = useState("");
  const [formData, setFormData] = useState({
    paymentScope: "per_client",
    clientId: "",
    clientName: "",
    priceMode: "custom",
    totalAmount: "",
    platformFee: "",
    advocateFee: "",
    status: "pending",
    notes: "",
  });

  const editId = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get("edit") || "";
  }, [location.search]);
  const isEditMode = Boolean(editId);

  useEffect(() => {
    const loadReferenceData = async () => {
      try {
        const [paymentResult, clientResult] = await Promise.all([
          fetchData(END_POINT.GetAdminPayment, METHODS.GET),
          fetchData(END_POINT.GetClient, METHODS.GET),
        ]);

        const paymentList = paymentResult?.success
          ? paymentResult.data || []
          : [];
        const existingGlobalPayment = paymentList.find((item) => {
          const scope = String(
            item.paymentScope || (item.clientId ? "per_client" : "global"),
          ).toLowerCase();
          return scope === "global";
        });

        setGlobalPaymentId(existingGlobalPayment?._id || "");
        setClients(clientResult?.success ? clientResult.data || [] : []);
      } catch (error) {
        setGlobalPaymentId("");
        setClients([]);
      }
    };
    loadReferenceData();
  }, []);

  useEffect(() => {
    if (!isEditMode) return;

    const loadPayment = async () => {
      setLoading(true);
      try {
        const [paymentResult, clientResult] = await Promise.all([
          fetchData(`${END_POINT.GetAdminPaymentById}${editId}`, METHODS.GET),
          fetchData(END_POINT.GetClient, METHODS.GET),
        ]);

        setClients(clientResult?.success ? clientResult.data || [] : []);

        if (paymentResult?.success && paymentResult?.data) {
          const data = paymentResult.data;
          const paymentScope = String(
            data.paymentScope || (data.clientId ? "per_client" : "global"),
          ).toLowerCase();
          const selectedClientId =
            typeof data.clientId === "object"
              ? data.clientId?._id || ""
              : data.clientId || "";
          const selectedClientName =
            data.clientName ||
            (typeof data.clientId === "object"
              ? data.clientId?.name || ""
              : "");

          setFormData({
            paymentScope,
            clientId: selectedClientId,
            clientName: selectedClientName,
            priceMode: "custom",
            totalAmount: Number(data.totalAmount || 0),
            platformFee: Number(data.platformFee || 0),
            advocateFee: Number(data.advocateFee || 0),
            status: String(data.status || "pending").toLowerCase(),
            notes: data.notes || "",
          });
        }
      } catch (error) {
        setClients([]);
      } finally {
        setLoading(false);
      }
    };

    loadPayment();
  }, [isEditMode, editId]);

  const handleChange = (key, value) => {
    if (key === "paymentScope") {
      setFormData((prev) => ({
        ...prev,
        paymentScope: value,
        clientId: value === "per_client" ? prev.clientId : "",
        clientName: value === "per_client" ? prev.clientName : "",
      }));
      return;
    }

    if (key === "clientId") {
      const selectedClient = clients.find(
        (client) => String(client._id) === String(value),
      );
      setFormData((prev) => ({
        ...prev,
        clientId: value,
        clientName: selectedClient?.name || "",
      }));
      return;
    }

    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (formData.paymentScope === "per_client" && !formData.clientId) {
      Swal.fire({
        title: "Client Required",
        text: "Please select a client for per client pricing",
        icon: "warning",
        confirmButtonColor: "#175c8f",
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        paymentScope: formData.paymentScope,
        clientId:
          formData.paymentScope === "per_client" ? formData.clientId : "",
        clientName:
          formData.paymentScope === "per_client" ? formData.clientName : "",
        priceMode: formData.priceMode,
        totalAmount: Number(formData.totalAmount || 0),
        platformFee: Number(formData.platformFee || 0),
        advocateFee: Number(formData.advocateFee || 0),
        status: formData.status,
        notes: formData.notes,
      };

      const targetId = isEditMode
        ? editId
        : formData.paymentScope === "global" && globalPaymentId
          ? globalPaymentId
          : "";

      const result = targetId
        ? await fetchData(
            `${END_POINT.UpdateAdminPayment}${targetId}`,
            METHODS.POST,
            payload,
          )
        : await fetchData(END_POINT.CreateAdminPayment, METHODS.POST, payload);

      const isUpdatingExistingGlobal =
        !isEditMode &&
        formData.paymentScope === "global" &&
        Boolean(globalPaymentId);
      const successTitle =
        isEditMode || isUpdatingExistingGlobal
          ? "Payment Updated"
          : "Payment Created";
      const successText =
        isEditMode || isUpdatingExistingGlobal
          ? "Payment updated successfully"
          : "Payment created successfully";
      const failureTitle =
        isEditMode || isUpdatingExistingGlobal
          ? "Update Failed"
          : "Create Failed";

      if (result?.success) {
        Swal.fire({
          title: successTitle,
          text: successText,
          icon: "success",
          confirmButtonColor: "#175c8f",
        });
        navigate("/admin-payments");
      } else {
        Swal.fire({
          title: failureTitle,
          text: result?.message || "Could not save payment",
          icon: "error",
          confirmButtonColor: "#175c8f",
        });
      }
    } catch (error) {
      Swal.fire({
        title: "Error",
        text: "Something went wrong. Please try again.",
        icon: "error",
        confirmButtonColor: "#175c8f",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdminPortalLayout
      activeKey="payments"
      title={isEditMode ? "Edit Payment" : "Set notice fee"}
      subtitle="Select a client or change the default for all clients. Verified fees apply to new checkouts. The latest verified client fee overrides the global fee."
      actions={
        <>
          <Link className="btn btn-light" to="/admin-payments">
            Payments Display
          </Link>
          <Link className="btn btn-light" to="/admin-dashboard">
            Dashboard
          </Link>
        </>
      }
    >
      <article className="form-panel">
        <h3>{isEditMode ? "Edit fee per notice" : "Set fee per notice"}</h3>
        <form className="crud-form" onSubmit={handleSubmit}>
          <label>Pricing Scope</label>
          <div className="price-toggle">
            <label>
              <input
                type="radio"
                disabled={isEditMode}
                name="paymentScope"
                checked={formData.paymentScope === "global"}
                onChange={() => handleChange("paymentScope", "global")}
              />
              <span className="toggle-pill">Global</span>
            </label>
            <label>
              <input
                type="radio"
                disabled={isEditMode}
                name="paymentScope"
                checked={formData.paymentScope === "per_client"}
                onChange={() => handleChange("paymentScope", "per_client")}
              />
              <span className="toggle-pill">Per Client</span>
            </label>
          </div>
          {formData.paymentScope === "per_client" ? (
            <>
              <label htmlFor="field-select-client">Select Client</label>
              <select
                id="field-select-client"
                required
                disabled={isEditMode}
                value={formData.clientId}
                onChange={(e) => handleChange("clientId", e.target.value)}
              >
                <option value="">Select Client</option>
                {clients.map((client) => (
                  <option key={client._id} value={client._id}>
                    {client.name || client.client_name || "Unnamed Client"}
                    {client.client_id ? ` (${client.client_id})` : ""}
                  </option>
                ))}
              </select>
            </>
          ) : null}
          <p>
            Enter the agreed fixed fee for one notice. A batch uses this amount
            for each eligible notice. Never use a percentage of the debt or a
            recovery-based fee.
          </p>
          <label htmlFor="field-fee-per-notice">Fee per notice (₹)</label>
          <input
            id="field-fee-per-notice"
            type="number"
            required
            min="0.01"
            step="0.01"
            placeholder="Enter total amount"
            value={formData.totalAmount}
            onChange={(e) => handleChange("totalAmount", e.target.value)}
            disabled={!!(formData.platformFee || formData.advocateFee)}
          />
          {formData.platformFee || formData.advocateFee ? (
            <p>
              Existing ledger amounts · Platform ₹{formData.platformFee} ·
              Advocate ₹{formData.advocateFee}. Review the agreement before
              replacing a legacy fee. Create a new fee to change the amount.
            </p>
          ) : null}
          <label htmlFor="field-status">Status</label>
          <select
            id="field-status"
            value={formData.status}
            onChange={(e) => handleChange("status", e.target.value)}
          >
            <option value="pending">Pending</option>
            <option value="verified">Verified — apply fee</option>
            <option value="reject">Reject</option>
          </select>
          <label htmlFor="field-ledger-invoice-notes">
            Ledger/Invoice Notes
          </label>
          <textarea
            id="field-ledger-invoice-notes"
            placeholder="Agreement reference and scope of service"
            value={formData.notes}
            onChange={(e) => handleChange("notes", e.target.value)}
          />
          <div className="crud-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading || submitting}
            >
              {loading
                ? "Loading..."
                : submitting
                  ? isEditMode
                    ? "Updating..."
                    : "Creating..."
                  : isEditMode
                    ? "Save fee"
                    : "Set notice fee"}
            </button>
          </div>
        </form>
      </article>
    </AdminPortalLayout>
  );
};

export default AdminPaymentsCreatePage;
