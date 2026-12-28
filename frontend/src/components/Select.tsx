import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface SelectOpt { value: string; label: string }

interface Props {
  value: string;
  options: SelectOpt[];
  onChange: (v: string) => void;
  emptyLabel?: string | null;      // label of the blank choice; null hides it
  openOnMount?: boolean;           // grid cells open straight away
  onClose?: () => void;
  className?: string;
  fullWidth?: boolean;
  allowCustom?: boolean;
  onCreate?: (label: string) => Promise<string | null>;
  customLabel?: string;
  customPlaceholder?: string;
  clearLabel?: string;
  allowClear?: boolean;
  onClear?: () => void;
}

/** App-wide dropdown. Replaces the native <select> so hover, selection colour and font match the app. */
export default function Select({ value, options, onChange, emptyLabel = null, openOnMount, onClose, className = "", fullWidth = true, allowCustom = false, onCreate, customLabel = "Add new option...", customPlaceholder = "Enter new option...", clearLabel = "Clear selected", allowClear = true, onClear }: Props) {
  const all = useMemo<SelectOpt[]>(() => (emptyLabel === null ? options : [{ value: "", label: emptyLabel }, ...options]), [options, emptyLabel]);
  const [open, setOpen] = useState(!!openOnMount);
  const [active, setActive] = useState(() => Math.max(0, all.findIndex((o) => o.value === value)));
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxH: number } | null>(null);
  const [adding, setAdding] = useState(false);
  const [custom, setCustom] = useState("");
  const [creating, setCreating] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const customInput = useRef<HTMLInputElement>(null);

  const close = () => { setOpen(false); onClose?.(); };
  const pick = (v: string) => { setOpen(false); onChange(v); onClose?.(); };
  const clear = () => {
    setOpen(false);
    if (onClear) onClear(); else onChange("");
    onClose?.();
  };

  useEffect(() => { if (openOnMount) btn.current?.focus(); }, [openOnMount]);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 8, above = r.top - 8;
    const wanted = Math.min(260, all.length * 32 + 8);
    const up = below < wanted && above > below;
    const maxH = Math.max(120, Math.min(260, up ? above : below));
    setPos({ left: r.left, width: r.width, maxH, top: up ? Math.max(8, r.top - Math.min(wanted, maxH) - 2) : r.bottom + 2 });
    setActive(Math.max(0, all.findIndex((o) => o.value === value)));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!list.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) close(); };
    const move = (e: Event) => { if (!list.current?.contains(e.target as Node)) close(); };
    document.addEventListener("mousedown", away);
    window.addEventListener("scroll", move, true);
    window.addEventListener("resize", close);
    return () => { document.removeEventListener("mousedown", away); window.removeEventListener("scroll", move, true); window.removeEventListener("resize", close); };
  }); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" }); }, [active, open, pos]);
  useEffect(() => { if (adding) customInput.current?.focus(); }, [adding]);

  async function createCustom() {
    const label = custom.trim();
    if (!label || !onCreate || creating) return;
    setCreating(true);
    try {
      const createdValue = await onCreate(label);
      if (createdValue) {
        setAdding(false);
        setCustom("");
        pick(createdValue);
      }
    } finally {
      setCreating(false);
    }
  }

  function onKey(e: React.KeyboardEvent) {
    if (!open) { if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); setOpen(true); } return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(all.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(all[active].value); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "Tab") close();
    else if (e.key.length === 1) { const i = all.findIndex((o, k) => k > active && o.label.toLowerCase().startsWith(e.key.toLowerCase())); const j = i >= 0 ? i : all.findIndex((o) => o.label.toLowerCase().startsWith(e.key.toLowerCase())); if (j >= 0) setActive(j); }
  }

  const current = options.find((o) => o.value === value);
  return (
    <>
      <button
        ref={btn} type="button" aria-haspopup="listbox" aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))} onKeyDown={onKey}
        className={`flex items-center justify-between gap-2 rounded-md border bg-white px-2 py-1 text-left text-[13px] text-slate-800 outline-none transition-shadow ${fullWidth ? "w-full" : ""} ${open ? "border-navy-800 ring-2 ring-navy-700/20" : "border-slate-300 hover:border-navy-700"} ${className}`}
      >
        <span className={`min-w-0 flex-1 truncate ${current ? "" : "text-slate-400"}`}>{current ? current.label : emptyLabel ?? ""}</span>
        <svg aria-hidden="true" viewBox="0 0 10 6" width="10" height="6" className={`shrink-0 text-navy-800 transition-transform ${open ? "rotate-180" : ""}`}>
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && pos && createPortal(
        <div
          ref={list} role="listbox"
          style={{ position: "fixed", left: pos.left, top: pos.top, minWidth: Math.max(pos.width, 120), maxHeight: pos.maxH, zIndex: 100 }}
          className="overflow-auto rounded-lg border border-slate-300 bg-white py-1 font-sans text-[13px] shadow-xl"
        >
          {all.map((o, i) => {
            const sel = o.value === value, act = i === active;
            return (
              <div
                key={o.value + "|" + i} data-i={i} role="option" aria-selected={sel}
                onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o.value)}
                className={`mx-1 cursor-pointer whitespace-nowrap rounded px-2.5 py-1.5 ${sel ? "bg-navy-800 font-semibold text-white" : act ? "bg-sky-100 text-navy-800" : o.value === "" ? "text-slate-400" : "text-slate-700"} ${sel && act ? "bg-navy-700" : ""}`}
              >{o.label}</div>
            );
          })}
          {allowClear && (
            <div
              onMouseDown={(e) => e.preventDefault()}
              onClick={clear}
              className="mx-1 mt-1 cursor-pointer rounded border-t border-slate-200 px-2.5 py-1.5 font-semibold text-red-600 hover:bg-red-50"
            >× {clearLabel}</div>
          )}
          {allowCustom && onCreate && (
            <div className="mx-1 mt-1 border-t border-slate-200 pt-1">
              {adding ? (
                <div className="flex gap-1 px-1 py-1" onMouseDown={(e) => e.preventDefault()}>
                  <input
                    ref={customInput}
                    className="min-w-0 flex-1 rounded border border-navy-700 px-2 py-1 outline-none"
                    placeholder={customPlaceholder}
                    value={custom}
                    onChange={(e) => setCustom(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void createCustom();
                      if (e.key === "Escape") { setAdding(false); setCustom(""); }
                    }}
                  />
                  <button type="button" disabled={!custom.trim() || creating} onClick={() => void createCustom()} className="rounded bg-navy-800 px-2 text-white disabled:opacity-50">Add</button>
                </div>
              ) : (
                <div
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setAdding(true)}
                  className="cursor-pointer rounded px-2.5 py-1.5 font-semibold text-navy-700 hover:bg-sky-100"
                >＋ {customLabel}</div>
              )}
            </div>
          )}
        </div>, document.body)}
    </>
  );
}
