import { Link } from "react-router-dom";
export default function ProfessionalNotice() {
  return (
    <aside
      className="professional-notice"
      aria-label="Mandatory professional review"
    >
      <strong>Advocate vetting is mandatory.</strong> The assigned advocate checks each draft, makes corrections and approves it before signature and issue.{" "}
      <Link to="/compliance">Review policy</Link>
    </aside>
  );
}
