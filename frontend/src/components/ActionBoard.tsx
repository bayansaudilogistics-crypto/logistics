import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { fmtDate } from "../lib";
import type { ActionBoardData } from "../types";
import Select from "./Select";

const link = (mode: string, id: string) => `/${mode === "Air" ? "air" : "sea"}?focus=${encodeURIComponent(id)}`;
const dot = (sev: string) => <span className={`mr-1 inline-block h-2.5 w-2.5 rounded-full ${sev === "red" ? "bg-red-600" : "bg-amber-400"}`} />;
const TZ = "Asia/Riyadh";

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t); }, []);
  const f = (locale: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: TZ, ...o }).format(now);
  return (
    <div className="card w-full max-w-xs bg-navy-900 p-3 text-center font-[Lora] text-white">
      <div className="font-[Oswald] text-xs font-bold tracking-widest text-sky-300">{f("en-GB", { weekday: "long" }).toUpperCase()}</div>
      <div className="font-[Oswald] text-3xl font-black leading-none">{f("en-GB", { day: "2-digit" })}</div>
      <div className="font-[Lora] text-sm">{f("en-GB", { month: "long", year: "numeric" })}</div>
      <div className="my-2 border-t border-white/20" />
      <div className="font-[Oswald] text-[10px] tracking-widest text-sky-300">—— HIJRI · UMM AL-QURA ——</div>
      <div className="font-[Lora] text-sm font-semibold">{f("en-u-ca-islamic-umalqura", { day: "2-digit", month: "long", year: "numeric" })}</div>
      <div className="my-2 border-t border-white/20" />
      <div className="flex items-center justify-center gap-2 text-lg font-bold">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
        <span className="font-[Oswald]">{f("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}</span>
        <span className="font-[Lora] text-xs font-normal text-sky-300">· Riyadh</span>
      </div>
    </div>
  );
}

export default function ActionBoard() {
  const [d, setD] = useState<ActionBoardData | null>(null);
  const [kpi, setKpi] = useState<string | null>(null);
  const [stage, setStage] = useState("all");
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const load = useCallback(() => api.get<ActionBoardData>("/api/action-board").then(setD), []);
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);
  // template default: every status ticked except the plain "Pre-alert Email Sent"
  useEffect(() => { if (d && !Object.keys(ticks).length) setTicks(Object.fromEntries(d.prealert.map((p) => [p.status, p.status !== "Pre-alert Email Sent"]))); }, [d, ticks]);

  const activeKpi = d?.kpis.find((k) => k.key === kpi);
  const actions = useMemo(() => {
    if (!d) return [];
    if (!activeKpi) return d.actions;
    const ids = new Set(activeKpi.items.map((i) => `${i.mode}:${i.identifier}`));
    return d.actions.filter((a) => ids.has(`${a.mode}:${a.identifier}`));
  }, [d, activeKpi]);
  const shown = activeKpi ? actions : actions.slice(0, 15);

  const stageRows = useMemo(() => (d?.stage_items ?? []).filter((s) => stage === "all" || String(s.stage) === stage), [d, stage]);
  const pickedN = Object.values(ticks).filter(Boolean).length;
  const docs = useMemo(() => (d?.docs_pending ?? []).filter((r) => pickedN === 0 || ticks[r.status]), [d, ticks, pickedN]);
  if (!d) return <div className="p-6 text-slate-500">Loading…</div>;

  const etaCls = (days: number | null) => days === null ? "" : days <= 0 ? "text-red-700 font-bold" : days <= 2 ? "text-amber-700 font-bold" : "";

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-extrabold text-navy-800">PIVOT SHIPPING · Action Board <span className="text-sm font-normal text-slate-500">· today's work</span></h1>
          <div className={`mt-2 flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm font-semibold ${d.kpis.some((k) => k.count) ? "border-l-4 border-l-red-500 bg-red-50 text-red-700" : "border-emerald-600 bg-emerald-600 text-white"}`}>
            {d.kpis.some((k) => k.count) && (
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3 2.5 20h19z" />
                <path d="M12 9v5M12 17v.01" />
              </svg>
            )}
            <span>{d.headline.replace(/^🚨\s*/, "")}</span>
          </div>
          <div className={`mt-2 rounded-md border px-3 py-1.5 text-sm ${d.health.ok ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-amber-300 bg-amber-50 text-amber-900"}`}>{d.health.message}</div>
        </div>
        <Clock />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        {d.kpis.map((k) => (
          <button key={k.key} onClick={() => setKpi(kpi === k.key ? null : k.key)}
            className={`card p-3 text-left transition hover:shadow-md ${kpi === k.key ? "ring-2 ring-navy-700" : ""} ${k.count && k.key !== "recently_manifested" ? "border-red-300" : ""}`}>
            <div className="text-[11px] font-bold leading-tight text-slate-600">{k.title}</div>
            <div className={`text-3xl font-black ${k.count ? (k.key === "recently_manifested" ? "text-sky-700" : "text-red-600") : "text-emerald-600"}`}>{k.count}</div>
            <div className="text-[10px] leading-tight text-slate-400">{k.subtitle}</div>
            {k.items.length > 0 && <div className="mt-1 break-all text-[11px] text-slate-600">{k.items.slice(0, 4).map((i) => <span key={i.identifier} className={`mr-1 ${i.red ? "font-bold text-red-600" : ""}`}>{i.mode === "Air" ? "✈ " : ""}{i.identifier}</span>)}{k.items.length > 4 && "…"}</div>}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="card overflow-hidden lg:col-span-3">
          <div className="flex items-center justify-between border-b px-3 py-2"><h2 className="section-title">Action needed {activeKpi && <>· filtered: {activeKpi.title}</>}</h2>{activeKpi && <button className="text-xs text-sky-700 underline" onClick={() => setKpi(null)}>clear filter</button>}</div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500"><tr><th className="px-3 py-1">BL / AWB No.</th><th>Consignee</th><th>Sales</th><th>Mode</th><th>Main issue</th></tr></thead>
            <tbody>
              {shown.map((a) => (
                <tr key={a.mode + a.identifier} className={`border-t ${a.severity === "red" ? "bg-red-50" : "bg-amber-50"}`}>
                  <td className="px-3 py-1.5 font-mono font-semibold"><Link className="text-sky-800 underline" to={link(a.mode, a.identifier)}>{a.identifier}</Link></td>
                  <td>{a.consignee}</td><td className="text-slate-500">{a.sales_person}</td><td>{a.mode}</td>
                  <td>{dot(a.severity)}{a.issue}{a.more > 0 && <span className="text-slate-500"> (+{a.more} more)</span>}</td>
                </tr>))}
              {shown.length === 0 && <tr><td colSpan={5} className="p-4 text-center text-slate-400">No actions needed – all clear ✓</td></tr>}
            </tbody>
          </table>
          {!activeKpi && actions.length > 15 && <div className="border-t px-3 py-1 text-xs text-slate-500">Showing 15 of {actions.length} (red first) – the rest are marked in the Sea / Air Tracker.</div>}
        </section>

        <section className="card overflow-hidden lg:col-span-2">
          <div className="border-b px-3 py-2"><h2 className="section-title">Clearance stages · Sea BLs from Bayan to empty return</h2></div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500"><tr><th className="px-3 py-1">Stage</th><th>BLs</th><th>What it means</th></tr></thead>
            <tbody>{d.stages.map((s) => <tr key={s.stage} className="border-t"><td className="px-3 py-1.5 font-semibold">{s.name}</td><td className="font-bold">{s.count}</td><td className="text-xs text-slate-500">{s.meaning}</td></tr>)}</tbody>
          </table>
          <div className="flex items-center gap-2 border-t bg-slate-50 px-3 py-2 text-sm"><b>Show ▸</b>
            <Select fullWidth={false} className="min-w-[170px]" emptyLabel={null} value={stage} onChange={setStage}
              onClear={() => setStage("all")} clearLabel="Reset to All stages"
              options={[{ value: "all", label: "All stages" }, ...d.stages.map((s) => ({ value: String(s.stage), label: s.name }))]} /></div>
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase text-slate-500"><tr><th className="px-3 py-1">BL No.</th><th>Consignee</th><th>Days</th><th>Stage</th><th>Pending / next step</th></tr></thead>
            <tbody>
              {stageRows.slice(0, 9).map((s) => <tr key={s.identifier} className="border-t"><td className="px-3 py-1 font-mono"><Link className="text-sky-800 underline" to={link("Sea", s.identifier)}>{s.identifier}</Link></td><td>{s.consignee}</td><td>{s.days ?? ""}</td><td>{s.stage_name}</td><td className="text-xs">{s.pending}</td></tr>)}
              {stageRows.length === 0 && <tr><td colSpan={5} className="p-3 text-center text-slate-400">Nothing in this stage</td></tr>}
            </tbody>
          </table>
          {stageRows.length > 9 && <div className="border-t px-3 py-1 text-xs text-slate-500">Showing 9 of {stageRows.length} – pick one stage to see the rest.</div>}
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="card overflow-hidden lg:col-span-2">
          <div className="border-b px-3 py-2"><h2 className="section-title">Pre-alert status · open Sea BLs & Air AWBs</h2></div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500"><tr><th className="px-3 py-1">Pre-alert Status</th><th>Sea</th><th>Air</th><th>Total</th><th>Show ✓</th></tr></thead>
            <tbody>
              {d.prealert.map((p) => (
                <tr key={p.status} className="border-t" title={p.meaning}>
                  <td className="px-3 py-1.5">{p.status}<div className="text-[10px] text-slate-400">{p.meaning}</div></td><td>{p.sea}</td><td>{p.air}</td><td className="font-bold">{p.total}</td>
                  <td><input type="checkbox" checked={!!ticks[p.status]} onChange={(e) => setTicks((t) => ({ ...t, [p.status]: e.target.checked }))} /></td>
                </tr>))}
              <tr className="border-t bg-slate-50 font-bold"><td className="px-3 py-1">Total open</td><td>{d.prealert.reduce((a, p) => a + p.sea, 0)}</td><td>{d.prealert.reduce((a, p) => a + p.air, 0)}</td><td>{d.prealert.reduce((a, p) => a + p.total, 0)}</td><td /></tr>
            </tbody>
          </table>
          <div className="border-t px-3 py-1 text-xs text-slate-500">Counts open jobs only (Sea not Closed, Air not Delivered).</div>
        </section>

        <section className="card overflow-hidden lg:col-span-3">
          <div className="border-b px-3 py-2"><h2 className="section-title">Docs pending · no Bayan yet, nearest ETA first</h2>
            <div className="text-xs text-slate-500">Filter ◂ {pickedN === 0 ? "Nothing ticked – showing all" : pickedN === d.prealert.length ? "All statuses" : d.prealert.filter((p) => ticks[p.status]).map((p) => p.status).join(" + ")}</div></div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500"><tr><th className="px-3 py-1">BL / AWB No.</th><th>Consignee</th><th>Days</th><th>ETA</th><th>Mode</th><th>Pre-alert status</th></tr></thead>
            <tbody>
              {docs.slice(0, 9).map((r) => (
                <tr key={r.mode + r.identifier} className="border-t">
                  <td className="px-3 py-1.5 font-mono"><Link className="text-sky-800 underline" to={link(r.mode, r.identifier)}>{r.identifier}</Link></td>
                  <td>{r.consignee}</td><td className={etaCls(r.days)}>{r.days ?? ""}</td><td>{fmtDate(r.eta)}</td><td>{r.mode}</td><td className="text-xs">{r.status}</td>
                </tr>))}
              {docs.length === 0 && <tr><td colSpan={6} className="p-4 text-center text-slate-400">Nothing pending ✓</td></tr>}
            </tbody>
          </table>
          <div className="border-t px-3 py-1 text-xs text-slate-500">Shipments with no Bayan yet · tick ✓ statuses on the left to filter · red = ETA reached, amber = within 2 days · up to 9 shown{docs.length > 9 ? ` (showing 9 of ${docs.length})` : ""}</div>
        </section>
      </div>
    </div>
  );
}
