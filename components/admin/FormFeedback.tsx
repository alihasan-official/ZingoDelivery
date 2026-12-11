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
      <p role="alert" className="alert alert-error mt-3">
        {error}
      </p>
    );
  }

  return (
    <p role="status" className="alert alert-success mt-3">
      {success}
    </p>
  );
}
