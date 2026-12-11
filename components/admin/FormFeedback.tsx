import { AlertCircle, CheckCircle2 } from "lucide-react";

export default function FormFeedback({
  error,
  success,
}: {
  error?: string | null;
  success?: string | null;
}) {
  if (!error && !success) {
    return null;
  }

  if (error) {
    return (
      <p role="alert" className="alert alert-error mt-3 items-start">
        <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>{error}</span>
      </p>
    );
  }

  return (
    <p role="status" className="alert alert-success mt-3 items-start">
      <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{success}</span>
    </p>
  );
}
