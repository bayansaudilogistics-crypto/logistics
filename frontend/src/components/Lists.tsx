import { useState } from "react";
import { api, ApiError } from "../api";
import { useApp } from "../context";
import type { Consignee } from "../types";
import EditCell from "./EditCell";

const LIST_LABELS: Record<string, string> = {
  shipping_line: "Shipping Line", bl_status: "BL Status", pre_alert_status: "Pre-alert Status", shipping_line_status: "Shipping Line Status",
  detention_extension: "Detention / Extension", port: "Port", fasah_status: "FASAH Status", empty_cntr_status: "Empty Cntr Status", trml: "TRML",
  mawani: "Mawani / Terminal Charges", delivery_location: "Delivery Location", airline: "Airline (Air)", airport: "Airport (Air)",
  fasah_status_air: "FASAH Status (Air)", gha: "GHA (Air)", gha_payment: "GHA Payment (Air)", cargo_status: "Cargo Status (Air)", do_status: "DO Status (Air)",
  closed_per_old_tracker: "Closed per old tracker",
};
const TABS = ["Consignees", "Dropdown lists", "Alert settings", "AWB prefixes"] as const;

export default function Lists() {
  const { lookups, reloadLookups, toast, bump } = useApp();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Consignees");
  const [list, setList] = useState("shipping_line");
  const [newVal, setNewVal] = useState("");
  const [nc, setNc] = useState<Record<string, string>>({});
  const [np, setNp] = useState<Record<string, string>>({});
  if (!lookups) return <div className="p-6 text-slate-500">Loading…</div>;

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); reloadLookups(); bump(); if (ok) toast(ok, "success"); } catch (e) { toast(e instanceof ApiError || e instanceof Error ? e.message : String(e), "error"); }
  };
  const saveCons = (c: Consignee, patch: Partial<Consignee>) => run(() => api.put(`/api/consignees/${c.id}`, { ...c, ...patch }));
  const cell = "border border-slate-200";

  return (
    <div className="mx-auto max-w-6xl space-y-3 p-4">
      <h1 className="text-lg font-extrabold text-navy-800">Lists <span className="text-sm font-normal text-slate-500">· dropdown options & master data – the trackers and dashboard read from here</span></h1>
      <div className="flex gap-1 border-b">{TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={`rounded-t px-4 py-2 text-sm font-semibold ${tab === t ? "bg-white text-navy-800 shadow-[0_1px_0_#fff]" : "text-slate-500 hover:text-slate-800"}`}>{t}</button>)}</div>

      {tab === "Consignees" && (
        <section className="card overflow-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500"><tr><th className="px-2 py-1">Consignee (EN)</th><th>Consignee (AR)</th><th>Importer No. (IMP)</th><th>Sales Person</th><th>Google Maps link</th><th>Action</th></tr></thead>
            <tbody>
              {lookups.consignees.map((c) => (
                <tr key={c.id}>
                  <td className={cell}><EditCell value={c.name_en} onSave={(v) => v ? saveCons(c, { name_en: v }) : undefined} /></td>
                  <td className={cell} dir="rtl"><EditCell value={c.name_ar} onSave={(v) => saveCons(c, { name_ar: v })} /></td>
                  <td className={cell}><EditCell value={c.importer_no} onSave={(v) => saveCons(c, { importer_no: v })} /></td>
                  <td className={cell}><EditCell value={c.sales_person} onSave={(v) => saveCons(c, { sales_person: v })} /></td>
                  <td className={cell}><EditCell value={(c as any).maps_url} onSave={(v) => saveCons(c, { maps_url: v } as any)} /></td>
                  <td className={cell}><button className="btn px-2 py-1 text-red-600" title={`Delete consignee ${c.name_en}`}
                    onClick={() => window.confirm(`Delete consignee "${c.name_en}"?`) && run(() => api.del(`/api/consignees/${c.id}`), "Consignee deleted")}>Delete</button></td>
                </tr>))}
              <tr className="bg-amber-50">
                {["name_en", "name_ar", "importer_no", "sales_person", "maps_url"].map((k) => (
                  <td key={k} className={cell}><input className="w-full bg-transparent px-2 py-1 outline-none" placeholder={k === "name_en" ? "＋ new consignee…" : ""} value={nc[k] ?? ""} onChange={(e) => setNc((p) => ({ ...p, [k]: e.target.value }))} /></td>))}
                <td className={cell}></td>
              </tr>
            </tbody>
          </table>
          <div className="flex items-center gap-3 border-t p-2"><button className="btn btn-primary" disabled={!nc.name_en?.trim()} onClick={() => run(() => api.post("/api/consignees", nc).then(() => setNc({})), "Consignee added")}>Add consignee</button>
            <span className="text-xs text-slate-500">The Importer No. and Sales Person feed the IMP No. column and the Dashboard sales table.</span></div>
        </section>
      )}

      {tab === "Dropdown lists" && (
        <div className="grid gap-3 md:grid-cols-[240px_1fr]">
          <div className="card max-h-[70vh] overflow-auto p-1">{Object.keys(LIST_LABELS).map((k) => (
            <button key={k} onClick={() => setList(k)} className={`block w-full rounded px-3 py-1.5 text-left text-sm ${list === k ? "bg-navy-800 text-white" : "hover:bg-slate-100"}`}>{LIST_LABELS[k]} <span className="opacity-60">({lookups.lists[k]?.length ?? 0})</span></button>))}</div>
          <div className="card p-3">
            <h2 className="section-title mb-2">{LIST_LABELS[list]}</h2>
            <div className="flex flex-wrap gap-2">{(lookups.lists[list] ?? []).map((v) => (
              <span key={v} className="inline-flex items-center gap-1 rounded-full bg-slate-100 pl-1 pr-2 text-sm">
                <EditCell value={v} className="rounded-full" onSave={(next) => next && next !== v
                  ? run(() => api.put(`/api/lists/${list}/${encodeURIComponent(v)}`, { value: next }), "Dropdown value updated")
                  : undefined} />
                <button className="text-slate-400 hover:text-red-600" title="Remove" aria-label={`Remove ${v}`}
                  onClick={() => run(() => api.del(`/api/lists/${list}/${encodeURIComponent(v)}`), "Dropdown value removed")}>✕</button></span>))}</div>
            <div className="mt-3 flex gap-2"><input className="flex-1 rounded border border-slate-300 px-2 py-1 text-sm" placeholder="Add a new value…" value={newVal} onChange={(e) => setNewVal(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && newVal.trim() && run(() => api.post(`/api/lists/${list}`, { value: newVal }).then(() => setNewVal("")))} />
              <button className="btn btn-primary" disabled={!newVal.trim()} onClick={() => run(() => api.post(`/api/lists/${list}`, { value: newVal }).then(() => setNewVal("")))}>Add</button></div>
            <p className="mt-2 text-xs text-slate-500">Removing a value only removes it from the dropdown – existing shipments keep what they have.</p>
          </div>
        </div>
      )}

      {tab === "Alert settings" && (
        <section className="card overflow-hidden">
          <table className="w-full text-sm"><thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500"><tr><th className="px-3 py-1">ALERT SETTINGS (days)</th><th className="w-32">Days</th></tr></thead>
            <tbody>{lookups.alert_settings.map((s) => (
              <tr key={s.key} className="border-t"><td className="px-3 py-2">{s.description}<div className="font-mono text-[10px] text-slate-400">{s.key}</div></td>
                <td className={cell}><EditCell type="number" value={s.value} className="font-bold" onSave={(v) => v !== null ? run(() => api.put(`/api/alert-settings/${s.key}`, { value: Number(v) }), "Saved – alerts recalculated") : undefined} /></td></tr>))}</tbody></table>
        </section>
      )}

      {tab === "AWB prefixes" && (
        <section className="card max-h-[70vh] overflow-auto">
          <table className="w-full text-sm"><thead className="sticky top-0 bg-slate-50 text-left text-[11px] uppercase text-slate-500"><tr><th className="px-3 py-1">AWB Prefix</th><th>Airline</th><th>Code</th><th>GHA (JED)</th><th>Action</th></tr></thead>
            <tbody>
              <tr className="bg-amber-50">{["prefix", "airline", "airline_code", "gha"].map((k) => <td key={k} className={cell}><input className="w-full bg-transparent px-2 py-1 outline-none" placeholder={k === "prefix" ? "＋ 999" : k} value={np[k] ?? ""} onChange={(e) => setNp((p) => ({ ...p, [k]: e.target.value }))} /></td>)}
                <td><button className="btn m-1" disabled={!np.prefix} onClick={() => run(() => api.post("/api/awb-prefixes", np).then(() => setNp({})), "Prefix saved")}>Save</button></td></tr>
              {lookups.awb_prefixes.map((p) => (
                <tr key={p.prefix} className="border-t">
                  <td className="px-3 py-1 font-mono">{p.prefix}</td>
                  <td className={cell}><EditCell value={p.airline} onSave={(v) => run(() => api.post("/api/awb-prefixes", { ...p, airline: v }), "AWB prefix updated")} /></td>
                  <td className={cell}><EditCell value={p.airline_code} onSave={(v) => run(() => api.post("/api/awb-prefixes", { ...p, airline_code: v }), "AWB prefix updated")} /></td>
                  <td className={cell}><EditCell value={p.gha} onSave={(v) => run(() => api.post("/api/awb-prefixes", { ...p, gha: v }), "AWB prefix updated")} /></td>
                  <td className={cell}><button className="btn px-2 py-1 text-red-600" title={`Delete AWB prefix ${p.prefix}`}
                    onClick={() => window.confirm(`Delete AWB prefix "${p.prefix}"?`) && run(() => api.del(`/api/awb-prefixes/${p.prefix}`), "AWB prefix deleted")}>Delete</button></td>
                </tr>))}
            </tbody></table>
        </section>
      )}
    </div>
  );
}
