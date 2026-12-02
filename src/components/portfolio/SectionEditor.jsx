import { ArrowDown, ArrowUp, Eye, EyeOff, RefreshCw } from "lucide-react";

// Fontes de um item, sempre visíveis no editor (o rótulo diz de onde veio a informação).
export function SourceChips({ ids, sources }) {
  return (
    <ul className="mt-1.5 flex flex-wrap gap-1" aria-label="Fontes deste item">
      {ids.map((id) => {
        const s = sources.get(id);
        return (
          <li key={id} title={s ? JSON.stringify(s.snapshot).slice(0, 400) : "Fonte"} className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue">
            {s ? s.label : "Fonte"}
          </li>
        );
      })}
    </ul>
  );
}

// Um item editável: texto, fontes, ocultar e reordenar.
export function ItemEditor({ item, sources, onChange, onMove, index, total, readOnly, label }) {
  const hidden = Boolean(item.hidden);
  return (
    <div className={`rounded-xl border p-3 ${hidden ? "border-dashed border-line bg-cloud opacity-70" : "border-line-soft bg-white"}`}>
      <label className="sr-only" htmlFor={`${label}-${index}`}>{label} {index + 1}</label>
      <textarea id={`${label}-${index}`} value={item.text} readOnly={readOnly} maxLength={600} rows={Math.min(6, Math.max(2, Math.ceil(item.text.length / 90)))}
        onChange={(e) => onChange({ ...item, text: e.target.value })}
        className="w-full resize-y rounded-lg border border-line px-3 py-2 text-sm text-ink focus:border-blue focus:outline-none focus:ring-4 focus:ring-blue-50 read-only:bg-cloud" />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <SourceChips ids={item.sourceIds} sources={sources} />
        {!readOnly && (
          <div className="mt-1 flex items-center gap-1">
            {onMove && <button type="button" onClick={() => onMove(-1)} disabled={index === 0} aria-label={`Subir ${label} ${index + 1}`} className="rounded-md p-1.5 text-muted hover:bg-cloud hover:text-ink disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>}
            {onMove && <button type="button" onClick={() => onMove(1)} disabled={index === total - 1} aria-label={`Descer ${label} ${index + 1}`} className="rounded-md p-1.5 text-muted hover:bg-cloud hover:text-ink disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>}
            <button type="button" onClick={() => onChange({ ...item, hidden: !hidden })} aria-pressed={hidden} aria-label={hidden ? `Mostrar ${label} ${index + 1}` : `Ocultar ${label} ${index + 1}`} className="rounded-md p-1.5 text-muted hover:bg-cloud hover:text-ink">
              {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// Lista de itens com reordenação.
export function ItemList({ items, sources, onChange, readOnly, label }) {
  const move = (i, dir) => {
    const next = [...items];
    const [moved] = next.splice(i, 1);
    next.splice(i + dir, 0, moved);
    onChange(next);
  };
  if (!items.length) return <p className="text-sm text-muted">Nada nesta seção. Itens só aparecem quando há uma fonte que os comprove.</p>;
  return (
    <div className="space-y-2">
      {items.map((item, i) => (
        <ItemEditor key={i} item={item} index={i} total={items.length} sources={sources} readOnly={readOnly} label={label}
          onChange={(updated) => onChange(items.map((it, j) => (j === i ? updated : it)))}
          onMove={(dir) => move(i, dir)} />
      ))}
    </div>
  );
}

// Cabeçalho de seção com o botão de regenerar.
export function SectionHeader({ title, onRegenerate, regenerating, disabled }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-display text-lg font-semibold text-ink">{title}</h2>
      {onRegenerate && (
        <button type="button" onClick={onRegenerate} disabled={disabled || regenerating} className="btn-secondary btn-sm">
          <RefreshCw className={`h-4 w-4 ${regenerating ? "animate-spin" : ""}`} aria-hidden="true" /> {regenerating ? "Regenerando…" : "Regenerar seção"}
        </button>
      )}
    </div>
  );
}
