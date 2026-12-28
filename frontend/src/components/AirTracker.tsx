import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api";
import { useApp } from "../context";
import { GREEN, SEVERITY_ID, SEVERITY_ROW, statusBadge, toOptions } from "../lib";
import type { AirShipment, Consignee, UpdateResult } from "../types";
import AlertBanner from "./AlertBanner";
import Select from "./Select";
import EditCell, { CellType } from "./EditCell";
import Modal, { Field } from "./Modal";

interface Col { key: string; label: string; group: string; w: number; detail?: boolean; render: (a: AirShipment) => ReactNode }
const GROUP_STYLE: Record<string, string> = { "SHIPMENT INFO": "bg-amber-100", STATUS: "bg-slate-200", CUSTOMS: "bg-sky-100", "AIRPORT / GHA": "bg-emerald-100", DELIVERY: "bg-violet-100", REMARKS: "bg-slate-100", ALERT: "bg-red-100" };
const STICKY = ["jop", "consignee", "imp", "awb"];
const LEFT: Record<string, number> = { jop: 0, consignee: 70, imp: 240, awb: 320 };

export default function AirTracker() {
  const { lookups, reloadLookups, bump, toast } = useApp();
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<AirShipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [showClosed, setShowClosed] = useState(false);
  const [showInfo, setShowInfo] = useState(true);
  const [selId, setSelId] = useState<number | null>(null);
  const [flashId, setFlashId] = useState<number | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [editFor, setEditFor] = useState<AirShipment | null>(null);
  const triedClosed = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await api.get<AirShipment[]>(`/api/air?include_closed=${showClosed}`)); } finally { setLoading(false); }
  }, [showClosed]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const f = params.get("focus");
    if (!f || loading) return;
    const hit = rows.find((r) => r.mawb_hawb_no === f);
    if (hit) { setFlashId(hit.id); setParams({}, { replace: true }); }
    else if (!showClosed && !triedClosed.current) { triedClosed.current = true; setShowClosed(true); }
    else { toast(`AWB ${f} not found in the open tracker (it may be archived).`, "error"); setParams({}, { replace: true }); }
  }, [params, rows, loading, showClosed, setParams, toast]);
  useEffect(() => {
    if (flashId === null) return;
    document.getElementById(`air-row-${flashId}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    const t = setTimeout(() => setFlashId(null), 2600);
    return () => clearTimeout(t);
  }, [flashId, rows]);

  const replace = (a: AirShipment) => setRows((p) => p.map((r) => (r.id === a.id ? a : r)));
  function onError(e: unknown) {
    if (e instanceof ApiError && e.status === 409 && e.detail?.code === "duplicate") {
      toast(e.detail.message, "error");
      if (rows.some((r) => r.id === e.detail.existing_id)) setFlashId(e.detail.existing_id);
      else if (!e.detail.archived) { setShowClosed(true); setTimeout(() => setFlashId(e.detail.existing_id), 600); }
    } else toast(e instanceof Error ? e.message : String(e), "error");
  }
  async function save(a: AirShipment, patch: Record<string, unknown>) {
    try {
      const r = await api.patch<UpdateResult<AirShipment>>(`/api/air/${a.id}`, patch);
      replace(r.shipment); bump();
      if (r.pod_generated) toast(`📄 Waybill / POD created for ${a.mawb_hawb_no}`, "success");
    } catch (e) { onError(e); }
  }

  const L = (n: string) => toOptions(lookups?.lists[n]);
  const f = (field: keyof AirShipment, type: CellType = "text", list?: string) => (a: AirShipment): ReactNode => (
    <EditCell type={type} options={list ? L(list) : undefined} value={a[field] as string | number | null}
      className={GREEN.has(String(a[field])) ? "font-bold text-emerald-700" : ""}
      allowCustom={!!list} onCreate={list ? (label) => createListValue(list, label) : undefined}
      customLabel={list ? "Add new option..." : undefined}
      onSave={(v) => save(a, { [field]: type === "number" && v !== null ? Number(v) : v })} />
  );
  const consOpts = (lookups?.consignees ?? []).map((c) => ({ value: String(c.id), label: c.name_en }));
  const createListValue = async (listName: string, label: string): Promise<string | null> => {
    try {
      await api.post(`/api/lists/${listName}`, { value: label });
      reloadLookups();
      toast(`"${label}" added to dropdown`, "success");
      return label;
    } catch (e) { onError(e); return null; }
  };
  const createConsignee = async (name: string): Promise<string | null> => {
    try {
      const created = await api.post<Consignee>("/api/consignees", { name_en: name });
      lookups && lookups.consignees.push(created);
      bump();
      toast(`Consignee "${name}" added`, "success");
      return String(created.id);
    } catch (e) { onError(e); return null; }
  };

  const COLS: Col[] = [
    { key: "jop", label: "JOP", group: "SHIPMENT INFO", w: 70, render: f("jop") },
    { key: "consignee", label: "Consignee", group: "SHIPMENT INFO", w: 170, render: (a) => <EditCell type="select" options={consOpts} value={a.consignee_id} display={a.consignee_name_en}
      allowCustom onCreate={createConsignee} customLabel="Add new consignee..." customPlaceholder="Enter new consignee..."
      onSave={(v) => save(a, { consignee_id: v ? Number(v) : null })} /> },
    { key: "imp", label: "IMP No.", group: "SHIPMENT INFO", w: 80, render: (a) => <EditCell readOnly value={a.imp_no} title={`Sales: ${a.sales_person ?? "—"}`} className="text-slate-500" onSave={() => {}} /> },
    { key: "awb", label: "MAWB / HAWB No.", group: "SHIPMENT INFO", w: 120, render: (a) => (
      <button type="button" title={a.alert_text || `Edit AWB ${a.mawb_hawb_no}`}
        onClick={(e) => { e.stopPropagation(); setSelId(a.id); setEditFor(a); }}
        className={`w-full px-2 py-1 text-left font-mono ${SEVERITY_ID[a.row_severity]} underline-offset-2 hover:underline`}>
        {a.mawb_hawb_no}
      </button>) },
    { key: "pcs", label: "Pieces", group: "SHIPMENT INFO", w: 70, detail: true, render: f("pieces", "number") },
    { key: "wt", label: "Gross Wt (kg)", group: "SHIPMENT INFO", w: 90, detail: true, render: f("gross_wt_kg", "number") },
    { key: "apt", label: "Airport", group: "SHIPMENT INFO", w: 70, detail: true, render: f("airport", "select", "airport") },
    { key: "pre", label: "Pre-alert Status", group: "SHIPMENT INFO", w: 170, detail: true, render: f("pre_alert_status", "select", "pre_alert_status") },
    { key: "gha", label: "GHA (auto)", group: "SHIPMENT INFO", w: 80, detail: true, render: (a) => <EditCell readOnly value={a.gha} title="Derived from the AWB prefix" className={a.gha === "Not in list" ? "text-red-600" : "text-slate-600"} onSave={() => {}} /> },
    { key: "eta", label: "ETA 📅", group: "SHIPMENT INFO", w: 95, render: f("eta", "date") },
    { key: "status", label: "STATUS (auto)", group: "STATUS", w: 150, render: (a) => <div className="px-1 py-0.5"><span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${statusBadge(a.status)}`}>{a.status}</span></div> },
    { key: "bayan", label: "Bayan No.", group: "CUSTOMS", w: 95, render: f("bayan_no") },
    { key: "bdate", label: "Bayan Issued 📅", group: "CUSTOMS", w: 100, render: f("bayan_issued_date", "date") },
    { key: "do", label: "DO-STATUS", group: "CUSTOMS", w: 120, render: f("do_status", "select", "do_status") },
    { key: "duty", label: "Duty & Fees Paid 📅", group: "CUSTOMS", w: 105, render: f("duty_fees_paid_date", "date") },
    { key: "fasah", label: "FASAH STATUS", group: "CUSTOMS", w: 130, render: f("fasah_status", "select", "fasah_status_air") },
    { key: "ghap", label: "GHA PAYMENT", group: "AIRPORT / GHA", w: 120, render: f("gha_payment", "select", "gha_payment") },
    { key: "cargo", label: "CARGO STATUS", group: "AIRPORT / GHA", w: 120, render: f("cargo_status", "select", "cargo_status") },
    { key: "coll", label: "Cargo Collected 📅", group: "DELIVERY", w: 105, render: f("cargo_collected_date", "date") },
    { key: "deliv", label: "Delivered to Client 📅", group: "DELIVERY", w: 110, render: f("delivered_to_client_date", "date") },
    { key: "loc", label: "Delivery Location", group: "DELIVERY", w: 110, render: f("delivery_location", "select", "delivery_location") },
    { key: "pod", label: "POD", group: "DELIVERY", w: 50, render: (a) => a.pod_url ? <a className="block px-2 py-1" href={a.pod_url} target="_blank" rel="noreferrer">📄</a> : null },
    { key: "rem", label: "Remarks", group: "REMARKS", w: 180, render: f("remarks") },
    { key: "alert", label: "Alert (auto)", group: "ALERT", w: 320, render: (a) => <div className="px-2 py-1 text-xs">{a.alerts.map((x) => <span key={x.kind} className={`mr-1 inline-block rounded px-1.5 py-0.5 ${x.severity === "red" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>{x.text}</span>)}</div> },
  ];
  const cols = COLS.filter((c) => !c.detail || showInfo);
  const groups: { name: string; span: number }[] = [];
  cols.forEach((c) => { const g = groups[groups.length - 1]; g && g.name === c.group ? g.span++ : groups.push({ name: c.group, span: 1 }); });

  async function arrange() { await api.post("/api/air/arrange"); await load(); toast("Sorted by ETA – open jobs on top, delivered at the bottom", "success"); }
  async function toggleClosedJobs() {
    const next = !showClosed;
    setShowClosed(next);
    if (next) {
      try {
        const all = await api.get<AirShipment[]>("/api/air?include_closed=true");
        const closedCount = all.filter((row) => row.is_closed).length;
        toast(closedCount ? `${closedCount} closed AWB(s) shown` : "No closed AWB jobs found", closedCount ? "success" : "info");
      } catch (e) { onError(e); }
    }
  }
  async function makePod() {
    if (selId === null) return toast("Select an AWB row first (click a row).", "error");
    try { const r = await api.post<UpdateResult<AirShipment>>(`/api/air/${selId}/pod`); replace(r.shipment); if (r.pod_url) window.open(r.pod_url, "_blank"); } catch (e) { onError(e); }
  }

  return (
    <div>
      <AlertBanner mode="air" />
      <div className="flex flex-wrap items-center gap-2 px-4 py-2">
        <h1 className="mr-2 text-lg font-extrabold text-navy-800">Air Import Tracker</h1>
        <button className="btn btn-primary" onClick={() => setNewOpen(true)}>＋ New AWB</button>
        <button type="button" aria-pressed={showClosed} className="btn" onClick={toggleClosedJobs}>{showClosed ? "Hide Closed Jobs" : "Show Closed Jobs"}</button>
        <button className="btn" onClick={arrange}>Arrange by ETA Now</button>
        <button className="btn" disabled={selId === null} onClick={makePod}>🖨 Make POD</button>
        <span className="ml-auto text-xs text-slate-500">{rows.length} AWB(s)</span>
      </div>
      <div className="grid-wrap mx-4 overflow-auto rounded border border-slate-300 bg-white">
        <table className="border-collapse">
          <thead>
            <tr>{groups.map((g) => (
              <th key={g.name} colSpan={g.span} style={{ position: "sticky", top: 0, zIndex: 10 }} className={`th ${GROUP_STYLE[g.name]}`}>
                {g.name}{g.name === "SHIPMENT INFO" && <button className="ml-2 rounded border border-slate-400 bg-white px-1" onClick={() => setShowInfo((v) => !v)}>{showInfo ? "−" : "+"}</button>}
              </th>))}</tr>
            <tr>{cols.map((c) => <th key={c.key} className="th bg-slate-50" style={{ position: "sticky", top: 27, zIndex: STICKY.includes(c.key) ? 20 : 10, minWidth: c.w, ...(STICKY.includes(c.key) ? { left: LEFT[c.key] } : {}) }}>{c.label}</th>)}</tr>
          </thead>
          <tbody>
            {rows.length === 0 && !loading && <tr><td className="p-6 text-slate-400" colSpan={cols.length}>No open AWBs. Use “＋ New AWB”.</td></tr>}
            {rows.map((a) => {
              const bg = selId === a.id ? "bg-sky-100" : SEVERITY_ROW[a.row_severity];
              return (
                <tr key={a.id} id={`air-row-${a.id}`} className={flashId === a.id ? "flash" : ""} onClick={() => setSelId(a.id)}>
                  {cols.map((c) => <td key={c.key} className={`td ${bg}`} style={{ minWidth: c.w, width: c.w, ...(STICKY.includes(c.key) ? { position: "sticky", left: LEFT[c.key], zIndex: 5 } : {}) }}>{c.render(a)}</td>)}
                </tr>);
            })}
          </tbody>
        </table>
      </div>
      {newOpen && <NewAWB onClose={() => setNewOpen(false)} onCreated={async (a) => { setNewOpen(false); await load(); setFlashId(a.id); bump(); }} onError={(e) => { onError(e); }} />}
      {editFor && <EditAWB sh={editFor} onClose={() => setEditFor(null)} onSave={async (patch) => { await save(editFor, patch); setEditFor(null); }} />}
    </div>
  );
}

function EditAWB({ sh, onClose, onSave }: { sh: AirShipment; onClose: () => void; onSave: (patch: Record<string, unknown>) => Promise<void> }) {
  const { lookups } = useApp();
  const [f, setF] = useState<Record<string, string>>({
    mawb_hawb_no: sh.mawb_hawb_no,
    consignee_id: sh.consignee_id ? String(sh.consignee_id) : "",
    pieces: sh.pieces ? String(sh.pieces) : "",
    gross_wt_kg: sh.gross_wt_kg ? String(sh.gross_wt_kg) : "",
    airport: sh.airport ?? "",
    pre_alert_status: sh.pre_alert_status ?? "",
    eta: sh.eta ?? "",
    bayan_no: sh.bayan_no ?? "",
    bayan_issued_date: sh.bayan_issued_date ?? "",
    do_status: sh.do_status ?? "",
    duty_fees_paid_date: sh.duty_fees_paid_date ?? "",
    fasah_status: sh.fasah_status ?? "",
    gha_payment: sh.gha_payment ?? "",
    cargo_status: sh.cargo_status ?? "",
    cargo_collected_date: sh.cargo_collected_date ?? "",
    delivered_to_client_date: sh.delivered_to_client_date ?? "",
    delivery_location: sh.delivery_location ?? "",
    remarks: sh.remarks ?? "",
  });
  const set = (k: string) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const sel = (k: string, options: string[]) => (
    <Select value={f[k] ?? ""} onChange={(v) => setF((p) => ({ ...p, [k]: v }))} options={options.map((v) => ({ value: v, label: v }))} />
  );
  async function submit() {
    const patch: Record<string, unknown> = {};
    Object.entries(f).forEach(([k, v]) => {
      if (k === "consignee_id") patch[k] = v ? Number(v) : null;
      else if (k === "pieces") patch[k] = v ? Number(v) : null;
      else if (k === "gross_wt_kg") patch[k] = v ? Number(v) : null;
      else patch[k] = v || null;
    });
    await onSave(patch);
  }
  return (
    <Modal title={`Edit AWB - ${sh.mawb_hawb_no}`} onClose={onClose} wide>
      <div className="grid max-h-[70vh] grid-cols-2 gap-3 overflow-y-auto pr-1">
        <Field label="JOP"><input value={sh.jop ?? ""} readOnly className="bg-slate-100" /></Field>
        <Field label="IMP No."><input value={sh.imp_no ?? ""} readOnly className="bg-slate-100" /></Field>
        <Field label="AWB No *"><input value={f.mawb_hawb_no ?? ""} onChange={set("mawb_hawb_no")} /></Field>
        <Field label="Consignee"><Select value={f.consignee_id ?? ""} onChange={(v) => setF((p) => ({ ...p, consignee_id: v }))}
          options={(lookups?.consignees ?? []).map((c) => ({ value: String(c.id), label: c.name_en }))} /></Field>
        <Field label="Pieces"><input type="number" value={f.pieces ?? ""} onChange={set("pieces")} /></Field>
        <Field label="Gross Weight (kg)"><input type="number" value={f.gross_wt_kg ?? ""} onChange={set("gross_wt_kg")} /></Field>
        <Field label="Airport">{sel("airport", lookups?.lists.airport ?? [])}</Field>
        <Field label="Pre-alert Status">{sel("pre_alert_status", lookups?.lists.pre_alert_status ?? [])}</Field>
        <Field label="ETA"><input type="date" value={f.eta ?? ""} onChange={set("eta")} /></Field>
        <Field label="GHA (auto)"><input value={sh.gha ?? ""} readOnly className="bg-slate-100" /></Field>
        <Field label="Bayan No"><input value={f.bayan_no ?? ""} onChange={set("bayan_no")} /></Field>
        <Field label="Bayan Issued"><input type="date" value={f.bayan_issued_date ?? ""} onChange={set("bayan_issued_date")} /></Field>
        <Field label="DO Status">{sel("do_status", lookups?.lists.do_status ?? [])}</Field>
        <Field label="Duty & Fees Paid"><input type="date" value={f.duty_fees_paid_date ?? ""} onChange={set("duty_fees_paid_date")} /></Field>
        <Field label="FASAH Status">{sel("fasah_status", lookups?.lists.fasah_status_air ?? [])}</Field>
        <Field label="GHA Payment">{sel("gha_payment", lookups?.lists.gha_payment ?? [])}</Field>
        <Field label="Cargo Status">{sel("cargo_status", lookups?.lists.cargo_status ?? [])}</Field>
        <Field label="Cargo Collected"><input type="date" value={f.cargo_collected_date ?? ""} onChange={set("cargo_collected_date")} /></Field>
        <Field label="Delivered to Client"><input type="date" value={f.delivered_to_client_date ?? ""} onChange={set("delivered_to_client_date")} /></Field>
        <Field label="Delivery Location">{sel("delivery_location", lookups?.lists.delivery_location ?? [])}</Field>
        <Field label="Remarks" ><input value={f.remarks ?? ""} onChange={set("remarks")} /></Field>
      </div>
      <div className="mt-4 flex justify-end gap-2"><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!f.mawb_hawb_no?.trim()} onClick={submit}>Save</button></div>
    </Modal>
  );
}

function NewAWB({ onClose, onCreated, onError }: { onClose: () => void; onCreated: (a: AirShipment) => void; onError: (e: unknown) => void }) {
  const { lookups, reloadLookups, toast } = useApp();
  const [f, setF] = useState<Record<string, string>>({});
  const set = (k: string) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  useEffect(() => {
    api.get<{ jop: string }>("/api/air/next-jop")
      .then((r) => setF((p) => ({ ...p, jop: r.jop })))
      .catch(() => {});
  }, []);
  const createConsignee = async (name: string): Promise<string | null> => {
    try {
      const created = await api.post<Consignee>("/api/consignees", { name_en: name });
      reloadLookups();
      toast(`Consignee "${name}" added`, "success");
      return String(created.id);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
      return null;
    }
  };
  const createListValue = async (listName: string, label: string): Promise<string | null> => {
    try {
      await api.post(`/api/lists/${listName}`, { value: label });
      reloadLookups();
      toast(`"${label}" added to dropdown`, "success");
      return label;
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
      return null;
    }
  };
  async function submit() {
    const body: Record<string, unknown> = { ...f };
    if (f.consignee_id) body.consignee_id = Number(f.consignee_id);
    if (f.pieces) body.pieces = Number(f.pieces);
    if (f.gross_wt_kg) body.gross_wt_kg = Number(f.gross_wt_kg);
    try { onCreated(await api.post<AirShipment>("/api/air", body)); } catch (e) { onError(e); if (!(e instanceof ApiError && e.status === 422)) onClose(); }
  }
  return (
    <Modal title="New AWB" onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="JOP (auto)"><input value={f.jop ?? "Loading..."} readOnly className="bg-slate-100" /></Field>
        <Field label="AWB No * (999-12345678)"><input value={f.mawb_hawb_no ?? ""} onChange={set("mawb_hawb_no")} autoFocus /></Field>
        <Field label="Consignee"><Select value={String(f.consignee_id ?? "")} onChange={(v) => set("consignee_id")({ target: { value: v } })}
          options={(lookups?.consignees ?? []).map((c) => ({ value: String(c.id), label: c.name_en }))} allowCustom onCreate={createConsignee}
          customLabel="Add new consignee..." customPlaceholder="Enter new consignee..." /></Field>
        <Field label="ETA"><input type="date" value={f.eta ?? ""} onChange={set("eta")} /></Field>
        <Field label="Pieces"><input type="number" value={f.pieces ?? ""} onChange={set("pieces")} /></Field>
        <Field label="Gross weight (kg)"><input type="number" value={f.gross_wt_kg ?? ""} onChange={set("gross_wt_kg")} /></Field>
        <Field label="Airport"><Select value={f.airport ?? ""} onChange={(v) => set("airport")({ target: { value: v } })} options={(lookups?.lists.airport ?? []).map((v) => ({ value: v, label: v }))} allowCustom onCreate={(label) => createListValue("airport", label)} /></Field>
      </div>
      <div className="mt-4 flex justify-end gap-2"><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!f.mawb_hawb_no?.trim()} onClick={submit}>Create</button></div>
    </Modal>
  );
}
