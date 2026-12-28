import { ReactNode, useEffect, useRef, useState } from "react";
import { fmtDate } from "../lib";
import Select from "./Select";

export interface Opt { value: string; label: string }
export type CellType = "text" | "select" | "date" | "number";

interface Props {
  value: string | number | null | undefined;      // raw value (what the editor starts with)
  display?: ReactNode;                            // what to show when not editing (defaults to value / formatted date)
  type?: CellType;
  options?: Opt[];
  onSave: (v: string | null) => Promise<void> | void;
  readOnly?: boolean;
  className?: string;
  title?: string;
  placeholder?: string;
  allowCustom?: boolean;
  onCreate?: (label: string) => Promise<string | null>;
  customLabel?: string;
  customPlaceholder?: string;
  clearLabel?: string;
  allowClear?: boolean;
}

/** Click-to-edit cell. Enter / blur / selection commits, Escape cancels. A failed save simply leaves the old value showing. */
export default function EditCell({ value, display, type = "text", options, onSave, readOnly, className = "", title, placeholder, allowCustom, onCreate, customLabel, customPlaceholder, clearLabel, allowClear }: Props) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement & HTMLSelectElement>(null);
  const raw = value === null || value === undefined ? "" : String(value);
  useEffect(() => { if (editing) ref.current?.focus(); }, [editing]);

  async function commit(next: string) {
    setEditing(false);
    const v = next.trim() === "" ? null : next.trim();
    if ((v ?? "") === raw) return;
    setBusy(true);
    try { await onSave(v); } finally { setBusy(false); }
  }

  const shown = display ?? (type === "date" ? fmtDate(raw) : type === "select" ? options?.find((o) => o.value === raw)?.label ?? raw : raw);

  const isSelect = type === "select" && !readOnly;
  const empty = shown === "" || shown === null || shown === undefined;

  if (readOnly || !editing) {
    return (
      <div
        title={title}
        onClick={readOnly ? undefined : () => setEditing(true)}
        className={`min-h-[26px] px-2 py-1 ${isSelect ? "flex items-center justify-between gap-1" : "truncate"} ${readOnly ? "" : isSelect ? "cursor-pointer hover:bg-sky-50" : "cursor-text hover:bg-sky-50"} ${busy ? "opacity-50" : ""} ${className}`}
      >
        {isSelect ? <span className="min-w-0 flex-1 truncate">{empty ? <span className="text-slate-300">{placeholder ?? "·"}</span> : shown}</span>
          : empty ? <span className="text-slate-300">{placeholder ?? "·"}</span> : shown}
        {isSelect && (
          <svg aria-hidden="true" viewBox="0 0 10 6" width="9" height="6" className="shrink-0 text-slate-500">
            <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </div>
    );
  }

  const common = "w-full min-w-[80px] border-2 border-navy-700 bg-white px-1 py-0.5 text-[13px] outline-none";
  if (type === "select")
    return <Select openOnMount value={raw} options={options ?? []} onChange={(v) => commit(v)} onClose={() => setEditing(false)}
      allowCustom={allowCustom} onCreate={onCreate} customLabel={customLabel} customPlaceholder={customPlaceholder} clearLabel={clearLabel}
      allowClear={allowClear}
      className="min-w-[80px] border-2 border-navy-700" />;
  if (type === "date")
    return <input ref={ref} type="date" className={common} defaultValue={raw} onChange={(e) => commit(e.target.value)} onBlur={() => setEditing(false)} onKeyDown={(e) => e.key === "Escape" && setEditing(false)} />;
  return (
    <input
      ref={ref} type={type === "number" ? "number" : "text"} step="any" className={common} defaultValue={raw}
      onBlur={(e) => commit(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter") commit((e.target as HTMLInputElement).value); if (e.key === "Escape") setEditing(false); }}
    />
  );
}
