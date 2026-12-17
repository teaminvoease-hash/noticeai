import { Link } from "react-router-dom";
import { CaretDown } from "@phosphor-icons/react";
import type { Role } from "@/types/platform";

const guides: Record<Role, [string, string, string][]> = {
  client: [
    [
      "Confirm authority",
      "Add business details and upload the authority letter for approval.",
      "/client-profile",
    ],
    [
      "Prepare recipients",
      "Import an Excel sheet, check errors and select the recipients to include.",
      "/client-defaulters",
    ],
    [
      "Request & pay",
      "Review each request, submit the batch and check all fees before paying.",
      "/client-batches",
    ],
    [
      "Support review",
      "Supply requested documents. The advocate checks each matter and signs individually.",
      "/client-documents",
    ],
    [
      "Track delivery",
      "Follow dispatch, returns and delivery evidence for each notice.",
      "/client-delivery-tracking",
    ],
  ],
  admin: [
    [
      "Verify accounts",
      "Check the client’s authority letter and verify advocate credentials.",
      "/admin-credential-checks",
    ],
    [
      "Check fees",
      "Confirm the approved fee per client and reconcile each payment reference.",
      "/admin-payments",
    ],
    [
      "Assign matters",
      "After payment, assign each matter to a verified advocate for independent review.",
      "/admin-notices",
    ],
    [
      "Monitor review",
      "Follow requests for evidence and wait for the advocate’s signed file.",
      "/admin-documents",
    ],
    [
      "Record service",
      "Open the signed matter to record dispatch, tracking and proof of delivery or return.",
      "/admin-operations",
    ],
  ],
  lawyer: [
    [
      "Check credentials",
      "Keep your enrolment and practice details up to date for verification.",
      "/lawyer-profile",
    ],
    [
      "Review assignment",
      "Check authority, conflicts, scope and instructions. Flag any conflict before acting.",
      "/lawyer-assigned-notices",
    ],
    [
      "Check evidence",
      "Request missing documents and review client responses.",
      "/lawyer-document-requests-display",
    ],
    [
      "Vet each draft",
      "Record relevant states or UTs, local requirements, deadlines and service. Correct the draft before approval.",
      "/lawyer-assigned-notices",
    ],
    [
      "Sign & hand over",
      "Upload the signed final PDF in the matter. Administration records dispatch and delivery.",
      "/lawyer-signed-uploads",
    ],
  ],
};
export default function WorkflowGuide({
  role,
  expanded,
}: {
  role: Role;
  expanded: boolean;
}) {
  return (
    <details className="nx-guide" open={expanded}>
      <summary>
        <span>
          How{" "}
          {role === "admin"
            ? "administration"
            : role === "client"
              ? "a notice request"
              : "advocate review"}{" "}
          works
        </span>
        <CaretDown size={18} />
      </summary>
      <ol>
        {guides[role].map(([title, text, path], i) => (
          <li key={title}>
            <Link to={path}>
              <span>{i + 1}</span>
              <strong>{title}</strong>
              <small>{text}</small>
            </Link>
          </li>
        ))}
      </ol>
    </details>
  );
}
