export default function SupportDeskLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading support desk">
      <div className="skeleton h-8 w-52" />
      <div className="skeleton h-4 w-80" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="skeleton h-28 rounded-2xl" />
        ))}
      </div>
      <div className="skeleton h-64 rounded-2xl" />
    </div>
  );
}
