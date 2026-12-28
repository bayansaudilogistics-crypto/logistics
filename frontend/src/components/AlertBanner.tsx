import { Link } from "react-router-dom";
import { useApp } from "../context";

/** Sticky "⚠ ACTION NEEDED" strip on the Sea & Air trackers. Click → Action Board. */
export default function AlertBanner({ mode }: { mode: "sea" | "air" }) {
  const { summary: s } = useApp();
  if (!s) return <div className="h-9 bg-slate-200" />;
  const parts: string[] =
    mode === "sea"
      ? [`${s.sea.bayan_overdue} Bayan overdue`, `${s.sea.demurrage_risk} demurrage risk`, `${s.sea.not_ready} not ready to pull out`, `${s.sea.empty_return} empty return overdue`]
      : [`${s.air.bayan_overdue} Bayan overdue`, `${s.air.storage_risk} storage risk`];
  const total = mode === "sea" ? Object.values(s.sea).reduce((a, b) => a + b, 0) : Object.values(s.air).reduce((a, b) => a + b, 0);
  return (
    <Link
      to="/action-board"
      className={`sticky top-[44px] z-20 mx-4 mt-2 md:top-0 flex items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold ${
        total
          ? "border border-slate-200 border-l-4 border-l-red-500 bg-red-50 text-red-700 hover:bg-red-100"
          : "border border-slate-200 border-l-4 border-l-emerald-600 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
      }`}
    >
      {total && (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3 2.5 20h19z" />
          <path d="M12 9v5M12 17v.01" />
        </svg>
      )}
      <span>{total ? "ACTION NEEDED → " : "NOTHING URGENT → "}{parts.join(" · ")} · <span className="underline">click → Action Board</span></span>
    </Link>
  );
}
