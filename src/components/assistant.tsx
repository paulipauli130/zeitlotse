/** Building blocks shared by the setup assistants. */
export function Choice({ name, checked, onChange, title, disabled, children }: { name: string; checked: boolean; onChange: () => void; title: string; disabled?: boolean; children: React.ReactNode }) {
  return (
    <label className={"zeit-kind-tile zeit-kind-school " + (disabled ? "opacity-50" : "")}>
      <input type="radio" name={name} checked={checked} disabled={disabled} onChange={onChange} />
      <span><strong>{title}</strong><small>{children}</small></span>
    </label>
  );
}

export function Progress({ step, count }: { step: number; count: number }) {
  return (
    <div className="mt-4">
      <p className="text-sm text-[var(--muted)]">Schritt {step} von {count}</p>
      <div className="mt-2 flex gap-1" aria-hidden="true">{Array.from({ length: count }, (_, index) => <span key={index} className={"h-1.5 flex-1 rounded-full " + (index < step ? "bg-[var(--brand)]" : "bg-[var(--line)]")} />)}</div>
    </div>
  );
}

export type SummaryRow = { name: string; text: string; step: number };

export function Summary({ rows, onEdit }: { rows: SummaryRow[]; onEdit: (step: number) => void }) {
  return (
    <dl className="mt-3 divide-y divide-[var(--line)] text-sm">
      {rows.map(({ name, text, step }) => (
        <div key={name} className="flex items-start justify-between gap-3 py-3">
          <div className="min-w-0"><dt className="font-bold">{name}</dt><dd className="mt-0.5 break-words text-[var(--muted)]">{text}</dd></div>
          <button type="button" aria-label={name + " ändern"} onClick={() => onEdit(step)} className="text-[var(--brand)] underline">Ändern</button>
        </div>
      ))}
    </dl>
  );
}

export const ErrorBox = ({ children }: { children: React.ReactNode }) => <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{children}</p>;
