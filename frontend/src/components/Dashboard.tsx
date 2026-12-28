import { ReactNode, useEffect, useState } from "react";
import { api } from "../api";
import type { DashboardData } from "../types";

type TileTone = "blue" | "red" | "amber" | "emerald" | "neutral";
const TILE_STYLE: Record<TileTone, { badge: string; number: string; dot: string; icon: "circle" | "alert" | "dot" | "check" }> = {
  blue: { badge: "bg-[#EFF6FF] text-[#1D4ED8]", number: "text-[#1D4ED8]", dot: "bg-[#1D4ED8]", icon: "dot" },
  red: { badge: "bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626]", number: "text-[#DC2626]", dot: "bg-[#DC2626]", icon: "alert" },
  amber: { badge: "bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309]", number: "text-[#B45309]", dot: "bg-[#D97706]", icon: "dot" },
  emerald: { badge: "bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857]", number: "text-[#047857]", dot: "bg-[#059669]", icon: "check" },
  neutral: { badge: "bg-slate-100 text-slate-700", number: "text-slate-800", dot: "bg-slate-500", icon: "circle" },
};
const Tile = ({ label, value, tone = "blue", badge = "Active" }: { label: string; value: ReactNode; tone?: TileTone; badge?: string }) => (
  <div className="relative min-h-[112px] rounded-[10px] border border-[#E2E8F0] bg-white px-[18px] py-4">
    <div className="flex items-start justify-between gap-2">
      <div className="min-h-[34px] flex-1 text-[11px] font-semibold leading-tight text-slate-600">{label}</div>
      <div className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[9px] font-bold ${TILE_STYLE[tone].badge}`}>
        {tone === "red" ? (
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 2.5 20h19z" /><path d="M12 9v5M12 17v.01" /></svg>
        ) : tone === "emerald" ? (
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6" /></svg>
        ) : <span className={`h-1.5 w-1.5 rounded-full ${TILE_STYLE[tone].dot}`} />}
        {badge}
      </div>
    </div>
    <div className={`mt-3 w-full text-center text-[30px] font-black leading-none tabular-nums ${TILE_STYLE[tone].number}`}>{value}</div>
  </div>
);
const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="overflow-hidden rounded-md border border-slate-200 bg-white">
    <h2 className="bg-[#1E293B] px-3 py-2 text-[12px] font-bold uppercase tracking-[0.05em] text-white">{title}</h2>
    <div className="grid grid-cols-2 gap-2 p-2 md:grid-cols-3 xl:grid-cols-6">{children}</div>
  </section>
);

export default function Dashboard() {
  const [d, setD] = useState<DashboardData | null>(null);
  useEffect(() => { const l = () => api.get<DashboardData>("/api/dashboard").then(setD); l(); const t = setInterval(l, 60_000); return () => clearInterval(t); }, []);
  if (!d) return <div className="p-6 text-slate-500">Loading…</div>;
  const s = d.sea, a = d.air;
  return (
    <div className="min-h-full bg-[#F8FAFC]">
      <div className="flex items-center justify-between bg-[#0B192C] px-5 py-3 text-white">
        <h1 className="text-sm font-bold">PIVOT SHIPPING | Import Clearance Dashboard</h1>
        <div className="font-semibold" dir="rtl">محطات الشحن والتخليص</div>
      </div>
      <div className="mx-auto max-w-[1500px] space-y-3 p-4 pb-10">
      <div className="flex items-center justify-between text-sm">
        <div className="font-semibold text-slate-600">As of {d.as_of}</div>
      </div>
      <div className="border-l-[3px] border-[#CA8A04] border border-[#FDE68A] rounded-md bg-[#FEF9C3] px-3 py-2 text-[11px] font-semibold text-slate-700">
        Key figures &amp; reports – updates automatically · Today&apos;s alerts &amp; to-do list see the Action Board tab
      </div>
      <Section title="Sea shipments – key figures">
        <Tile label="Total BLs" value={s.total_bls} tone="blue" badge="Active" /><Tile label="Total Containers" value={s.total_containers} tone="blue" badge="Active" /><Tile label="Active BLs (not closed)" value={s.active_bls} tone="blue" badge="Active" />
        <Tile label="In Transit" value={s.in_transit} tone="blue" badge="Active" /><Tile label="Arriving Today | Next 7 Days" value={`${s.arriving_today} | ${s.arriving_7d}`} tone="blue" badge="Active" /><Tile label="Overdue (Arrived, D/O Pending)" value={s.arrived_do_pending} tone={s.arrived_do_pending ? "red" : "emerald"} badge={s.arrived_do_pending ? "Overdue" : "Cleared"} />
        <Tile label="Under Clearance (D/O to Duty Paid)" value={s.under_clearance} tone="amber" badge="Pending" /><Tile label="Port Charges Paid – Awaiting Pullout" value={s.port_charges_paid} tone="amber" badge="Pending" /><Tile label="Closed BLs" value={s.closed_bls} tone="emerald" badge="Completed" />
        <Tile label="Ready for Pullout (BLs)" value={s.ready_for_pullout} tone="emerald" badge="Ready" /><Tile label="Empties Pending Return" value={s.empties_pending} tone="amber" badge="Awaiting" /><Tile label="All Paid – D/O Not Linked" value={s.all_paid_do_not_linked} tone="emerald" badge="Cleared" />
        <Tile label="Pending Update (no ETA / step)" value={s.pending_update} tone="amber" badge="Pending" /><Tile label="Container Nos. TBA" value={s.tba_containers} tone="amber" badge="Awaiting" /><Tile label="Action Needed (BLs)" value={s.action_needed} tone={s.action_needed ? "red" : "emerald"} badge={s.action_needed ? "Action Needed" : "Cleared"} />
        <Tile label="Docs Awaited from Consignee" value={s.docs_awaited} tone="amber" badge="Pending" /><Tile label="Customs Hold / Inspection" value={s.customs_hold} tone="emerald" badge="Cleared" /><Tile label="Detention Running" value={s.detention_running} tone="emerald" badge="Ready" />
        <Tile label="Bayan Overdue (ETA passed, no Bayan)" value={s.bayan_overdue} tone={s.bayan_overdue ? "red" : "emerald"} badge={s.bayan_overdue ? "Overdue" : "Cleared"} /><Tile label="Demurrage Risk (3+ days since ETA)" value={s.demurrage_risk} tone={s.demurrage_risk ? "red" : "emerald"} badge={s.demurrage_risk ? "Demurrage" : "Cleared"} /><Tile label="Not Ready for Pullout (4+ days after Bayan)" value={s.not_ready} tone="emerald" badge="Cleared" />
      </Section>
      <Section title="Air shipments">
        <Tile label="Total AWBs (open)" value={a.total_open} tone="blue" badge="Active" /><Tile label="In Transit | Arrived – Bayan Pending" value={`${a.in_transit} | ${a.arrived_bayan_pending}`} tone="blue" badge="Active" /><Tile label="Storage Risk (3+ days at airport)" value={a.storage_risk} tone={a.storage_risk ? "red" : "emerald"} badge={a.storage_risk ? "Risk" : "Cleared"} />
        <Tile label="Under Clearance (Bayan to GHA paid)" value={a.under_clearance} tone="amber" badge="Pending" /><Tile label="Ready at Loading Point" value={a.ready_at_loading_point} tone="emerald" badge="Ready" /><Tile label="Collected | Delivered" value={`${a.collected} | ${a.delivered}`} tone="emerald" badge="Completed" />
      </Section>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="card overflow-hidden"><div className="border-b bg-navy-800 px-3 py-1.5"><h2 className="text-[11px] font-bold uppercase tracking-wider text-white">By consignee (open jobs)</h2></div>
          <table className="w-full text-[12px]"><thead className="bg-slate-50 text-left text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-1">Consignee</th><th>Active BLs</th><th>Under Clearance</th><th>Pulled Out / Partial</th></tr></thead>
            <tbody>{d.by_consignee.map((r) => <tr key={r.consignee} className="border-t"><td className="px-3 py-1">{r.consignee}</td><td>{r.active_bls}</td><td>{r.under_clearance}</td><td>{r.pulled_out_partial}</td></tr>)}</tbody></table></section>
        <section className="card overflow-hidden"><div className="border-b bg-navy-800 px-3 py-1.5"><h2 className="text-[11px] font-bold uppercase tracking-wider text-white">By shipping line (open jobs)</h2></div>
          <table className="w-full text-[12px]"><thead className="bg-slate-50 text-left text-[10px] uppercase text-slate-500"><tr><th className="px-3 py-1">Shipping Line</th><th>Active BLs</th><th>Containers</th></tr></thead>
            <tbody>{d.by_shipping_line.map((r) => <tr key={r.shipping_line} className="border-t"><td className="px-3 py-1">{r.shipping_line}</td><td>{r.active_bls}</td><td>{r.containers}</td></tr>)}</tbody></table></section>
      </div>

      <section className="card overflow-hidden">
        <div className="border-b bg-[#1E293B] px-3 py-2">
          <h2 className="text-[12px] font-bold uppercase tracking-[0.05em] text-white">Sales person contribution</h2>
        </div>
        <div className="border-b border-slate-200 px-3 py-1.5 text-[12px] italic text-[#475569]">{d.sales_note}</div>
        <div className="grid gap-3 p-2 lg:grid-cols-[1fr_360px]">
          <table className="w-full text-[11px]"><thead className="bg-slate-50 text-left text-[10px] uppercase text-slate-500"><tr><th className="px-2 py-1">Sales Person</th><th>Total</th><th>Sea</th><th>Air</th><th>Share of Total</th><th>In Progress</th><th>Completed</th><th>% Completed</th></tr></thead>
            <tbody>{d.sales.map((r) => (
              <tr key={r.sales_person} className="border-t">
                <td className="px-2 py-1 font-semibold">{r.sales_person}</td><td>{r.total}</td><td>{r.sea}</td><td>{r.air}</td>
                <td><div className="flex items-center gap-2"><div className="h-2 flex-1 overflow-hidden rounded bg-slate-100"><div className="h-full bg-[#CA8A04]" style={{ width: `${Math.round(r.share * 100)}%` }} /></div><span className="w-9 text-right text-[10px] font-bold text-slate-600">{Math.round(r.share * 100)}%</span></div></td>
                <td>{r.in_progress}</td><td>{r.completed}</td><td>{Math.round(r.pct_completed * 100)}%</td>
              </tr>
            ))}</tbody></table>
          <div className="rounded border border-[#CBD5E1] p-2">
            <div className="mb-2 text-center text-[11px] font-bold text-slate-600">Shipments per sales person</div>
            <div className="relative space-y-3 border-b border-l border-slate-200 px-2 py-1">
              <div className="pointer-events-none absolute inset-y-0 left-1/4 border-l border-slate-200" />
              <div className="pointer-events-none absolute inset-y-0 left-1/2 border-l border-slate-200" />
              <div className="pointer-events-none absolute inset-y-0 left-3/4 border-l border-slate-200" />
              {d.sales.map((r) => {
                const max = Math.max(1, ...d.sales.map((x) => x.total));
                const inWidth = Math.round((r.in_progress / max) * 100);
                const doneWidth = Math.round((r.completed / max) * 100);
                return (
                  <div key={r.sales_person}>
                    <div className="mb-1 text-[9px] text-slate-600">{r.sales_person}</div>
                    <div className="flex h-5 overflow-hidden rounded-sm bg-slate-100">
                      <div className="h-full bg-[#C89B3C]" style={{ width: `${inWidth}%` }} />
                      <div className="h-full bg-[#1E293B]" style={{ width: `${doneWidth}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between px-1 pt-1 text-[9px] text-slate-500"><span>0</span><span>1</span><span>2</span><span>3</span><span>4</span></div>
            <div className="mt-2 flex justify-center gap-3 text-[9px] text-slate-500"><span><b className="mr-1 inline-block h-2 w-2 bg-[#C89B3C]" />In Progress</span><span><b className="mr-1 inline-block h-2 w-2 bg-[#1E293B]" />Completed</span></div>
          </div>
        </div>
      </section>
      </div>
    </div>
  );
}
