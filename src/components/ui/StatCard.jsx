export default function StatCard({ label, value, accent, icon: Icon }) {
  return (
    <div className="card p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-muted">{label}</p>
        {Icon && <Icon className={`h-4 w-4 ${accent || "text-muted"}`} />}
      </div>
      <p className={`mt-3 font-mono-num text-3xl font-semibold tracking-tight ${accent || "text-ink"}`}>{value}</p>
    </div>
  );
}
